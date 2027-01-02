"""Reihenfolge der Verbraucher und Werte für den go-e-Charger – rein, ohne HA-Importe.

Regel für alle: Wer weiter unten steht, muss weichen. Was ein Eintrag weiter unten gerade
verbraucht, zählt für die oberen deshalb als übrig; was weiter oben läuft, ist normaler Verbrauch.
"""
from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
import json
import re
from typing import Any

KIND_HEAT_PUMP = "heat_pump"
KIND_WALLBOX = "wallbox"
KIND_SWITCH = "switch"
KIND_NOTIFY = "notify"
# Feste Einträge: genau einmal da, lassen sich verschieben, aber nicht löschen
FIXED_KINDS = (KIND_HEAT_PUMP, KIND_WALLBOX)
FREE_KINDS = (KIND_SWITCH, KIND_NOTIFY)
# Diese Einträge weichen, wenn oben Strom gebraucht wird; eine Waschmaschine bricht niemand ab
YIELDING_KINDS = (KIND_HEAT_PUMP, KIND_WALLBOX, KIND_SWITCH)

# Aus geht es erst unter diesem Anteil der erwarteten Leistung, sonst flattert der Schalter
OFF_SHARE = 0.8
# Nach einem Einschalten warten die anderen so lange, bis der neue Verbraucher im Messwert steckt
SETTLE_S = 120
# So lange darf ein Schalter brauchen, bis er den neuen Zustand meldet; erst danach war es die Hand
CONFIRM_S = 60
# So oft wird „aus“ wiederholt, wenn der Befehl beim Gerät nicht ankommt
OFF_TRIES = 3
# Ein Gerät ohne Schalter gilt ab diesem Anteil seiner Leistung als laufend, dann kommt keine Meldung
RUNNING_SHARE = 0.1

MAX_ENTRIES = 30
MAX_NAME = 40
ENTRY_DEFAULTS: dict[str, Any] = {
    "active": True, "power_w": 1000, "power_entity": None, "switch_entity": None, "before_battery": False,
    "limit_entity": None, "limit_below": None, "on_min": 5, "off_min": 5, "hold_min": 10,
}
# Grenzen der Zahlen eines Eintrags
RANGES = {"power_w": (50, 25000), "on_min": (0, 120), "off_min": (0, 120), "hold_min": (0, 240)}
SWITCH_DOMAINS = ("switch", "input_boolean", "light", "fan")

OFFSET_LIMIT_W = 5000
SEND_SECONDS = 5


# ------------------------------------------------------------------ Liste
def initial_entries(heat_pump_first: bool) -> list[dict[str, Any]]:
    """Anfangsbestand: Wärmepumpe und Wallbox; gesendet wird an die Wallbox erst nach dem Einschalten."""
    heat_pump = {"id": KIND_HEAT_PUMP, "kind": KIND_HEAT_PUMP, "name": "Wärmepumpe"}
    wallbox = {"id": KIND_WALLBOX, "kind": KIND_WALLBOX, "name": "Wallbox", "active": False, "before_battery": False}
    return [heat_pump, wallbox] if heat_pump_first else [wallbox, heat_pump]


def clean_entry(raw: dict[str, Any], entry_id: str) -> dict[str, Any]:
    """Prüft einen freien Eintrag aus dem Panel. Fehler als ValueError mit deutschem Text."""
    kind = raw.get("kind")
    if kind not in FREE_KINDS:
        raise ValueError("Die Art des Eintrags ist unbekannt.")
    name = " ".join(str(raw.get("name") or "").split())[:MAX_NAME]
    if not name:
        raise ValueError("Der Eintrag braucht einen Namen.")
    entry = {"id": entry_id, "kind": kind, "name": name}
    for key, default in ENTRY_DEFAULTS.items():
        value = raw.get(key)
        entry[key] = default if value in (None, "") else value
    for key, (low, high) in RANGES.items():
        entry[key] = min(high, max(low, float(entry[key])))
    entry["active"] = bool(entry["active"])
    entry["before_battery"] = bool(entry["before_battery"])
    if kind == KIND_SWITCH:
        domain = str(entry["switch_entity"] or "").split(".")[0]
        if domain not in SWITCH_DOMAINS:
            raise ValueError("Zum Schalten braucht der Eintrag eine Entität (Schalter, Helfer, Licht oder Lüfter).")
    else:
        entry["switch_entity"] = None
    if entry["limit_entity"] and entry["limit_below"] is None:
        raise ValueError("Zur Bedingung fehlt der Wert, unter dem eingeschaltet werden darf.")
    entry["limit_below"] = float(entry["limit_below"]) if entry["limit_entity"] else None
    return entry


