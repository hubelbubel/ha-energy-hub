"""Diagnose in einem echten Home Assistant (Ordner getrennt von tests/, dort steht fake_ha.py).

Aufruf: pip install -r requirements_ha.lock, dann pytest tests_ha -q
"""
from __future__ import annotations

from typing import Any

import custom_components.energy_hub  # noqa: F401 - damit Home Assistant diesen Ordner nimmt
import pytest
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.components.diagnostics import get_diagnostics_for_config_entry

W = {"unit_of_measurement": "W", "device_class": "power", "state_class": "measurement"}


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(recorder_mock: Any, enable_custom_integrations: Any) -> None:
    """Die Integration aus custom_components laden, mit Recorder."""


async def test_diagnose(hass: HomeAssistant, hass_client: Any) -> None:
    hass.states.async_set("sensor.ueberschuss", "2500", W)
    hass.states.async_set("binary_sensor.verdichter", "on")
    entry = MockConfigEntry(
        domain="energy_hub",
        options={
            "ent_pv_surplus": "sensor.ueberschuss",
            "ent_compressor": "binary_sensor.verdichter",
            "ent_dhw": "sensor.gibt_es_nicht",
            "notify_service": "mobile_app_anna",
        },
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    await entry.runtime_data._async_tick(dt_util.now())
    await hass.async_block_till_done()
    result = await get_diagnostics_for_config_entry(hass, hass_client, entry)
    assert not [k for k, v in result.items() if isinstance(v, dict) and "fehler" in v]
    assert result["momentbild"]["state"]["inputs"]["surplus_w"] == 2500
    assert result["regler"]["messwerte"]["surplus_w"] == 2500
    assert result["regler"]["entscheidung"]["reason"]
    assert result["regler"]["einstellungen"]["boost_on_w"]
    assert result["regler"]["ueberschuss_messungen"]["surplus"]
    gewaehlt = {e["entity_id"]: e for e in result["gewaehlte_entitaeten"]}
    assert gewaehlt["sensor.ueberschuss"]["zustand"] == "2500"
    assert gewaehlt["sensor.gibt_es_nicht"]["fehlt"] is True
    assert "sensor.ueberschuss" in result["verlauf"]
    assert result["regler"]["benachrichtigung"] == {"eingerichtet": True, "dienst_vorhanden": False}
    assert "mobile_app_anna" not in str(result["options"])
