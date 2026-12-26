"""Base de navigation propre à NaviXav, alimentée depuis MSFS.

Le simulateur ne se laisse interroger que terrain par terrain, et seulement
lorsqu'il tourne. Plutôt qu'un import massif des 84 000 aéroports — des heures
de requêtes pour une base qui vieillit aussitôt — on récupère à la demande les
deux ou trois terrains d'un vol, en 0,4 s chacun, et on les conserve ici. La
base reste ensuite consultable simulateur fermé.
"""

from __future__ import annotations

import json
import logging
import math
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

from navixav.paths import user_data_path

LOGGER = logging.getLogger(__name__)

DEFAULT_STORE = user_data_path("navixav.sqlite")
SCHEMA_VERSION = 4

# Version de l'extraction enregistrée pour un terrain — géométrie du sol à
# l'origine, découpage des procédures depuis. Elle est portée par l'aéroport
# lui-même plutôt que par la base : un terrain importé par une version
# antérieure doit être repris au simulateur, sans pour autant invalider les
# autres.
#
#   2 : les branches de piste d'une SID rejoignent le tronc commun. Avant, une
#       SID desservant deux seuils laissait tous ses segments dans ses branches
#       et se retrouvait sans tracé ni contrainte.
#   3 : intensités des feux de bord et d'axe de piste issues de Facilities.
#   4 : fréquences du terrain — ATIS, sol, tour, approche. Elles étaient lues
#       par l'extraction puis abandonnées, faute de table pour les recevoir.
GROUND_VERSION = 4