def move(entries: list[dict[str, Any]], entry_id: str, step: int) -> list[dict[str, Any]]:
    """Verschiebt einen Eintrag um step Plätze; am Rand bleibt er stehen."""
    index = next((i for i, e in enumerate(entries) if e["id"] == entry_id), None)
    if index is None:
        return entries
    out = [e for e in entries if e["id"] != entry_id]
    out.insert(max(0, min(len(out), index + step)), entries[index])
    return out


def below(entries: list[dict[str, Any]], entry_id: str) -> list[dict[str, Any]]:
    """Einträge, die für diesen weichen müssen."""
    index = next((i for i, e in enumerate(entries) if e["id"] == entry_id), len(entries))
    return [e for e in entries[index + 1:] if e["kind"] in YIELDING_KINDS]


# ------------------------------------------------------------------ Rechnung
def available_w(
    entries: list[dict[str, Any]],
    entry: dict[str, Any],
    draws: dict[str, float],
    import_w: float | None,
    charge_w: float | None,
) -> float | None:
    """Was für einen Eintrag übrig ist, in W; None ohne Wert vom Netzanschluss.

    Einspeisung plus eigener Verbrauch plus Verbrauch aller Einträge darunter. Was der Akku
    entlädt, zählt nie als übrig; was er lädt nur, wenn der Eintrag vor dem Akku kommt.
    """
    if import_w is None:
        return None
    charge = charge_w or 0.0
    yielding = sum(draws.get(e["id"], 0.0) for e in below(entries, entry["id"]))
    return (
        -import_w + draws.get(entry["id"], 0.0) + yielding
        + (charge if entry.get("before_battery") else min(0.0, charge))
    )


def wallbox_values(
    entries: list[dict[str, Any]],
    draws: dict[str, float],
    import_w: float,
    pv_w: float | None,
    charge_w: float | None,
    offset_w: float,
    before_battery: bool,
) -> dict[str, float]:
    """Werte für den go-e-Charger (API-Schlüssel ids), pGrid positiv = Bezug.

    Der go-e misst nichts selbst: Er lädt so, dass pGrid auf seinem Zielwert bleibt. Der eigene
    Verbrauch der Wallbox muss deshalb in pGrid enthalten bleiben. pAkku bleibt 0, der Akku
    steckt schon in pGrid, sonst zählte er doppelt.
    """
    grid = import_w - offset_w - sum(draws.get(e["id"], 0.0) for e in below(entries, KIND_WALLBOX))
    if before_battery:
        grid -= charge_w or 0.0
    values = {"pGrid": round(grid, 1) + 0.0, "pAkku": 0.0}
    if pv_w is not None:
        values["pPv"] = round(pv_w, 1)
    return values


def payload(values: dict[str, float]) -> str:
    return json.dumps(values)


def goe_topic(configured: str | None, entity_ids: Iterable[str | None]) -> str | None:
    """MQTT-Thema zum Schreiben: das eingestellte, sonst aus der Seriennummer in der Wallbox-Entität."""
    text = str(configured or "").strip().strip("/")
    if re.fullmatch(r"\d{6}", text):
        return f"go-eCharger/{text}/ids/set"
    if text:
        return text if text.endswith("/ids/set") else f"{text}/ids/set"
    for entity_id in entity_ids:
        if match := re.search(r"go_echarger_(\d{6})(?:_|$)", entity_id or ""):
            return f"go-eCharger/{match[1]}/ids/set"
    return None


# ------------------------------------------------------------------ Schalten
@dataclass(frozen=True)
class LoadState:
    """Gedächtnis eines freien Eintrags; steht im Speicher und übersteht Neustarts."""

    on: bool = False  # vom Energy Hub eingeschaltet (bei Meldungen: Überschuss reicht)
    changed: datetime | None = None
    above_since: datetime | None = None
    below_since: datetime | None = None
    paused_on: str | None = None  # Tag, an dem von Hand ausgeschaltet wurde
    notified_on: str | None = None  # Tag der letzten Meldung


@dataclass(frozen=True)
class Step:
    """Ergebnis einer Prüfung: neues Gedächtnis, Handlung (on, off, off_again, stuck, paused, notify oder keine), Text."""

    state: LoadState
    action: str | None
    text: str


def _w(value: float) -> str:
    return f"{value:,.0f}".replace(",", ".") + " W"


def _num(value: float) -> str:
    return f"{value:g}".replace(".", ",")


