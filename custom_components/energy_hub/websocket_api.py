"""WebSocket-Schnittstelle für das Panel in der Seitenleiste."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er

from . import const as c


def _controller(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]):
    from . import get_controller  # noqa: PLC0415 - vermeidet Importzyklus

    controller = get_controller(hass)
    if controller is None:
        connection.send_error(msg["id"], "not_loaded", "Energy Hub ist nicht geladen.")
    return controller


@websocket_api.websocket_command(
    {vol.Required("type"): f"{c.DOMAIN}/subscribe", vol.Optional("log", default=True): bool}
)
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Sendet den Zustand sofort und bei jeder Änderung. Das Logbuch nur, wenn es sich geändert hat.

    Die Karte fürs Dashboard braucht kein Logbuch und fragt mit log: false.
    """
    controller = _controller(hass, connection, msg)
    if controller is None:
        return
    want_log = msg["log"]
    sent_rev = -1

    @callback
    def _forward() -> None:
        nonlocal sent_rev
        with_log = want_log and controller.log_rev != sent_rev
        sent_rev = controller.log_rev
        connection.send_message(
            websocket_api.event_message(msg["id"], controller.snapshot(with_log=with_log))
        )

    connection.subscriptions[msg["id"]] = controller.async_add_listener(_forward)
    connection.send_result(msg["id"])
    _forward()


@websocket_api.websocket_command(
    {vol.Required("type"): f"{c.DOMAIN}/set_automation", vol.Required("enabled"): bool}
)
@websocket_api.async_response
async def ws_set_automation(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    controller = _controller(hass, connection, msg)
    if controller is None:
        return
    await controller.async_set_automation(msg["enabled"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{c.DOMAIN}/set_override",
        vol.Required("mode"): vol.In(c.MODES),
        vol.Optional("minutes"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=1, max=7 * 24 * 60))),
    }
)
@websocket_api.async_response
async def ws_set_override(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    controller = _controller(hass, connection, msg)
    if controller is None:
        return
    await controller.async_set_override(msg["mode"], msg.get("minutes"))
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): f"{c.DOMAIN}/clear_override"})
@websocket_api.async_response
async def ws_clear_override(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    controller = _controller(hass, connection, msg)
    if controller is None:
        return
    await controller.async_clear_override()
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): f"{c.DOMAIN}/clear_log"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_clear_log(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    controller = _controller(hass, connection, msg)
    if controller is None:
        return
    await controller.async_clear_log()
    connection.send_result(msg["id"])


def _priority_command(name: str, schema: dict[Any, Any], action: Any, *, admin: bool = False) -> Any:
    """Befehl für die Prioritätenliste; ungültige Eingaben kommen mit deutschem Text zurück."""

    @websocket_api.websocket_command({vol.Required("type"): f"{c.DOMAIN}/{name}", **schema})
    @websocket_api.async_response
    async def _command(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
        controller = _controller(hass, connection, msg)
        if controller is None:
            return
        try:
            result = await action(controller.priority, msg)
        except ValueError as err:
            connection.send_error(msg["id"], "invalid", str(err))
            return
        connection.send_result(msg["id"], result)

    return websocket_api.require_admin(_command) if admin else _command


# Einträge legen fest, was geschaltet wird; das dürfen nur Administratoren ändern
ws_priority_save = _priority_command(
    "priority_save", {vol.Required("entry"): dict}, lambda p, msg: p.async_save(msg["entry"]), admin=True
)
ws_priority_delete = _priority_command(
    "priority_delete", {vol.Required("entry_id"): str}, lambda p, msg: p.async_delete(msg["entry_id"]), admin=True
)
ws_priority_move = _priority_command(
    "priority_move", {vol.Required("entry_id"): str, vol.Required("step"): vol.In((-1, 1))},
    lambda p, msg: p.async_move(msg["entry_id"], msg["step"]), admin=True,
)
ws_priority_active = _priority_command(
    "priority_active", {vol.Required("entry_id"): str, vol.Required("active"): bool},
    lambda p, msg: p.async_set_active(msg["entry_id"], msg["active"]),
)
ws_wallbox = _priority_command(
    "wallbox", {vol.Optional("before_battery"): bool, vol.Optional("offset_w"): vol.Coerce(float)},
    lambda p, msg: p.async_set_wallbox(before_battery=msg.get("before_battery"), offset_w=msg.get("offset_w")),
)


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    for command in (
        ws_subscribe,
        ws_set_automation,
        ws_set_override,
        ws_clear_override,
        ws_clear_log,
        ws_priority_save,
        ws_priority_delete,
        ws_priority_move,
        ws_priority_active,
        ws_wallbox,
    ):
        websocket_api.async_register_command(hass, command)
