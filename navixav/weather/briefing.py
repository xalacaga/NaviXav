"""Assemblage du briefing météo : départ, croisière, arrivée et dégagement.

Le briefing réutilise les METAR déjà lus par le moteur pour le choix de piste :
aucun terrain n'est interrogé deux fois. La croisière ne déclenche aucun appel
réseau, elle provient des vents et températures déjà calculés par SimBrief pour
l'OFP.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime
from typing import Any

from navixav.models import AirportWeather, EnrouteWeather, WeatherBriefing
from navixav.simbrief.parser import OfpSummary
from navixav.weather.decode import decode_metar
from navixav.weather.metar import fetch_metar
from navixav.weather.taf import fetch_taf, summarise_taf

# Valeurs de metar_source qui autorisent une interrogation d'aviationweather.gov.
LIVE_SOURCES = frozenset({"awc", "live"})


def is_live_source(metar_source: str) -> bool:
    """« live » vient de l'interface, « awc » du fichier .env : même réglage."""
    return metar_source.strip().lower() in LIVE_SOURCES


# Un écart température/point de rosée sous ce seuil annonce brume ou brouillard.
FOG_RISK_SPREAD_C = 3
# En dessous, le givrage carburateur et la contamination piste deviennent un sujet.
FREEZING_TEMPERATURE_C = 3

MetarFetcher = Callable[[str], str | None]
TafFetcher = Callable[[str], str | None]


def build_briefing(
    ofp: OfpSummary,
    *,
    metar_source: str = "simbrief",
    departure_metar: str | None = None,
    arrival_metar: str | None = None,
    metar_fetcher: MetarFetcher = fetch_metar,
    taf_fetcher: TafFetcher = fetch_taf,
    force_live: bool = False,
    live_airports: frozenset[str] = frozenset(),
    now: datetime | None = None,
) -> WeatherBriefing:
    """Construit le briefing météo du vol.

    `departure_metar` et `arrival_metar` sont les METAR déjà retenus par le
    moteur : les passer évite de réinterroger le service météo.

    `live_airports` nomme les terrains dont le METAR fourni par le moteur vient
    du service en direct, pour que le briefing en annonce la vraie source.

    `now` fixe l'instant de référence servant à dater les observations ; laissé
    à None, il vaut l'heure courante. Les tests le renseignent pour que l'âge
    d'un METAR figé ne dépende pas du jour où la suite est exécutée.
    """
    briefing = WeatherBriefing()
    live = is_live_source(metar_source)

    briefing.departure = _airport(
        ofp.origin_icao,
        role="departure",
        metar=departure_metar or ofp.origin_metar,
        metar_is_live=ofp.origin_icao in live_airports,
        taf=ofp.origin_taf,
        live=live,
        force_live=force_live,
        metar_fetcher=metar_fetcher,
        taf_fetcher=taf_fetcher,
        now=now,
    )
    briefing.arrival = _airport(
        ofp.destination_icao,
        role="arrival",
        metar=arrival_metar or ofp.destination_metar,
        metar_is_live=ofp.destination_icao in live_airports,
        taf=ofp.destination_taf,
        live=live,
        force_live=force_live,
        metar_fetcher=metar_fetcher,
        taf_fetcher=taf_fetcher,
        now=now,
    )
    if ofp.alternate_icao:
        briefing.alternate = _airport(
            ofp.alternate_icao,
            role="alternate",
            metar=ofp.dispatch.alternate_metar,
            taf=ofp.dispatch.alternate_taf,
            live=live,
            force_live=force_live,
            metar_fetcher=metar_fetcher,
            taf_fetcher=taf_fetcher,
            now=now,
        )

    briefing.enroute = _enroute(ofp)
    briefing.warnings = _warnings(briefing)
    return briefing


def _airport(
    icao: str,
    *,
    role: str,
    metar: str | None,
    taf: str | None,
    live: bool,
    force_live: bool,
    metar_fetcher: MetarFetcher,
    taf_fetcher: TafFetcher,
    now: datetime | None = None,
    metar_is_live: bool = False,
) -> AirportWeather | None:
    if not icao:
        return None

    source = ("awc" if metar_is_live else "simbrief") if metar else ""
    # Le dégagement n'est pas passé par le moteur : il peut manquer de METAR.
    # On ne va le chercher que si la source météo réglée l'autorise.
    if live and (force_live or not metar):
        fetched = metar_fetcher(icao)
        if fetched:
            metar, source = fetched, "awc"

    report = decode_metar(icao, metar, role=role, source=source, now=now)

    # Le TAF n'est complété par le réseau que si l'utilisateur a demandé une
    # source live : en mode « simbrief », le briefing se limite à ce que porte
    # l'OFP et ne rallonge jamais le calcul du plan d'un appel sortant.
    if live and (force_live or not taf):
        fetched_taf = taf_fetcher(icao)
        if fetched_taf:
            taf = fetched_taf
    if taf:
        report.raw_taf = " ".join(taf.split())
        report.taf_periods = summarise_taf(report.raw_taf)

    report.notes = _notes(report)
    return report