def _left(since: datetime | None, minutes: float, now: datetime) -> int:
    """Volle Minuten, die noch fehlen."""
    if since is None:
        return round(minutes)
    return max(0, -int(-(minutes * 60 - (now - since).total_seconds()) // 60))


def step_load(
    entry: dict[str, Any],
    state: LoadState,
    now: datetime,
    *,
    available: float | None,
    is_on: bool | None,
    draw_w: float,
    limit_value: float | None,
    settling: bool,
    on_since: datetime | None = None,
    off_tries: int = 0,
) -> Step:
    """Prüft einen freien Eintrag. is_on: gemeldeter Schaltzustand, None ohne Wert oder ohne Schalter.

    on_since: seit wann der Schalter an ist; off_tries: wie oft „aus“ schon wiederholt wurde.
    """
    today = now.date().isoformat()
    need = float(entry["power_w"])
    notify = entry["kind"] == KIND_NOTIFY
    memory = {"paused_on": state.paused_on if state.paused_on == today else None, "notified_on": state.notified_on}

    def idle(text: str, *, action: str | None = None, **more: Any) -> Step:
        return Step(LoadState(changed=now if state.on else state.changed, **{**memory, **more}), action, text)

    fresh = state.changed is not None and (now - state.changed).total_seconds() < CONFIRM_S
    if (
        not notify and is_on and not state.on and not fresh
        and on_since is not None and state.changed is not None and on_since <= state.changed
    ):
        # Seit dem eigenen Ausschalten war der Schalter nie aus: Der Befehl ging verloren, das war keine Hand
        if off_tries < OFF_TRIES:
            return Step(replace(state, changed=now), "off_again", "Das Ausschalten kam nicht an, neuer Versuch.")
        return Step(state, "stuck", "Reagiert nicht auf das Ausschalten, bitte von Hand ausschalten.")
    if not entry["active"]:
        if state.on and not notify and is_on is None:
            return Step(state, None, "Abgeschaltet. Der Schalter ist nicht verfügbar, ausgeschaltet wird, sobald er wieder da ist.")
        return idle("Abgeschaltet.", action="off" if state.on and not notify else None)
    if not notify and state.on and is_on is False and not fresh:
        return idle("Von Hand ausgeschaltet, Pause bis Mitternacht.", action="paused", paused_on=today)
    if not notify and is_on is None:
        return Step(state, None, "Der Schalter ist nicht verfügbar.")
    if not notify and is_on and not state.on and not fresh:
        return idle("Von Hand eingeschaltet, Energy Hub greift nicht ein.")
    if entry.get("limit_entity"):
        limit = float(entry["limit_below"])
        if limit_value is None or limit_value >= limit:
            text = (
                "Die Bedingung hat keinen Messwert." if limit_value is None
                else f"Nicht nötig: Messwert {_num(limit_value)}, Grenze {_num(limit)}."
            )
            return idle(text, action="off" if state.on and not notify else None)
    if memory["paused_on"]:
        return idle("Von Hand ausgeschaltet, Pause bis Mitternacht.")

    held = state.changed is None or now - state.changed >= timedelta(minutes=float(entry["hold_min"]))
    if state.on:
        if available is not None and available >= need * OFF_SHARE:
            return Step(LoadState(True, state.changed, **memory), None,
                        "Überschuss reicht." if notify else f"Läuft, {_w(available)} übrig.")
        since = state.below_since or now
        left = _left(since, float(entry["off_min"]), now)
        what = "Kein Messwert vom Netzanschluss" if available is None else f"Nur noch {_w(max(0.0, available))} übrig"
        if left == 0 and (held or notify):
            return Step(LoadState(changed=now, **memory), None if notify else "off", f"{what}, gebraucht werden {_w(need)}.")
        wait = f"aus in {left} min" if left else "Mindestlaufzeit"
        return Step(LoadState(True, state.changed, below_since=since, **memory), None, f"{what}, {wait}.")

    if available is None:
        return Step(LoadState(changed=state.changed, **memory), None, "Kein Messwert vom Netzanschluss.")
    if notify and draw_w >= max(10.0, need * RUNNING_SHARE):
        return Step(LoadState(changed=state.changed, **memory), None, f"Läuft gerade mit {_w(draw_w)}.")
    if available < need:
        return Step(LoadState(changed=state.changed, **memory), None,
                    f"Wartet: {_w(max(0.0, available))} von {_w(need)} übrig.")
    since = state.above_since or now
    left = _left(since, float(entry["on_min"]), now)
    if left or settling or not (held or notify):
        wait = f"noch {left} min" if left else "gleich" if settling else "Mindestpause"
        return Step(LoadState(changed=state.changed, above_since=since, **memory), None,
                    f"Genug übrig ({_w(available)}), {wait}.")
    text = f"{_w(available)} übrig, gebraucht werden {_w(need)}."
    if notify:
        first = state.notified_on != today
        memory["notified_on"] = today
        return Step(LoadState(True, now, **memory), "notify" if first else None, text)
    return Step(LoadState(True, now, **memory), "on", text)
