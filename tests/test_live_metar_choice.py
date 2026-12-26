"""Le réglage « METAR en direct » commande aussi le choix de piste."""

from __future__ import annotations

import json
import sqlite3

import pytest

from navixav.config import Settings, load_user_settings
from navixav.navdata import msfs_store
from navixav.planner import engine as engine_module
from navixav.planner.engine import CompletionEngine
from navixav.weather.metar import parse_wind

OFP_METAR = "LFBO 250600Z 14010KT CAVOK 10/05 Q1013"
LIVE_METAR = "LFBO 251200Z 32018KT CAVOK 12/04 Q1009"


def _engine(monkeypatch, live, **settings):
    calls = []
    monkeypatch.setattr(engine_module, "fetch_metar", lambda icao: calls.append(icao) or live)
    return CompletionEngine(None, Settings(**settings)), calls


@pytest.mark.parametrize("settings", [
    {"metar_source": "live"}, {"metar_source": "awc"}, {"metar_source": "simbrief", "plan_source": "msfs"},
])
def test_a_live_setting_uses_the_current_observation(monkeypatch, settings):
    engine, _ = _engine(monkeypatch, LIVE_METAR, **settings)
    assert engine._wind_for("LFBO", None, OFP_METAR).direction_deg == 320
    assert engine._live_metars == {"LFBO"}


def test_an_unreachable_service_falls_back_on_the_ofp_after_one_attempt(monkeypatch):
    engine, calls = _engine(monkeypatch, None, metar_source="live")
    assert engine._wind_for("LFBO", None, OFP_METAR).direction_deg == 140
    assert calls == ["LFBO"] and engine._warnings and not engine._live_metars


def test_the_simbrief_setting_never_calls_the_service(monkeypatch):
    engine, calls = _engine(monkeypatch, LIVE_METAR, metar_source="simbrief")
    assert engine._wind_for("LFBO", None, OFP_METAR).direction_deg == 140
    assert calls == []


@pytest.mark.parametrize("trend", ["BECMG 24025G40KT", "TEMPO 24025KT", "RMK 24025KT"])
def test_a_trend_wind_is_not_the_observed_wind(trend):
    wind = parse_wind(f"LFBO 251200Z /////KT 9999 Q1013 {trend}")
    assert (wind.direction_deg, wind.speed_kt, wind.qnh_hpa) == (None, None, 1013)


def test_one_invalid_setting_does_not_erase_the_others(tmp_path):
    path = tmp_path / "user_settings.json"
    path.write_text(json.dumps({
        "simbrief_pilot_id": "123", "max_tailwind_kt": None, "metar_source": "inconnu",
    }), encoding="utf-8")
    loaded = load_user_settings(Settings(), path)
    assert (loaded.simbrief_pilot_id, loaded.max_tailwind_kt, loaded.metar_source) == ("123", 10, "simbrief")


def test_a_damaged_settings_file_is_set_aside(tmp_path):
    path = tmp_path / "user_settings.json"
    path.write_text('{"simbrief_pilot_id": "12', encoding="utf-8")
    assert load_user_settings(Settings(), path) == Settings()
    assert not path.exists()
    assert "simbrief_pilot_id" in (tmp_path / "user_settings.corrupt.json").read_text(encoding="utf-8")


def test_reopening_a_current_store_writes_nothing(tmp_path):
    path = tmp_path / "navixav.sqlite"
    msfs_store.connect(path).close()
    before = path.read_bytes()
    writer = sqlite3.connect(path)
    writer.execute("BEGIN IMMEDIATE")  # un import en cours tient le verrou
    try:
        msfs_store.connect(path).close()
    finally:
        writer.rollback()
        writer.close()
    assert path.read_bytes() == before


def test_a_store_missing_a_table_is_completed(tmp_path):
    path = tmp_path / "navixav.sqlite"
    connection = msfs_store.connect(path)
    connection.execute("DROP TABLE airway_segment")
    connection.commit()
    connection.close()
    connection = msfs_store.connect(path)
    assert connection.execute("SELECT COUNT(*) FROM airway_segment").fetchone()[0] == 0
    connection.close()