EARTH_RADIUS_M = 6378137.0
METRES_TO_FEET = 3.280839895

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS airport (
    icao TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    altitude_ft REAL,
    transition_altitude_ft INTEGER,
    transition_level_ft INTEGER,
    source TEXT NOT NULL DEFAULT 'MSFS',
    fetched_at TEXT NOT NULL,
    ground_version INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS runway (
    icao TEXT NOT NULL REFERENCES airport(icao) ON DELETE CASCADE,
    name TEXT NOT NULL,
    heading_true REAL NOT NULL,
    length_ft REAL NOT NULL,
    width_ft REAL,
    surface TEXT,
    ils_ident TEXT,
    edge_lights INTEGER,
    center_lights INTEGER,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    PRIMARY KEY (icao, name)
);

-- Fréquences publiées du terrain. Le type est conservé tel que le simulateur
-- l'a donné plutôt que traduit à l'écriture : la correspondance entre ce nombre
-- et un sigle de radio relève de la lecture, et une correction de cette table
-- de sigles ne doit pas obliger à reprendre tous les terrains au simulateur.
--
-- Table nouvelle : `CREATE TABLE IF NOT EXISTS` suffit à la créer dans une base
-- existante, il n'y a donc rien à ajouter aux migrations de colonnes. C'est
-- `GROUND_VERSION` qui provoque la reprise des terrains déjà connus, dont
-- l'extraction n'avait rien enregistré ici.
CREATE TABLE IF NOT EXISTS frequency (
    icao TEXT NOT NULL REFERENCES airport(icao) ON DELETE CASCADE,
    type INTEGER NOT NULL,
    mhz REAL NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    rank INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (icao, type, mhz)
);
CREATE INDEX IF NOT EXISTS frequency_by_airport ON frequency(icao);

CREATE TABLE IF NOT EXISTS procedure (
    id INTEGER PRIMARY KEY,
    icao TEXT NOT NULL REFERENCES airport(icao) ON DELETE CASCADE,
    kind TEXT NOT NULL,              -- SID | STAR | APPROACH
    ident TEXT NOT NULL,
    proc_type TEXT,
    suffix TEXT,
    runway_name TEXT,
    runways TEXT NOT NULL DEFAULT '[]',
    missed_altitude_ft INTEGER,
    requires_rnp INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS procedure_by_airport ON procedure(icao, kind);

CREATE TABLE IF NOT EXISTS transition (
    id INTEGER PRIMARY KEY,
    procedure_id INTEGER NOT NULL REFERENCES procedure(id) ON DELETE CASCADE,
    ident TEXT NOT NULL,
    kind TEXT NOT NULL               -- APPROACH | RUNWAY | ENROUTE
);
CREATE INDEX IF NOT EXISTS transition_by_procedure ON transition(procedure_id);

CREATE TABLE IF NOT EXISTS leg (
    id INTEGER PRIMARY KEY,
    procedure_id INTEGER REFERENCES procedure(id) ON DELETE CASCADE,
    transition_id INTEGER REFERENCES transition(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL,
    is_missed INTEGER NOT NULL DEFAULT 0,
    leg_type INTEGER,
    fix_ident TEXT,
    fix_region TEXT,
    course REAL,
    distance_nm REAL,
    altitude1_ft INTEGER,
    altitude2_ft INTEGER,
    speed_limit_kt INTEGER,
    fly_over INTEGER NOT NULL DEFAULT 0,
    is_iaf INTEGER NOT NULL DEFAULT 0,
    is_faf INTEGER NOT NULL DEFAULT 0,
    rnp REAL
);
CREATE INDEX IF NOT EXISTS leg_by_procedure ON leg(procedure_id, sequence);
CREATE INDEX IF NOT EXISTS leg_by_transition ON leg(transition_id, sequence);

CREATE TABLE IF NOT EXISTS taxi_point (
    icao TEXT NOT NULL REFERENCES airport(icao) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    kind TEXT,
    PRIMARY KEY (icao, idx)
);

CREATE TABLE IF NOT EXISTS taxi_path (
    icao TEXT NOT NULL REFERENCES airport(icao) ON DELETE CASCADE,
    start_idx INTEGER NOT NULL,
    end_idx INTEGER NOT NULL,
    width_m REAL NOT NULL,
    kind TEXT,
    name TEXT,
    runway_name TEXT
);
CREATE INDEX IF NOT EXISTS taxi_path_by_airport ON taxi_path(icao);

CREATE TABLE IF NOT EXISTS parking (
    icao TEXT NOT NULL REFERENCES airport(icao) ON DELETE CASCADE,
    label TEXT NOT NULL,
    kind TEXT,
    x REAL NOT NULL,
    y REAL NOT NULL,
    radius_m REAL NOT NULL,
    heading REAL
);
CREATE INDEX IF NOT EXISTS parking_by_airport ON parking(icao);

CREATE TABLE IF NOT EXISTS navaid (
    ident TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT '',
    frequency_mhz REAL,
    name TEXT NOT NULL DEFAULT '',
    has_glide_slope INTEGER NOT NULL DEFAULT 0,
    has_dme INTEGER NOT NULL DEFAULT 0,
    localizer_course REAL,
    glide_slope REAL,
    lat REAL,
    lon REAL,
    PRIMARY KEY (ident, region)
);

CREATE TABLE IF NOT EXISTS waypoint (
    ident TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT '',
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    PRIMARY KEY (ident, region)
);

CREATE TABLE IF NOT EXISTS airway_segment (
    airway TEXT NOT NULL,
    from_ident TEXT NOT NULL,
    to_ident TEXT,
    to_region TEXT
);
CREATE INDEX IF NOT EXISTS airway_by_name ON airway_segment(airway);
CREATE INDEX IF NOT EXISTS airway_by_fix ON airway_segment(from_ident);

-- Repères cherchés sans succès : évite de réinterroger le simulateur en boucle
-- pour un identifiant qu'il ne connaît pas.
CREATE TABLE IF NOT EXISTS lookup_miss (
    ident TEXT NOT NULL,
    kind TEXT NOT NULL,
    PRIMARY KEY (ident, kind)
);
"""

# Noms de postes de stationnement : SIMCONNECT_AIRPORT_PARKING_NAME.
PARKING_NAMES = {
    0: "", 1: "parking", 2: "N", 3: "NE", 4: "E", 5: "SE", 6: "S",
    7: "SW", 8: "W", 9: "NW", 10: "porte", 11: "dock", 12: "porte A",
    13: "porte B", 14: "porte C", 15: "porte D", 16: "porte E", 17: "porte F",
    18: "porte G", 19: "porte H", 20: "porte I", 21: "porte J", 22: "porte K",
    23: "porte L", 24: "porte M", 25: "porte N", 26: "porte O", 27: "porte P",
    28: "porte Q", 29: "porte R", 30: "porte S", 31: "porte T", 32: "porte U",
    33: "porte V", 34: "porte W", 35: "porte X", 36: "porte Y", 37: "porte Z",
}

# Types de stationnement : SIMCONNECT_AIRPORT_PARKING_TYPE.
PARKING_TYPES = {
    0: None, 1: "rampe GA", 2: "rampe GA", 3: "rampe GA", 4: "rampe cargo",
    5: "rampe militaire", 6: "porte petite", 7: "porte moyenne",
    8: "porte grande", 9: "dock", 10: "carburant", 11: "dégivrage",
}

# Types de fréquence, hérités de l'énumération COM de FSX que MSFS reprend.
#
# Les valeurs sont traduites en sigles radio réels, ceux qu'un pilote lit sur
# une carte : GND, TWR, DEL. Ce sont des abréviations aéronautiques, elles ne
# se traduisent pas d'une langue d'interface à l'autre.
#
# Cette correspondance n'a pas été sondée contre le simulateur comme le sont
# les dispositions de champs : c'est pourquoi la base garde le nombre brut, et
# qu'un type inconnu est ignoré à la lecture au lieu de produire un sigle faux.
FREQUENCY_CODES = {
    1: "ATIS",
    2: "MULTI",
    3: "UNICOM",
    4: "CTAF",
    5: "GND",
    6: "TWR",
    7: "DEL",
    8: "APP",
    9: "DEP",
    10: "CTR",
    11: "FSS",
    12: "AWOS",
    13: "ASOS",
    # Deux variantes de la délivrance de clairance. La première est la clairance
    # avant repoussage, la seconde une délivrance déportée.
    14: "PDC",
    15: "DEL",
}

# Natures de segment : SIMCONNECT_AIRPORT_TAXI_PATH_TYPE.
#
# Ces valeurs commandent le calcul d'itinéraire autant que l'affichage : elles
# restent en clés ASCII stables, que l'interface traduit, plutôt qu'en libellés
# français dont la moindre variation d'accent fausserait le guidage.
TAXI_PATH_KINDS = {
    0: None,
    1: "taxi",       # voie de circulation nommée
    2: "runway",     # portion de piste utilisée au roulage
    3: "parking",    # desserte d'un poste de stationnement
    4: "path",       # liaison sans nom entre deux voies
    5: "closed",     # segment fermé : à ne jamais emprunter
    6: "vehicle",    # route de service, interdite aux aéronefs
}

# Natures de point : SIMCONNECT_AIRPORT_TAXI_POINT_TYPE. Les points d'attente
# portent la limite à ne pas franchir sans autorisation.
TAXI_POINT_KINDS = {
    0: None,
    1: "normal",
    2: "hold_short",
    3: "ils_hold_short",
    4: "hold_short_no_draw",
    5: "ils_hold_short_no_draw",
}


_SCHEMA_TABLES = frozenset(
    re.findall(r"CREATE TABLE IF NOT EXISTS (\w+)", SCHEMA)
)


def connect(path: Path | str | None = None) -> sqlite3.Connection:
    """Ouvre la base NaviXav, en la créant au besoin."""
    target = Path(path) if path else DEFAULT_STORE
    target.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(target, check_same_thread=False)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    if _is_current(connection):
        # L'interface rouvre cette base toutes les trois secondes : réécrire
        # la version à chaque fois usait le disque et prenait le verrou
        # d'écriture pendant un import.
        return connection
    _migrate(connection)
    connection.executescript(SCHEMA)
    _purge_pseudo_fixes(connection)
    connection.execute(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)",
        (str(SCHEMA_VERSION),),
    )
    connection.commit()
    return connection


def _is_current(connection: sqlite3.Connection) -> bool:
    """Schéma complet, à jour et déjà réparé : il n'y a rien à écrire."""
    tables = set(_table_names(connection))
    return (
        _SCHEMA_TABLES <= tables
        and _schema_version(connection) == SCHEMA_VERSION
        and connection.execute(
            "SELECT 1 FROM meta WHERE key = 'pseudo_fix_purge'"
        ).fetchone() is not None
    )


# Colonnes ajoutées après coup, avec la version de schéma qui les introduit.
# `CREATE TABLE IF NOT EXISTS` laisse intactes les tables déjà présentes : sans
# ces ajouts explicites, une base constituée par une version antérieure garderait
# son ancienne forme.
_ADDED_COLUMNS = (
    (2, "airport", "ground_version", "INTEGER NOT NULL DEFAULT 0"),
    (2, "taxi_point", "kind", "TEXT"),
    (2, "taxi_path", "kind", "TEXT"),
    (2, "taxi_path", "name", "TEXT"),
    (2, "taxi_path", "runway_name", "TEXT"),
    (3, "runway", "edge_lights", "INTEGER"),
    (3, "runway", "center_lights", "INTEGER"),
)


def _migrate(connection: sqlite3.Connection) -> None:
    """Met à niveau une base antérieure, avant que le schéma ne soit appliqué.

    Aucune donnée n'est effacée : les terrains déjà connus restent consultables
    simulateur fermé, avec leurs procédures et leur tracé au sol. Ce sont leurs
    seuls compléments — noms et natures de voies — qui manquent, et
    `ground_version` provoquera leur reprise à la prochaine ouverture du
    simulateur.
    """
    version = _schema_version(connection)
    if version >= SCHEMA_VERSION:
        return

    existing = _table_names(connection)
    for introduced_in, table, column, declaration in _ADDED_COLUMNS:
        if version >= introduced_in or table not in existing:
            continue
        try:
            connection.execute(
                f"ALTER TABLE {table} ADD COLUMN {column} {declaration}"
            )
        except sqlite3.OperationalError:
            # Colonne déjà présente : la base a été touchée par une version
            # intermédiaire, il n'y a rien à reprendre.
            continue
    # Jusqu'au schéma 3, un ILS était cherché dans les régions des autres
    # terrains avant la sienne : chaque essai restait sans réponse, et
    # l'installation finissait déclarée introuvable. Ces échecs ne prouvent
    # rien ; on les oublie pour que la fréquence soit de nouveau demandée.
    if version and version < 4 and "lookup_miss" in existing:
        connection.execute("DELETE FROM lookup_miss WHERE kind = 'navaid'")
    connection.commit()
    if version:
        LOGGER.info(
            "Base NaviXav migrée du schéma %d vers %d ; la géométrie du sol "
            "des terrains déjà connus sera reprise au simulateur",
            version,
            SCHEMA_VERSION,
        )


def _schema_version(connection: sqlite3.Connection) -> int:
    """Version enregistrée, ou 0 pour une base neuve ou antérieure au champ."""
    if "meta" not in _table_names(connection):
        return 0
    row = connection.execute(
        "SELECT value FROM meta WHERE key = 'schema_version'"
    ).fetchone()
    if row is None:
        return 0
    try:
        return int(row["value"])
    except (TypeError, ValueError):
        return 0


def _table_names(connection: sqlite3.Connection) -> set[str]:
    return {
        row["name"]
        for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table'"
        ).fetchall()
    }


# Repères que seule une procédure construit : seuils de piste « RW18L » et
# points d'interception de l'axe final « CF02 ». Enregistrés comme points de
# report, ils y ramènent un homonyme réel d'une autre région du monde.
_PSEUDO_FIX_PATTERNS = ("RW[0-9]*", "CF[0-9]*")


def _purge_pseudo_fixes(connection: sqlite3.Connection) -> None:
    """Supprime les repères de procédure enregistrés comme points de report.

    Une version antérieure résolvait « RW18L » et « CF02 » par une recherche
    mondiale de waypoint : la 18L de Madrid héritait des coordonnées d'une
    piste homonyme à l'autre bout du monde, et la finale d'Orly d'un repère
    corse, à 430 NM du terrain. Ces positions viennent désormais de la table
    des pistes ou de la géométrie de la procédure ; les entrées polluées
    doivent disparaître des bases déjà constituées.
    """
    # Réparation unique : la répéter à chaque ouverture effaçait aussi les
    # repères correctement relus depuis (bornés au terrain de leur procédure)
    # et le souvenir des échecs, si bien que chaque lancement les redemandait
    # à MSFS — plus de 30 s d'attente pour l'arrivée d'Orly.
    done = connection.execute(
        "SELECT 1 FROM meta WHERE key = 'pseudo_fix_purge'"
    ).fetchone()
    if done:
        return
    connection.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('pseudo_fix_purge', '1')")
    removed = 0
    for pattern in _PSEUDO_FIX_PATTERNS:
        removed += connection.execute(
            "DELETE FROM waypoint WHERE ident GLOB ?", (pattern,)
        ).rowcount
        connection.execute(
            "DELETE FROM lookup_miss WHERE ident GLOB ?", (pattern,)
        )
        connection.execute(
            "DELETE FROM airway_segment WHERE from_ident GLOB ?", (pattern,)
        )
    if removed:
        LOGGER.info(
            "Base NaviXav : %d repère(s) de procédure mal positionné(s) supprimé(s)",
            removed,
        )


def store_airport(connection: sqlite3.Connection, extracted: dict[str, Any]) -> None:
    """Écrit un aéroport extrait de MSFS, en remplaçant toute version antérieure."""
    icao = extracted["icao"]
    with connection:
        connection.execute("DELETE FROM airport WHERE icao = ?", (icao,))
        connection.execute(
            """
            INSERT INTO airport (icao, name, lat, lon, altitude_ft,
                                 transition_altitude_ft, transition_level_ft,
                                 source, fetched_at, ground_version)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'MSFS', ?, ?)
            """,
            (
                icao,
                extracted.get("name", ""),
                extracted["lat"],
                extracted["lon"],
                extracted.get("altitude_ft"),
                extracted.get("transition_altitude_ft"),
                extracted.get("transition_level_ft"),
                datetime.now(timezone.utc).isoformat(timespec="seconds"),
                GROUND_VERSION,
            ),
        )
        _store_runways(connection, extracted)
        _store_frequencies(connection, extracted)
        _store_procedures(connection, extracted)
        _store_ground(connection, extracted)


# --------------------------------------------------------------------------- #
# Écriture
# --------------------------------------------------------------------------- #


def _store_runways(connection: sqlite3.Connection, extracted: dict[str, Any]) -> None:
    icao = extracted["icao"]
    for runway in extracted["runways"]:
        # MSFS donne le centre de la piste : les deux seuils s'en déduisent en
        # remontant d'une demi-longueur de part et d'autre de l'axe.
        half_m = (runway["length_ft"] / METRES_TO_FEET) / 2
        heading = runway["heading_true"]
        primary = _offset(runway["lat"], runway["lon"], heading + 180, half_m)
        secondary = _offset(runway["lat"], runway["lon"], heading, half_m)

        for name, end_heading, position, ils in (
            (runway["primary"], heading, primary, runway.get("primary_ils")),
            (runway["secondary"], (heading + 180) % 360, secondary, runway.get("secondary_ils")),
        ):
            connection.execute(
                """
                INSERT OR REPLACE INTO runway
                    (icao, name, heading_true, length_ft, width_ft, surface,
                     ils_ident, edge_lights, center_lights, lat, lon)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    icao, name, end_heading, runway["length_ft"],
                    runway.get("width_ft"), runway.get("surface"), ils,
                    runway.get("edge_lights"), runway.get("center_lights"),
                    position[0], position[1],
                ),
            )


def _store_frequencies(connection: sqlite3.Connection, extracted: dict[str, Any]) -> None:
    """Écrit les fréquences du terrain dans l'ordre où le simulateur les donne.

    Cet ordre est conservé en `rank` : un grand terrain publie plusieurs
    fréquences pour un même rôle — deux sols, trois tours — et l'affichage doit
    pouvoir désigner toujours la même comme principale.
    """
    icao = extracted["icao"]
    for rank, frequency in enumerate(extracted.get("frequencies") or []):
        mhz = frequency.get("mhz")
        # Une entrée sans fréquence utilisable n'apprend rien et occuperait une
        # ligne du tableau à l'écran.
        if not mhz:
            continue
        connection.execute(
            """
            INSERT OR REPLACE INTO frequency (icao, type, mhz, name, rank)
            VALUES (?, ?, ?, ?, ?)
            """,
            (icao, int(frequency.get("type", 0)), float(mhz),
             (frequency.get("name") or "").strip(), rank),
        )


def _store_procedures(connection: sqlite3.Connection, extracted: dict[str, Any]) -> None:
    icao = extracted["icao"]

    for kind, entries in (("SID", extracted["departures"]), ("STAR", extracted["arrivals"])):
        for procedure in entries:
            trunk, branches = _split_trunk(procedure, kind)
            runways = sorted({t["ident"] for t in procedure["runway_transitions"]})
            procedure_id = _insert_procedure(
                connection, icao, kind, procedure["ident"],
                proc_type=None, suffix=None, runway_name=None,
                runways=runways, missed_altitude_ft=None,
                requires_rnp=_needs_rnp(trunk),
            )
            _insert_legs(connection, procedure_id, None, trunk)
            for ident, legs in branches:
                transition_id = _insert_transition(
                    connection, procedure_id, ident, "RUNWAY"
                )
                _insert_legs(connection, procedure_id, transition_id, legs)
            for transition in procedure["enroute_transitions"]:
                transition_id = _insert_transition(
                    connection, procedure_id, transition["ident"], "ENROUTE"
                )
                _insert_legs(connection, procedure_id, transition_id, transition["legs"])

    for approach in extracted["approaches"]:
        legs = approach.get("legs", []) + [
            leg for transition in approach["transitions"] for leg in transition["legs"]
        ]
        procedure_id = _insert_procedure(
            connection, icao, "APPROACH", approach["runway"],
            proc_type=approach["type"], suffix=approach["suffix"],
            runway_name=approach["runway"], runways=[approach["runway"]],
            missed_altitude_ft=approach.get("missed_altitude_ft"),
            requires_rnp=_needs_rnp(legs),
        )
        _insert_legs(connection, procedure_id, None, approach.get("legs", []))
        _insert_legs(
            connection, procedure_id, None, approach.get("missed_legs", []), missed=True
        )
        for transition in approach["transitions"]:
            transition_id = _insert_transition(
                connection, procedure_id, transition["ident"], "APPROACH"
            )
            _insert_legs(connection, procedure_id, transition_id, transition["legs"])


def _store_ground(connection: sqlite3.Connection, extracted: dict[str, Any]) -> None:
    icao = extracted["icao"]
    names: list[str] = extracted.get("taxi_names") or []

    connection.executemany(
        """INSERT OR REPLACE INTO taxi_point (icao, idx, x, y, kind)
           VALUES (?, ?, ?, ?, ?)""",
        [
            (
                icao, index, point["x"], point["y"],
                TAXI_POINT_KINDS.get(point.get("type")),
            )
            for index, point in enumerate(extracted["taxi_points"])
        ],
    )
    connection.executemany(
        """INSERT INTO taxi_path (icao, start_idx, end_idx, width_m,
                                  kind, name, runway_name)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        [
            (
                icao, path["start"], path["end"], path["width_m"],
                TAXI_PATH_KINDS.get(path.get("type")),
                _taxi_path_name(names, path.get("name_index")),
                path.get("runway"),
            )
            for path in extracted["taxi_paths"]
        ],
    )
    connection.executemany(
        """INSERT INTO parking (icao, label, kind, x, y, radius_m, heading)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        [
            (
                icao,
                _parking_label(parking),
                PARKING_TYPES.get(parking["type"]),
                parking["x"], parking["y"],
                parking["radius_m"], parking["heading"],
            )
            for parking in extracted["taxi_parkings"]
        ],
    )


def _insert_procedure(
    connection: sqlite3.Connection, icao: str, kind: str, ident: str, *,
    proc_type: str | None, suffix: str | None, runway_name: str | None,
    runways: list[str], missed_altitude_ft: int | None, requires_rnp: bool,
) -> int:
    cursor = connection.execute(
        """
        INSERT INTO procedure (icao, kind, ident, proc_type, suffix,
                               runway_name, runways, missed_altitude_ft,
                               requires_rnp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (icao, kind, ident, proc_type, suffix, runway_name,
         json.dumps(runways), missed_altitude_ft, int(requires_rnp)),
    )
    return int(cursor.lastrowid)


def _insert_transition(
    connection: sqlite3.Connection, procedure_id: int, ident: str, kind: str
) -> int:
    cursor = connection.execute(
        "INSERT INTO transition (procedure_id, ident, kind) VALUES (?, ?, ?)",
        (procedure_id, ident, kind),
    )
    return int(cursor.lastrowid)


def _insert_legs(
    connection: sqlite3.Connection,
    procedure_id: int,
    transition_id: int | None,
    legs: Iterable[dict[str, Any]],
    missed: bool = False,
) -> None:
    connection.executemany(
        """
        INSERT INTO leg (procedure_id, transition_id, sequence, is_missed,
                         leg_type, fix_ident, fix_region, course, distance_nm,
                         altitude1_ft, altitude2_ft, speed_limit_kt, fly_over,
                         is_iaf, is_faf, rnp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                procedure_id, transition_id, index, int(missed),
                leg.get("type"), leg.get("fix"), leg.get("region"),
                leg.get("course"), leg.get("distance_nm"),
                leg.get("altitude1_ft"), leg.get("altitude2_ft"),
                leg.get("speed_limit_kt"), int(leg.get("fly_over", False)),
                int(leg.get("is_iaf", False)), int(leg.get("is_faf", False)),
                leg.get("rnp"),
            )
            for index, leg in enumerate(legs)
        ],
    )


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #


def store_navaid(connection: sqlite3.Connection, navaid: dict[str, Any]) -> None:
    with connection:
        connection.execute(
            """
            INSERT OR REPLACE INTO navaid
                (ident, region, frequency_mhz, name, has_glide_slope, has_dme,
                 localizer_course, glide_slope, lat, lon)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                navaid["ident"], navaid["region"], navaid["frequency_mhz"],
                navaid["name"], int(navaid["has_glide_slope"]),
                int(navaid["has_dme"]), navaid["localizer_course"],
                navaid["glide_slope"], navaid["lat"], navaid["lon"],
            ),
        )


def store_waypoint(connection: sqlite3.Connection, waypoint: dict[str, Any]) -> None:
    with connection:
        connection.execute(
            "INSERT OR REPLACE INTO waypoint (ident, region, lat, lon) "
            "VALUES (?, ?, ?, ?)",
            (waypoint["ident"], waypoint["region"], waypoint["lat"], waypoint["lon"]),
        )
        connection.execute(
            "DELETE FROM airway_segment WHERE from_ident = ?", (waypoint["ident"],)
        )
        connection.executemany(
            "INSERT INTO airway_segment (airway, from_ident, to_ident, to_region) "
            "VALUES (?, ?, ?, ?)",
            [
                (route["airway"], waypoint["ident"], route["next"], route["next_region"])
                for route in waypoint.get("routes", [])
                if route["airway"]
            ],
        )


def store_miss(connection: sqlite3.Connection, ident: str, kind: str) -> None:
    with connection:
        connection.execute(
            "INSERT OR REPLACE INTO lookup_miss (ident, kind) VALUES (?, ?)",
            (ident.upper(), kind),
        )


def _split_trunk(
    procedure: dict[str, Any], kind: str
) -> tuple[list[dict[str, Any]], list[tuple[str, list[dict[str, Any]]]]]:
    """Sépare le tronc commun d'une procédure de ses branches par piste.

    MSFS ne publie aucun segment au niveau de la procédure : tout est réparti
    dans les transitions de piste. Une SID n'en a qu'une, elle constitue donc
    la procédure entière.

    Au-delà d'une transition, les deux sens de vol sont symétriques et non
    identiques. Une STAR partage un **début** et diverge en finale, piste par
    piste : sa partie commune est un préfixe. Une SID diverge dès le décollage,
    piste par piste, puis converge sur une fin commune : sa partie commune est
    un **suffixe**. Chercher un préfixe dans une SID ne trouve rien dès que les
    deux seuils partent différemment, et laisserait le tracé entier dans les
    branches — c'est-à-dire aucun tracé du tout.
    """
    transitions = procedure["runway_transitions"]
    common = procedure.get("legs", [])

    if not transitions:
        return common, []
    if len(transitions) == 1:
        return common + transitions[0]["legs"], [(transitions[0]["ident"], [])]

    sequences = [transition["legs"] for transition in transitions]
    if kind == "STAR":
        shared = _common_prefix(sequences)
        branches = [
            (transition["ident"], transition["legs"][len(shared):])
            for transition in transitions
        ]
    else:
        shared = _common_suffix(sequences)
        branches = [
            (
                transition["ident"],
                transition["legs"][: len(transition["legs"]) - len(shared)],
            )
            for transition in transitions
        ]
    return common + shared, branches


def _common_prefix(
    sequences: list[list[dict[str, Any]]]
) -> list[dict[str, Any]]:
    """Plus long début partagé par toutes les séquences, comparé par repère."""
    if not sequences:
        return []
    shortest = min(len(sequence) for sequence in sequences)
    length = 0
    while length < shortest:
        fixes = {sequence[length].get("fix") for sequence in sequences}
        if len(fixes) != 1:
            break
        length += 1
    return sequences[0][:length]


def _common_suffix(
    sequences: list[list[dict[str, Any]]]
) -> list[dict[str, Any]]:
    """Plus longue fin partagée par toutes les séquences, comparée par repère."""
    if not sequences:
        return []
    shortest = min(len(sequence) for sequence in sequences)
    length = 0
    while length < shortest:
        fixes = {sequence[-1 - length].get("fix") for sequence in sequences}
        if len(fixes) != 1:
            break
        length += 1
    if not length:
        return []
    return sequences[0][len(sequences[0]) - length:]


def _needs_rnp(legs: Iterable[dict[str, Any]]) -> bool:
    return any((leg.get("rnp") or 0) > 0 for leg in legs)


def _taxi_path_name(names: list[str], index: Any) -> str | None:
    """Nom du segment, ou None s'il n'en porte pas.

    L'indice 0 est l'entrée vide de la table : une liaison anonyme entre deux
    voies le porte, et lui inventer un nom tromperait le guidage.
    """
    if not isinstance(index, int) or not 0 <= index < len(names):
        return None
    return names[index] or None


def _parking_label(parking: dict[str, Any]) -> str:
    name = PARKING_NAMES.get(parking["name_index"], "")
    number = parking.get("number")
    parts = [part for part in (name, str(number) if number else "") if part]
    return " ".join(parts) or "poste"


def _offset(
    latitude: float, longitude: float, bearing_deg: float, distance_m: float
) -> tuple[float, float]:
    """Point situé à `distance_m` dans la direction `bearing_deg`."""
    bearing = math.radians(bearing_deg)
    delta_north = distance_m * math.cos(bearing)
    delta_east = distance_m * math.sin(bearing)
    new_latitude = latitude + math.degrees(delta_north / EARTH_RADIUS_M)
    new_longitude = longitude + math.degrees(
        delta_east / (EARTH_RADIUS_M * math.cos(math.radians(latitude)))
    )
    return (new_latitude, new_longitude)
