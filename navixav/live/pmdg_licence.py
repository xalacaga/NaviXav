"""Contrat de licence PMDG, à faire accepter avant toute lecture du SDK.

Le contrat PMDG (§ 1.t) demande à toute application utilisant le SDK de
l'éditeur d'afficher ce contrat et d'exiger que l'utilisateur l'accepte
manuellement. NaviXav lit l'écran du CDU par le SDK : tant que le contrat
n'est pas accepté, aucune zone PMDG n'est lue.

Les fichiers PMDG ne se redistribuent pas (§ 1.n et 1.p) : le texte est lu
dans l'installation de l'avion, chez l'utilisateur. L'acceptation est
attachée à l'empreinte de ce texte, si bien qu'un nouveau contrat doit être
accepté à nouveau.
"""

from __future__ import annotations

import hashlib
import json
import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from navixav.aircraft.community import packages_paths
from navixav.paths import user_data_path

logger = logging.getLogger(__name__)

LICENCE_FILE = "Documentation/END-USER SOFTWARE LICENSE AGREEMENT.txt"
ACCEPTANCE_FILE = user_data_path("pmdg_licence.json")
_MAX_TEXT_BYTES = 2 * 1024 * 1024


def _package_folders(roots: list[Path]) -> list[Path]:
    folders: list[Path] = []
    for root in roots:
        try:
            folders += [p for p in root.glob("Community*") if p.is_dir()]
            for official in root.glob("Official*"):
                if official.is_dir():
                    folders += [store for store in official.iterdir() if store.is_dir()]
        except OSError:
            continue
    return folders


def pmdg_packages(roots: list[Path] | None = None) -> list[Path]:
    """Paquets d'avions PMDG installés (``pmdg-aircraft-*``)."""
    found: list[Path] = []
    for folder in _package_folders(packages_paths() if roots is None else roots):
        try:
            found += [p for p in folder.glob("pmdg-aircraft-*") if p.is_dir()]
        except OSError:
            continue
    return sorted(found, key=lambda p: p.name)


@dataclass(frozen=True)
class Licence:
    installed: bool
    accepted: bool
    text: str = ""
    sha256: str = ""


class PmdgLicence:
    """Contrat lu dans l'installation PMDG et acceptation retenue par empreinte."""

    def __init__(self, roots: list[Path] | None = None,
                 acceptance_file: Path = ACCEPTANCE_FILE) -> None:
        self._roots = roots
        self._acceptance_file = acceptance_file
        self._lock = threading.Lock()
        self._packages: list[Path] | None = None
        self._text_cache: tuple[Any, str, str] | None = None
        self._digests: set[str] | None = None

    def _licence_path(self) -> Path | None:
        if self._packages is None:
            self._packages = pmdg_packages(self._roots)
        for package in self._packages:
            path = package / LICENCE_FILE
            if path.is_file():
                return path
        return None

    def status(self, with_text: bool = False) -> Licence:
        with self._lock:
            path = self._licence_path()
            if path is None:
                return Licence(installed=bool(self._packages), accepted=False)
            try:
                stamp = (path, path.stat().st_mtime_ns)
                if self._text_cache is None or self._text_cache[0] != stamp:
                    text = path.read_bytes()[:_MAX_TEXT_BYTES].decode("utf-8", errors="replace")
                    self._text_cache = (
                        stamp, text, hashlib.sha256(text.encode("utf-8")).hexdigest()
                    )
            except OSError:
                return Licence(installed=True, accepted=False)
            _stamp, text, digest = self._text_cache
            return Licence(
                installed=True,
                accepted=digest in self._accepted_digests(),
                text=text if with_text else "",
                sha256=digest,
            )

    def allowed(self) -> bool:
        """Le SDK PMDG peut-il être lu ? Seulement après acceptation manuelle."""
        return self.status().accepted

    def accept(self, digest: str) -> bool:
        """Retient l'acceptation du contrat dont l'empreinte a été affichée."""
        current = self.status()
        if not current.sha256 or digest != current.sha256:
            return False
        with self._lock:
            accepted = self._accepted_digests() | {digest}
            self._acceptance_file.parent.mkdir(parents=True, exist_ok=True)
            # Écriture atomique : une coupure ne doit pas faire perdre l'accord.
            temporary = self._acceptance_file.with_suffix(".tmp")
            temporary.write_text(
                json.dumps({"accepted_sha256": sorted(accepted)}), encoding="utf-8"
            )
            temporary.replace(self._acceptance_file)
            self._digests = accepted
        logger.info("Contrat PMDG accepté par l'utilisateur")
        return True

    def revoke(self) -> None:
        with self._lock:
            try:
                self._acceptance_file.unlink()
            except FileNotFoundError:
                pass
            self._digests = set()

    def _accepted_digests(self) -> set[str]:
        if self._digests is None:
            try:
                raw = json.loads(self._acceptance_file.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                raw = None
            values = raw.get("accepted_sha256") if isinstance(raw, dict) else None
            self._digests = {str(v) for v in values} if isinstance(values, list) else set()
        return self._digests


_SHARED: PmdgLicence | None = None
_SHARED_LOCK = threading.Lock()


def shared_licence() -> PmdgLicence:
    global _SHARED
    with _SHARED_LOCK:
        if _SHARED is None:
            _SHARED = PmdgLicence()
        return _SHARED
