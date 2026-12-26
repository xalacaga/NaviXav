"""Fenêtre native et cycle de vie du service local."""

import asyncio
import base64
import re
import sys
import time
import logging
import shutil
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from navixav.web.remote_access import remote_allowed

from navixav import desktop
from navixav.config import Settings
from navixav.logging_setup import (
    LOG_BACKUP_COUNT,
    LOG_MAX_BYTES,
    configure_logging,
)
from navixav.models import AirportWeather, WeatherBriefing
from navixav.web.app import PlanRequest, SettingsRequest, create_app


class _Event:
    def __init__(self):
        self.handlers = []

    def __iadd__(self, handler):
        self.handlers.append(handler)
        return self


def test_fastapi_lifespan_closes_live_resources_once(monkeypatch):
    import navixav.web.app as web_app

    closed = []

    class _Tracker:
        def close(self):
            closed.append("tracker")

    monkeypatch.setattr(web_app, "LiveTracker", _Tracker)
    app = web_app.create_app(Settings(metar_source="simbrief"))

    async def run_lifespan():
        async with app.router.lifespan_context(app):
            pass

    asyncio.run(run_lifespan())
    app.state.close_resources()

    assert closed == ["tracker"]


def test_interface_sends_the_referrer_osm_requires_without_exposing_api_urls():
    app = create_app(Settings(metar_source="simbrief"))

    with TestClient(app, client=("127.0.0.1", 50000)) as client:
        interface = client.get("/")
        api = client.get("/api/status")

    assert interface.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert api.headers["Referrer-Policy"] == "no-referrer"


class _Window:
    def __init__(self):
        self.events = SimpleNamespace(closed=_Event())
        self.destroyed = False

    def destroy(self):
        self.destroyed = True


class _Server:
    def __init__(self):
        self.should_exit = False
        self.force_exit = False
        self.config = SimpleNamespace(
            app=SimpleNamespace(state=SimpleNamespace())
        )

    def run(self):
        while not self.should_exit and not self.force_exit:
            time.sleep(0.001)


def test_desktop_window_is_resizable_and_stops_with_the_interface(monkeypatch):
    server = _Server()
    window = _Window()
    captured = {}

    def create_window(_title, _url, **options):
        captured.update(options)
        return window

    def start(**options):
        captured["start"] = options
        server.config.app.state.request_shutdown()

    fake_webview = SimpleNamespace(create_window=create_window, start=start)
    monkeypatch.setitem(sys.modules, "webview", fake_webview)
    monkeypatch.setattr(desktop, "_wait_until_ready", lambda _url: None)
    monkeypatch.setattr(desktop, "_webview2_version", lambda: "150.0")
    monkeypatch.setattr(desktop.sys, "platform", "win32")

    desktop._run_desktop_window("http://127.0.0.1:8765", server)

    assert captured["min_size"] == (720, 560)
    assert captured["start"]["gui"] == "edgechromium"
    assert captured["start"]["icon"].endswith("assets\\navixav.ico")
    assert window.destroyed is True
    assert server.should_exit is True


def test_responsive_styles_cover_compact_windows():
    css = (Path(desktop.__file__).parent / "web" / "static" / "app.css").read_text(
        encoding="utf-8"
    )
    assert "@media (max-width: 760px)" in css
    assert "@media (max-width: 520px)" in css
    assert "100dvh" in css


def test_map_turbulence_key_reserves_space_for_its_report_triangle():
    css = (Path(desktop.__file__).parent / "web" / "static" / "app.css").read_text(
        encoding="utf-8"
    )

    assert ".map-legend > span { white-space: nowrap; }" in css
    turbulence_key = css[css.index(".key.turbulence {") :]
    turbulence_key = turbulence_key[: turbulence_key.index("}")]
    assert "margin-right: 10px" in turbulence_key
    assert "flex: 0 0 22px" in turbulence_key


def test_every_primary_map_display_uses_a_distinct_colour_in_both_themes():
    css = (Path(desktop.__file__).parent / "web" / "static" / "app.css").read_text(
        encoding="utf-8"
    )
    variables = (
        "rwy", "rwy-active", "route-sid", "route-enroute", "route-star",
        "route-approach", "route-fms", "route-fms-alternate", "map-weather-station",
    )

    dark = css[: css.index(':root[data-theme="light"]')]
    light = css[css.index(':root[data-theme="light"]') : css.index("\n* {")]
    for theme in (dark, light):
        colours = [re.search(rf"--{name}:\s*(#[0-9a-fA-F]{{6}})", theme).group(1).lower() for name in variables]
        assert len(colours) == len(set(colours)), colours

    assert "border: 2px solid var(--map-weather-station)" in css
    assert "var(--map-turbulence-light)" in css
    assert "var(--map-turbulence-severe)" in css


def test_interface_offers_persistent_european_languages():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id="settings-language"' in html
    for language in ("fr", "en", "de", "es", "it", "pt", "nl", "pl"):
        assert f'value="{language}"' in html
        assert f"{language}:" in translations
    assert '"navixav-language"' in translations
    assert "localStorage.setItem" in translations
    assert "navixav:languagechange" in translations


def test_interface_offers_a_persistent_global_theme():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "theme.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id="settings-theme"' in html
    assert 'src="/static/theme.js?v=__NAVIXAV_VERSION__"' in html
    assert html.index("/static/theme.js") < html.index("/static/app.css")
    for theme in ("auto", "light", "dark"):
        assert f'<option value="{theme}">' in html
    assert ':root[data-theme="light"]' in css
    assert "color-scheme: light" in css
    assert '"navixav-theme"' in javascript
    assert "localStorage.setItem(STORAGE_KEY, selected)" in javascript
    assert "navixav:themechange" in javascript
    for key in ("theme_auto", "theme_light", "theme_dark"):
        assert key in translations


def test_interface_can_return_to_the_classic_layout_without_restart():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id="settings-interface"' in html
    assert '<option value="guided">' in html
    assert '<option value="classic">' in html
    assert 'id="flight-context"' in html
    assert 'id="context-time-value"' in html
    assert 'body[data-interface="classic"] .flight-context' in css
    assert 'const INTERFACE_MODE_KEY = "navixav-interface-mode"' in javascript
    assert "localStorage.setItem(INTERFACE_MODE_KEY, interfaceMode)" in javascript
    assert 'applyInterfaceMode($("settings-interface").value)' in javascript
    assert "function remainingFlightSeconds(" in javascript
    assert 'remainingFlightSeconds(aircraft, resolvedProjection)' in javascript
    assert '"#context-time-label": "context_time_remaining"' in translations
    for key in ("interface_guided", "interface_classic", "context_next_action", "context_time_remaining"):
        assert translations.count(f"{key}:") >= 8


def test_demo_mode_is_no_longer_exposed_or_accepted():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    app = create_app(Settings())

    try:
        assert 'id="demo-toggle"' not in html
        assert 'id="welcome-demo"' not in html
        assert "/api/demo/" not in javascript
        assert "demo" not in PlanRequest.model_fields
        assert not any(route.path.startswith("/api/demo/") for route in app.routes)
    finally:
        app.state.close_resources()


def test_guided_interface_prepares_phase_aware_context_and_charts():
    static = Path(desktop.__file__).parent / "web" / "static"
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    for function in (
        "function contextPrimaryTab(",
        "function updateGuidedContext(",
        "function chartPinboard(",
        "function updateChartPinboardPhase(",
    ):
        assert function in javascript
    for removed_shortcut in ("KeyM", "KeyG", "KeyC", "KeyW", "KeyP", "KeyF"):
        assert removed_shortcut not in javascript
    assert '.chart-pin.active {' in css
    assert 'body[data-interface="guided"] #panel-ground .map-stage' in css
    context = css[css.index(".flight-context {") : css.index(".flight-context > *")]
    assert "position: sticky;" in context
    assert "top: calc(var(--topbar-height) + 8px);" in context
    compact = css[css.index("@media (max-width: 760px)") :]
    assert "position: static;" in compact
    assert "function syncRouteStripVisibility(" in javascript
    assert 'interfaceMode === "classic" || tabName === "terminal"' in javascript
    assert "syncRouteStripVisibility(name);" in javascript
    assert 'body[data-interface="guided"] .flight-config' in css
    assert 'body[data-interface="guided"] .flight-config .flight-live-stat[data-config-size="wide"]' in css
    assert 'body[data-interface="guided"] .flight-live-grid {' not in css
    assert 'body[data-interface="guided"] .flight-live-stat {' not in css
    assert 'headingMark.setAttribute("aria-hidden", "true")' in javascript
    assert 'summary.textContent = `${activeCount} / ${knownCount || LIGHT_LABELS.length}`' in javascript
    assert '.light-chip[data-state="on"]::before' in css


def test_settings_collapse_every_configuration_family():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")

    assert '<details class="aircraft-settings" name="settings-group">' in html
    assert '<details class="aircraft-settings" open' not in html
    assert '<summary class="aircraft-settings-summary">' in html
    assert html.count('name="settings-group"') >= 7
    assert html.index('id="settings-section-general"') < html.index('class="aircraft-settings"')
    assert html.index('class="aircraft-settings"') < html.index('id="support-title"')


def test_audio_settings_are_grouped_and_the_flight_panel_has_a_synced_atc_switch():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    tower = (static / "tower.js").read_text(encoding="utf-8")

    # L'audio du cockpit est une section de paramètres à part, plus une carte
    # rangée dans « Vol & météo ».
    assert 'class="settings-section settings-section-audio"' in html
    assert 'class="settings-audio"' in html
    flight = html.index('id="settings-section-flight"')
    audio = html.index('id="settings-audio-title"')
    assert html.index("</details>", flight) < audio
    assert html.count('class="settings-audio-card ') == 3
    assert 'class="settings-audio-more"' in html
    assert ".settings-audio-grid" in css
    assert 'input.id = "flight-atc-toggle"' in javascript
    assert "pills.append(buildFlightAtcToggle());" in javascript
    assert 'TOWER.onChange(syncTowerSettings);' in javascript
    assert "onChange(listener) { listeners.add(listener); }" in tower


def test_turnaround_seats_follow_the_live_gsx_passenger_counter():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "turnaround.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")

    assert "const followingGsxProgress = running(derived.boarding) || running(derived.deboarding);" in javascript
    assert 'cabin.source === "aircraft" && !followingGsxProgress' in javascript
    progress = javascript[javascript.index("if (followingGsxProgress) {") :]
    assert "order.slice(0, scaled)" in progress
    # Le débarquement vide la cabine depuis les portes, à rebours de l'embarquement.
    assert "order.slice(order.length - scaled)" not in javascript
    assert '.ta-seat[data-state="reserved"] { fill: #94a3b8; }' in css
    assert '.ta-seat[data-state="occupied"] {' in css


def test_turnaround_layout_follows_the_loaded_aircraft_before_the_simbrief_type():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "turnaround.js").read_text(encoding="utf-8")
    layout = javascript[javascript.index("function layoutFor(") :]
    layout = layout[: layout.index("/* ---")]

    # Un OFP A320 ne doit pas imposer son gabarit au Boeing chargé dans MSFS.
    assert "const family = loaded || planned;" in layout
    assert "const art = family === planned ? code : null;" in layout
    assert "buildRamp(layout, layout.generic ? context.ofp?.type : layout.code)" in javascript


def test_mcdu_card_follows_the_loaded_aircraft_before_the_simbrief_type():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    # Un OFP A320 ne doit pas présenter un MCDU Fenix quand un Boeing est chargé.
    assert "function loadedAircraftMaker(title)" in javascript
    assert 'if (loaded ? loaded === "airbus" : plannedAirbus) {' in javascript
    assert 'if (loaded ? loaded === "boeing" : plannedBoeing) {' in javascript
    assert 'el("h2", null, loadedTitle || plannedTitle || t("mcdu_unknown_aircraft"))' in javascript
    change = javascript[javascript.index("function applyAircraftState(") :]
    change = change[: change.index("updateHud(aircraft);")]
    assert "renderMcdu(currentPlan);" in change


def test_turnaround_deboarding_shows_the_ramp_equipment_at_the_arrival_stand():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "turnaround.js").read_text(encoding="utf-8")

    # Arrêté au poste, l'avion n'est plus en « roulage à l'arrivée » : le
    # débarquement GSX suffit à dire que c'est l'escale d'arrivée, et le
    # repoussage du départ précédent ne masque plus passerelle et tapis.
    assert (
        'const arrival = context.arrival || running(derived.deboarding) || derived.deboarding === "completed";'
        in javascript
    )
    assert "const departed = !arrival && (pushing || pushbackDone || awayFromStand(aircraft));" in javascript
    reset = javascript[javascript.index("if (running(derived.deboarding) && !running(previousDerived.deboarding)) {") :]
    assert reset.index("pushbackDone = false;") < reset.index("for (const [service, state]")


def test_procedure_header_status_and_phase_flow_are_compact():
    css = (
        Path(desktop.__file__).parent / "web" / "static" / "app.css"
    ).read_text(encoding="utf-8")

    badge = css[css.index(".procedure-badge {") : css.index(".procedure-badge::before")]
    phase = css[css.index(".procedure-phase {") : css.index(".procedure-phase:hover")]
    assert "0.48rem/1.1 var(--font)" in badge
    assert "padding: 2px 5px" in badge
    assert "min-height: 44px" in phase
    assert "flex: 1 0 82px" in phase
    assert "var(--sans)" not in css


def test_flight_tracking_and_local_logbook_follow_the_selected_language():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    panel = javascript[javascript.index("function renderFlightPanel(plan)"):]
    panel = panel[: panel.index("\n}\n")]
    summaries = javascript[javascript.index("function renderFlightSummaries()") :]
    summaries = summaries[: summaries.index("\n}\n")]
    for french in (
        "Suivi du vol en temps réel", "Journal local", "Résumé des vols effectués",
        "Purger l’historique des vols", "Prochain point", "Écart latéral",
    ):
        assert french not in panel
    assert "Aucun vol terminé pour le moment" not in summaries
    for key in (
        "flight_tracking_title", "local_journal", "flight_summaries",
        "purge_history", "flight_next_fix", "flight_lateral_deviation",
        "simbrief_create", "simbrief_create_title",
    ):
        assert f'{key}:' in translations


