"""Une tablette consulte NaviXav ; les commandes restent au PC."""

from __future__ import annotations

import re

import pytest
from fastapi.testclient import TestClient

from navixav.config import Settings
from navixav.web.app import create_app
from navixav.web.remote_access import _COMMANDS, _READABLE, remote_allowed

TABLET = ("192.168.1.20", 50000)


@pytest.fixture
def app(traffic_endpoint_environment):
    application = create_app(Settings(metar_source="simbrief", lan_enabled=True))
    yield application
    application.state.close_resources()


@pytest.mark.parametrize("path", [
    "/", "/static/app.js", "/api/status", "/api/live", "/api/fms", "/api/plan/current",
    "/api/ground/LFBO/route", "/api/charts/airport/LFBO", "/api/aircraft/documents/abc/search",
])
def test_a_tablet_can_follow_the_flight(path):
    assert remote_allowed("GET", path, {})


@pytest.mark.parametrize("method, path", [
    ("GET", "/api/settings"), ("PUT", "/api/settings"), ("POST", "/api/plan"),
    ("POST", "/api/shutdown"), ("POST", "/api/update/install"), ("POST", "/api/voice-engine/install"),
    ("PUT", "/api/logbook"), ("DELETE", "/api/logbook"), ("GET", "/api/panel/traffic/on"),
    ("POST", "/api/pmdg/licence"), ("GET", "/oauth/chartfox/callback"), ("GET", "/api/docs"),
    ("GET", "/api/status/extra"), ("GET", "/api/a-future-route"), ("POST", "/api/a-future-route"),
])
def test_everything_else_is_kept_for_the_pc(method, path):
    assert not remote_allowed(method, path, {})


def test_parameters_cannot_widen_the_access():
    assert remote_allowed("GET", "/api/charts/airport/LFBO", {"source": "auto"})
    assert not remote_allowed("GET", "/api/charts/airport/LFBO", {"source": " ChartFox "})
    assert not remote_allowed("GET", "/api/charts/document", {"provider": "chartfox"})
    assert remote_allowed("GET", "/api/aircraft/photo", {"icao": "A320", "community": ""})
    assert not remote_allowed("GET", "/api/aircraft/photo", {"community": r"\\server\share"})


def test_every_listed_path_is_a_real_route(app):
    """Une route renommée ne doit pas laisser une entrée morte dans la liste."""
    routes = {(re.sub(r"\{[^}]+\}", "{}", route.path), method)
              for route in app.routes for method in getattr(route, "methods", None) or ()}
    for path in set(_READABLE) - {"/favicon.ico"}:
        assert (path, "GET") in routes, path
    for path in _COMMANDS:
        assert (path, "POST") in routes, path


def test_the_service_applies_the_list(app):
    tablet = TestClient(app, client=TABLET, base_url="http://192.168.1.10:8765")
    assert tablet.get("/").status_code == 200
    assert tablet.get("/api/status").json()["remote_client"] is True
    assert tablet.get("/api/camera/status").status_code == 200
    for path in ("/api/settings", "/api/docs", "/openapi.json", "/api/%73ettings", "//api/settings"):
        assert tablet.get(path).status_code == 403, path
    pc = TestClient(app, client=("127.0.0.1", 50000), base_url="http://127.0.0.1:8765")
    assert pc.get("/api/settings").status_code == 200
