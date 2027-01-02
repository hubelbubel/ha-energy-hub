"""Morgenbriefing in einem echten Home Assistant: Prognose-Schnittstelle und Langzeitstatistik."""
from __future__ import annotations

import io
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import custom_components.energy_hub  # noqa: F401 - damit Home Assistant diesen Ordner nimmt
import pytest
from PIL import Image
from homeassistant.components.recorder.models import StatisticMeanType
from homeassistant.components.recorder.statistics import async_import_statistics
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    MockModule,
    async_mock_service,
    mock_integration,
    mock_platform,
)
from pytest_homeassistant_custom_component.components.recorder.common import async_wait_recording_done

KWH = {"unit_of_measurement": "kWh", "device_class": "energy", "state_class": "total_increasing"}


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(recorder_mock: Any, enable_custom_integrations: Any) -> None:
    """Die Integration aus custom_components laden, mit Recorder."""


def _zaehler(hass: HomeAssistant, entity_id: str, start: datetime, stunden: list[float]) -> None:
    summe = 0.0
    zeilen = []
    for i, wert in enumerate(stunden):
        summe += wert
        zeilen.append({"start": start + timedelta(hours=i), "state": summe, "sum": summe})
    hass.states.async_set(entity_id, str(summe), KWH)
    async_import_statistics(hass, {
        "mean_type": StatisticMeanType.NONE, "has_sum": True, "name": None, "source": "recorder",
        "statistic_id": entity_id, "unit_class": "energy", "unit_of_measurement": "kWh",
    }, zeilen)


@pytest.mark.parametrize("mit_schnittstelle", [True, False])
async def test_briefing(
    hass: HomeAssistant, freezer: Any, hass_client: Any, hass_client_no_auth: Any, mit_schnittstelle: bool
) -> None:
    await hass.config.async_update(latitude=51.0, longitude=10.0, time_zone="Europe/Berlin")
    wirklich = dt_util.utcnow()
    jetzt = datetime(2026, 12, 24, 7, 0, 30, tzinfo=dt_util.get_time_zone("Europe/Berlin"))
    freezer.move_to(jetzt)
    mitternacht = jetzt.replace(hour=0, minute=0, second=0)

    prognose = MockConfigEntry(domain="testprognose")
    prognose.add_to_hass(hass)
    mock_integration(hass, MockModule("testprognose"))

    async def hole(_hass: HomeAssistant, entry_id: str) -> dict[str, Any]:
        assert entry_id == prognose.entry_id
        # Immer ab heute: Nach dem Sprung auf die wirkliche Uhrzeit rechnet das Briefing neu
        heute_0_uhr = dt_util.now().replace(hour=0, minute=0, second=0, microsecond=0)
        return {"wh_hours": {
            (heute_0_uhr + timedelta(days=tag, hours=h)).isoformat(): 1500 if tag == 2 and 10 <= h < 15 else 100 if 10 <= h < 15 else 0
            for tag in range(7) for h in range(24)
        }}

    if mit_schnittstelle:
        mock_platform(hass, "testprognose.energy", SimpleNamespace(async_get_solar_forecast=hole))
    register = er.async_get(hass)
    heute = register.async_get_or_create("sensor", "testprognose", "rest", config_entry=prognose).entity_id
    morgen = register.async_get_or_create("sensor", "testprognose", "morgen", config_entry=prognose).entity_id
    hass.states.async_set(heute, "0.5", KWH)
    hass.states.async_set(morgen, "9000", {**KWH, "unit_of_measurement": "Wh"})

    start = mitternacht - timedelta(days=15)
    stunden = 15 * 24 + 7
    _zaehler(hass, "sensor.bezug", start, [0.5] * stunden)
    _zaehler(hass, "sensor.pv", start, [0.1] * stunden)
    await async_wait_recording_done(hass)

    gesendet = async_mock_service(hass, "notify", "mobile_app_anna")
    entry = MockConfigEntry(domain="energy_hub", options={
        "ent_forecast_today": heute, "ent_forecast_tomorrow": morgen, "ent_grid_import_energy": "sensor.bezug",
        "ent_pv_energy": "sensor.pv", "notify_service": "notify.mobile_app_anna",
    })
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = entry.runtime_data
    await ctrl.briefing.async_tick()
    await hass.async_block_till_done(wait_background_tasks=True)

    data = ctrl.briefing.data
    assert data, ctrl.briefing.error
    assert data["load_known"]
    assert "14,4 kWh am Tag" in data["trend"]
    assert data["yesterday"] == "Gestern: 14,4 kWh verbraucht, 2,4 kWh vom Dach."
    if mit_schnittstelle:
        assert ctrl.briefing.source == "testprognose"
        assert len(data["days"]) == 7
        assert data["wash"].startswith("Mit der Wäsche besser warten: Am Samstag")
    else:
        assert ctrl.briefing.source == "sensoren"
        assert [d["pv_kwh"] for d in data["days"]] == [0.5, 9.0]
        assert data["wash"].startswith("Mit der Wäsche besser warten: Morgen")
    zustand = hass.states.get("sensor.energy_hub_morgenbriefing") or hass.states.get("sensor.energy_hub_morning_briefing")
    assert zustand.state == data["goal"]
    assert zustand.attributes["days"] == data["days"]
    morgens = [ruf.data for ruf in gesendet if ruf.data["title"].endswith("kWh Sonne")]
    assert len(morgens) == 1
    adresse = morgens[0]["data"]["image"]
    assert adresse == "/api/energy_hub/briefing/2026-12-24.png"
    freezer.move_to(wirklich)  # der Zugang aus der Testumgebung gilt nur jetzt
    ohne = await hass_client_no_auth()
    assert (await ohne.get(adresse)).status == 401
    mit = await hass_client()
    for neustart in (False, True):
        if neustart:
            ctrl.briefing.picture = None
        antwort = await mit.get(adresse)
        assert antwort.status == 200 and antwort.content_type == "image/png"
        bild = Image.open(io.BytesIO(await antwort.read()))
        assert bild.width == 1074 and bild.height > 800
    assert await hass.config_entries.async_unload(entry.entry_id)
