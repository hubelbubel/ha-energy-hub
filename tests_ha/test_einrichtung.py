"""Schritt „Photovoltaik“ der Einrichtung und der Einstellungen in einem echten Home Assistant."""
from __future__ import annotations

from typing import Any

import custom_components.energy_hub  # noqa: F401 - damit Home Assistant diesen Ordner nimmt
import pytest
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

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
        result["flow_id"], {"surplus_source": "grid", "surplus_without_wallbox": False}
    )
    assert result["type"] == "create_entry"
    assert entry.options["surplus_source"] == "grid"
    assert entry.options["surplus_without_wallbox"] is False
    assert "ent_pv_surplus" not in entry.options
