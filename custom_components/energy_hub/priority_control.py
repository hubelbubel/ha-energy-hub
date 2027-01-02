"""Reihenfolge der Verbraucher und Wallbox: liest Messwerte, schaltet, meldet und sendet an den go-e."""
from __future__ import annotations

from dataclasses import asdict, replace
from datetime import datetime
import logging
from typing import TYPE_CHECKING, Any
import uuid

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt as dt_util

from . import const as c
from .alerts import Message
from .priority import (
    FREE_KINDS,
    KIND_HEAT_PUMP,
    KIND_NOTIFY,
    KIND_SWITCH,
    KIND_WALLBOX,
    MAX_ENTRIES,
    OFFSET_LIMIT_W,
    SETTLE_S,
    LoadState,
    available_w,
    below,
    clean_entry,
    goe_topic,
    initial_entries,
    move,
    payload,
    step_load,
    wallbox_values,
)

if TYPE_CHECKING:
    from .controller import Controller

_LOGGER = logging.getLogger(__name__)
_TIMES = ("changed", "above_since", "below_since")
# So lange darf der Netzanschluss schweigen, bevor sein letzter Wert nicht mehr an den go-e geht
GRID_SILENT_S = 600


class PriorityControl:
    """Die Prioritätenliste einer Installation; Liste und Gedächtnis stehen im Speicher des Reglers."""

    def __init__(self, controller: Controller) -> None:
        self._ctrl = controller
        self.hass = controller.hass
        self._states: dict[str, LoadState] = {}
        self._texts: dict[str, str] = {}
        self._available: dict[str, float | None] = {}
        self._errors: dict[str, str] = {}
        self._retry_at: dict[str, datetime] = {}
        # Wie oft „aus“ wiederholt wurde, weil der Schalter an blieb
        self._off_tries: dict[str, int] = {}
        self._switched_at: datetime | None = None
        # Wallbox: zuletzt gesendete Werte, Zeitpunkt und was das Senden verhindert
        self.sent: dict[str, float] | None = None
        self.sent_at: datetime | None = None
        self.send_error: str | None = None

    # ------------------------------------------------------------------ Speicher
    def load(self) -> None:
        """Nach dem Laden des Speichers: Liste anlegen, wenn es noch keine gibt."""
        data = self._ctrl._data
        if not data.get("priority"):
            # Die Einstellung „Wallbox herausrechnen“ aus 1.1 bestimmt die erste Reihenfolge
            data["priority"] = initial_entries(bool(self._ctrl.options[c.CONF_SURPLUS_WITHOUT_WALLBOX]))
        data.setdefault("wallbox_offset_w", 0.0)
        for entry_id, raw in (data.get("priority_state") or {}).items():
            times = {key: dt_util.parse_datetime(raw[key]) if raw.get(key) else None for key in _TIMES}
            self._states[entry_id] = LoadState(**{**raw, **times})

    def _store(self) -> None:
        self._ctrl._data["priority_state"] = {
            entry_id: {k: v.isoformat() if isinstance(v, datetime) else v for k, v in asdict(state).items()}
            for entry_id, state in self._states.items()
        }
        self._ctrl._save()

    @property
    def entries(self) -> list[dict[str, Any]]:
        return self._ctrl._data.get("priority") or []

    def entry(self, entry_id: str) -> dict[str, Any] | None:
        return next((e for e in self.entries if e["id"] == entry_id), None)

    @property
    def wallbox(self) -> dict[str, Any]:
        return self.entry(KIND_WALLBOX) or {}

    # ------------------------------------------------------------------ Messwerte
    def _is_on(self, entry: dict[str, Any]) -> bool | None:
        state = self.hass.states.get(entry["switch_entity"]) if entry.get("switch_entity") else None
        if state is None or state.state in (STATE_UNKNOWN, STATE_UNAVAILABLE, ""):
            return None
        return state.state == "on"

    def _on_since(self, entry: dict[str, Any]) -> datetime | None:
        """Seit wann der Schalter an ist; None, wenn er nicht an ist."""
        return self.hass.states.get(entry["switch_entity"]).last_changed if self._is_on(entry) else None

    def _draw(self, entry: dict[str, Any]) -> float:
        """Was ein Eintrag gerade verbraucht. Ohne Leistungs-Sensor zählt die erwartete Leistung, solange er an ist."""
        if entry["kind"] == KIND_HEAT_PUMP:
            value = self._ctrl._heat_pump_w()
        elif entry["kind"] == KIND_WALLBOX:
            value = self._ctrl._power_w(c.CONF_ENT_WALLBOX)
        elif entry.get("power_entity"):
            value = self._ctrl._state_w(entry["power_entity"])
        else:
            value = float(entry["power_w"]) if self._is_on(entry) else 0.0
        return max(0.0, value or 0.0)

    def _import_w(self) -> float | None:
        """Leistung am Netzanschluss, Bezug positiv."""
        value = self._ctrl._power_w(c.CONF_ENT_GRID)
        if value is None:
            return None
        return -value if self._ctrl.options[c.CONF_GRID_SIGN] == c.GRID_EXPORT_POSITIVE else value

    def _grid_silent(self, now: datetime) -> bool:
        """Meldet sich der Netzanschluss nicht mehr? Auch derselbe Wert noch einmal zählt als Meldung."""
        state = self.hass.states.get(self._ctrl.options.get(c.CONF_ENT_GRID) or "")
        return state is not None and (now - state.last_reported).total_seconds() > GRID_SILENT_S

    def heat_pump_sensors(self) -> list[str]:
        """Leistungs-Sensoren der Einträge, die der Wärmepumpe weichen (für den PV-Überschuss)."""
        out = []
        for entry in below(self.entries, KIND_HEAT_PUMP):
            entity_id = (
                self._ctrl.options.get(c.CONF_ENT_WALLBOX) if entry["kind"] == KIND_WALLBOX else entry.get("power_entity")
            )
            if entity_id:
                out.append(entity_id)
        return out

    def heat_pump_estimate_w(self) -> float:
        """Dasselbe für Einträge ohne Leistungs-Sensor: ihre erwartete Leistung, solange sie an sind."""
        return sum(
            self._draw(e) for e in below(self.entries, KIND_HEAT_PUMP)
            if e["kind"] == KIND_SWITCH and not e.get("power_entity")
        )

    # ------------------------------------------------------------------ Schalten
    async def async_step(self, now: datetime) -> None:
        """Prüft die Liste von oben nach unten."""
        entries = self.entries
        draws = {e["id"]: self._draw(e) for e in entries}
        grid, charge = self._import_w(), self._ctrl._charge_w()
        before = dict(self._states)
        for entry in entries:
            if entry["kind"] not in FREE_KINDS:
                continue
            entry_id = entry["id"]
            state = self._states.get(entry_id, LoadState())
            free = available_w(entries, entry, draws, grid, charge)
            limit = self._ctrl._state_number(entry["limit_entity"])[0] if entry.get("limit_entity") else None
            step = step_load(
                entry, state, now, available=free, is_on=self._is_on(entry), draw_w=draws[entry_id],
                limit_value=limit,
                settling=self._switched_at is not None and (now - self._switched_at).total_seconds() < SETTLE_S,
                on_since=self._on_since(entry), off_tries=self._off_tries.get(entry_id, 0),
            )
            self._available[entry_id] = free
            self._texts[entry_id] = step.text
            if step.action == "off_again":
                self._off_tries[entry_id] = self._off_tries.get(entry_id, 0) + 1
                await self._switch(entry, state, step.state, False, step.text, now)
                continue
            if step.action == "stuck":
                if entry_id not in self._errors:
                    self._errors[entry_id] = step.text
                    self._log("error", entry, "reagiert nicht", step.text, result="failed", always=True)
                continue
            if self._off_tries.get(entry_id) and not self._is_on(entry):
                self._off_tries.pop(entry_id)
                self._errors.pop(entry_id, None)
            if step.action in ("on", "off"):
                await self._switch(entry, state, step.state, step.action == "on", step.text, now)
                continue
            self._states[entry_id] = step.state
            if step.action == "paused":
                self._log("load_off", entry, "von Hand aus", step.text)
            elif step.action == "notify":
                self._log("load_ready", entry, "jetzt möglich", f"Genug eigener Strom: {step.text}", always=True)
        if self._states != before:
            self._store()

    async def _switch(
        self, entry: dict[str, Any], old: LoadState, new: LoadState, on: bool, text: str, now: datetime
    ) -> bool:
        """Schaltet die Entität. Bei einem Fehler bleibt das alte Gedächtnis, nächster Versuch nach 5 min."""
        entry_id, entity_id = entry["id"], entry["switch_entity"]
        if (retry := self._retry_at.get(entry_id)) and now < retry:
            self._texts[entry_id] = f"Schalten fehlgeschlagen, nächster Versuch um {retry:%H:%M} Uhr."
            return False
        error = await self._call_switch(entity_id, on)
        if error:
            self._errors[entry_id] = error
            self._retry_at[entry_id] = now + c.REAPPLY_DELTA
            self._texts[entry_id] = f"Schalten fehlgeschlagen: {error}"
            self._log("error", entry, "Schalten fehlgeschlagen", f"{entity_id}: {error}", result="failed", always=True)
            return False
        self._errors.pop(entry_id, None)
        self._retry_at.pop(entry_id, None)
        self._states[entry_id] = new
        if on:
            self._switched_at = now
            self._off_tries.pop(entry_id, None)
        self._log("load_on" if on else "load_off", entry, "eingeschaltet" if on else "ausgeschaltet", text,
                  result="sent", detail=f"{entity_id} → {'ein' if on else 'aus'}")
        return True

    async def _call_switch(self, entity_id: str, on: bool) -> str | None:
        try:
            await self.hass.services.async_call(
                "homeassistant", "turn_on" if on else "turn_off", {"entity_id": entity_id}, blocking=True
            )
        except HomeAssistantError as err:
            return str(err) or "Unbekannter Fehler"
        return None

    def _log(self, kind: str, entry: dict[str, Any], what: str, text: str, *, always: bool = False, **more: Any) -> None:
        title = f"{entry['name']} {what}"
        self._ctrl._log(kind, text, title=title, notify=False, **more)
        self._ctrl._outbox.append(Message(title, text, issue=always))

    async def async_release(self) -> None:
        """Schaltet alles aus, was der Energy Hub eingeschaltet hat (beim Entfernen der Integration)."""
        for entry in self.entries:
            state = self._states.get(entry["id"])
            if entry["kind"] == KIND_SWITCH and state and state.on and self._is_on(entry) is None:
                _LOGGER.warning("%s ist nicht erreichbar und bleibt vielleicht eingeschaltet", entry["switch_entity"])
            elif entry["kind"] == KIND_SWITCH and state and state.on and self._is_on(entry):
                if error := await self._call_switch(entry["switch_entity"], False):
                    _LOGGER.warning("%s ließ sich nicht ausschalten: %s", entry["switch_entity"], error)
        self._states.clear()
        self._ctrl._data["priority_state"] = {}

    # ------------------------------------------------------------------ Bedienung
    async def _give_up(self, entry: dict[str, Any], text: str) -> None:
        """Nimmt eine eigene Schaltung zurück, bevor der Eintrag geändert oder gelöscht wird."""
        state = self._states.get(entry["id"])
        if entry["kind"] == KIND_SWITCH and state and state.on:
            if self._is_on(entry):
                self._retry_at.pop(entry["id"], None)
                if not await self._switch(entry, state, LoadState(), False, text, dt_util.now()):
                    raise ValueError(f"{entry['name']} ließ sich nicht ausschalten: {self._errors[entry['id']]}")
            elif self._is_on(entry) is None:
                self._log("error", entry, "war nicht erreichbar",
                          f"{text} {entry['switch_entity']} war dabei nicht erreichbar und ist vielleicht noch an. "
                          "Bitte nachsehen.", result="failed", always=True)
        self._forget(entry["id"])

    def _forget(self, entry_id: str) -> None:
        for memory in (self._states, self._texts, self._available, self._errors, self._retry_at, self._off_tries):
            memory.pop(entry_id, None)

    async def _changed(self) -> None:
        self._store()
        await self.async_send()
        await self._ctrl.async_evaluate()

    async def async_save(self, raw: dict[str, Any]) -> str:
        """Legt einen Eintrag hinten an oder ändert ihn; liefert seine ID."""
        async with self._ctrl._lock:
            old = self.entry(str(raw.get("id") or ""))
            if old is None and raw.get("id"):
                raise ValueError("Den Eintrag gibt es nicht mehr.")
            if old is not None and old["kind"] not in FREE_KINDS:
                raise ValueError("Wärmepumpe und Wallbox lassen sich nur verschieben.")
            if old is None and len(self.entries) >= MAX_ENTRIES:
                raise ValueError(f"Mehr als {MAX_ENTRIES} Einträge gehen nicht.")
            entry = clean_entry(raw, old["id"] if old else uuid.uuid4().hex[:8])
            used = {e.get("switch_entity") for e in self.entries if e["id"] != entry["id"]}
            if entry["switch_entity"] and entry["switch_entity"] in used:
                raise ValueError("Diese Entität schaltet schon ein anderer Eintrag.")
            if old is None:
                self._ctrl._data["priority"] = [*self.entries, entry]
            else:
                if (old["kind"], old["switch_entity"]) != (entry["kind"], entry["switch_entity"]):
                    await self._give_up(old, "Der Eintrag wurde geändert.")
                self._ctrl._data["priority"] = [entry if e["id"] == entry["id"] else e for e in self.entries]
        await self._changed()
        return entry["id"]

    async def async_delete(self, entry_id: str) -> None:
        async with self._ctrl._lock:
            entry = self.entry(entry_id)
            if entry is None or entry["kind"] not in FREE_KINDS:
                raise ValueError("Diesen Eintrag kann man nicht löschen.")
            await self._give_up(entry, "Der Eintrag wurde gelöscht.")
            self._ctrl._data["priority"] = [e for e in self.entries if e["id"] != entry_id]
        await self._changed()

    async def async_move(self, entry_id: str, step: int) -> None:
        async with self._ctrl._lock:
            self._ctrl._data["priority"] = move(self.entries, entry_id, step)
        await self._changed()

    async def async_set_active(self, entry_id: str, active: bool) -> None:
        """Schaltet einen Eintrag der Liste ein oder aus. Bei der Wärmepumpe ist das die Automatik."""
        entry = self.entry(entry_id)
        if entry is None:
            raise ValueError("Den Eintrag gibt es nicht mehr.")
        if entry["kind"] == KIND_HEAT_PUMP:
            await self._ctrl.async_set_automation(active)
            return
        if entry["active"] == active:
            return
        if entry["kind"] == KIND_WALLBOX and active and not self.topic:
            raise ValueError("Es fehlt die Seriennummer des go-e-Chargers (Einstellungen, Schritt Strom).")
        self._update(entry_id, active=active)
        if state := self._states.get(entry_id):
            # Wer wieder einschaltet, will nicht auf Mitternacht warten
            self._states[entry_id] = replace(state, paused_on=None)
        self._log("load_note", entry, "eingeschaltet" if active else "abgeschaltet",
                  "Der Eintrag nimmt an der Prioritätenliste teil." if active
                  else "Der Eintrag ist in der Prioritätenliste abgeschaltet.")
        await self._changed()

    async def async_set_wallbox(self, *, before_battery: bool | None = None, offset_w: float | None = None) -> None:
        if before_battery is not None:
            self._update(KIND_WALLBOX, before_battery=before_battery)
        if offset_w is not None:
            self._ctrl._data["wallbox_offset_w"] = min(OFFSET_LIMIT_W, max(-OFFSET_LIMIT_W, float(offset_w)))
        await self._changed()

    def _update(self, entry_id: str, **values: Any) -> None:
        self._ctrl._data["priority"] = [{**e, **values} if e["id"] == entry_id else e for e in self.entries]

    # ------------------------------------------------------------------ Wallbox
    @property
    def offset_w(self) -> float:
        return float(self._ctrl._data.get("wallbox_offset_w") or 0.0)

    @property
    def topic(self) -> str | None:
        o = self._ctrl.options
        return goe_topic(o.get(c.CONF_GOE_TOPIC), (o.get(c.CONF_ENT_WALLBOX),))

    async def async_send(self, _now: datetime | None = None) -> None:
        """Sendet Netz, PV und Akku an den go-e, alle 5 s. Ohne Netzwert oder mit einem hängenden nichts, dann verwirft er den alten."""
        if not self.wallbox.get("active"):
            self.sent = self.sent_at = self.send_error = None
            return
        topic, grid = self.topic, self._import_w()
        if topic is None:
            self.send_error = "Es fehlt die Seriennummer des go-e-Chargers (Einstellungen, Schritt Strom)."
        elif grid is None:
            self.send_error = "Der Netzanschluss liefert keinen Wert, deshalb wird nichts an den go-e gesendet."
        elif self._grid_silent(dt_util.now()):
            self.send_error = (
                f"Der Netzanschluss meldet seit über {GRID_SILENT_S // 60} min nichts Neues, "
                "deshalb wird nichts an den go-e gesendet."
            )
        elif not self.hass.services.has_service("mqtt", "publish"):
            self.send_error = "MQTT ist in Home Assistant nicht eingerichtet, der go-e bekommt keine Werte."
        else:
            values = wallbox_values(
                self.entries, {e["id"]: self._draw(e) for e in self.entries}, grid,
                self._ctrl._power_w(c.CONF_ENT_PV), self._ctrl._charge_w(), self.offset_w,
                bool(self.wallbox.get("before_battery")),
            )
            try:
                await self.hass.services.async_call(
                    "mqtt", "publish", {"topic": topic, "payload": payload(values), "qos": 0, "retain": False},
                    blocking=True,
                )
            except HomeAssistantError as err:
                self.send_error = f"Der go-e bekommt keine Werte: {err}"
            else:
                self.sent, self.sent_at, self.send_error = values, dt_util.now(), None
                return
        self.sent = None

    # ------------------------------------------------------------------ Anzeige
    def is_on(self, entry_id: str) -> bool:
        """Hat der Energy Hub eingeschaltet, oder reicht der Überschuss für ein Gerät ohne Schalter?"""
        state = self._states.get(entry_id)
        return bool(state and state.on)

    def text(self, entry_id: str) -> str | None:
        return self._texts.get(entry_id)

    def problems(self) -> list[str]:
        out = [self.send_error] if self.send_error else []
        for entry in self.entries:
            if entry["kind"] in FREE_KINDS and (entry["active"] or entry["id"] in self._errors):
                if entry["id"] in self._errors:
                    out.append(f"{entry['name']} ließ sich nicht schalten: {self._errors[entry['id']]}")
                gone = [entry[k] for k in ("switch_entity", "power_entity", "limit_entity")
                        if entry.get(k) and self.hass.states.get(entry[k]) is None]
                if gone:
                    out.append(f"Prioritätenliste, {entry['name']}: {', '.join(gone)} gibt es nicht.")
        return out

    def snapshot(self) -> dict[str, Any]:
        o = self._ctrl.options
        rows = []
        for entry in self.entries:
            kind, entry_id = entry["kind"], entry["id"]
            row = {**entry, "draw_w": round(self._draw(entry))}
            if kind == KIND_HEAT_PUMP:
                row.update(active=self._ctrl.automation, text=self._ctrl.reason, on=self._ctrl.mode in c.RAISED_MODES)
            elif kind == KIND_WALLBOX:
                row.update(shown=bool(o.get(c.CONF_ENT_WALLBOX) or self.topic), on=row["draw_w"] >= 100)
            else:
                free = self._available.get(entry_id)
                row.update(text=self.text(entry_id), on=self.is_on(entry_id),
                           available_w=None if free is None else round(free),
                           ready=kind == KIND_NOTIFY and self.is_on(entry_id))
            rows.append(row)
        return {
            "entries": rows,
            "wallbox": {
                "topic": self.topic,
                "offset_w": self.offset_w,
                "offset_limit_w": OFFSET_LIMIT_W,
                "sent": self.sent,
                "sent_at": self.sent_at.isoformat() if self.sent_at else None,
                "error": self.send_error,
            },
        }
