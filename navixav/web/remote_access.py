"""Ce qu'un téléphone ou une tablette du réseau local peut demander.

Liste d'autorisation : tout ce qui n'y figure pas est réservé au PC. Une route
ajoutée au service reste donc fermée au réseau tant qu'on ne l'a pas inscrite
ici, au lieu d'y être ouverte par oubli.
"""

from __future__ import annotations

import re
from collections.abc import Mapping

# Consultation. « {} » remplace un seul segment de chemin.
_READABLE = (
    "/",
    "/favicon.ico",
    "/api/status",
    "/api/simulator",
    "/api/changelog",
    # Vol en cours
    "/api/plan/current",
    "/api/live",
    "/api/fms",
    "/api/landing",
    "/api/logbook",
    "/api/logbook.csv",
    # Météo et trafic
    "/api/weather/current",
    "/api/weather/turbulence",
    "/api/weather/sigmets",
    "/api/weather/radar",
    "/api/turbulence/status",
    "/api/live/traffic",
    "/api/traffic",
    "/api/traffic/aircraft/{}",
    "/api/vatsim",
    # Terrains, roulage et cartes officielles
    "/api/airport/{}",
    "/api/chart/{}",
    "/api/ground/{}/route",
    "/api/ground/{}/guidance",
    "/api/charts/approach",
    "/api/charts/airport/{}",
    "/api/charts/access",
    "/api/charts/document",
    "/api/sia/document",
    "/api/sia/pdf",
    # Avion
    "/api/aircraft/documents",
    "/api/aircraft/documents/{}",
    "/api/aircraft/documents/{}/search",
    "/api/aircraft/procedures",
    "/api/aircraft/photo",
    # Caméra et voix de la tour
    "/api/camera/status",
    "/api/voice-engine",
)

# Seules commandes ouvertes : la caméra se pilote d'un second écran, et la
# tour parle sur l'appareil qui l'écoute. Ni l'une ni l'autre ne touche aux
# réglages ou au vol.
_COMMANDS = ("/api/camera", "/api/tower/speech")


def _compile(paths: tuple[str, ...]) -> re.Pattern[str]:
    return re.compile("|".join(re.escape(path).replace(r"\{\}", "[^/]+") for path in paths))


_READABLE_RE = _compile(_READABLE)
_COMMANDS_RE = _compile(_COMMANDS)


def remote_allowed(method: str, path: str, query: Mapping[str, str]) -> bool:
    """Vrai si un appareil du réseau local peut faire cette requête."""
    if method == "POST":
        return _COMMANDS_RE.fullmatch(path) is not None
    if method not in {"GET", "HEAD"}:
        return False
    if path.startswith("/static/"):
        return True
    if _READABLE_RE.fullmatch(path) is None:
        return False
    # Le compte ChartFox est personnel : il ne sert que sur le PC.
    if path.startswith("/api/charts/") and "chartfox" in {
        query.get("source", "").strip().lower(), query.get("provider", "").strip().lower(),
    }:
        return False
    # Un dossier choisi par l'appelant ferait explorer le disque du PC, ou
    # l'enverrait s'identifier auprès d'un partage réseau inconnu.
    return not (path == "/api/aircraft/photo" and query.get("community", "").strip())
