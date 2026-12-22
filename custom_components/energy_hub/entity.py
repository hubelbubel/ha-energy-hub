"""Gemeinsames der Entitäten: Aktualisierung über den Regler, Entitäten je Eintrag der Prioritätenliste."""
from __future__ import annotations

from collections.abc import Callable
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import const as c
from .controller import Controller
from .priority import FREE_KINDS
from .sensor import device_info


class HubEntity(Entity):
    """Entität, die sich bei jeder Auswertung des Reglers meldet."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, controller: Controller, entry: ConfigEntry, key: str) -> None:
        self._controller = controller
        self._attr_unique_id = f"{entry.entry_id}_{key}"
        self._attr_device_info = device_info(entry)

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self._controller.async_add_listener(self._handle_update))

    @callback
    def _handle_update(self) -> None:
        self.async_write_ha_state()


class LoadEntity(HubEntity):
    """Entität zu einem freien Eintrag der Prioritätenliste; sie heißt wie der Eintrag."""

    _suffix = ""

    def __init__(self, controller: Controller, entry: ConfigEntry, load_id: str) -> None:
        super().__init__(controller, entry, f"load_{load_id}")
        self._load_id = load_id
        self._set_name()

    def _set_name(self) -> None:
        if load := self._controller.priority.entry(self._load_id):
            self._attr_name = f"{load['name']}{self._suffix}"

    @callback
    def _handle_update(self) -> None:
        if self._controller.priority.entry(self._load_id) is None:
            return
        self._set_name()
        self.async_write_ha_state()

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"status": self._controller.priority.text(self._load_id)}


@callback
def async_sync_loads(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
    platform: str,
    create: Callable[[Controller, ConfigEntry, str], LoadEntity],
) -> None:
    """Legt für neue Einträge Entitäten an und entfernt die gelöschter Einträge."""
    controller: Controller = entry.runtime_data
    known: set[str] = set()
    prefix = f"{entry.entry_id}_load_"

    @callback
    def _sync() -> None:
        wanted = {e["id"] for e in controller.priority.entries if e["kind"] in FREE_KINDS}
        if new := [e["id"] for e in controller.priority.entries if e["id"] in wanted - known]:
            async_add_entities([create(controller, entry, load_id) for load_id in new])
            known.update(new)
        if gone := known - wanted:
            registry = er.async_get(hass)
            for load_id in gone:
                if entity_id := registry.async_get_entity_id(platform, c.DOMAIN, f"{prefix}{load_id}"):
                    registry.async_remove(entity_id)
            known.difference_update(gone)

    _sync()
    entry.async_on_unload(controller.async_add_listener(_sync))
