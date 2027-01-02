"""Einrichtung, Einstellungen und Prioritätenliste in einem echten Home Assistant."""
from __future__ import annotations

import json
from typing import Any

import custom_components.energy_hub  # noqa: F401 - damit Home Assistant diesen Ordner nimmt
import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_mock_service

W = {"unit_of_measurement": "W"}


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations: Any) -> None:
    """Die Integration aus custom_components laden."""


def _vorgabe(result: Any, key: str) -> Any:
    return next(k.default() for k in result["data_schema"].schema if k == key)


async def _pv(hass: HomeAssistant, entry: MockConfigEntry) -> Any:
    options = hass.config_entries.options
    result = await options.async_init(entry.entry_id)
    return await options.async_configure(result["flow_id"], {"next_step_id": "pv"})


async def test_ersteinrichtung_schlaegt_den_netzanschluss_vor(hass: HomeAssistant) -> None:
    hass.states.async_set("sensor.netz", "-1000", W)
    flow = hass.config_entries.flow
    result = await flow.async_init("energy_hub", context={"source": "user"})
    result = await flow.async_configure(result["flow_id"], {})
    result = await flow.async_configure(result["flow_id"], {"ent_grid_power": "sensor.netz"})
    assert result["step_id"] == "pv"
    assert _vorgabe(result, "surplus_source") == "grid"
    result = await flow.async_configure(result["flow_id"], {})
    assert result["step_id"] == "inverter"


async def test_bestehender_sensor_bleibt_bis_zum_umstellen(hass: HomeAssistant) -> None:
    entry = MockConfigEntry(domain="energy_hub", options={"ent_pv_surplus": "sensor.alt"})
    entry.add_to_hass(hass)
    result = await _pv(hass, entry)
    assert _vorgabe(result, "surplus_source") == "sensor"
    options = hass.config_entries.options
    result = await options.async_configure(result["flow_id"], {"surplus_source": "grid"})
    assert result["errors"] == {"surplus_source": "grid_required"}

    hass.config_entries.async_update_entry(entry, options={**entry.options, "ent_grid_power": "sensor.netz"})
    result = await _pv(hass, entry)
    result = await options.async_configure(
        result["flow_id"], {"surplus_source": "grid"}
    )
    assert result["type"] == "create_entry"
    assert entry.options["surplus_source"] == "grid"
    assert "ent_pv_surplus" not in entry.options


@pytest.fixture
def expected_lingering_timers() -> bool:
    return True


async def test_vorrang_legt_entitaeten_an_und_raeumt_sie_weg(hass: HomeAssistant, hass_ws_client: Any) -> None:
    """Eintrag über das Panel anlegen, umbenennen, abschalten, löschen; Wallbox über die Entitäten bedienen."""
    hass.config.language = "de"
    assert await async_setup_component(hass, "http", {})
    hass.states.async_set("sensor.netz", "-2000", W)
    hass.states.async_set("input_boolean.bad", "off")
    gesendet = async_mock_service(hass, "mqtt", "publish")
    entry = MockConfigEntry(
        domain="energy_hub", options={"ent_grid_power": "sensor.netz", "surplus_source": "grid", "goe_topic": "123456"}
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)

    async def ruf(**msg: Any) -> Any:
        await client.send_json_auto_id(msg)
        antwort = await client.receive_json()
        await hass.async_block_till_done()
        return antwort

    neu = {"kind": "switch", "name": "Badheizung", "switch_entity": "input_boolean.bad", "power_w": 1000}
    antwort = await ruf(type="energy_hub/priority_save", entry=neu)
    assert antwort["success"], antwort
    load_id = antwort["result"]
    assert hass.states.get("switch.energy_hub_badheizung").state == "on"
    assert hass.states.get("binary_sensor.energy_hub_badheizung_bei_uberschuss").state == "off"

    antwort = await ruf(type="energy_hub/priority_save", entry={**neu, "id": load_id, "name": "Bad", "power_w": 1200})
    assert hass.states.get("switch.energy_hub_badheizung").attributes["friendly_name"] == "Energy Hub Bad"
    antwort = await ruf(type="energy_hub/priority_save", entry={"kind": "switch", "name": "Ohne Schalter"})
    assert not antwort["success"] and "Entität" in antwort["error"]["message"]

    async def dienst(domain: str, service: str, entity_id: str, **data: Any) -> None:
        await hass.services.async_call(domain, service, {"entity_id": entity_id, **data}, blocking=True)

    await dienst("switch", "turn_off", "switch.energy_hub_badheizung")
    assert hass.states.get("switch.energy_hub_badheizung").state == "off"
    await dienst("switch", "turn_on", "switch.energy_hub_wallbox_nach_uberschuss")
    await dienst("number", "set_value", "number.energy_hub_anpassung_ladeleistung", value=300)
    assert json.loads(gesendet[-1].data["payload"])["pGrid"] == -2300
    assert gesendet[-1].data["topic"] == "go-eCharger/123456/ids/set"
    assert float(hass.states.get("sensor.energy_hub_netzwert_fur_go_e").state) == -2300

    assert (await ruf(type="energy_hub/priority_move", entry_id=load_id, step=-1))["success"]
    assert (await ruf(type="energy_hub/priority_delete", entry_id=load_id))["success"]
    assert hass.states.get("switch.energy_hub_badheizung") is None
    assert hass.states.get("binary_sensor.energy_hub_badheizung_bei_uberschuss") is None
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_hinweis_auf_die_flanschheizung_bis_zum_ausschalten(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    alt = {"actuator": "smart_grid", "strong_enabled": True, "opt_strong": "strong_boost"}
    entry = MockConfigEntry(domain="energy_hub", options=alt)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    issues = ir.async_get(hass)
    assert issues.async_get_issue("energy_hub", "strong_heater")

    for anders in ({"strong_enabled": False}, {"actuator": "dry_run"}, {"opt_strong": "Stufe 2"}):
        hass.config_entries.async_update_entry(entry, options=alt)
        await hass.async_block_till_done()
        assert issues.async_get_issue("energy_hub", "strong_heater")
        hass.config_entries.async_update_entry(entry, options={**alt, **anders})
        await hass.async_block_till_done()
        assert issues.async_get_issue("energy_hub", "strong_heater") is None, anders
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_handbetrieb_ueber_das_panel_hat_eine_obergrenze(hass: HomeAssistant, hass_ws_client: Any) -> None:
    """Gleiche Grenzen wie beim Dienst: 1 Minute bis 7 Tage; ohne Angabe gilt er bis zum Beenden."""
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain="energy_hub", options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)
    for minuten, ok in ((0, False), (1e9, False), (7 * 24 * 60, True), (None, True)):
        await client.send_json_auto_id({"type": "energy_hub/set_override", "mode": "normal", "minutes": minuten})
        assert (await client.receive_json())["success"] is ok, minuten
    assert await hass.config_entries.async_unload(entry.entry_id)