def test_the_flight_panel_names_the_station_the_radio_is_tuned_to():
    """NaviXav constate le réglage de la radio, il ne le dicte pas.

    La recherche part de la fréquence composée, jamais de la phase de vol :
    aucune piste, aucune procédure n'entre dans ce rapprochement, et une
    fréquence étrangère au plan ne reçoit pas de nom d'emprunt.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    matcher = javascript.split("function tunedStation(plan, mhz)")[1]
    matcher = matcher.split("function tunedRadioLabel")[0]
    # Les deux terrains du plan, postes principaux et secondaires : à CYYZ le
    # sol de la piste en service n'est pas le premier que MSFS cite.
    assert "plan?.departure, plan?.arrival" in matcher
    assert "frequency.alternates" in matcher
    assert "return null" in matcher

    # « COM1 » est une notation de cockpit : elle ne se traduit pas.
    label = javascript.split("function tunedRadioLabel(plan, aircraft)")[1]
    label = label.split("function renderTerminal")[0]
    assert "com1_frequency_mhz" in label
    assert "COM1" in label

    assert 'radio.id = "flight-radio"' in javascript
    assert 'liveValue("flight-radio", tunedRadioLabel(currentPlan, aircraft))' in javascript
    assert ".flight-radio-pill" in css

    for language in ("fr", "en", "de", "es", "it", "pt", "nl", "pl"):
        block = translations[translations.index(f"    {language}: {{") :]
        assert "flight_radio_title:" in block[:500]


def test_the_expected_frequency_stays_silent_when_the_role_is_ambiguous():
    """Quatre tours à Roissy, et rien pour dire laquelle tient la piste.

    Une pastille qui trancherait au hasard donnerait une consigne fausse, et
    une consigne fausse est pire que pas de consigne. Elle ne parle donc que
    lorsque le rôle ne compte qu'une seule fréquence.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")

    expected = javascript.split("function expectedFrequency(plan, phaseKey, aircraft)")[1]
    expected = expected.split("function renderTerminal")[0]
    assert "row?.stations?.length !== 1" in expected
    assert "return null" in expected

    # La croisière et le trajet en route n'ont pas de fréquence honnête : la
    # table ne les mentionne pas, plutôt que de renvoyer un centre de contrôle.
    table = javascript.split("const PHASE_FREQUENCIES = {")[1].split("};")[0]
    assert "phase_cruise" not in table
    assert "phase_enroute" not in table
    for phase in ("phase_taxi_out", "phase_takeoff", "phase_approach", "phase_taxi_in"):
        assert phase in table

    # Accord constaté, jamais reproche : un seul état marqué, pas d'alerte.
    update = javascript.split("function updateExpectedFrequency(aircraft, phaseKey)")[1]
    update = update.split("function describeGear")[0]
    assert "show(pill, Boolean(expected))" in update
    assert "danger" not in update and "warning" not in update
    assert '.flight-radio-expected[data-tuned="yes"]' in css


