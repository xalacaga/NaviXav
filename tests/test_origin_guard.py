"""Une page web ouverte sur le PC ne doit pas pouvoir commander NaviXav."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from navixav.config import Settings
from navixav.web.app import create_app
from navixav.web.origin_guard import foreign_request, trusted_host

LOCAL = "127.0.0.1:8765"


@pytest.mark.parametrize("host", [
    None, LOCAL, "localhost:8765", "[::1]:8765", "192.168.1.20:8765", "pc-salon:8765", "pc.local",
])
def test_the_hosts_a_pilot_really_uses_are_trusted(host):
    assert trusted_host(host)


@pytest.mark.parametrize("host", ["evil.example", "127.0.0.1.evil.example:8765", "local.example", ":8765"])
def test_a_public_domain_rebound_to_this_pc_is_refused(host):
    assert not trusted_host(host)


@pytest.mark.parametrize("headers", [
    {},
    {"sec-fetch-site": "none"},
    {"sec-fetch-site": "same-origin", "origin": f"http://{LOCAL}"},
])
def test_the_interface_and_local_tools_are_accepted(headers):
    assert not foreign_request("/api/settings", {"host": LOCAL, **headers})


@pytest.mark.parametrize("headers", [
    {"origin": "https://evil.example"},
    {"origin": "null"},
    {"origin": "http://127.0.0.1:3000"},
    # Une balise <img> n'envoie aucune origine.
    {"sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors"},
])
def test_another_site_is_refused(headers):
    assert foreign_request("/api/aircraft/photo", {"host": LOCAL, **headers})


def test_the_msfs_panel_keeps_its_access_but_a_web_page_does_not():
    path = "/api/panel/traffic/on"
    for headers in ({}, {"origin": "coui://html_ui"},
                    {"origin": "coui://html_ui", "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors"}):
        assert not foreign_request(path, {"host": LOCAL, **headers})
    assert foreign_request(path, {"host": LOCAL, "origin": "https://evil.example"})
    assert foreign_request(path, {"host": LOCAL, "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors"})


def test_the_chartfox_sign_in_can_still_come_back():
    headers = {"host": LOCAL, "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate"}
    assert not foreign_request("/oauth/chartfox/callback", headers)


def test_the_service_applies_the_guard(traffic_endpoint_environment):
    app = create_app(Settings(metar_source="simbrief"))
    stopped = []
    app.state.request_shutdown = lambda: stopped.append(True)
    try:
        client = TestClient(app, client=("127.0.0.1", 50000), base_url=f"http://{LOCAL}")
        assert client.post("/api/shutdown", headers={"Origin": "https://evil.example"}).status_code == 403
        assert client.get("/api/settings", headers={"Host": "evil.example"}).status_code == 403
        assert client.get("/api/settings", headers={"Origin": f"http://{LOCAL}"}).status_code == 200
        assert not stopped
    finally:
        app.state.close_resources()
