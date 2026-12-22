"""Schalter: Automatik, Wallbox und je ein Schalter für die Einträge der Prioritätenliste."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .controller import Controller
from .entity import HubEntity, LoadEntity, async_sync_loads
from .priority import KIND_WALLBOX
from .sensor import device_info


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    controller = entry.runtime_data
    async_add_entities([
        AutomationSwitch(controller, entry), WallboxSwitch(controller, entry), WallboxBeforeBattery(controller, entry)
    ])
    async_sync_loads(hass, entry, async_add_entities, "switch", LoadSwitch)


class AutomationSwitch(SwitchEntity):
    """Aus bedeutet: Die Regelung greift nicht mehr ein und stellt einmal auf Normalbetrieb."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_translation_key = "automation"

    def __init__(self, controller: Controller, entry: ConfigEntry) -> None:
        self._controller = controller
        self._attr_unique_id = f"{entry.entry_id}_automation"
        self._attr_device_info = device_info(entry)

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self._controller.async_add_listener(self._handle_update))

    @callback
    def _handle_update(self) -> None:
        self.async_write_ha_state()

    @property
    def is_on(self) -> bool:
        return self._controller.automation

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._controller.async_set_automation(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._controller.async_set_automation(False)


class LoadSwitch(LoadEntity, SwitchEntity):
    """An: Der Eintrag nimmt an der Prioritätenliste teil. Das Gerät selbst schaltet die Regelung."""

    @property
    def is_on(self) -> bool:
        load = self._controller.priority.entry(self._load_id)
        return bool(load and load["active"])

    async def _set(self, active: bool) -> None:
        try:
            await self._controller.priority.async_set_active(self._load_id, active)
        except ValueError as err:
            raise HomeAssistantError(str(err)) from err

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._set(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._set(False)


class WallboxSwitch(HubEntity, SwitchEntity):
    """An: Energy Hub sendet dem go-e alle 5 s Netz, PV und Akku. Aus: Er bekommt nichts."""

    _attr_translation_key = "wallbox"

    def __init__(self, controller: Controller, entry: ConfigEntry) -> None:
        super().__init__(controller, entry, "wallbox")

    @property
    def is_on(self) -> bool:
        return bool(self._controller.priority.wallbox.get("active"))

    async def _set(self, active: bool) -> None:
        try:
            await self._controller.priority.async_set_active(KIND_WALLBOX, active)
        except ValueError as err:
            raise HomeAssistantError(str(err)) from err

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._set(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._set(False)


class WallboxBeforeBattery(HubEntity, SwitchEntity):
    """An: Was der Akku lädt, zählt als Überschuss für das Auto."""

    _attr_translation_key = "wallbox_before_battery"

    def __init__(self, controller: Controller, entry: ConfigEntry) -> None:
        super().__init__(controller, entry, "wallbox_before_battery")

    @property
    def is_on(self) -> bool:
        return bool(self._controller.priority.wallbox.get("before_battery"))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._controller.priority.async_set_wallbox(before_battery=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._controller.priority.async_set_wallbox(before_battery=False)