def test_the_online_positions_decorate_the_published_frequencies():
    """Le réseau n'écrase pas la rangée du simulateur, il l'annote.

    Une fréquence marquée dit « ce poste est tenu » ; c'est un état ajouté,
    pas une source de remplacement. Et sans réponse du réseau, rien n'est
    marqué : un marquage figé laisserait un contrôleur déconnecté en ligne.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    mark = javascript.split("function markVatsimPositions(scope)")[1]
    mark = mark.split("async function refreshVatsim")[0]
    assert 'classList.toggle("freq-online"' in mark
    assert 'tf("vatsim_online"' in mark

    refresh = javascript.split("async function refreshVatsim()")[1]
    refresh = refresh.split("function startVatsimLoop")[0]
    assert "data?.available ? (data.positions || {}) : {}" in refresh

    # Le réglage commande la boucle : fermé, aucun appel ne part du navigateur.
    loop = javascript.split("function startVatsimLoop()")[1]
    loop = loop.split("function renderTerminal")[0]
    assert "latestStatus?.vatsim_enabled" in loop

    assert 'id="settings-vatsim"' in html
    assert ".freq-online-dot" in css
    assert '"#settings-vatsim-label": "settings_vatsim"' in translations
    for language in ("fr", "en", "de", "es", "it", "pt", "nl", "pl"):
        block = translations[translations.index(f"    {language}: {{") :]
        assert "settings_vatsim:" in block[:600]
        assert "vatsim_online:" in block[:600]


def test_the_traffic_is_an_option_and_reads_two_sources():
    """Un interrupteur, deux relevés, et jamais la mauvaise source.

    La carte lit le réseau, qui sait où sont les appareils à trois kilomètres
    près : en route, cela suffit. Le plan de roulage lit le simulateur, seul
    exact au mètre. Intervertir les deux poserait un avion hors de sa voie.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    ground = (static / "ground.js").read_text(encoding="utf-8")
    chart = (static / "map.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    # L'affichage du trafic ne se commande que depuis les barres, et ce seul
    # interrupteur commande aussi l'injection : aucune case des paramètres ne
    # doit pouvoir le contredire, ni laisser croire qu'un second consentement
    # reste à donner.
    assert 'id="settings-traffic"' not in html
    assert "settings_traffic_enabled" not in translations
    assert 'id="settings-traffic-injection"' not in html
    assert "settings_traffic_injection" not in translations
    assert "traffic_injection_enabled" not in javascript

    # Chaque vue à sa source, et pas l'autre.
    network = javascript.split("async function refreshTraffic()")[1]
    network = network.split("async function refreshGroundTraffic")[0]
    assert "/api/traffic" in network
    assert "MAP.setTraffic" in network

    simulator = javascript.split("async function refreshGroundTraffic()")[1]
    simulator = simulator.split("function startTrafficLoop")[0]
    assert "/api/live/traffic" in simulator
    assert "GROUND.setTraffic" in simulator

    # Le réglage commande la boucle : fermé, aucun appel ne part du navigateur.
    loop = javascript.split("function startTrafficLoop()")[1]
    loop = loop.split("function renderTerminal")[0]
    assert "latestStatus?.traffic_enabled" in loop
    assert "MAP.clearTraffic()" in loop
    assert "GROUND.clearTraffic()" in loop

    assert "--traffic:" in css
    assert "--ground-traffic:" in css
    assert "function drawTraffic()" in chart
    assert "function drawTraffic()" in ground
    # Au sol, ce qui survole haut n'encombre pas la voie qu'on roule.
    assert "TRAFFIC_CEILING_FT" in ground


def test_the_traffic_button_commands_the_setting_itself():
    """Le bouton des barres n'est pas un masque d'affichage.

    Un affichage qu'on croirait éteint alors que les relevés continuent de
    partir mentirait sur ce que fait l'application : le bouton commande donc
    le réglage lui-même, et il est le seul à le faire.

    Chaque barre nomme en outre sa source. Les deux relevés ne montrent pas la
    même population — le réseau d'un côté, le contenu du simulateur de
    l'autre — et un libellé commun aurait laissé croire à un seul trafic.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id="map-traffic"' in html
    assert 'id="ground-traffic"' in html
    assert 'id="map-traffic-source"' in html
    assert 'id="ground-traffic-source"' in html
    assert '"#map-traffic": "map_traffic"' in translations
    assert '"#ground-traffic": "ground_traffic"' in translations
    assert '"#map-traffic": "map_traffic_title"' in translations
    assert '"#ground-traffic": "ground_traffic_title"' in translations
    for language in ("fr", "en", "de", "es", "it", "pt", "nl", "pl"):
        block = translations[translations.index(f"    {language}: {{") :]
        for key in (
            "map_traffic:", "map_traffic_title:",
            "ground_traffic:", "ground_traffic_title:",
        ):
            assert key in block[:12000], f"{key} manque en {language}"
        # VATSIM est un nom de réseau : aucune langue ne le traduit.
        assert "VATSIM" in block[block.index("map_traffic:"):][:60]

    toggle = javascript.split("function toggleTraffic()")[1]
    toggle = toggle.split("function syncTrafficButtons")[0]
    assert "latestStatus.traffic_enabled = !previous" in toggle
    assert "saved ? saved.traffic_enabled : previous" in toggle
    assert 'persistSetting({ traffic_enabled: !previous })' in toggle
    assert "startTrafficLoop()" in toggle
    # Les réglages du poste ne se commandent pas depuis un téléphone.
    assert "remote_client" in toggle

    switcher = javascript.split("async function switchTrafficSource(event)")[1]
    switcher = switcher.split("function syncTrafficButtons")[0]
    assert 'persistSetting({ traffic_source: requested })' in switcher
    assert '$("map-traffic-source")' in switcher
    assert '$("ground-traffic-source")' in switcher
    assert "startTrafficLoop()" in switcher
    assert ".traffic-source-select" in (static / "app.css").read_text(encoding="utf-8")
    assert translations.count("traffic_source_switch_label:") >= 8

    # Les boutons suivent l'état : la boucle les resynchronise.
    loop = javascript.split("function startTrafficLoop()")[1]
    loop = loop.split("function toggleTraffic")[0]
    assert "syncTrafficButtons()" in loop
    # La cadence dépend de la source réseau : aucun faux décompte fixe de 15 s
    # ne doit rester dans la barre ou dans un minuteur JavaScript.
    assert "renderTrafficCountdown" not in javascript
    assert "trafficNextAt" not in javascript
    assert 'id="map-traffic-next"' not in html
    assert ".traffic-countdown" not in (static / "app.css").read_text(encoding="utf-8")
    assert '"#map-traffic-next"' not in translations


def test_the_traffic_card_reads_like_a_network_radar():
    """Indicatif sous la silhouette, et la fiche au clic.

    Le relevé porte déjà l'essentiel — indicatif, type, route, vitesse,
    altitude. La fiche l'affiche sans attendre, puis se complète du nom du
    pilote, de la fréquence et des noms de terrain : attendre le service pour
    tout montrer ferait hésiter la carte à chaque clic.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    chart = (static / "map.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id="map-traffic-card"' in html
    assert ".traffic-card {" in css

    # L'indicatif se pose sous l'appareil, comme sur un radar réseau.
    label = chart.split("function drawTrafficLabel(")[1]
    label = label.split("function trafficAt")[0]
    assert 'context.textAlign = "center"' in label
    assert "y + 9" in label

    # Le clic ouvre la fiche ; le vide la referme.
    assert "onTrafficSelect(callback)" in chart
    assert "function trafficAt(px, py)" in chart

    card = javascript.split("async function showTrafficCard(entry, x, y)")[1]
    card = card.split("function hideTrafficCard")[0]
    assert "renderTrafficCard(entry)" in card
    assert "/api/traffic/aircraft/" in card
    # Un autre appareil ouvert pendant la réponse ne doit pas écraser la fiche.
    assert "trafficCardCallsign !== entry.callsign" in card

    for language in ("fr", "en", "de", "es", "it", "pt", "nl", "pl"):
        block = translations[translations.index(f"    {language}: {{") :]
        assert "traffic_altitude:" in block[:12000], language


def test_the_radio_match_stays_below_the_channel_spacing():
    """Deux millièmes de MHz : assez large pour le bruit, assez fin pour 8,33.

    Les canaux 8,33 kHz sont espacés de cinq kilohertz à l'affichage. Une
    tolérance qui les atteindrait ferait nommer 121.905 d'après 121.910.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    declaration = javascript.split("const RADIO_MATCH_MHZ = ")[1].split(";")[0]
    assert 0 < float(declaration) < 0.0025


def test_the_terminal_cards_carry_the_airport_frequencies():
    """Les sigles radio ne se traduisent pas, le libellé de la rangée si.

    ATIS, DEL, GND, TWR et APP sont des abréviations aéronautiques : elles
    viennent du plan tel quel, comme la notation METAR au-dessus. Seul le mot
    qui introduit la rangée suit la langue d'interface.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    row = javascript.split("function frequencyRow(frequencies, icao)")[1]
    row = row.split("function frequencyTitle")[0]
    assert 't("frequencies")' in row
    assert "Fréquences" not in row
    # Trois décimales : 121.855 et 121.85 ne sont pas la même fréquence.
    assert "stations[0].mhz.toFixed(3)" in row
    # Un rôle qui compte plusieurs fréquences le dit : sans ce « +n », le
    # pilote croirait qu'il n'y en a qu'une là où le contrôle lui en assignera
    # une parmi quatre.
    assert "stations.length - 1" in row

    terminal = javascript.split("function renderTerminal(plan)")[1]
    terminal = terminal.split("function constraintTable")[0]
    assert "frequencyRow(plan.departure.frequencies, plan.departure.icao)" in terminal
    assert "frequencyRow(plan.arrival.frequencies, plan.arrival.icao)" in terminal

    # La fenêtre native descend à 720 px : la rangée passe à la ligne.
    assert ".freq-row {" in css
    assert "flex-wrap: wrap" in css[css.index(".freq-row {") :][:200]

    for language in ("fr", "en", "de", "es", "it", "pt", "nl", "pl"):
        block = translations[translations.index(f"    {language}: {{") :]
        assert "frequencies:" in block[:400]
        assert "frequency_alternates:" in block[:400]


def test_the_flight_timeline_records_keys_and_replays_in_the_selected_language():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    watchers = javascript[javascript.index("const FLIGHT_EVENT_WATCHERS = ["):]
    watchers = watchers[: watchers.index("\nfunction resetFlightEvents")]

    # Un événement conserve sa clé et ses valeurs brutes : un vol enregistré en
    # français doit se relire en anglais sans réécrire l'historique.
    assert re.search(r"(?<![A-Za-z_$])t\(", watchers) is None
    for key in (
        "events_title", "events_replay", "evt_phase", "evt_takeoff_runway",
        "evt_gear_up", "evt_flaps_set", "evt_light_on", "evt_light_landing",
        "evt_spoilers_armed", "evt_ap_off",
    ):
        assert f"{key}:" in translations

    # La chronologie suit l'anti-rebond des alarmes et date l'événement de sa
    # première observation, pas de sa confirmation.
    assert "now - state.since < FLIGHT_EVENT_CONFIRM_MS" in javascript
    assert "appendFlightEvent(watcher, previous, value, aircraft, observedAt)" in javascript

    # Elle est rattachée au vol terminé et rejouable depuis le journal local.
    assert "completed.events = storedFlightEvents()" in javascript
    assert "panel.append(buildFlightEventsSection())" in javascript
    assert 'toggle = el("button", "icon-btn", t("events_replay"))' in javascript


def test_flight_rules_do_not_depend_on_french_phase_names():
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    rules = javascript[javascript.index("const ALERT_RULES ="):]
    rules = rules[: rules.index("function resetAlertStates")]
    for phase in ("Approche", "Atterrissage", "Montée", "Décollage", "Descente", "Croisière"):
        assert f'c.phase === "{phase}"' not in rules


def test_windows_distribution_uses_the_navixav_aircraft_icon():
    project = Path(desktop.__file__).parent.parent
    icon = project / "assets" / "navixav.ico"
    spec = (project / "NaviXav.spec").read_text(encoding="utf-8")
    html = (
        Path(desktop.__file__).parent / "web" / "static" / "index.html"
    ).read_text(encoding="utf-8")

    header = icon.read_bytes()[:6]
    assert header[:4] == b"\x00\x00\x01\x00"
    assert int.from_bytes(header[4:6], "little") == 7
    assert 'icon=str(project_root / "assets" / "navixav.ico")' in spec
    assert '(str(project_root / "assets" / "navixav.ico"), "assets")' in spec
    assert 'href="/static/navixav-icon.svg?v=__NAVIXAV_VERSION__"' in html


def test_simbrief_creation_button_opens_the_official_new_plan_page():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    desktop_source = Path(desktop.__file__).read_text(encoding="utf-8")

    assert 'id="simbrief-create"' in html
    assert 'fetch("/api/simbrief/new"' in javascript
    assert '"X-NaviXav-External": "simbrief"' in javascript
    assert "https://dispatch.simbrief.com/options/new" in desktop_source


def test_support_button_opens_buy_me_a_coffee_only_after_an_explicit_click():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    desktop_source = Path(desktop.__file__).read_text(encoding="utf-8")
    server_source = (
        Path(desktop.__file__).parent / "web" / "app.py"
    ).read_text(encoding="utf-8")

    assert 'id="support-open"' in html
    assert 'id="support-open-toolbar"' in html
    assert 'class="toolbar-exit-actions"' in html
    assert 'fetch("/api/support/open"' in javascript
    assert '$("support-open-toolbar").addEventListener("click", openSupportPage)' in javascript
    assert '"X-NaviXav-External": "support"' in javascript
    assert "https://buymeacoffee.com/xalacaga" in desktop_source
    assert 'request.headers.get("X-NaviXav-External") != "support"' in server_source
    assert not remote_allowed("POST", "/api/support/open", {})


def test_settings_are_compact_and_fsltl_can_be_configured_or_downloaded():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")
    server_source = (Path(desktop.__file__).parent / "web" / "app.py").read_text(encoding="utf-8")
    desktop_source = Path(desktop.__file__).read_text(encoding="utf-8")

    assert html.count('name="settings-group"') >= 7
    assert 'id="settings-fsltl-path"' in html
    assert 'id="settings-fsltl-download"' in html
    assert '<option value="ivao">IVAO</option>' in html
    assert '<option value="opensky">' in html
    assert html.count("https://opensky-network.org/") >= 2
    assert "position: sticky" in css
    assert 'fetch("/api/fsltl/download"' in javascript
    assert '"X-NaviXav-External": "fsltl"' in javascript
    assert 'poll.json("/api/traffic")' in javascript
    assert 'source === "opensky"' in javascript
    assert not remote_allowed("POST", "/api/fsltl/download", {})
    assert "https://flybywiresim.com/downloads/" in desktop_source
    assert translations.count("settings_fsltl_path:") >= 8
    assert translations.count("fsltl_download:") >= 8


def test_saving_settings_closes_before_the_flight_plan_refresh_finishes():
    """Un nouveau plan lent ne doit pas faire croire que la sauvegarde bloque."""
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    save_body = javascript.split("async function saveSettings(event)", 1)[1].split(
        "/* ------------------------------------------------- premier lancement */", 1
    )[0]

    close = 'setTimeout(() => $("settings-dialog").close(), 500);'
    refresh = "if (status.plan_configured) void buildPlan();"
    assert close in save_body
    assert refresh in save_body
    assert save_body.index(close) < save_body.index(refresh)
    assert "await buildPlan()" not in save_body


def test_settings_expose_the_aig_model_set_alongside_fsltl():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")
    server_source = (Path(desktop.__file__).parent / "web" / "app.py").read_text(encoding="utf-8")
    desktop_source = Path(desktop.__file__).read_text(encoding="utf-8")

    assert '<option value="aig">' in html
    assert 'id="settings-aig-path"' in html
    assert 'id="settings-aig-download"' in html
    assert 'fetch("/api/aig/download"' in javascript
    assert '"X-NaviXav-External": "aig"' in javascript
    assert not remote_allowed("POST", "/api/aig/download", {})
    assert "https://www.alpha-india.net/" in desktop_source
    for key in (
        "settings_aig_path:", "aig_download:", "aig_download_help:",
        "aig_detected:", "aig_not_detected:", "aig_companions_missing:",
        "traffic_map_only_models:",
    ):
        assert translations.count(key) >= 8, key


def test_the_layer_says_which_competing_injector_holds_the_place():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")
    server_source = (Path(desktop.__file__).parent / "web" / "app.py").read_text(encoding="utf-8")

    assert '"traffic_conflict": list(traffic.conflicts),' in server_source
    assert 'tf("traffic_map_only_conflict"' in javascript
    assert translations.count("traffic_map_only_conflict:") >= 8


def test_every_traffic_source_reads_in_the_interface_language():
    """« Trafic réel · OpenSky » restait en français dans les huit langues."""
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert html.count('<option value="static">') == 3, "carte, roulage et réglages"
    # Les trois sélecteurs sont parcourus : `querySelector` n'en verrait qu'un.
    assert "#map-traffic-source, #ground-traffic-source, #settings-traffic-source" in translations
    for key in ("traffic_source_opensky:", "traffic_source_static:"):
        assert translations.count(key) >= 8, key


def test_traffic_limits_stay_visible_for_every_source_and_use_requested_defaults():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    application = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")
    assert 'id="settings-traffic-radius"' in html
    assert 'id="settings-traffic-max-aircraft"' in html
    assert 'class="field settings-static-traffic"' not in html
    assert 'values.traffic_radius_nm ?? 40' in application
    assert 'values.traffic_max_aircraft ?? 10' in application
    assert 'traffic_radius_nm: Number($("settings-traffic-radius").value) || 40' in application
    assert 'traffic_max_aircraft: Number($("settings-traffic-max-aircraft").value) || 10' in application
    assert translations.count("settings_traffic_radius:") >= 8
    assert translations.count("settings_traffic_max_aircraft:") >= 8


def test_opensky_daily_quota_is_explicit_in_every_interface_language():
    static = Path(desktop.__file__).parent / "web" / "static"
    translations = (static / "i18n.js").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert translations.count("traffic_state_opensky_quota:") == 8
    assert translations.count("traffic_state_opensky_quota_detail:") == 8
    assert 'injection.error_code === "opensky_daily_quota"' in javascript


def test_the_settings_offer_the_msfs_panel_without_ever_imposing_it():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")
    server_source = (Path(desktop.__file__).parent / "web" / "app.py").read_text(encoding="utf-8")

    assert 'id="settings-msfs-panel-install"' in html
    assert 'id="settings-msfs-panel-remove"' in html
    # Le panneau a sa propre rubrique : il ne dépend pas du trafic, il le
    # commande, et il vaut aussi pour qui n'injecte jamais rien.
    assert 'id="settings-section-msfs-panel"' in html
    panel_section = html.split('id="settings-section-msfs-panel"')[1]
    assert 'id="settings-msfs-panel-install"' in panel_section
    traffic_section = html.split('id="settings-section-traffic"')[1].split("</details>")[0]
    assert "settings-msfs-panel" not in traffic_section
    for key in ("settings_section_msfs_panel:", "settings_section_msfs_panel_help:"):
        assert translations.count(key) >= 8, key
    # Le dossier Community n'est touché que sur confirmation explicite.
    assert '"X-NaviXav-External": "msfs-panel"' in javascript
    assert 't("msfs_panel_confirm_remove")' in javascript
    # L'appel HTTP attend la fin réelle de la copie/suppression. Pendant cette
    # attente le bouton reste verrouillé, animé et décrit aux lecteurs d'écran.
    assert "if (msfsPanelActionPending) return;" in javascript
    assert 'button.classList.add("is-busy")' in javascript
    assert 'button.setAttribute("aria-busy", "true")' in javascript
    assert '.icon-btn.is-busy::before' in css
    assert "@keyframes msfs-panel-spin" in css
    assert '@app.post("/api/msfs-panel/install")' in server_source
    assert '@app.post("/api/msfs-panel/uninstall")' in server_source
    for key in (
        "settings_msfs_panel_install:", "settings_msfs_panel_remove:",
        "settings_msfs_panel_help:", "msfs_panel_installed:",
        "msfs_panel_not_installed:", "msfs_panel_unavailable:",
        "msfs_panel_failed:", "msfs_panel_confirm_remove:",
        "msfs_panel_installing:", "msfs_panel_removing:",
    ):
        assert translations.count(key) >= 8, key


def test_windows_process_uses_stable_navixav_identity(monkeypatch):
    captured = []
    shell32 = SimpleNamespace(
        SetCurrentProcessExplicitAppUserModelID=captured.append
    )
    monkeypatch.setattr(
        desktop.ctypes,
        "windll",
        SimpleNamespace(shell32=shell32),
        raising=False,
    )
    monkeypatch.setattr(desktop.sys, "platform", "win32")

    desktop._configure_windows_app_identity()

    assert captured == ["Galvo.NaviXav"]


def test_logging_is_rotating_and_cache_wait_is_explained(tmp_path):
    log_file = configure_logging(tmp_path / "navixav.log")
    handler = next(
        handler
        for handler in logging.getLogger().handlers
        if getattr(handler, "_navixav_rotating_file", False)
        and Path(handler.baseFilename) == log_file
    )
    logging.getLogger("navixav.test").info("diagnostic sans identifiant")
    handler.flush()

    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")
    assert handler.maxBytes == LOG_MAX_BYTES
    assert handler.backupCount == LOG_BACKUP_COUNT
    assert "diagnostic sans identifiant" in log_file.read_text(encoding="utf-8")
    assert 'showBanner("info", t("cache_title"), [t("cache_body")]' in javascript
    assert "plusieurs dizaines de secondes" in translations

    logging.getLogger().removeHandler(handler)
    handler.close()


def test_interface_checks_and_installs_verified_github_updates():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    assert 'id="update-install"' in html
    assert 'fetch("/api/update/check"' in javascript
    assert '"X-NaviXav-Update": "install"' in javascript
    assert "checkForUpdates(true)" in javascript
    # La recherche manuelle vit dans le menu « ⋯ » ; une version disponible
    # s'affiche aussi dans la barre.
    assert 'class="toolbar-menu-item update-btn"' in html
    assert 'id="update-ready"' in html
    assert "installAvailableUpdate()" in javascript


def test_version_history_opens_once_after_an_update():
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")

    installer = javascript[
        javascript.index("async function installAvailableUpdate()"):
        javascript.index("/* ------------------------------------------------------ journal des versions */")
    ]
    startup = javascript[
        javascript.index("async function openVersionHistoryAfterUpdate(status)"):
        javascript.index("function buildConfigurationSection()")
    ]
    assert '"navixav-version-history-pending"' in installer
    assert '"navixav-version-history-seen"' in startup
    assert "localStorage.getItem(ONBOARDING_KEY)" in startup
    assert "pending !== current && !previousInstallation" in startup
    assert "await openChangelog();" in startup
    assert "localStorage.removeItem(pendingKey);" in startup
    assert "await openVersionHistoryAfterUpdate(status);" in javascript


def test_topbar_prioritises_flight_actions_and_compacts_utilities():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    header = html[html.index('<header class="topbar">') : html.index("</header>")]
    assert 'class="nav-source"' not in header
    assert 'id="theme-toggle"' in header
    assert 'class="icon-btn toolbar-secondary"' in header
    for control in ("settings-open", "update-install", "support-open-toolbar", "shutdown", "toolbar-more"):
        assert f'id="{control}"' in header
    # Actions rares regroupées dans le menu « ⋯ » ; Paramètres reste visible.
    menu = header[header.index('id="toolbar-more-menu"'):]
    for control in ("theme-toggle", "update-install", "support-open-toolbar", "shutdown"):
        assert f'id="{control}"' in menu
    assert 'id="settings-open"' not in menu
    assert 'role="menu"' in header
    assert ".toolbar-icon .toolbar-label" in css
    assert "min-height: 36px" in css
    assert '$("theme-toggle").addEventListener("click"' in javascript
    assert "window.THEME.setPreference" in javascript


def test_route_strip_uses_a_compact_connected_rail():
    static = Path(desktop.__file__).parent / "web" / "static"
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    strip = css[css.index(".strip {") : css.index("/* ----------------------------------------------------------------- cards */")]
    assert "scrollbar-width: none" in strip
    assert "border-radius: 7px" in strip
    assert ".strip-sep" in strip
    assert 'fragment.append(el("span", "strip-sep"))' in javascript


def test_overflowing_route_strip_supports_mouse_touch_and_keyboard_scrolling():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert 'id="strip" class="strip hidden" tabindex="0"' in html
    assert ".strip.can-scroll { cursor: grab; }" in css
    assert 'strip.addEventListener("wheel"' in javascript
    assert 'strip.addEventListener("pointerdown"' in javascript
    assert 'event.key === "ArrowLeft"' in javascript
    assert 'event.key === "ArrowRight"' in javascript
    assert "new ResizeObserver(updateStripOverflowState).observe(strip);" in javascript
    assert "initialiseStripScrolling();" in javascript


def test_silent_update_restarts_navixav():
    project = Path(desktop.__file__).parent.parent
    installer = (project / "installer" / "NaviXav.iss").read_text(encoding="utf-8")
    run_entry = next(
        line
        for line in installer.splitlines()
        if line.startswith('Filename: "{app}\\{#MyAppExeName}"')
    )

    assert "postinstall" in run_entry
    assert "runasoriginaluser" in run_entry
    assert "skipifsilent" not in run_entry


def test_the_installer_sweeps_the_downloads_it_leaves_behind():
    """Vingt-cinq installateurs et un demi-gigaoctet s'étaient accumulés."""
    project = Path(desktop.__file__).parent.parent
    installer = (project / "installer" / "NaviXav.iss").read_text(encoding="utf-8")

    cleanup = installer[installer.index("procedure CleanUpDownloadedInstallers"):]
    cleanup = cleanup[: cleanup.index("procedure CurStepChanged")]
    assert r"{localappdata}\NaviXav\updates" in cleanup
    assert r"\NaviXav-Setup-*.exe" in cleanup
    # Téléchargements interrompus : ils ne reprennent jamais.
    assert r"\NaviXav-Setup-*.part" in cleanup
    # Windows verrouille l'installateur en cours : il est épargné.
    assert "{srcexe}" in cleanup
    assert "CompareText(Candidate, Running) <> 0" in cleanup

    # Un échec ne doit pas priver l'utilisateur de ce qu'il vient de charger.
    assert "if CurStep = ssPostInstall then" in installer
    assert "CleanUpDownloadedInstallers();" in installer


def test_update_waits_for_the_old_process_and_reuses_its_install_directory(tmp_path):
    installer = tmp_path / "NaviXav-Setup-1.4.12.exe"
    install_directory = Path(r"D:\MSFS2024\NaviXav")
    log_path = tmp_path / "NaviXav-Setup-1.4.12.install.log"

    command = desktop._update_helper_command(
        installer,
        parent_pid=4242,
        install_directory=install_directory,
        log_path=log_path,
    )
    encoded = command[command.index("-EncodedCommand") + 1]
    script = base64.b64decode(encoded).decode("utf-16-le")

    assert command[0].lower().endswith("powershell.exe")
    assert "Wait-Process -Id 4242" in script
    assert str(installer) in script
    assert f"/DIR={install_directory}" in script
    assert f"/LOG={log_path}" in script
    assert script.index("Wait-Process") < script.index("& $installer")


def test_the_update_helper_keeps_a_console_and_never_detaches():
    """DETACHED_PROCESS privait powershell.exe de toute console.

    L'application est construite sans console : la création du processus
    réussissait, le helper mourait aussitôt, et NaviXav journalisait une mise à
    jour « planifiée » qui ne s'exécutait jamais — trois tentatives de suite
    rouvraient l'ancienne version.
    """
    source = Path(desktop.__file__).read_text(encoding="utf-8")
    launcher = source[source.index("def install_update(installer: Path)"):]
    launcher = launcher[: launcher.index("def open_simbrief")]

    # Le commentaire nomme le drapeau fautif : c'est bien son usage qu'on
    # interdit, pas la mémoire de la panne.
    assert "subprocess.DETACHED_PROCESS" not in launcher
    assert "subprocess.CREATE_NO_WINDOW" in launcher
    # Le nouveau groupe suffit à survivre à la fermeture de la fenêtre.
    assert "subprocess.CREATE_NEW_PROCESS_GROUP" in launcher
    # Sans console, les trois descripteurs hérités sont invalides.
    for stream in ("stdin", "stdout", "stderr"):
        assert f"{stream}=subprocess.DEVNULL" in launcher


def test_the_update_helper_traces_its_own_run(tmp_path):
    """Un helper qui ne démarre pas ne laissait aucune trace à examiner."""
    log_path = tmp_path / "NaviXav-Setup-9.9.9.install.log"

    command = desktop._update_helper_command(
        tmp_path / "NaviXav-Setup-9.9.9.exe",
        parent_pid=4242,
        install_directory=None,
        log_path=log_path,
    )
    script = base64.b64decode(
        command[command.index("-EncodedCommand") + 1]
    ).decode("utf-16-le")

    # Le journal du helper est distinct de celui qu'Inno Setup écrase.
    assert str(log_path.with_suffix(".helper.log")) in script
    assert "Trace 'helper demarre'" in script
    assert "$code = $LASTEXITCODE" in script
    assert script.index("Trace 'helper demarre'") < script.index("Wait-Process")
    assert script.index("& $installer") < script.index("$code = $LASTEXITCODE")


def test_mobile_lan_interface_is_protected_and_responsive():
    project = Path(desktop.__file__).parent.parent
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    server = (Path(desktop.__file__).parent / "web" / "app.py").read_text(
        encoding="utf-8"
    )

    assert 'id="settings-lan-enabled"' in html
    assert 'id="settings-lan-url"' in html
    assert 'name="mobile-web-app-capable"' in html
    assert "env(safe-area-inset-bottom)" in css
    assert "body.remote-client" in css
    assert "body.remote-client .toolbar .sim-status" in css
    assert "body.remote-client #sim-status-text" in css
    assert "clip-path: inset(50%)" in css
    assert 'document.body.classList.toggle("remote-client"' in javascript
    # L'accès depuis un téléphone ne demande aucun jeton : seules les commandes
    # qui modifient ou arrêtent l'application restent réservées au PC hôte.
    assert "navixav_lan" not in server
    assert "compare_digest" not in server
    assert not remote_allowed("GET", "/api/settings", {})
    assert not remote_allowed("PUT", "/api/settings", {})
    assert not remote_allowed("POST", "/api/shutdown", {})
    assert '"0.0.0.0" if settings.lan_enabled' in (
        project / "navixav" / "desktop.py"
    ).read_text(encoding="utf-8")


def test_the_flight_level_comes_from_the_standard_atmosphere():
    """L'altitude vraie affichait FL342 pour un avion stabilisé au FL330."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    helper = javascript[javascript.index("function standardAltitude(aircraft)"):]
    helper = helper[: helper.index("\n}")]
    assert "configuration?.pressure_altitude_ft" in helper
    # Le bloc de configuration peut être refusé : l'altitude vraie sert de repli.
    assert "aircraft?.altitude_ft" in helper

    label = javascript[javascript.index("function progressAltitudeLabel"):]
    label = label[: label.index("\n}")]
    assert "standardAltitude(aircraft)" in label
    assert "aircraft?.altitude_ft" not in label

    phase = javascript[javascript.index("function detectFlightPhase"):]
    phase = phase[: phase.index("\n}")]
    # Le niveau de croisière du plan est un niveau de vol, lui aussi.
    assert "standardAltitude(aircraft)" in phase


def test_a_remote_client_can_still_choose_its_display_language():
    """Les paramètres lui sont fermés : sans ce sélecteur, la langue est figée."""
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id="mobile-language"' in html
    for language in ("fr", "en", "de", "es", "it", "pt", "nl", "pl"):
        assert f'<option value="{language}">' in html
    # Caché sur le PC, où les paramètres portent déjà le choix de la langue.
    assert ".mobile-language," in css
    assert ".mobile-theme { display: none; }" in css
    assert "body.remote-client .mobile-language" in css
    assert 'body.remote-client #settings-open' in css

    listener = javascript[javascript.index('$("mobile-language").addEventListener'):]
    listener = listener[: listener.index("});")]
    # La langue ne vit que dans le navigateur : aucun écriture côté service.
    assert "window.I18N.setLanguage(event.target.value);" in listener
    assert "fetch(" not in listener
    assert '"#mobile-language"' in translations


def test_mobile_module_navigation_uses_an_accessible_side_drawer():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert 'id="module-menu-toggle"' in html
    assert 'aria-controls="tabs"' in html
    assert 'id="module-menu-backdrop"' in html
    assert '#simbrief-create { display: none; }' in css
    assert ".tabs.mobile-open" in css
    assert "transform: translateX(-105%);" in css
    assert 'const MOBILE_MODULE_MENU = window.matchMedia("(max-width: 760px)");' in javascript
    assert "setModuleMenuOpen(false, restoreMenuFocus);" in javascript
    assert 'event.key === "Escape"' in javascript
    assert 'event.key === "Tab" && menuOpen' in javascript


def test_wide_desktop_module_navigation_uses_a_left_side_rail_and_scrolls():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    wide_desktop = css[css.index("@media (min-width: 1101px)") :]
    wide_desktop = wide_desktop[: wide_desktop.index(".module-menu-toggle")]
    assert "position: fixed;" in wide_desktop
    assert "--module-rail-inset: clamp(" in wide_desktop
    assert "left: var(--module-rail-inset);" in wide_desktop
    assert "max-width: none;" in wide_desktop
    assert "padding-left: calc(var(--module-rail-inset) + var(--module-rail-width) + 18px);" in wide_desktop
    assert "flex-direction: column;" in wide_desktop
    assert "--module-rail-top: clamp(84px, 11vh, 112px);" in wide_desktop
    assert "body:has(.global-flight-alert:not(.hidden))" in wide_desktop
    assert "--module-rail-top: clamp(116px, 16vh, 150px);" in wide_desktop
    assert "top: var(--module-rail-top);" in wide_desktop
    assert "max-height: calc(100dvh - var(--module-rail-top) - 16px);" in wide_desktop
    assert ".tabs button.active::after" in wide_desktop
    assert '<button data-tab="terminal" class="active">Plan de vol</button>' in html
    assert '<button data-tab="map">Carte</button>' in html
    assert "selectTab(button.dataset.tab, true);" in javascript
    assert 'name === "terminal" ? $("strip") : $(`panel-${name}`)' in javascript
    assert "target?.scrollIntoView({" in javascript
    assert "var(--topbar-height) + var(--flight-context-height) + 26px" in css
    assert "function syncStickyLayoutOffsets()" in javascript
    assert "new ResizeObserver(syncStickyLayoutOffsets)" in javascript
    assert '\'[data-tab="terminal"]\': "tab_terminal"' in translations
    assert 'tab_terminal: "Flight plan"' in translations
    assert 'id="terminal-toggle"' not in html
    assert "TERMINAL_COLLAPSED_KEY" not in javascript
    assert 'show($("terminal"), name === "terminal");' in javascript


def test_an_open_official_pdf_keeps_the_other_airport_reachable():
    static = Path(desktop.__file__).parent / "web" / "static"
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    library_grid = css[css.index(".sia-library-grid {"):]
    library_grid = library_grid[: library_grid.index("}")]
    assert "align-items: start;" in library_grid
    assert ".sia-airport-library.pdf-open { grid-column: 1 / -1; }" not in css
    assert ".sia-airport-library.pdf-open { order: 2; }" in css
    display_pdf = javascript[javascript.index('display.addEventListener("click"'):]
    display_pdf = display_pdf[: display_pdf.index("});")]
    assert 'card.classList.add("pdf-open");' in display_pdf


def test_vertical_profile_waits_for_descent_before_reporting_too_low():
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    assert 'phase === t("phase_descent")' in javascript
    assert 'phase === t("phase_approach")' in javascript
    assert 'tf("profile_waiting"' in javascript
    assert "Math.abs(delta) <= 500" in javascript


def _descent_guidance_source() -> str:
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    body = javascript[javascript.index("function descentGuidance(") :]
    return body[: body.index("\n}\n")]


def test_the_top_of_descent_is_anchored_on_the_cruise_level():
    """Le TOD est un point de la route, pas un écart recalculé à chaque image.

    Recalculé depuis l'altitude courante, il se figeait sur un profil suivi à
    3° et grandissait quand la descente était entamée trop tôt : à 4 000 ft
    encore à 82 NM, il annonçait « dans 71 NM » au lieu de « dépassé ».
    """
    guidance = _descent_guidance_source()

    assert "cruiseAltitude === null ? currentAltitude : cruiseAltitude" in guidance
    assert "let todInNm = projection.remainingNm - anchorFromDestination;" in guidance
    # L'ancienne origine ne doit jamais revenir.
    assert "altitudeToLose" not in guidance
    assert "Number(aircraft.altitude_ft" not in guidance


def test_the_descent_profile_reads_the_standard_atmosphere():
    """Le niveau de vol se lit en pression : l'altitude vraie vaut mille pieds
    de plus par air chaud, soit trois milles de TOD."""
    guidance = _descent_guidance_source()
    assert "finiteOr(standardAltitude(aircraft), 0)" in guidance


def test_the_top_of_descent_honours_the_published_ceilings():
    """Le MCDU descend tôt pour tenir la STAR ; le TOD retient le profil le
    plus amont, et un plancher « ≥ » ne doit jamais avancer la descente."""
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    assert "descentCeilings(plan)" in _descent_guidance_source()

    ceilings = javascript[javascript.index("function descentCeilings(") :]
    ceilings = ceilings[: ceilings.index("\n}\n")]
    assert 'String(row.altitude).trim().startsWith("≥")' in ceilings
    assert "star_constraints" in ceilings
    assert "approach_constraints" in ceilings


def test_the_top_of_descent_prefers_a_valid_simbrief_performance_point():
    """Le TOD SimBrief porte déjà avion, masse, CI et vents ; un point trop
    loin de la route doit toutefois laisser place au secours géométrique."""
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    guidance = _descent_guidance_source()
    simbrief = javascript[javascript.index("function simbriefTodFromDestination(") :]
    simbrief = simbrief[: simbrief.index("\n}\n")]

    assert "projectPointOnFlightPath(point)" in simbrief
    assert "projection.crossTrackNm > 5" in simbrief
    assert 'stages.has("enroute")' in simbrief
    assert "simbriefTodFromDestination(plan)" in guidance
    assert "simbriefAnchor ?? geometricAnchor" in guidance
    assert 'let source = simbriefAnchor !== null && anchorFromDestination === simbriefAnchor ? "simbrief" : "calculated"' in guidance
    # Le T/D publié par le FMGC de l'avion prime sur toute estimation.
    assert "fmsPointDistanceNm(aircraft, latestFms?.tod)" in guidance
    assert 'source = "fms"' in guidance
    assert "profileGradientFtPerNm" in guidance


def test_the_tod_preparation_uses_the_existing_alert_engine():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id: "tod_prepare"' in javascript
    assert 'c.descent.todInNm <= 50 && c.descent.todInNm > 10' in javascript
    assert 'id: "tod_imminent"' in javascript
    assert 'c.descent.todInNm <= 10' in javascript
    assert "flightContext(aircraft, projection, phase, constraint, descent)" in javascript
    assert '"tod-ready"' in javascript
    assert '"tod-imminent"' in javascript
    assert '.flight-live-stat[data-status="tod-ready"]' in css
    assert '.flight-live-stat[data-status="tod-imminent"]' in css
    for key in (
        "tod_prepare",
        "tod_imminent",
        "alert_tod_prepare",
        "alert_tod_prepare_action",
        "alert_tod_imminent",
        "alert_tod_imminent_action",
    ):
        assert len(re.findall(
            rf"^\s+{re.escape(key)}:", translations, re.MULTILINE
        )) == 8


def test_top_of_climb_uses_live_climb_data_and_latches_at_level_off():
    """Le TOC part d'un gradient stable, s'affine en montée et cesse de suivre
    l'avion dès que la montée s'arrête : au niveau prévu ou à tout palier tenu,
    puisque le contrôle donne souvent un autre niveau que celui du plan. Une
    montée qui reprend (step climb) libère le repère."""
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    guidance = javascript[javascript.index("function climbGuidance(") :]
    guidance = guidance[: guidance.index("\n}\n")]

    assert "verticalSpeed * 60 / groundSpeed" in guidance
    assert "gradientFtPerNm * 0.88 + observedGradient * 0.12" in guidance
    assert "currentAltitude >= cruiseAltitude - 500 || heldLevel" in guidance
    assert "now - climbGuidanceState.levelSinceMs >= TOC_LEVEL_LATCH_MS" in guidance
    assert "climbGuidanceState.levelStartNm)" in guidance
    assert "latchedAltitudeFt + TOC_STEP_CLIMB_FT" in guidance
    assert "topOfClimbDistanceNm - travelledNm" in guidance
    # Relancé en croisière, NaviXav n'invente pas un TOC sous l'avion : il
    # prend celui du profil SimBrief ou n'affiche rien.
    assert "!climbGuidanceState.climbSeen" in guidance
    assert "climbGuidanceState.recoveredToc" in guidance
    assert "if (knownToc === null) knownToc = simbriefTocDistanceNm(plan)" in guidance
    assert "if (knownToc === null) return null" in guidance
    assert "simbrief_toc" in javascript
    assert "recoveredToc: recoverTopOfClimbFromStoredLog(plan)" in javascript
    assert "plan.source?.plan_fingerprint" in javascript
    assert "|| plan.source?.simbrief_generated_at" in javascript
    assert "if (climbGuidanceState.planKey !== climbPlanKey)" in javascript
    assert 'phaseKey === "phase_descent" || phaseKey === "phase_approach"' in guidance


def test_the_aircraft_fms_plan_feeds_the_map_the_profile_and_the_panel():
    """Quand l'avion publie son plan FMGC (Fenix), NaviXav le dessine, prend son
    T/C et son T/D, et affiche le point actif du FMGC à côté du sien."""
    static = Path(desktop.__file__).parent / "web" / "static"
    application = (static / "app.js").read_text(encoding="utf-8")
    map_javascript = (static / "map.js").read_text(encoding="utf-8")
    stylesheet = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'poll.json("/api/fms")' in application
    assert "fmsTimer = setInterval(pollFms, FMS_INTERVAL_MS)" in application
    assert "MAP.setFmsRoute(visible ? points : [])" in application
    # Seuls les segments qui s'écartent de la route NaviXav sont tracés.
    assert "function fmsRouteDivergence(" in application
    assert "!previous.onRoute || !current.onRoute || skips(previous, current)" in application
    assert 'show($("legend-fms"), visible)' in application
    assert 'id="legend-fms"' in (static / "index.html").read_text(encoding="utf-8")
    assert "if (index === 0 || !fmsRoute[index].divergent) return;" in map_javascript
    assert 'if (climb?.source === "fms") addFms("TOC", latestFms.toc, "toc")' in application
    assert 'if (descent?.source === "fms") addFms("TOD", latestFms.tod, "tod")' in application
    assert 'item(t("flight_fms_active"), "flight-fms-active", t("flight_fms_active_note"))' in application
    assert "setFmsRoute(points)" in map_javascript
    assert "drawFmsRoute();" in map_javascript
    assert stylesheet.count("--route-fms:") == 2
    for key in ("tod_source_fms", "flight_fms_active", "flight_fms_active_note", "fms_active_differs", "legend_fms"):
        assert len(re.findall(rf"^\s+{re.escape(key)}:", translations, re.MULTILINE)) == 8


def test_the_fmgc_feeds_phase_checks_mirror_alerts_alternate_and_logbook():
    """Le plan FMGC lisible sert au-delà de la carte : phase de vol, fiche MCDU
    vérifiée ligne à ligne, miroir des écrans MCDU, alertes (LIM)/(DECEL), plan de
    dégagement et journal de bord."""
    static = Path(desktop.__file__).parent / "web" / "static"
    application = (static / "app.js").read_text(encoding="utf-8")
    map_javascript = (static / "map.js").read_text(encoding="utf-8")
    markup = (static / "index.html").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    # Phase : celle du FMGC prime en vol, jamais au sol.
    phase = application[application.index("function detectFlightPhaseKey(") :]
    phase = phase[: phase.index("\n}\n")]
    assert phase.index("if (aircraft.on_ground)") < phase.index("const fmgcPhase = fmgcPhaseKey()")
    assert phase.index("const fmgcPhase = fmgcPhaseKey()") < phase.index("if (verticalSpeed > 300)")
    assert 'if (phase.includes("descent")) return "phase_descent"' in application

    # Fiche MCDU vérifiée et miroir.
    assert "function fmsChecks()" in application
    assert 'stage("fms_check_star", "star")' in application
    assert 'compare("fms_check_arr_runway", plan.arrival?.runway?.value, fms.destination_runway)' in application
    assert "function renderFmsMirror()" in application
    # Le miroir MCDU suit directement la vérification FMGC, en tête de la fiche.
    assert "panel.append(fmsCheckCard, mirror);" in application
    assert 'el("span", `mcdu-${segment.color} mcdu-${segment.size}`, segment.text)' in application

    # Alertes sur les pseudo-points du profil.
    assert 'id: "fms_speed_limit"' in application
    assert 'id: "fms_decel"' in application
    assert "fmsSpeedLimitNm: fmsPointDistanceNm(aircraft, latestFms?.speed_limit)" in application

    # ETA, masses, dégagement, journal.
    assert 'item(t("flight_fms_eta"), "flight-fms-eta", t("flight_fms_eta_note"))' in application
    assert 'item(t("flight_fms_weights"), "flight-fms-weights", t("flight_fms_weights_note"))' in application
    assert "MAP.setFmsAlternate(drawn ?" in application
    assert 'id="map-fms-alternate"' in markup
    assert "function drawFmsAlternate()" in map_javascript
    assert "flight_number: latestFms?.available ? latestFms.flight_number" in application
    assert '[t("eta_fmgc"), entry.fmgc_eta]' in application

    for key in (
        "legend_fms_alternate", "map_fms_alternate", "flight_fms_eta", "flight_fms_weights",
        "fms_check_title", "fms_check_ok", "fms_check_differs", "fms_check_missing",
        "fms_mirror_title", "alert_fms_speed_limit", "alert_fms_speed_limit_action",
        "alert_fms_decel", "alert_fms_decel_action", "eta_fmgc",
    ):
        assert len(re.findall(rf"^\s+{re.escape(key)}:", translations, re.MULTILINE)) == 8, key


def test_calculated_toc_and_tod_are_map_markers_not_route_waypoints():
    """Les repères verticaux ne doivent changer ni la route ni le prochain fix."""
    static = Path(desktop.__file__).parent / "web" / "static"
    application = (static / "app.js").read_text(encoding="utf-8")
    map_javascript = (static / "map.js").read_text(encoding="utf-8")
    stylesheet = (static / "app.css").read_text(encoding="utf-8")

    assert 'add("TOC", climb.topOfClimbDistanceNm, "toc")' in application
    assert 'add("TOD", flightRouteTotalNm - descent.anchorFromDestination, "tod")' in application
    assert "MAP.setCalculatedPoints(points);" in application
    assert "let calculatedPoints = [];" in map_javascript
    assert "setCalculatedPoints(points)" in map_javascript
    assert "route = routeSegments.flatMap" in map_javascript
    assert "calculatedLabels) drawRouteLabel" in map_javascript
    assert 'point.kind === "tod" ? "--route-tod" : "--route-toc"' in map_javascript
    assert "--route-toc:" in stylesheet
    assert "--route-tod:" in stylesheet


def test_the_enroute_flight_plan_uses_a_continuous_violet_line():
    map_javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "map.js"
    ).read_text(encoding="utf-8")
    route = map_javascript[map_javascript.index("function drawRoute()") :]
    route = route[: route.index("function constraintText(")]

    assert 'enroute: "--route-enroute"' in route
    assert "context.setLineDash([]);" in route
    assert 'segment.stage === "enroute" ? [10, 5]' not in route


def test_calculated_route_position_uses_the_short_antimeridian_arc():
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    position = javascript[javascript.index("function routePositionAtDistance(") :]
    position = position[: position.index("\n}\n")]

    assert "((end.lon - start.lon + 540) % 360) - 180" in position
    assert "Math.min(flightRouteTotalNm, distanceNm)" in position


def test_a_level_off_below_cruise_still_reports_the_vertical_profile():
    """Stabiliser à 4 000 ft loin du terrain suffisait à faire taire l'écart au
    profil : vitesse verticale nulle et phase encore « en route »."""
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")

    assert "leftCruise" in _descent_guidance_source()
    active = javascript[javascript.index("const profileActive = (") :]
    active = active[: active.index(");")]
    assert "descent.leftCruise" in active


def test_global_alarm_opens_its_details_and_armed_spoilers_take_priority():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert 'id="global-flight-alert"' in html
    assert 'aria-controls="panel-flight"' in html
    assert ".global-flight-alert" in css
    assert "updateGlobalFlightAlert(active);" in javascript
    assert 'selectTab("flight");' in javascript
    assert '#flight-alerts .flight-alert' in javascript
    assert 'input.id = "flight-alerts-toggle"' in javascript
    header = javascript[
        javascript.index("function renderFlightPanel(plan)"):
        javascript.index("const master = el(\"span\", \"flight-alert-pill\"")
    ]
    assert "pills.append(buildFlightAlertsToggle());" in header
    toggle = javascript[
        javascript.index("function buildFlightAlertsToggle()"):
        javascript.index("function buildConfigurationSection()")
    ]
    assert "localStorage.setItem(ALERTS_STORAGE_KEY" in toggle
    assert "if (latestAircraft) updateFlightPanel(latestAircraft);" in toggle

    spoilers = javascript[
        javascript.index("function describeSpoilers"):
        javascript.index("function describeParkingBrake")
    ]
    assert spoilers.index("configuration.spoilers_armed === true") < spoilers.index(
        "capabilities && !capabilities.spoilers"
    )


def test_corrected_alert_is_acknowledged_and_rearmed_automatically():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert "const ALERT_CORRECTION_MS = 750;" in javascript
    assert "if (!state.correctedAt) state.correctedAt = now;" in javascript
    assert "now - state.correctedAt >= ALERT_CORRECTION_MS" in javascript
    assert "state.acknowledged = false;" in javascript


def test_explicit_std_setting_is_used_and_the_opening_alert_is_gone():
    """L'alerte « ouverture dangereuse » de MSFS se déclenchait sur des portes
    que le pilote ouvre volontairement au sol : retirée à la demande."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id: "interactive_points_crash_risk"' not in javascript
    assert "alert_interactive_points_crash_risk" not in translations
    assert "configuration.altimeter_std === true" in javascript
    assert "configuration.altimeter_std === false" in javascript
    assert "EDGE ${edgeLights}" in javascript
    assert "CL ${centerLights}" in javascript


def test_flap_detents_adapt_to_known_aircraft_families():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert "function flapDetentLabels(aircraft, plan, positions)" in javascript
    # Six positions déclarées : le cran 1 en occupe deux, 1 et 1+F.
    assert "isAirbus && positions >= 6" in javascript
    assert 'return ["0", "1", "1", "2", "3", "FULL"]' in javascript
    # Cinq positions : les crans se lisent sans décalage, manette sur 2 → « 2 ».
    assert "isAirbus && positions === 5" in javascript
    assert 'return ["0", "1", "2", "3", "FULL"]' in javascript
    # Le cran rentré suit le marquage Airbus, mais garde « UP » traduit ailleurs.
    assert 'retracted !== "UP" ? retracted : t("cfg_flaps_up")' in javascript
    describe = javascript[javascript.index("function describeFlaps("):]
    describe = describe[: describe.index("\n}")]
    # Une ancienne extension physique à 100 % ne doit jamais figer l'affichage
    # sur FULL après que la source a annoncé un autre cran.
    assert 'const detent = detents?.[Math.round(index)];' in describe
    assert 'extended >= 98' not in describe
    assert 'return ["UP", "1", "2", "5", "10", "15", "25", "30", "40"]' in javascript
    assert 'return ["UP", "1", "5", "10", "20", "25", "30"]' in javascript
    assert 'return ["UP", "1", "5", "15", "20", "25", "30"]' in javascript
    assert "`${Math.round(extended)} %`" in javascript
    assert "describeFlaps(configuration, capabilities, aircraft, currentPlan)" in javascript


def test_aircraft_controls_have_live_simvar_fallbacks_shared_with_events():
    static = Path(desktop.__file__).parent / "web" / "static"
    live = (Path(desktop.__file__).parent / "live" / "simconnect.py").read_text(
        encoding="utf-8"
    )
    javascript = (static / "app.js").read_text(encoding="utf-8")

    for simvar in (
        "FLAPS EFFECTIVE HANDLE INDEX",
        "TRAILING EDGE FLAPS LEFT INDEX",
        "FLAPS HANDLE PERCENT",
        "SPOILERS LEFT POSITION",
        "SPOILERS RIGHT POSITION",
        "BRAKE PARKING INDICATOR",
    ):
        assert f'("{simvar}",' in live
    assert "self._resolve_flaps_index(" in live
    assert "self._resolve_spoilers_pct(" in live
    assert "self._resolve_parking_brake(" in live
    # Le panneau et la chronologie lisent le même état résolu.
    assert "finiteOr(configuration.flaps_handle_index)" in javascript
    assert "finiteOr(configuration.spoilers_handle_pct)" in javascript
    assert "aircraft?.configuration?.parking_brake" in javascript
    assert 'aircraft: currentPlan?.aircraft_name || currentPlan?.aircraft || ""' in javascript

    for model in ("A319", "A320", "A321"):
        assert f'"{model}"' in live
    assert '("L:S_FC_FLAPS", "Number")' in live
    assert '("L:A_FC_SPEEDBRAKE", "Number")' in live
    assert '("L:S_MIP_PARKING_BRAKE", "Number")' in live


def test_an_unknown_aircraft_still_reads_its_flap_detents():
    """Aucune table ne couvrira tous les avions : le repli doit rester juste."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    live = (Path(desktop.__file__).parent / "live" / "simconnect.py").read_text(
        encoding="utf-8"
    )

    assert '("TRAILING EDGE FLAPS LEFT ANGLE", "Degrees")' in live
    assert 'flaps_angle_deg=values["TRAILING EDGE FLAPS LEFT ANGLE"]' in live

    describe = javascript[javascript.index("function describeFlaps("):]
    describe = describe[: describe.index("\n}")]
    # Le rang de manette reste lisible sur n'importe quelle aile.
    assert "const position = steps ? `${index} / ${steps}` : String(index);" in describe
    assert "finiteOr(configuration.flaps_angle_deg)" in describe
    assert "`${Math.round(angle)}°`" in describe
    # Le pourcentage ne sert plus que si l'angle manque.
    assert "(extended !== null ? `${Math.round(extended)} %` : null)" in describe


def test_local_flight_journal_keeps_only_completed_flight_summaries():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")

    assert 'FLIGHT_SUMMARY_KEY = "navixav-flight-summaries"' in javascript
    assert 'key.startsWith("navixav-flight-log:")' in javascript
    assert "function updateFlightSummary(aircraft)" in javascript
    assert 'summaryList.id = "flight-summary-list"' in javascript
    assert 't("flight_summaries")' in javascript
    assert 't("purge_history")' in javascript
    assert "localStorage.removeItem(FLIGHT_SUMMARY_KEY)" in javascript
    assert ".flight-summary-row" in css


def test_flight_summary_stores_no_detailed_track_or_replay_controls():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    panel = javascript[
        javascript.index("function renderFlightPanel(plan)"):
        javascript.index("function choiceRow")
    ]
    assert '"Enregistrement et rejeu"' not in panel
    assert '"Rejouer"' not in panel
    assert '"Débrief IFR intelligent"' not in panel
    assert "recordFlightPoint(aircraft)" not in javascript[
        javascript.index("function applyAircraftState"):
        javascript.index("async function pollLive")
    ]


def test_terminal_choices_and_planner_warnings_are_localized():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    terminal = javascript[javascript.index("function terminalCard"):]
    terminal = terminal[: terminal.index("/* ----------------------------------------------------------- constraints */")]
    assert 'choiceRow(t("runway")' in terminal
    assert 'terminalCard(plan.departure, t("departure_title")' in terminal
    assert 'terminalCard(plan.arrival, t("arrival_title")' in terminal
    assert '[t("approach"), plan.arrival.approach' in terminal
    assert 'plannerText(choice.reason)' in javascript
    assert (
        '["STAR donnée par SimBrief et validée en base", '
        't("reason_star_simbrief_validated")]'
        in javascript
    )
    assert (
        '["SID donnée par SimBrief et validée en base", '
        't("reason_sid_simbrief_validated")]'
        in javascript
    )
    assert 'plan.warnings.map(warningText)' in javascript
    for key in (
        "warnings", "source_computed", "departure_title", "route_title",
        "arrival_title", "approach", "reason_runway_simbrief",
        "reason_transition_nearest_star", "reason_fix_distance",
        "reason_sid_simbrief_validated", "reason_star_simbrief_validated",
    ):
        assert f"{key}:" in translations
    assert translations.count("reason_sid_simbrief_validated:") == 8
    assert translations.count("reason_star_simbrief_validated:") == 8


def test_an_absent_procedure_never_costs_more_room_than_a_real_one():
    """Dire qu'il n'y a pas de STAR ne doit pas prendre la place d'une STAR.

    Un tiret cadré, une seconde ligne d'explication, puis une ligne de
    transition qui répète l'absence : quatre lignes pour un vide.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")

    # L'explication tient lieu de valeur, sur une seule ligne.
    assert "const empty = !choice.value;" in javascript
    assert 'empty ? (parts || "—") : choice.value' in javascript
    assert 'if (parts && !empty) row.append(el("span", "row-reason", parts));' in javascript
    assert ".row-empty" in css

    # Sans SID pas de sortie de SID, sans STAR pas d'entrée de STAR.
    assert "function transitionRows(" in javascript
    assert "if (!procedure.value) return [];" in javascript
    terminal = javascript[javascript.index("function renderTerminal(plan)"):]
    terminal = terminal[: terminal.index("/* ------------")]
    assert "plan.departure.sid, plan.departure.sid_transition," in terminal
    assert "plan.arrival.star, plan.arrival.star_transition," in terminal
    assert "plan.arrival.approach, plan.arrival.approach_transition," in terminal


def test_terminal_choices_can_be_recalculated_from_safe_published_alternatives():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert '...plannerOverrides' in javascript
    assert 'alternative?.value && !alternative.disqualified' in javascript
    # Le sélecteur ne dépend plus de la confiance : une SID sûre reste
    # remplaçable, et les choix que le moteur laisse vides — une STAR publiée
    # pour une autre piste — restent imposables depuis les alternatives.
    assert (
        'if (overrideField && alternatives.length && !latestStatus?.remote_client)'
        in javascript
    )
    assert 'confidenceClass(choice)' in javascript
    assert 'await applyPlannerOverride(overrideField, next)' in javascript
    # Une surcharge doit pouvoir être rendue au moteur.
    assert 'auto.value = PLANNER_OVERRIDE_AUTO' in javascript
    assert 'delete plannerOverrides[field]' in javascript
    # La liste reste repliée derrière un crayon discret : un panneau de vol se
    # lit d'abord. Le bouton doit rester atteignable au clavier et annoncer
    # l'état de la liste qu'il commande.
    assert 'const toggle = el("button", `choice-edit' in javascript
    assert 'toggle.append(pencilMark())' in javascript
    assert 'toggle.setAttribute("aria-controls", select.id)' in javascript
    assert 'toggle.setAttribute("aria-expanded", String(opened))' in javascript
    assert 'toggle.setAttribute("aria-label", tf("change_choice", { label }))' in javascript
    assert 'el("select", "choice-select hidden")' in javascript
    assert ".choice-edit" in css
    assert ".row:hover .choice-edit" in css
    assert ".choice-edit:focus-visible" in css
    assert 'departure_runway: ["sid", "sid_transition"]' in javascript
    assert (
        'arrival_runway: ["star", "star_transition", "approach", "approach_transition"]'
        in javascript
    )
    assert 'dot.setAttribute("aria-label", confidenceDescription)' in javascript
    assert 'dot.title = confidenceDescription' in javascript
    assert ".choice-select" in css
    for key in (
        "confidence_high", "confidence_medium", "confidence_low",
        "confidence_none", "change_choice", "change_choice_action",
        "reset_choice_action",
    ):
        assert f"{key}:" in translations
    assert translations.count("reset_choice_action:") == 8


def test_current_flight_trace_is_memory_only_and_still_drawn_on_the_map():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    recorder = javascript[
        javascript.index("function recordCurrentFlightTrail"):
        javascript.index("function recordFlightPoint")
    ]
    aircraft_update = javascript[
        javascript.index("function applyAircraftState"):
        javascript.index("async function pollLive")
    ]

    assert "currentFlightTrail.push" in recorder
    assert "localStorage" not in recorder
    assert "MAP.setTrail(flightTrailPoints(currentFlightTrail))" in javascript
    assert "recordCurrentFlightTrail(aircraft)" in aircraft_update


def test_mcdu_omits_non_automatable_takeoff_performance_editor():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert "function takeoffPerformanceStorageKey(plan)" not in javascript
    assert '"navixav-takeoff-performance"' not in javascript
    assert "function takeoffPerformanceEditor(plan, performance)" not in javascript
    assert '"Performances à saisir dans le MCDU"' not in javascript
    assert "mcduPage(`PERF TO · RWY" not in javascript


def test_mcdu_card_adapts_terminology_to_aircraft_type():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert "function aircraftFmsProfile(plan, loadedTitle = latestAircraft?.title)" in javascript
    assert 'label: "MCDU"' in javascript
    assert 'label: "CDU"' in javascript
    assert 'label: "FMS"' in javascript
    assert "mcduPage(profile.init" in javascript
    assert "mcduPage(profile.departure" in javascript
    assert "mcduPage(profile.arrival" in javascript
    assert "mcduLine(profile.approachTransition" in javascript
    assert 'mcduLine("PAX", String(d.passengers))' in javascript
    assert 'mcduLine("ZFWCG", percentage(d.zfwcg))' in javascript


def test_map_breaks_teleports_and_never_invents_a_direct_route():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    map_javascript = (static / "map.js").read_text(encoding="utf-8")

    assert "const cruise = route.slice(1, -1);" in javascript
    assert "const enroute = cruise.length" in javascript
    assert "function flightTrailPoints(points)" in javascript
    assert "trail.push(null);" in javascript
    assert 'previous.source === "Démonstration"' not in javascript
    assert "haversineNm(previous, point) > plausibleDistanceNm" in javascript
    assert "if (!point)" in map_javascript
    assert "...trail.filter(Boolean).map" in map_javascript


def test_map_shares_one_web_mercator_frame_with_its_tiles():
    """Une seule projection, sinon le fond de carte dérive de la route.

    Le plan de terrain arrive en mètres locaux tangents à l'aérodrome. Tant
    qu'il était dessiné tel quel sous des tuiles Web Mercator, l'écart
    atteignait 14 NM au bout d'une route de 385 NM.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    map_javascript = (static / "map.js").read_text(encoding="utf-8")

    # Le repère monde est celui des tuiles, au rayon des tuiles.
    assert "const EARTH_RADIUS_M = 6378137;" in map_javascript
    assert "const MERCATOR_WORLD_M = 2 * Math.PI * EARTH_RADIUS_M;" in map_javascript
    assert "function project(latitude, longitude)" in map_javascript
    assert "Math.log(Math.tan(Math.PI / 4 + phi / 2))" in map_javascript

    # Le plan de terrain est reconverti à la réception, pas dessiné en local.
    assert "function localToLatLon(origin, point)" in map_javascript
    assert "chart = prepareChart(data);" in map_javascript

    # L'indice de tuile se lit dans le repère monde, sans facteur d'échelle
    # figé à la latitude de l'aérodrome.
    assert "const tileWorldM = MERCATOR_WORLD_M / tileCount;" in map_javascript
    assert "(view.centerX + halfWorld) / tileWorldM" in map_javascript

    # Les longueurs au sol tiennent compte de la dilatation de Mercator.
    assert "function groundRatio(worldY)" in map_javascript
    assert "1 / Math.cosh(worldY / EARTH_RADIUS_M)" in map_javascript
    assert "m * pixelsPerMetre >= target" in map_javascript
    assert "runway.width_m * pixelsPerMetre" in map_javascript

    # Une seule définition : l'interface délègue à la carte.
    assert "return MAP.project(latitude, longitude);" in javascript
    assert "webMercatorPixel" not in map_javascript
    assert "6371000" not in map_javascript


def test_the_map_stays_free_of_the_ground_layout():
    """La carte sert à suivre un vol, pas à rouler.

    Voies, postes et itinéraire de roulage y avaient été ajoutés : sur un grand
    terrain, les milliers de segments et leurs étiquettes couvraient les
    tuiles, la route SID/STAR et l'avion. Tout cela vit désormais dans le plan
    de roulage, qui n'affiche que l'aérodrome.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    map_javascript = (static / "map.js").read_text(encoding="utf-8")

    for absent in (
        "drawTaxiways", "drawParkings", "drawTaxiwayLabels",
        "drawTaxiRoute", "drawHoldShortMarks", "setTaxiPlan", "parkingAt",
    ):
        assert absent not in map_javascript, f"{absent} n'a rien à faire sur la carte"


def test_the_simulator_indicator_distinguishes_pause_from_disconnect():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    styles = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'indicator.classList.toggle("paused", paused)' in javascript
    assert 'aircraft.paused ? t("sim_paused")' in javascript
    assert ".sim-status.paused" in styles
    assert ".live-pill.paused" in styles
    assert translations.count("sim_paused:") == 8
    assert translations.count("sim_paused_title:") == 8


def test_the_ground_view_owns_the_airport_layout():
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")

    assert "function drawTaxiways()" in ground
    assert "function drawParkings()" in ground
    assert "function drawRunways()" in ground
    # Les voies passent sous les pistes : à leur croisement, c'est la piste qui
    # est continue au sol.
    assert ground.index("drawTaxiways();") < ground.index("drawRunways();")


def test_the_ground_view_carries_no_basemap_and_no_flight_route():
    """C'est tout l'objet du module : le fond de carte noyait les voies sous
    les rues de la ville, et la route de vol traversait le terrain sans rien
    apprendre au pilote qui cherche sa piste."""
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")

    for absent in ("tile.openstreetmap.org", "basemap", "MERCATOR", "routeSegments"):
        assert absent not in ground


def test_only_the_taxiways_of_the_route_are_named():
    """Toutes les nommer couvrait le terrain de pastilles — plus de mille à
    Toulouse — et masquait ce qu'on venait y chercher."""
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")

    labels = ground[ground.index("function drawRouteLabels()"):]
    labels = labels[: labels.index("\n  }\n")]
    # Les noms sont pris sur les tronçons de l'itinéraire, jamais sur le plan.
    assert "for (const leg of plan.legs)" in labels
    assert "chart.taxiways" not in labels
    assert "placed.has(leg.name)" in labels


def test_the_taxi_route_is_split_at_the_aircraft():
    """Vert derrière, bleu devant : la bascule suit l'avion, pas le nœud suivant."""
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")

    assert "const ratio = (travelled - walked) / length;" in ground
    assert 'done ? "--taxi-done" : push ? "--taxi-push" : "--taxi-ahead"' in ground
    assert "function drawHoldBars()" in ground


def test_the_ground_progress_comes_from_the_service():
    """Un calcul local en doublon situerait la manœuvre ailleurs que le tracé."""
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert "setProgress(metres)" in ground
    assert "GROUND.setProgress(data.guidance?.fix?.travelled_m ?? 0)" in javascript


def test_the_ground_view_reads_the_local_metres_the_service_sends():
    """Pas de tuiles avec lesquelles s'aligner : aucune reprojection n'est due."""
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert "function toLocal(latitude, longitude)" in ground
    assert "GROUND.setChart(currentChart);" in javascript


def test_a_taxi_plan_never_survives_a_change_of_airport():
    """Sinon l'itinéraire d'un terrain se dessinerait sur le sol d'un autre."""
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    setter = ground[ground.index("setChart(data) {"):]
    setter = setter[: setter.index("},")]
    assert "plan = null;" in setter
    assert "travelled = 0;" in setter
    assert "currentTaxiPlan = null;" in javascript


def test_the_ground_view_has_its_own_tab_and_panel():
    static = Path(desktop.__file__).parent / "web" / "static"
    markup = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert '<button data-tab="ground">' in markup
    assert 'id="panel-ground"' in markup
    assert 'id="ground-canvas"' in markup
    assert "/static/ground.js" in markup
    assert '"ground", "procedures", "flight"' in javascript
    # Le canvas doit être mesuré une fois visible, sinon il reste à zéro.
    assert 'if (name === "map" || name === "ground") window.requestAnimationFrame(refreshVisibleTraffic);' in javascript
    assert 'if (trafficViewVisible("ground")) {\n    GROUND.resize();' in javascript


def test_the_ground_canvas_fills_its_stage_and_stays_decluttered():
    static = Path(desktop.__file__).parent / "web" / "static"
    stylesheet = (static / "app.css").read_text(encoding="utf-8")
    ground = (static / "ground.js").read_text(encoding="utf-8")

    canvas_rule = stylesheet[stylesheet.index("#ground-canvas {"):]
    canvas_rule = canvas_rule[: canvas_rule.index("}")]
    assert "width: 100%;" in canvas_rule
    assert "height: 100%;" in canvas_rule
    assert "touch-action: none;" in canvas_rule
    # MSFS may classify published taxiways as generic paths (LCPH does this for
    # A, B, K, etc.). Named paths stay on the main plan; only anonymous links
    # and stand lead-ins remain behind the Secondary control.
    assert 'taxiway.kind === "parking" || (' in ground
    assert 'taxiway.kind === "path" && !String(taxiway.name || "").trim()' in ground
    assert "secondary && !showSecondaryTaxiways" in ground
    # Screen-space widths stay bounded on large airports.
    assert "Math.min(4.5, (taxiway.width_m || 15) * view.scale * 0.48)" in ground


def test_ground_secondary_taxiways_are_an_opt_in_control():
    static = Path(desktop.__file__).parent / "web" / "static"
    markup = (static / "index.html").read_text(encoding="utf-8")
    ground = (static / "ground.js").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert 'id="ground-secondary"' in markup
    assert 'aria-pressed="false"' in markup
    assert "let showSecondaryTaxiways = false;" in ground
    assert "toggleSecondaryTaxiways()" in ground
    assert 'GROUND.toggleSecondaryTaxiways()' in javascript


def test_ground_uses_an_oriented_metric_background():
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")

    assert "function drawGroundGrid()" in ground
    assert "function drawNorthArrow()" in ground
    assert ground.index("drawGroundGrid();") < ground.index("drawTaxiways();")


def test_departure_taxi_route_is_proposed_from_the_aircraft_position():
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert "nearestParking(state)" in ground
    assert "function maybeRequestAutomaticTaxiRoute(aircraft)" in javascript
    automatic = javascript[javascript.index("function maybeRequestAutomaticTaxiRoute"):]
    automatic = automatic[: automatic.index("\n}")]
    assert 'currentMapRole !== "departure"' in automatic
    assert "nearest.distance_m > 180" in automatic
    assert "requestTaxiRoute(nearest.label)" in automatic


def test_the_taxi_guidance_follows_the_live_positions():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert "async function pollTaxiGuidance(aircraft)" in javascript
    assert "pollTaxiGuidance(aircraft);" in javascript
    assert "/api/ground/${currentIcao}/guidance?" in javascript
    # En vol, il n'y a plus rien à guider au sol.
    assert "if (!aircraft?.on_ground)" in javascript


def test_taxi_ui_uses_the_selected_language_not_backend_french():
    """The service returns semantics; the browser owns display language."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    ground_hud = javascript[javascript.index("function updateGroundHud"):]
    ground_hud = ground_hud[: ground_hud.index("\n}\n")]
    assert "guidance.announce" not in ground_hud
    assert 't("taxi_turn_left")' not in ground_hud  # selected dynamically
    assert '"taxi_turn_left"' in ground_hud
    assert 't("runway_selected")' in ground_hud
    assert 'tf("metres_remaining"' in ground_hud

    # French + English + the six additional supported languages.
    for key in ("tab_ground", "ground_secondary_title", "taxi_turn_left"):
        assert translations.count(f"{key}:") == 8


def test_the_taxi_route_is_only_redrawn_when_it_changed():
    """Le redéposer chaque seconde ramènerait la progression à zéro."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    guard = javascript[javascript.index("async function pollTaxiGuidance"):]
    guard = guard[: guard.index("\n}\n")]
    assert "if (data.recomputed) {" in guard
    assert guard.count("GROUND.setPlan(") == 1


def test_the_last_selected_parking_always_wins():
    """Une ancienne réponse ne doit pas restaurer le premier itinéraire."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    request = javascript[javascript.index("async function requestTaxiRoute"):]
    request = request[: request.index("\n}\n")]
    assert "taxiRouteRequestController?.abort();" in request
    assert "const revision = ++taxiRouteRevision;" in request
    assert "signal: controller.signal" in request
    assert "if (revision !== taxiRouteRevision) return;" in request
    assert 'error?.name === "AbortError"' in request

    guidance = javascript[javascript.index("async function pollTaxiGuidance"):]
    guidance = guidance[: guidance.index("\n}\n")]
    assert "const requestedPlan = currentTaxiPlan;" in guidance
    assert "revision !== taxiRouteRevision || currentTaxiPlan !== requestedPlan" in guidance
    assert "|| taxiRouteRequestController" in guidance


def test_a_guidance_failure_stays_silent():
    """Le signaler chaque seconde couvrirait la carte de bandeaux."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    guard = javascript[javascript.index("async function pollTaxiGuidance"):]
    guard = guard[: guard.index("\n}\n")]
    assert "showBanner" not in guard


def test_dragging_the_ground_view_does_not_select_a_parking():
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")

    assert "function parkingAt(px, py)" in ground
    assert "moved <= 4 && parkingListener" in ground
    # Dézoomé, un poste ne fait que quelques pixels.
    assert "Math.max(11, (parking.radius_m || 15) * view.scale)" in ground


def test_the_ground_view_shows_the_live_ground_speed():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")

    assert 'id="ground-speed"' in html
    # Le bandeau de guidage est réécrit à chaque position : y loger la vitesse
    # relancerait le clignotement du dépassement à chaque seconde.
    assert html.index('id="ground-speed"') > html.index('id="ground-hud"')
    assert "renderTaxiSpeed(aircraft);" in javascript
    assert "renderTaxiSpeed(null);" in javascript
    assert ".ground-speed {" in css
    # Sans chasse fixe, le bandeau tressaute à chaque kt.
    assert "font-variant-numeric: tabular-nums;" in css


def test_the_taxi_speed_alarm_warns_before_it_shouts():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")

    state = javascript[javascript.index("function taxiSpeedState"):]
    state = state[: state.index("\n}\n")]
    assert 'level = "over"' in state
    assert 'level = "caution"' in state
    assert "TAXI_CAUTION_RATIO" in state
    assert "const TAXI_CAUTION_RATIO = 0.9;" in javascript

    assert ".ground-speed.is-caution" in css
    assert ".ground-speed.is-over" in css
    # Le clignotement n'est qu'un renfort : la couleur et le chiffre suffisent.
    assert "@media (prefers-reduced-motion: reduce)" in css


def test_the_taxi_limit_tightens_for_turns_holds_and_the_stand():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")

    limit = javascript[javascript.index("function taxiSpeedLimitKt"):]
    limit = limit[: limit.index("\n}\n")]
    assert "guidance.arrived" in limit
    assert "guidance.hold_short" in limit
    assert 'guidance.next_turn === "left"' in limit
    assert "TAXI_TURN_ZONE_M" in limit
    # Une limite de virage plus haute que la ligne droite ne se déclencherait
    # jamais.
    assert "Math.min(taxiSpeedLimits.turn, straight)" in limit


def test_the_taxi_speed_alarm_stays_silent_on_the_runway():
    """Le décollage se fait à des vitesses qui n'ont rien à voir avec le roulage.

    La déduire de la vitesse ferait taire l'alarme précisément quand elle se
    justifie le plus : c'est la géométrie du terrain qui tranche.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    ground = (static / "ground.js").read_text(encoding="utf-8")

    assert "GROUND.onRunway(aircraft)" in javascript
    assert 'level: "runway"' in javascript
    assert "onRunway(state = aircraft)" in ground
    assert "distanceToSegment" in ground
    assert "runway.width_m || 45) / 2 + 10" in ground


def test_the_taxi_alarm_beep_is_synthesised_and_can_be_muted():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")

    assert 'id="ground-alarm"' in html
    assert '$("ground-alarm").addEventListener' in javascript
    assert "window.AudioContext || window.webkitAudioContext" in javascript
    assert "if (!taxiSpeedLimits.sound) return;" in javascript
    # Un dépassement doit tenir avant le premier bip : une bosse de piste ne
    # déclenche pas l'alarme.
    assert "const TAXI_ALARM_HOLD_MS = 1000;" in javascript
    assert "now - taxiAlarmSince < TAXI_ALARM_HOLD_MS" in javascript

    mute = javascript[javascript.index("async function toggleTaxiAlarmSound"):]
    mute = mute[: mute.index("\n}\n")]
    assert "latestStatus?.remote_client" in mute
    assert "taxi_speed_alarm_sound: taxiSpeedLimits.sound" in mute


def test_taxi_speed_limits_are_a_setting_in_every_language():
    static = Path(desktop.__file__).parent / "web" / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert 'id="settings-taxi-speed"' in html
    assert 'id="settings-taxi-turn-speed"' in html
    assert 'id="settings-taxi-alarm"' in html
    assert "taxi_speed_limit_kt: Number(" in javascript
    assert "applyTaxiSpeedPreferences(" in javascript
    # Un client distant ne lit pas /api/settings : le statut lui porte les
    # limites de l'hôte.
    assert "applyTaxiSpeedPreferences(status);" in javascript

    for key in (
        "ground_alarm",
        "taxi_speed_limit",
        "taxi_speed_over",
        "taxi_speed_runway",
        "taxi_speed_setting",
        "taxi_turn_speed_setting",
        "taxi_speed_alarm_setting",
    ):
        assert translations.count(f"{key}:") == 8


def test_hidden_map_waits_for_a_real_canvas_size_before_loading_tiles():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    map_javascript = (static / "map.js").read_text(encoding="utf-8")

    assert "window.requestAnimationFrame(refreshVisibleTraffic)" in javascript
    assert 'if (trafficViewVisible("map")) {\n    MAP.resize();' in javascript
    assert "canvas.clientWidth <= 0 || canvas.clientHeight <= 0" in map_javascript
    assert "fitPending = true;" in map_javascript
    assert "!Number.isFinite(screenPixelsPerTile)" in map_javascript
    assert "MAX_TILE_RADIUS" in map_javascript


def test_basemap_is_composited_once_so_tiles_show_no_seams():
    """La transparence du fond s'applique au calque, pas à chaque tuile.

    Appliquée tuile par tuile avec un débord d'un pixel, elle se cumulait dans
    le recouvrement — 0,95 au lieu de 0,78 — et dessinait la grille des tuiles.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    map_javascript = (static / "map.js").read_text(encoding="utf-8")

    assert "const basemapLayer = document.createElement(\"canvas\");" in map_javascript
    assert "basemapContext.drawImage(" in map_javascript
    assert "context.drawImage(basemapLayer, 0, 0" in map_javascript
    # Les tuiles se touchent sans se chevaucher.
    assert "Math.floor(screenX + screenPixelsPerTile) - left" in map_javascript
    assert "Math.ceil(screenPixelsPerTile) + 1" not in map_javascript


def test_mobile_reads_the_pc_current_flight_without_rebuilding_it():
    app_source = (
        Path(desktop.__file__).parent / "web" / "app.py"
    ).read_text(encoding="utf-8")
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")

    assert '@app.get("/api/plan/current")' in app_source
    assert '@app.get("/api/weather/current")' in app_source
    assert not remote_allowed("POST", "/api/plan", {})
    assert remote_allowed("GET", "/api/plan/current", {})
    assert 'fetch("/api/plan/current")' in javascript
    assert 'fetch("/api/weather/current",' in javascript
    assert "if (status.remote_client)" in javascript
    assert "await loadCurrentPlan();" in javascript


def test_live_weather_refresh_updates_the_cached_plan(monkeypatch, tmp_path):
    project = Path(desktop.__file__).parent.parent
    import navixav.web.app as web_app

    ofp = web_app.SimBriefClient.from_file(
        project / "tests" / "data" / "ofp_lfst_lfbo.json"
    )
    monkeypatch.setattr(web_app.SimBriefClient, "fetch_latest", lambda _self: ofp)
    store = tmp_path / "navdata.sqlite"
    shutil.copyfile(project / "tests" / "data" / "navdata_test.sqlite", store)
    app = create_app(Settings(
        navdata_store=store,
        metar_source="simbrief",
        simbrief_pilot_id="123456",
    ))

    def endpoint(path, method=None):
        return next(
            route.endpoint
            for route in app.routes
            if route.path == path and (method is None or method in route.methods)
        )

    try:
        plan = endpoint("/api/plan")(PlanRequest())
        monkeypatch.setattr(
            "navixav.web.app.save_user_settings",
            lambda _settings: None,
        )
        endpoint("/api/settings", "PUT")(SettingsRequest(metar_source="live"))
        fresh = AirportWeather(
            icao=plan["departure"]["icao"],
            role="departure",
            source="awc",
            raw_metar=f"{plan['departure']['icao']} 021300Z 09004KT CAVOK",
        )
        captured = {}

        def fake_briefing(_ofp, **options):
            captured.update(options)
            return WeatherBriefing(departure=fresh)

        monkeypatch.setattr("navixav.web.app.build_briefing", fake_briefing)
        result = endpoint("/api/weather/current")()

        assert captured == {"metar_source": "live", "force_live": True}
        assert result["enabled"] is True
        assert result["live"] is True
        assert result["partial"] is False
        assert result["refreshed_at"].endswith("+00:00")
        assert endpoint("/api/plan/current")()["weather"] == result["weather"]
    finally:
        app.state.close_resources()


def test_route_progress_uses_sid_star_and_approach_geometry():
    javascript = (
        Path(desktop.__file__).parent / "web" / "static" / "app.js"
    ).read_text(encoding="utf-8")
    assert "flightGeometry = buildFlightGeometry(plan);" in javascript
    assert "const route = flightGeometry;" in javascript
    assert 'routeStage = null' in javascript
    assert 'null, "star"' in javascript
    assert 'null, "approach"' in javascript
    assert "activeRoutePointIndex + 1" in javascript
    assert "appendProcedureFixes(" in javascript
    assert "arr.star_path" in javascript
    assert "arr.approach_path" in javascript


def test_dispatch_panel_tracks_the_flight_in_real_time():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")
    styles = (static / "app.css").read_text(encoding="utf-8")

    # Le suivi s'alimente sur la boucle live et se repeint toutes les 2 s.
    assert "updateDispatchLive(aircraft);" in javascript
    assert "updateDispatchLive(null);" in javascript
    assert "const DISPATCH_LIVE_INTERVAL_MS = 2000;" in javascript

    # Les relevés viennent de SimConnect, jamais d'un service distant.
    engine = javascript[javascript.index("function ingestDispatchSample(aircraft)"):]
    engine = engine[: engine.index("\nfunction setDispatchLiveCell(")]
    assert "configuration?.fuel_total_kg" in engine
    assert "configuration?.total_weight_kg" in engine
    assert "fetch(" not in engine

    # Le temps est compté en secondes simulées : un vol accéléré ne doit pas
    # multiplier la consommation horaire affichée.
    assert "simulation_rate" in engine
    assert "state.sim_seconds += (elapsedMs / 1000) * rate;" in engine

    cells = javascript[javascript.index("function renderDispatchLiveCells(aircraft)"):]
    cells = cells[: cells.index("\nfunction updateDispatchLive(")]
    panel = javascript[javascript.index("function renderDispatch(plan)"):]
    panel = panel[: panel.index("function renderAircraft(plan,")]
    # Chaque cellule mise à jour doit exister dans le panneau construit.
    for identifier in (
        "dispatch-live-block", "dispatch-live-onboard", "dispatch-live-burn",
        "dispatch-live-flow", "dispatch-live-landing-fuel", "dispatch-live-tow",
        "dispatch-live-ldw", "dispatch-live-ete", "dispatch-live-block-time",
        "dispatch-live-distance",
    ):
        assert f'"{identifier}"' in cells
        assert f'"{identifier}"' in panel

    # Le carburant projeté sous la réserve finale est une alerte, pas une nuance.
    assert "landingFuelStatus = \"danger\"" in cells
    assert "landingWeightStatus = \"danger\"" in cells
    assert '.stat[data-live-status="danger"]' in styles

    for key in (
        "dispatch_live_title", "dispatch_live_hint", "dispatch_live_waiting",
        "dispatch_live_ground", "dispatch_live_airborne", "dispatch_live_arrived",
        "dispatch_actual", "dispatch_projected", "dispatch_loaded",
        "dispatch_burned", "dispatch_measured", "dispatch_remaining",
        "dispatch_elapsed", "dispatch_flown", "dispatch_as_planned",
        "dispatch_onboard_note",
    ):
        assert f"{key}:" in translations
        # Les états du bandeau passent par une variable : seul le libellé compte.
        assert f'"{key}"' in javascript


def test_dispatch_and_aircraft_panels_follow_the_selected_language():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    dispatch = javascript[javascript.index("function renderDispatch(plan)"):]
    dispatch = dispatch[: dispatch.index("function renderAircraft(plan,")]
    aircraft = javascript[javascript.index("function renderAircraft(plan,"):]
    aircraft = aircraft[: aircraft.index("function mcduLine(")]

    for french in (
        "Aucune donnée de dispatch", "Charge marchande", "Réserve finale",
        "Restant à l", "Conso horaire", "Distances et temps", "Orthodromie",
        "Temps de vol", "Immatriculation", "Plan de vol OACI", "bagages",
        "de fret", "capacité ", "composante ",
    ):
        assert french not in dispatch
    for french in (
        "Appareil utilisé", "Type inconnu", "Équipement de bord",
        "Profil de montée", "Masse à vide", "Capacité carburant",
        "codes déclarés dans le plan de vol SimBrief",
    ):
        assert french not in aircraft

    # Les identifiants aéronautiques se lisent tels quels dans toutes les langues.
    for identifier in ("ZFW", "SELCAL", "Cost index"):
        assert f'"{identifier}"' in dispatch
    for identifier in ("MZFW", "MTOW", "MLW"):
        assert f'"{identifier}"' in aircraft

    for key in (
        "dsp_empty", "dsp_group_weights", "dsp_group_fuel", "dsp_payload",
        "dsp_reserve", "dsp_landing_fuel", "dsp_fuel_flow", "dsp_bags",
        "dsp_cargo_note", "dsp_max", "dsp_capacity_note", "dsp_wind_component",
        "dsp_atc_flightplan", "acf_kicker", "acf_flight", "acf_oew",
        "acf_equipment_note", "acf_planned_passengers",
    ):
        assert f"{key}:" in translations
        assert f'"{key}"' in javascript


def test_aircraft_panel_follows_the_aircraft_loaded_in_msfs():
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    panel = javascript[javascript.index("function aircraftPhotoAsset(plan"):]
    panel = panel[: panel.index("function mcduLine(")]
    live = javascript[javascript.index("function applyAircraftState(aircraft)"):]
    live = live[: live.index("async function pollLive()")]

    assert 'const loadedTitle = String(aircraft?.title || "").trim();' in panel
    assert 'title.append(el("h2", null, loadedTitle || plannedTitle' in panel
    assert 'renderAircraft(currentPlan, aircraft);' in live
    assert 'aircraftPhotoAsset(plan, aircraft)' in panel
    assert '/^[A-Z0-9]{4}$/.test(token)' in panel
    assert 'acf_planned_simbrief' in panel
    assert translations.count("acf_loaded_msfs:") == 8
    assert translations.count("acf_planned_simbrief:") == 8


def test_long_aircraft_equipment_codes_stay_inside_their_card():
    css = (
        Path(desktop.__file__).parent / "web" / "static" / "app.css"
    ).read_text(encoding="utf-8")

    stat = css[css.index(".stat {"):css.index(".stat-label {")]
    value = css[css.index(".stat-value {"):css.index(".stat-note {")]
    assert "min-width: 0;" in stat
    assert "overflow-wrap: anywhere;" in value


def test_constraints_charts_and_mcdu_panels_follow_the_selected_language():
    """Ces trois modules affichaient encore leurs libellés en dur, en français."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    constraints = javascript[javascript.index("function constraintTable("):]
    constraints = constraints[: constraints.index("/* -------------------------------------------------------------- dispatch */")]
    charts = javascript[javascript.index("function siaApproachCard(plan)"):]
    charts = charts[: charts.index("function loadedAircraftMaker(title)")]
    mcdu = javascript[javascript.index("function renderMcdu(plan)"):]
    mcdu = mcdu[: mcdu.index("/* ------------------------------------------------------------------ carte */")]

    for french in (
        "Aucune contrainte", "Repère", "Vitesse", "Ne pas descendre",
        "Profil vertical", "Axe LOC", "Interception", "remise de gaz",
        "minima officiels",
    ):
        assert french not in constraints
    for french in (
        "Source officielle", "Carte d", "Recherche", "Indisponible",
        "Cartes des aérodromes", "Afficher le PDF", "nouvel onglet",
        "Calque", "Catégorie", "Mémoriser",
    ):
        assert french not in charts
    for french in ("Fiche ", "sortie de la SID", "entrée de STAR", "À confirmer"):
        assert french not in mcdu

    # Les rubriques du catalogue AIS servent au classement : le service les
    # publie en français, l'interface ne traduit que l'affichage.
    assert 'chart.category === "Départs SID"' in javascript
    assert "chartCategory(chart.category)" in javascript
    assert 'role === "departure"' in javascript

    for key in (
        "cst_empty", "cst_fix", "cst_speed", "cst_not_below", "cst_maintain",
        "cst_sid", "cst_approach", "vprof_kicker", "vprof_loc", "vprof_intercept",
        "vprof_intercept_note", "vprof_empty", "vprof_missed", "vprof_caution",
        "chart_kicker", "chart_title", "chart_intro", "chart_document",
        "chart_show_pdf", "chart_open_tab", "chart_overlay",
        "chart_overlay_available", "chart_overlay_missing", "sia_kicker",
        "sia_title", "sia_use_values", "sia_extraction_caution", "min_kicker",
        "min_title", "min_field", "min_dh", "min_altitude", "min_rvr",
        "min_save", "mcdu_kicker", "mcdu_profile_note", "mcdu_sid_exit",
        "mcdu_star_entry", "mcdu_confirm",
    ):
        assert f"{key}:" in translations
        assert f'"{key}"' in javascript

    # Les libellés que le service compose sont traduits dans i18n.js même.
    for key in (
        "cst_between", "chart_cat_iac", "chart_cat_sid", "chart_cat_star",
        "chart_cat_airport", "chart_cat_visual", "chart_cat_other",
    ):
        assert f"{key}:" in translations
        assert f'"{key}"' in translations


def test_the_taxi_labels_of_the_service_are_translated_for_display():
    """« porte V 6 » et « attente 24 » viennent du service, en français."""
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    ground = (static / "ground.js").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    assert "groundLabel," in translations
    assert "window.I18N.groundLabel(parking.label)" in ground
    # La sélection et la requête d'itinéraire gardent l'étiquette d'origine.
    assert "parking.label === selected" in ground
    assert "parking: requestedPlan.parking.label," in javascript

    hud = javascript[javascript.index("function updateGroundHud"):]
    hud = hud[: hud.index("\n}\n")]
    assert "groundLabel(currentTaxiPlan.parking?.label)" in hud
    assert "currentTaxiPlan.summary.map(groundLabel)" in hud

    for key in (
        "gnd_hold_short", "gnd_gate", "gnd_gate_small", "gnd_parking",
        "gnd_ramp_ga", "gnd_deicing",
    ):
        assert f"{key}:" in translations


def test_the_pushback_is_drawn_and_announced_apart_from_the_taxi():
    """Le repoussage n'est pas un roulage : il se lit comme tel.

    Même ligne de guidage, mais parcourue en marche arrière derrière un
    tracteur : la tracer et l'annoncer comme une voie de circulation ferait
    croire au pilote qu'il doit avancer.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    ground = (static / "ground.js").read_text(encoding="utf-8")
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")
    translations = (static / "i18n.js").read_text(encoding="utf-8")

    # Couleur et pointillé propres, et aucun nom de voie sur ce tronçon.
    assert 'const push = leg.kind === "pushback";' in ground
    assert 'push ? "--taxi-push" : "--taxi-ahead"' in ground
    assert '["stand", "pushback", "join"].includes(leg.kind)' in ground
    assert "--taxi-push:" in css
    assert ".ground-hud .ground-call.is-push" in css

    # Le bandeau l'annonce tant que l'avion n'a pas quitté la ligne de guidage.
    hud = javascript[javascript.index("function updateGroundHud"):]
    hud = hud[: hud.index("\n}\n")]
    assert "const pushback = currentTaxiPlan.pushback;" in hud
    assert "!(travelled >= pushback.distance_m)" in hud

    # Le cap suffit et se dit dans les huit langues ; le côté du mouvement,
    # lui, n'existe pas dans la phraséologie française.
    for key in ("taxi_pushback", "taxi_pushback_heading"):
        assert translations.count(f"{key}:") == 8
    assert "taxi_pushback_left" not in translations
    assert "taxi_pushback_right" not in translations
    # L'étape de l'enchaînement se traduit comme les autres libellés de roulage.
    assert '["repoussage", "gnd_pushback"]' in translations


def test_the_cache_notice_shows_that_something_is_happening():
    """Remplir le cache MSFS dure des dizaines de secondes.

    Un texte immobile pendant tout ce temps laisse croire que l'application a
    lâché. La piste animée dit le contraire — sans prétendre savoir où en est
    la lecture, ce que le service ignore lui-même.
    """
    static = Path(desktop.__file__).parent / "web" / "static"
    javascript = (static / "app.js").read_text(encoding="utf-8")
    css = (static / "app.css").read_text(encoding="utf-8")

    assert 'showBanner("info", t("cache_title"), [t("cache_body")], { busy: true });' in javascript
    assert "function bannerProgress()" in javascript
    assert 'banner.setAttribute("aria-busy", String(busy));' in javascript

    # Aucune barre de pourcentage : la progression est indéterminée, et en
    # inventer une mentirait sur ce qui reste à lire.
    progress = javascript[javascript.index("function bannerProgress"):][:400]
    assert "%" not in progress

    assert ".banner.is-busy" in css
    assert "@keyframes banner-plane" in css
    # La traînée est portée par l'avion : animées à part, les deux dérivaient.
    assert ".banner-plane::before" in css
    # Une animation en boucle n'est pas une information.
    reduced = css[css.index("@media (prefers-reduced-motion: reduce)"):]
    assert ".banner-plane { animation: none;" in reduced


def test_voice_announcements_may_play_before_any_click(monkeypatch):
    """Une alarme levée fenêtre au second plan ne doit pas rester muette."""
    monkeypatch.setenv(desktop.WEBVIEW2_ARGUMENTS_VARIABLE, "--lang=fr")

    desktop.allow_audio_without_gesture()
    desktop.allow_audio_without_gesture()

    arguments = desktop.os.environ[desktop.WEBVIEW2_ARGUMENTS_VARIABLE].split()
    assert arguments[0] == "--lang=fr"
    assert "--autoplay-policy=no-user-gesture-required" in arguments
    # pywebview passe celui-ci : la variable remplace ses arguments.
    assert "--disable-features=ElasticOverscroll" in arguments
    assert len(arguments) == len(set(arguments))


def test_the_offline_atc_listen_button_never_waits_for_live_synthesis():
    static = Path(desktop.__file__).parent / "web" / "static"
    application = (static / "app.js").read_text(encoding="utf-8")
    tower = (static / "tower.js").read_text(encoding="utf-8")

    opening = application[application.index("async function openSettings()") :]
    opening = opening[: opening.index("\n}")]
    assert opening.index("prepareTowerTest();") < opening.index('fetch("/api/settings")')
    assert "TOWER.prepareTest(towerTestContext());" in application
    prepare_method = tower[tower.index("prepareTest(context)") :]
    prepare_method = prepare_method[: prepare_method.index("\n    },")]
    assert 'prepareRecorded("takeoff", context, lang)' in prepare_method

    test_method = tower[tower.index("async test(context)") :]
    test_method = test_method[: test_method.index("\n    },")]
    assert 'prepare("takeoff", context, lang)' in test_method
    assert 'entry.ready && transmitBuffer(entry.buffer, "takeoff")' in test_method
    assert 'transmitRecorded("takeoff", context, lang)' in test_method
    assert "await entry.promise" not in test_method
