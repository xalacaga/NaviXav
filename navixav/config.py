"""Configuration de NaviXav, initialisée par l'environnement et l'interface."""

from __future__ import annotations

import json
import logging
import os
import threading
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

from navixav.paths import user_data_path
# Les valeurs acceptées appartiennent au domaine du trafic, pas aux
# réglages : elles sont définies là où les jeux de modèles vivent.
from navixav.traffic.selection import CHOICES as MODEL_CHOICES

# Sources de trafic acceptées : trois réseaux et le trafic statique, qui
# n'interroge personne et garnit les postes de stationnement.
TRAFFIC_SOURCES = ("vatsim", "ivao", "opensky", "static")

DEFAULT_APPROACH_PREFERENCE = (
    "ILS",
    "GLS",
    "LOC",
    "RNAV",
    "VORDME",
    "VOR",
    "NDBDME",
    "NDB",
    "TACAN",
    "VISUAL",
)
DEFAULT_MAP_BASEMAP = "osm"
DEFAULT_MAP_TRAIL_COLOR = "#22d3ee"
MAP_BASEMAPS = {"osm", "opentopo"}

# Vitesses de roulage. Aucun règlement n'en fixe une valeur universelle : les
# consignes d'exploitation tournent autour de 25 kt en ligne droite et de 10 kt
# dès qu'il faut tourner ou approcher un poste. Ce sont des valeurs par défaut,
# ajustables depuis l'interface, et non une limite publiée.
DEFAULT_TAXI_SPEED_LIMIT_KT = 25
DEFAULT_TAXI_TURN_SPEED_LIMIT_KT = 10
TAXI_SPEED_LIMIT_RANGE = (1, 60)

USER_SETTINGS_FILE = user_data_path("user_settings.json")


def _env(name: str, default: str = "") -> str:
    return (os.getenv(name) or default).strip()


LOGGER = logging.getLogger(__name__)
METAR_SOURCES = ("simbrief", "live", "awc", "none")
# La fenêtre et le panneau MSFS enregistrent depuis deux fils différents, dans
# le même fichier temporaire.
_SAVE_LOCK = threading.Lock()


def _clamp_float(value: object, default: float, low: float, high: float) -> float:
    """Valeur numérique bornée, ou la précédente si elle n'en est pas une.

    Les réglages venus de l'interface sont des chaînes ; une saisie vide ou
    fantaisiste ne doit pas casser l'enregistrement, seulement être ignorée.
    """
    try:
        number = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default
    if number != number:  # NaN
        return default
    return min(max(number, low), high)


def _env_int(name: str, default: int) -> int:
    raw = _env(name)
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


def _env_bool(name: str, default: bool) -> bool:
    raw = _env(name).lower()
    if not raw:
        return default
    if raw in {"1", "true", "yes", "oui", "on"}:
        return True
    if raw in {"0", "false", "no", "non", "off"}:
        return False
    return default


def _taxi_speed(raw: object, default: int) -> int:
    """Vitesse de roulage ramenée dans une plage utilisable.

    Une valeur nulle ou négative n'est pas une limite basse, c'est une
    incompréhension : la ramener à 1 kt ferait hurler l'alarme en permanence,
    et le réglage par défaut est plus honnête. Une valeur trop haute, elle,
    reste une intention lisible et se contente d'être ramenée au maximum.
    """
    low, high = TAXI_SPEED_LIMIT_RANGE
    try:
        value = int(raw)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default
    return min(high, value) if value >= low else default


def default_navdata_store() -> Path:
    """Emplacement de la base NaviXav, alimentée depuis MSFS."""
    return user_data_path("navixav.sqlite")


PLAN_SOURCES = ("simbrief", "msfs")


