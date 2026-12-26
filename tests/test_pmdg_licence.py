"""Contrat PMDG : affiché et accepté avant toute lecture du CDU par le SDK."""

from __future__ import annotations

from navixav.live.pmdg_licence import LICENCE_FILE, PmdgLicence


def _install(tmp_path, text="PMDG EULA v1"):
    package = tmp_path / "Community" / "pmdg-aircraft-739"
    (package / "Documentation").mkdir(parents=True)
    (package / LICENCE_FILE).write_text(text, encoding="utf-8")
    return PmdgLicence(roots=[tmp_path], acceptance_file=tmp_path / "accepted.json")


def test_no_pmdg_installed_means_nothing_to_accept(tmp_path):
    licence = PmdgLicence(roots=[tmp_path], acceptance_file=tmp_path / "accepted.json")
    assert licence.status().installed is False
    assert licence.allowed() is False


def test_the_agreement_is_read_from_the_aircraft_and_not_accepted_by_default(tmp_path):
    licence = _install(tmp_path)
    shown = licence.status(with_text=True)
    assert shown.installed is True
    assert shown.text == "PMDG EULA v1"
    assert licence.allowed() is False


def test_acceptance_is_bound_to_the_text_displayed(tmp_path):
    licence = _install(tmp_path)
    shown = licence.status(with_text=True)

    assert licence.accept("not-the-displayed-text") is False
    assert licence.accept(shown.sha256) is True
    assert PmdgLicence(roots=[tmp_path], acceptance_file=tmp_path / "accepted.json").allowed()

    # A new agreement must be accepted again.
    (tmp_path / "Community" / "pmdg-aircraft-739" / LICENCE_FILE).write_text(
        "PMDG EULA v2 - changed", encoding="utf-8")
    assert PmdgLicence(roots=[tmp_path], acceptance_file=tmp_path / "accepted.json").allowed() is False


def test_acceptance_can_be_withdrawn(tmp_path):
    licence = _install(tmp_path)
    licence.accept(licence.status().sha256)
    licence.revoke()
    assert licence.allowed() is False
