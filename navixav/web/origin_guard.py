"""Refus des requêtes venues d'un site web tiers.

Le service n'écoute que sur la machine, mais le navigateur du pilote tourne
sur cette même machine : n'importe quelle page ouverte peut tenter d'appeler
``http://127.0.0.1:8765``. Deux voies sont fermées ici :

- la requête intersite, reconnue à ``Origin`` et ``Sec-Fetch-Site`` ;
- le « DNS rebinding », où un domaine public se fait passer pour 127.0.0.1 :
  la requête paraît alors de même origine, et seul ``Host`` la trahit.

Un client sans navigateur (diagnostic, test) n'envoie aucun de ces en-têtes et
reste accepté : cette garde protège d'une page web, pas d'un programme local.
"""

from __future__ import annotations

import ipaddress
from collections.abc import Mapping
from urllib.parse import urlsplit

# Suffixes réservés aux réseaux privés : un site public ne peut pas les porter.
_PRIVATE_SUFFIXES = (
    ".localhost", ".local", ".lan", ".home", ".home.arpa", ".internal",
    ".localdomain", ".fritz.box",
)


def _host_name(netloc: str) -> str:
    try:
        return (urlsplit(f"//{netloc}").hostname or "").rstrip(".").lower()
    except ValueError:
        return ""


def trusted_host(host: str | None) -> bool:
    """Adresse IP, nom de machine sans domaine, ou domaine privé."""
    if not host:
        return True
    name = _host_name(host)
    if not name:
        return False
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return "." not in name or name.endswith(_PRIVATE_SUFFIXES)


def foreign_request(path: str, headers: Mapping[str, str]) -> bool:
    """Vrai si la requête vient d'un autre site que l'interface NaviXav."""
    host = headers.get("host")
    if not trusted_host(host):
        return True
    if not path.startswith("/api/"):
        # Page, fichiers statiques et retour OAuth ChartFox : ce dernier est
        # une navigation intersite légitime, protégée par son paramètre state.
        return False

    origin = (headers.get("origin") or "").strip().lower()
    cross_site = (headers.get("sec-fetch-site") or "").strip().lower() == "cross-site"
    web_origin = origin.startswith(("http://", "https://"))
    foreign_origin = web_origin and origin.split("://", 1)[1] != (host or "").lower()

    if path.startswith("/api/panel/"):
        # Le panneau MSFS vit sur une origine propre au simulateur
        # (« coui:// ») et n'emploie que XMLHttpRequest. Une page web, elle,
        # se reconnaît à son origine http(s), ou à une image ou un lien.
        mode = (headers.get("sec-fetch-mode") or "").strip().lower()
        return foreign_origin or (cross_site and mode in {"no-cors", "navigate"})
    return cross_site or foreign_origin or bool(origin and not web_origin)
