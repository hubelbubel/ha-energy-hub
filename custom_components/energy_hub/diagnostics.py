"""Diagnose-Download: Momentbild wie im Panel, Logbuch und das Gedächtnis des Reglers."""
from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from . import const as c
from .controller import Controller
from .diagnose import async_diagnose


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: ConfigEntry) -> dict[str, Any]:
    """Alles für die Frage „Warum hat der Regler so entschieden?“; das Handy ist geschwärzt."""

    def regler() -> dict[str, Any]:
        return _regler(hass, entry.runtime_data)

    return await async_diagnose(
        hass,
        entry,
        c.VERSION,
        {"momentbild": lambda: entry.runtime_data.snapshot(), "regler": regler},
        geheim=(c.CONF_NOTIFY_SERVICE, "notify_setup"),
    )


def _regler(hass: HomeAssistant, ctrl: Controller) -> dict[str, Any]:
    service = ctrl.notify_service
    sun = hass.states.get("sun.sun")
    return {
        "einstellungen": ctrl._settings(),
        "messwerte": ctrl._inputs,
        "entscheidung": ctrl._decision,
        "zeiten": ctrl._timers,
        "prioritaeten": {
            "zustaende": ctrl.priority._states,
            "fehler": ctrl.priority._errors,
            "naechster_versuch": ctrl.priority._retry_at,
            "zuletzt_eingeschaltet": ctrl.priority._switched_at,
        },
        "verdichter_laeufe": ctrl._runs,
        "nachladen": ctrl._reload_check,
        "nachladen_fehler": ctrl._reload_error,
        "nachladen_wieder_ab": ctrl._reload_retry_at,
        "erneut_gesetzt": ctrl._reapplied,
        "steht_an_seit": ctrl._since,
        "warmwasser_kalt_seit": ctrl._cold_since,
        "akku_abschnitt": ctrl._segment,
        "gestartet": ctrl._started_at,
        "zuletzt_gestellt": ctrl._last_apply,
        "ueberschuss_messungen": {
            key: [f"{t:%H:%M:%S} {w:.0f} W" for t, w in reihe] for key, reihe in ctrl._samples.items()
        },
        # Logbuch steht im Momentbild, die alte Anordnung der Kacheln gehört zu Solar
        "gespeichert": {k: v for k, v in ctrl._data.items() if k not in ("log", "pv_grid")},
        "benachrichtigung": {
            "eingerichtet": bool(service),
            "dienst_vorhanden": bool(service) and hass.services.has_service("notify", service),
        },
        "briefing": {
            "quelle_prognose": ctrl.briefing.source,
            "fehler": ctrl.briefing.error,
            "zuletzt_gesendet": ctrl._data.get("briefing_sent"),
            "bild": {"bytes": len(ctrl.briefing.picture or b""), "fehler": ctrl.briefing.picture_error},
            # Wie viele Stundenwerte je Zähler da sind; 0 heißt: keine Langzeitstatistik
            "stundenwerte": {name: len(werte) for name, werte in ctrl.briefing.series.items()},
        },
        "sonne": sun and {"zustand": sun.state, "steigt": sun.attributes.get("rising")},
    }