def _notes(report: AirportWeather) -> list[dict[str, Any]]:
    """Points d'attention déduits du METAR, sans jamais inventer de minima.

    Une note est un code et ses valeurs, jamais une phrase : l'interface seule
    connaît la langue affichée. Une phrase assemblée ici arriverait en français
    dans une interface anglaise.
    """
    notes: list[dict[str, Any]] = []
    if report.raw_metar is None:
        notes.append({"code": "wx_note_no_metar", "params": {}})
        return notes

    if report.stale and report.age_minutes is not None:
        notes.append(
            {"code": "wx_note_stale", "params": {"minutes": report.age_minutes}}
        )
    if report.spread_c is not None and report.spread_c <= FOG_RISK_SPREAD_C:
        notes.append(
            {"code": "wx_note_fog_risk", "params": {"spread": report.spread_c}}
        )
    if report.temperature_c is not None and report.temperature_c <= FREEZING_TEMPERATURE_C:
        notes.append({"code": "wx_note_freezing", "params": {}})
    if report.wind.gust_kt is not None:
        notes.append(
            {"code": "wx_note_gusts", "params": {"gust": report.wind.gust_kt}}
        )
    if report.flight_category in {"IFR", "LIFR"}:
        notes.append({"code": "wx_note_low_ifr", "params": {}})
    return notes


def _enroute(ofp: OfpSummary) -> EnrouteWeather:
    dispatch = ofp.dispatch
    enroute = EnrouteWeather(
        cruise_altitude_ft=ofp.cruise_altitude_ft,
        wind_direction_deg=_int(dispatch.average_wind_direction),
        wind_speed_kt=_int(dispatch.average_wind_speed),
        wind_component_kt=_int(dispatch.average_wind_component),
        temperature_dev_c=_int(dispatch.average_temperature_dev),
        tropopause_ft=dispatch.tropopause_ft,
    )
    enroute.outside_air_temperature_c = _oat(
        enroute.cruise_altitude_ft, enroute.temperature_dev_c
    )

    if enroute.wind_component_kt is not None:
        if enroute.wind_component_kt < 0:
            enroute.notes.append(
                {
                    "code": "wx_note_headwind",
                    "params": {"value": abs(enroute.wind_component_kt)},
                }
            )
        elif enroute.wind_component_kt > 0:
            enroute.notes.append(
                {
                    "code": "wx_note_tailwind",
                    "params": {"value": enroute.wind_component_kt},
                }
            )
    if enroute.temperature_dev_c is not None and enroute.temperature_dev_c >= 10:
        enroute.notes.append(
            {"code": "wx_note_isa_high", "params": {"value": enroute.temperature_dev_c}}
        )
    if (
        enroute.tropopause_ft is not None
        and enroute.cruise_altitude_ft is not None
        and enroute.cruise_altitude_ft >= enroute.tropopause_ft
    ):
        enroute.notes.append({"code": "wx_note_tropopause", "params": {}})
    return enroute


def _oat(cruise_altitude_ft: int | None, temperature_dev_c: int | None) -> int | None:
    """Température extérieure estimée : atmosphère standard plus l'écart ISA."""
    if cruise_altitude_ft is None or temperature_dev_c is None:
        return None
    # Standard : 15 °C au niveau de la mer, −1,98 °C par 1 000 ft, plancher à
    # −56,5 °C au-dessus de la tropopause standard (36 090 ft).
    standard = 15.0 - 1.98 * (min(cruise_altitude_ft, 36090) / 1000)
    return round(standard + temperature_dev_c)


def _warnings(briefing: WeatherBriefing) -> list[str]:
    warnings: list[str] = []
    for report in (briefing.departure, briefing.arrival, briefing.alternate):
        if report is None:
            continue
        if report.raw_metar is None:
            warnings.append(f"Météo indisponible pour {report.icao}.")
        elif report.flight_category == "LIFR":
            warnings.append(f"{report.icao} en conditions LIFR.")
    return warnings


def _int(value: str | int | None) -> int | None:
    """Les champs de profil SimBrief arrivent en texte, parfois signés ou vides."""
    if value is None:
        return None
    if isinstance(value, int):
        return value
    token = value.strip().replace("+", "")
    if not token:
        return None
    try:
        return int(float(token))
    except ValueError:
        return None