@dataclass(frozen=True)
class Settings:
    # D'où vient le plan de vol : le dernier OFP SimBrief du compte, ou le
    # plan préparé dans MSFS (fichier .PLN). Un plan MSFS n'apporte pas de
    # météo : la source METAR en direct s'impose alors d'elle-même.
    plan_source: str = "simbrief"
    simbrief_pilot_id: str = ""
    simbrief_username: str = ""
    # Chemin de la base NaviXav ; None = emplacement par défaut.
    navdata_store: Path | None = None
    metar_source: str = "simbrief"
    approach_preference: tuple[str, ...] = field(default=DEFAULT_APPROACH_PREFERENCE)
    max_tailwind_kt: int = 10
    max_crosswind_kt: int = 35
    min_runway_length_ft: int = 0
    airport_preferences_path: Path | None = None
    # Qualification RNP de l'avion : conditionne l'accès aux approches dont
    # l'approche interrompue est de type RNAV (ILS Z à LFBO, par exemple).
    aircraft_rnp_capable: bool = True
    map_basemap: str = DEFAULT_MAP_BASEMAP
    map_trail_color: str = DEFAULT_MAP_TRAIL_COLOR
    map_weather_radar: bool = True
    map_weather_stations: bool = True
    # Vitesse au-delà de laquelle le plan de roulage alerte. La limite de
    # virage vaut aussi à l'approche d'une barre d'arrêt et du poste d'arrivée.
    taxi_speed_limit_kt: int = DEFAULT_TAXI_SPEED_LIMIT_KT
    taxi_turn_speed_limit_kt: int = DEFAULT_TAXI_TURN_SPEED_LIMIT_KT
    taxi_speed_alarm_sound: bool = True
    # Postes de contrôle en ligne sur VATSIM, marqués sur les fréquences du
    # terrain. Désactivé par défaut : c'est un appel réseau qui n'apprend rien
    # à qui ne vole pas sur le réseau.
    vatsim_enabled: bool = False
    # Trafic environnant : le réseau VATSIM sur la carte en route, le
    # simulateur sur le plan de roulage. Deux sources pour un même réglage,
    # parce que c'est une même question pour le pilote — qui d'autre est là ?
    # Désactivé par défaut : le réglage commande un appel réseau.
    traffic_enabled: bool = False
    # L'affichage et l'injection restent deux consentements distincts : activer
    # la carte ne doit jamais créer silencieusement des objets dans MSFS.
    traffic_source: str = "vatsim"
    # Limites communes au trafic réseau, réel et statique. Les appareils les
    # plus proches sont retenus en premier afin que réduire le nombre allège
    # le rendu sans vider la zone immédiate du joueur.
    traffic_radius_nm: float = 40.0
    traffic_max_aircraft: int = 10
    # Jeu de modèles injecté : « fsltl » ou « aig », jamais les deux — deux
    # bibliothèques pour un même vol changeraient la livrée d'un appareil d'un
    # relevé au suivant.
    aircraft_models: str = "fsltl"
    # Dossier FSLTL Base Models imposé depuis l'interface. Il peut désigner
    # directement le paquet ou son dossier Community ; None garde la détection.
    fsltl_path: Path | None = None
    # Même chose pour les modèles AIG, dont le paquet OCI vit lui aussi dans
    # Community. None garde la détection automatique.
    aig_path: Path | None = None
    # Dossier Community imposé depuis l'interface. None conserve la détection
    # automatique via les UserCfg.opt de MSFS.
    aircraft_community_path: Path | None = None
    # Accès depuis un téléphone ou une tablette du même réseau local. Sans
    # jeton : le lien affiché sur le PC suffit. Les commandes sensibles
    # (paramètres, mise à jour, arrêt) restent réservées à la machine hôte.
    lan_enabled: bool = False
    # Turbulence ressentie : NaviXav agit alors sur l'avion du joueur. C'est
    # un consentement explicite, désactivé par défaut. L'intensité multiplie
    # le mouvement calculé, de 25 à 200 %.
    turbulence_enabled: bool = False
    turbulence_intensity_pct: int = 100

    @classmethod
    def load(cls, env_file: Path | str | None = None) -> "Settings":
        load_dotenv(dotenv_path=env_file, override=False)

        raw_store = _env("NAVDATA_STORE")

        raw_pref = _env("APPROACH_PREFERENCE")
        preference = (
            tuple(p.strip().upper() for p in raw_pref.split(",") if p.strip())
            if raw_pref
            else DEFAULT_APPROACH_PREFERENCE
        )

        raw_plan_source = _env("PLAN_SOURCE", "simbrief").lower()

        return cls(
            plan_source=raw_plan_source if raw_plan_source in PLAN_SOURCES else "simbrief",
            simbrief_pilot_id=_env("SIMBRIEF_PILOT_ID"),
            simbrief_username=_env("SIMBRIEF_USERNAME"),
            navdata_store=Path(raw_store).expanduser() if raw_store else None,
            metar_source=_env("METAR_SOURCE", "simbrief").lower(),
            approach_preference=preference,
            max_tailwind_kt=_env_int("MAX_TAILWIND_KT", 10),
            max_crosswind_kt=_env_int("MAX_CROSSWIND_KT", 35),
            min_runway_length_ft=_env_int("MIN_RUNWAY_LENGTH_FT", 0),
            airport_preferences_path=(
                Path(_env("AIRPORT_PREFERENCES")).expanduser()
                if _env("AIRPORT_PREFERENCES")
                else None
            ),
            aircraft_rnp_capable=_env_bool("AIRCRAFT_RNP_CAPABLE", True),
            map_basemap=DEFAULT_MAP_BASEMAP,
            map_trail_color=DEFAULT_MAP_TRAIL_COLOR,
            map_weather_radar=True,
            map_weather_stations=True,
            taxi_speed_limit_kt=_env_int(
                "TAXI_SPEED_LIMIT_KT", DEFAULT_TAXI_SPEED_LIMIT_KT
            ),
            taxi_turn_speed_limit_kt=_env_int(
                "TAXI_TURN_SPEED_LIMIT_KT", DEFAULT_TAXI_TURN_SPEED_LIMIT_KT
            ),
            taxi_speed_alarm_sound=_env_bool("TAXI_SPEED_ALARM_SOUND", True),
            vatsim_enabled=_env_bool("VATSIM_ENABLED", False),
            traffic_enabled=_env_bool("TRAFFIC_ENABLED", False),
            traffic_source="vatsim",
            traffic_radius_nm=40.0,
            traffic_max_aircraft=10,
            aircraft_models="fsltl",
            fsltl_path=None,
            aig_path=None,
            aircraft_community_path=None,
            lan_enabled=False,
        )

    def describe_simbrief_target(self) -> str:
        if self.simbrief_pilot_id:
            return f"userid={self.simbrief_pilot_id}"
        if self.simbrief_username:
            return f"username={self.simbrief_username}"
        return "(non configuré)"

    @property
    def plan_configured(self) -> bool:
        """Un plan peut être importé : compte SimBrief renseigné, ou plan MSFS."""
        if self.plan_source == "msfs":
            return True
        return bool(self.simbrief_pilot_id or self.simbrief_username)

    @property
    def effective_metar_source(self) -> str:
        """Source METAR réellement appliquée : un plan MSFS n'en porte aucune."""
        return "live" if self.plan_source == "msfs" else self.metar_source

    def with_user_values(self, values: dict[str, object]) -> "Settings":
        """Retourne une configuration validée avec les valeurs de l'interface."""
        raw_preference = values.get("approach_preference", self.approach_preference)
        if isinstance(raw_preference, str):
            preference = tuple(
                item.strip().upper()
                for item in raw_preference.split(",")
                if item.strip()
            )
        elif isinstance(raw_preference, (list, tuple)):
            preference = tuple(
                str(item).strip().upper()
                for item in raw_preference
                if str(item).strip()
            )
        else:
            preference = self.approach_preference

        raw_store = str(values.get("navdata_store", "") or "").strip()
        raw_basemap = str(
            values.get("map_basemap", self.map_basemap) or DEFAULT_MAP_BASEMAP
        ).strip().lower()
        if raw_basemap not in MAP_BASEMAPS:
            raw_basemap = DEFAULT_MAP_BASEMAP
        raw_trail_color = str(
            values.get("map_trail_color", self.map_trail_color)
            or DEFAULT_MAP_TRAIL_COLOR
        ).strip().lower()
        if (
            len(raw_trail_color) != 7
            or not raw_trail_color.startswith("#")
            or any(character not in "0123456789abcdef" for character in raw_trail_color[1:])
        ):
            raw_trail_color = DEFAULT_MAP_TRAIL_COLOR
        taxi_speed_limit = _taxi_speed(
            values.get("taxi_speed_limit_kt", self.taxi_speed_limit_kt),
            self.taxi_speed_limit_kt,
        )
        # Une limite de virage supérieure à la limite en ligne droite ne veut
        # rien dire : elle ne se déclencherait jamais.
        taxi_turn_speed_limit = min(
            taxi_speed_limit,
            _taxi_speed(
                values.get("taxi_turn_speed_limit_kt", self.taxi_turn_speed_limit_kt),
                self.taxi_turn_speed_limit_kt,
            ),
        )
        raw_metar_source = str(
            values.get("metar_source", self.metar_source) or "simbrief"
        ).strip().lower()
        if raw_metar_source not in METAR_SOURCES:
            raw_metar_source = self.metar_source
        lan_enabled = bool(values.get("lan_enabled", self.lan_enabled))
        raw_community = str(
            values.get("aircraft_community_path", self.aircraft_community_path or "")
            or ""
        ).strip()
        raw_fsltl = str(values.get("fsltl_path", self.fsltl_path or "") or "").strip()
        raw_aig = str(values.get("aig_path", self.aig_path or "") or "").strip()
        raw_traffic_source = str(
            values.get("traffic_source", self.traffic_source) or self.traffic_source
        ).strip().lower()
        if raw_traffic_source not in TRAFFIC_SOURCES:
            raw_traffic_source = self.traffic_source
        raw_plan_source = str(
            values.get("plan_source", self.plan_source) or self.plan_source
        ).strip().lower()
        if raw_plan_source not in PLAN_SOURCES:
            raw_plan_source = self.plan_source
        return Settings(
            plan_source=raw_plan_source,
            simbrief_pilot_id=str(values.get("simbrief_pilot_id", "") or "").strip(),
            simbrief_username=str(values.get("simbrief_username", "") or "").strip(),
            navdata_store=Path(raw_store).expanduser() if raw_store else self.navdata_store,
            metar_source=raw_metar_source,
            approach_preference=preference or DEFAULT_APPROACH_PREFERENCE,
            max_tailwind_kt=int(_clamp_float(
                values.get("max_tailwind_kt"), self.max_tailwind_kt, 0, 50
            )),
            max_crosswind_kt=int(_clamp_float(
                values.get("max_crosswind_kt"), self.max_crosswind_kt, 0, 100
            )),
            min_runway_length_ft=int(_clamp_float(
                values.get("min_runway_length_ft"), self.min_runway_length_ft, 0, 30000
            )),
            airport_preferences_path=self.airport_preferences_path,
            aircraft_rnp_capable=bool(
                values.get("aircraft_rnp_capable", self.aircraft_rnp_capable)
            ),
            map_basemap=raw_basemap,
            map_trail_color=raw_trail_color,
            map_weather_radar=bool(
                values.get("map_weather_radar", self.map_weather_radar)
            ),
            map_weather_stations=bool(
                values.get("map_weather_stations", self.map_weather_stations)
            ),
            taxi_speed_limit_kt=taxi_speed_limit,
            taxi_turn_speed_limit_kt=taxi_turn_speed_limit,
            taxi_speed_alarm_sound=bool(
                values.get("taxi_speed_alarm_sound", self.taxi_speed_alarm_sound)
            ),
            vatsim_enabled=bool(values.get("vatsim_enabled", self.vatsim_enabled)),
            traffic_enabled=bool(
                values.get("traffic_enabled", self.traffic_enabled)
            ),
            traffic_source=raw_traffic_source,
            traffic_radius_nm=_clamp_float(
                values.get("traffic_radius_nm", self.traffic_radius_nm),
                self.traffic_radius_nm, 1.0, 100.0,
            ),
            traffic_max_aircraft=int(_clamp_float(
                values.get("traffic_max_aircraft", self.traffic_max_aircraft),
                self.traffic_max_aircraft, 1, 200,
            )),
            aircraft_models=(
                str(values.get("aircraft_models", self.aircraft_models)).strip().lower()
                if str(values.get("aircraft_models", self.aircraft_models)).strip().lower()
                in MODEL_CHOICES else self.aircraft_models
            ),
            fsltl_path=Path(raw_fsltl).expanduser() if raw_fsltl else None,
            aig_path=Path(raw_aig).expanduser() if raw_aig else None,
            aircraft_community_path=(
                Path(raw_community).expanduser() if raw_community else None
            ),
            lan_enabled=lan_enabled,
            turbulence_enabled=bool(
                values.get("turbulence_enabled", self.turbulence_enabled)
            ),
            turbulence_intensity_pct=int(_clamp_float(
                values.get("turbulence_intensity_pct", self.turbulence_intensity_pct),
                self.turbulence_intensity_pct, 25, 200,
            )),
        )

    def user_values(self) -> dict[str, object]:
        return {
            "plan_source": self.plan_source,
            "simbrief_pilot_id": self.simbrief_pilot_id,
            "simbrief_username": self.simbrief_username,
            "navdata_store": str(self.navdata_store) if self.navdata_store else "",
            "metar_source": self.metar_source,
            "approach_preference": list(self.approach_preference),
            "max_tailwind_kt": self.max_tailwind_kt,
            "max_crosswind_kt": self.max_crosswind_kt,
            "min_runway_length_ft": self.min_runway_length_ft,
            "aircraft_rnp_capable": self.aircraft_rnp_capable,
            "map_basemap": self.map_basemap,
            "map_trail_color": self.map_trail_color,
            "map_weather_radar": self.map_weather_radar,
            "map_weather_stations": self.map_weather_stations,
            "taxi_speed_limit_kt": self.taxi_speed_limit_kt,
            "taxi_turn_speed_limit_kt": self.taxi_turn_speed_limit_kt,
            "taxi_speed_alarm_sound": self.taxi_speed_alarm_sound,
            "vatsim_enabled": self.vatsim_enabled,
            "traffic_enabled": self.traffic_enabled,
            "traffic_source": self.traffic_source,
            "traffic_radius_nm": self.traffic_radius_nm,
            "traffic_max_aircraft": self.traffic_max_aircraft,
            "aircraft_models": self.aircraft_models,
            "fsltl_path": str(self.fsltl_path) if self.fsltl_path else "",
            "aig_path": str(self.aig_path) if self.aig_path else "",
            "aircraft_community_path": (
                str(self.aircraft_community_path) if self.aircraft_community_path else ""
            ),
            "lan_enabled": self.lan_enabled,
            "turbulence_enabled": self.turbulence_enabled,
            "turbulence_intensity_pct": self.turbulence_intensity_pct,
        }


def load_user_settings(base: Settings, path: Path = USER_SETTINGS_FILE) -> Settings:
    if not path.is_file():
        return base
    try:
        values = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(values, dict):
            raise ValueError("objet JSON attendu")
        return base.with_user_values(values)
    except OSError as exc:
        LOGGER.warning("Réglages illisibles : %s", type(exc).__name__)
        return base
    except (ValueError, TypeError) as exc:
        # Le prochain enregistrement écraserait le fichier : il est mis de
        # côté, pour que les réglages restent récupérables à la main.
        LOGGER.warning("Réglages endommagés, mis de côté (%s)", type(exc).__name__)
        try:
            path.replace(path.with_suffix(".corrupt.json"))
        except OSError:
            pass
        return base


def save_user_settings(settings: Settings, path: Path = USER_SETTINGS_FILE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    with _SAVE_LOCK:
        temporary.write_text(
            json.dumps(settings.user_values(), indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        temporary.replace(path)
