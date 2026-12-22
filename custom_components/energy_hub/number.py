"""Zahl: Anpassung der Ladeleistung der Wallbox."""
from __future__ import annotations

from homeassistant.components.number import NumberDeviceClass, NumberEntity, NumberMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import UnitOfPower
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .controller import Controller
from .entity import HubEntity
from .priority import OFFSET_LIMIT_W


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities([WallboxOffset(entry.runtime_data, entry)])


class WallboxOffset(HubEntity, NumberEntity):
    """Plus: Das Auto lädt mehr, auch aus Akku oder Netz. Minus: So viel bleibt für Akku oder Einspeisung."""

    _attr_translation_key = "wallbox_offset"
    _attr_device_class = NumberDeviceClass.POWER
    _attr_native_unit_of_measurement = UnitOfPower.WATT
    _attr_native_min_value = -OFFSET_LIMIT_W
    _attr_native_max_value = OFFSET_LIMIT_W
    _attr_native_step = 50
    _attr_mode = NumberMode.SLIDER

    def __init__(self, controller: Controller, entry: ConfigEntry) -> None:
        super().__init__(controller, entry, "wallbox_offset")

    @property
    def native_value(self) -> float:
        return self._controller.priority.offset_w

    async def async_set_native_value(self, value: float) -> None:
        await self._controller.priority.async_set_wallbox(offset_w=value)
