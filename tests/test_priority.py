"""Prioritätenliste und Wallbox: Rechnung ohne HA, danach die Abläufe im Regler."""
from __future__ import annotations

import asyncio
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
from test_controller import CLOCK, c, make, tick  # noqa: E402

import energy_hub_under_test.priority as p  # noqa: E402

NETZ, WALLBOX, PV, AKKU = "sensor.netz", "sensor.go_echarger_250562_nrg_12", "sensor.pv", "sensor.akku"
BAD, BAD_W, BAD_C = "switch.badheizung", "sensor.badheizung_w", "sensor.bad_temperatur"
NOW = datetime(2026, 6, 1, 12, 0)


def bad(**extra):
    return {"kind": "switch", "name": "Bad", "switch_entity": BAD, "power_w": 1000, **extra}


def liste(*ids):
    known = {e["id"]: e for e in p.initial_entries(True)}
    known["bad"] = p.clean_entry(bad(), "bad")
    known["wasch"] = p.clean_entry({"kind": "notify", "name": "Wäsche", "power_w": 2000}, "wasch")
    return [known[i] for i in ids]


# ------------------------------------------------------------------ Rechnung
@pytest.mark.parametrize("netz", [-3000, 0, 1500])
@pytest.mark.parametrize("bad_w", [0, 1000])
@pytest.mark.parametrize("ac_power", [-2500, 0, 1800])
@pytest.mark.parametrize("regler", [-1000, 0, 700])
@pytest.mark.parametrize("vorziehen", [True, False])
def test_wallbox_rechnet_wie_die_bisherige_automation(netz, bad_w, ac_power, regler, vorziehen):
    """Bisher: (Netz − Bad) − Regler − (−AC-Leistung des Akkus, wenn das Auto Vorrang hat)."""
    bisher = (netz - bad_w) - regler - ((ac_power * -1) if vorziehen else 0)
    values = p.wallbox_values(
        liste("heat_pump", "wallbox", "bad"), {"heat_pump": 1800, "wallbox": 4000, "bad": bad_w},
        netz, 5200, -ac_power, regler, vorziehen,
    )
    assert values == {"pGrid": bisher, "pAkku": 0.0, "pPv": 5200}


def test_was_ueber_der_wallbox_steht_bleibt_verbrauch():
    draws = {"heat_pump": 1800, "wallbox": 4000, "bad": 1000, "wasch": 2000}
    args = (draws, -500, None, 0, 0, False)
    assert p.wallbox_values(liste("bad", "heat_pump", "wallbox"), *args)["pGrid"] == -500
    assert p.wallbox_values(liste("wallbox", "bad", "heat_pump"), *args)["pGrid"] == -3300
    # Eine laufende Waschmaschine weicht nicht und wird deshalb nicht herausgerechnet
    assert p.wallbox_values(liste("wallbox", "wasch"), *args)["pGrid"] == -500


def test_uebrig_zaehlt_eigenes_und_alles_darunter():
    entries = liste("heat_pump", "bad", "wallbox")
    draws = {"heat_pump": 2000, "bad": 900, "wallbox": 3000}
    entry = entries[1]
    assert p.available_w(entries, entry, draws, -100, None) == 4000
    assert p.available_w(entries, entry, draws, -100, 800) == 4000  # der Akku lädt zuerst
    assert p.available_w(entries, {**entry, "before_battery": True}, draws, -100, 800) == 4800
    assert p.available_w(entries, {**entry, "before_battery": True}, draws, -100, -800) == 3200
    assert p.available_w(entries, entry, draws, -100, -800) == 3200
    assert p.available_w(entries, entry, draws, None, 0) is None


def test_verschieben_bleibt_am_rand_stehen():
    ids = lambda entries: [e["id"] for e in entries]  # noqa: E731
    entries = liste("heat_pump", "wallbox", "bad")
    assert ids(p.move(entries, "bad", -1)) == ["heat_pump", "bad", "wallbox"]
    assert ids(p.move(entries, "heat_pump", -1)) == ["heat_pump", "wallbox", "bad"]
    assert ids(p.move(entries, "bad", 1)) == ["heat_pump", "wallbox", "bad"]
    assert ids(p.move(entries, "fehlt", 1)) == ["heat_pump", "wallbox", "bad"]


@pytest.mark.parametrize("raw", [
    {"kind": "switch", "name": "Bad"},
    {"kind": "switch", "name": "Bad", "switch_entity": "sensor.bad"},
    {"kind": "notify", "name": "  "},
    {"kind": "wallbox", "name": "Zweite"},
    {"kind": "notify", "name": "Bad", "limit_entity": BAD_C},
])
def test_ungueltige_eintraege(raw):
    with pytest.raises(ValueError):
        p.clean_entry(raw, "x")


def test_eintrag_begrenzt_zahlen():
    entry = p.clean_entry(bad(power_w=0, on_min=0, hold_min=999, unbekannt=1), "x")
    assert (entry["power_w"], entry["on_min"], entry["hold_min"]) == (50, 0, 240)
    assert "unbekannt" not in entry


@pytest.mark.parametrize(("text", "entity", "topic"), [
    (None, WALLBOX, "go-eCharger/250562/ids/set"),
    ("123456", WALLBOX, "go-eCharger/123456/ids/set"),
    ("go-eCharger/123456", None, "go-eCharger/123456/ids/set"),
    ("haus/goe/ids/set", None, "haus/goe/ids/set"),
    (None, "sensor.andere_wallbox_123456", None),
    (None, None, None),
])
def test_mqtt_thema(text, entity, topic):
    assert p.goe_topic(text, (entity,)) == topic


def lauf(entry, werte, state=None, *, is_on=None, limit=None):
    """Prüft je Minute einen Wert; der Schalter folgt der Regelung, wenn is_on fehlt."""
    state = state or p.LoadState()
    actions = []
    for minute, available in enumerate(werte):
        step = p.step_load(
            entry, state, NOW + timedelta(minutes=minute), available=available,
            is_on=state.on if is_on is None else is_on, draw_w=0, limit_value=limit, settling=False,
        )
        state = step.state
        actions.append(step.action)
    return actions, state


def test_ein_nach_fuenf_minuten_aus_nach_mindestlaufzeit():
    entry = p.clean_entry(bad(), "x")
    actions, state = lauf(entry, [1000] * 6)
    assert actions == [None] * 5 + ["on"] and state.on
    # 80 % der Leistung reichen zum Weiterlaufen
    assert lauf(entry, [800] * 30, state)[0] == [None] * 30
    actions, _ = lauf(entry, [1000] * 6 + [799] * 12)
    assert actions.index("off") == 15  # eingeschaltet in Minute 5, 10 min Mindestlaufzeit


def test_wolke_setzt_die_wartezeit_zurueck_und_fehlender_wert_schaltet_aus():
    entry = p.clean_entry(bad(), "x")
    assert "on" not in lauf(entry, [1000] * 4 + [500] + [1000] * 5)[0]
    actions, _ = lauf(entry, [1000] * 6 + [None] * 12)
    assert "off" in actions


def test_mindestpause():
    entry = p.clean_entry(bad(on_min=0), "x")
    actions, _ = lauf(entry, [5000] * 11, p.LoadState(changed=NOW))
    assert actions.index("on") == 10


def test_von_hand_ausgeschaltet_heisst_pause_bis_mitternacht():
    entry = p.clean_entry(bad(), "x")
    actions, state = lauf(entry, [3000] * 9, p.LoadState(on=True, changed=NOW - timedelta(minutes=5)), is_on=False)
    assert actions == ["paused"] + [None] * 8
    assert state.paused_on == "2026-06-01"
    step = p.step_load(entry, state, NOW + timedelta(days=1), available=3000, is_on=False, draw_w=0,
                       limit_value=None, settling=False)
    assert step.state.paused_on is None and step.state.above_since


def test_von_hand_eingeschaltet_bleibt_an():
    actions, state = lauf(p.clean_entry(bad(), "x"), [-500] * 30, is_on=True)
    assert actions == [None] * 30 and not state.on


def test_bedingung_beendet_sofort():
    entry = p.clean_entry(bad(limit_entity=BAD_C, limit_below=27), "x")
    assert "on" in lauf(entry, [2000] * 6, limit=26.9)[0]
    assert "on" not in lauf(entry, [2000] * 6, limit=27)[0]
    assert "on" not in lauf(entry, [2000] * 6, limit=None)[0]
    actions, _ = lauf(entry, [2000], p.LoadState(on=True, changed=NOW), limit=27)
    assert actions == ["off"]


def test_meldung_nur_einmal_am_tag_und_nicht_im_lauf():
    entry = p.clean_entry({"kind": "notify", "name": "Wäsche", "power_w": 2000}, "x")
    actions, state = lauf(entry, [2500] * 10 + [0] * 10 + [2500] * 10)
    assert actions.count("notify") == 1 and state.on
    step = p.step_load(entry, p.LoadState(above_since=NOW - timedelta(hours=1)), NOW, available=2500, is_on=None,
                       draw_w=400, limit_value=None, settling=False)
    assert step.action is None and not step.state.on


# ------------------------------------------------------------------ Regler
def anlage(**extra):
    hass, ctrl = make(c.ACT_DRY_RUN, **{
        c.CONF_SURPLUS_SOURCE: c.SURPLUS_FROM_GRID, c.CONF_ENT_GRID: NETZ, c.CONF_ENT_WALLBOX: WALLBOX,
        c.CONF_ENT_PV: PV, c.CONF_ENT_BATTERY: AKKU, **extra,
    })
    for entity_id, value in ((NETZ, -1500), (WALLBOX, 0), (PV, 4000), (AKKU, 0), (BAD_W, 0)):
        hass.states.set(entity_id, value, unit_of_measurement="W")
    hass.states.set(BAD, "off")
    return hass, ctrl


async def minuten(ctrl, count):
    for _ in range(count):
        await tick(ctrl, 1)


def schaltungen(hass):
    return [(s, d["entity_id"]) for domain, s, d in hass.services.calls if domain == "homeassistant"]


def test_wallbox_sendet_erst_nach_dem_einschalten():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        await ctrl.priority.async_send()
        assert hass.services.calls == []
        await ctrl.priority.async_set_active("wallbox", True)
        await ctrl.priority.async_set_wallbox(before_battery=True, offset_w=500)
        hass.states.set(AKKU, -1000)  # lädt
        hass.services.calls.clear()
        await ctrl.priority.async_send()
        domain, service, data = hass.services.calls[-1]
        assert (domain, service, data["topic"]) == ("mqtt", "publish", "go-eCharger/250562/ids/set")
        assert (data["qos"], data["retain"]) == (0, False)
        assert json.loads(data["payload"]) == {"pGrid": -3000, "pAkku": 0, "pPv": 4000}
        # Ohne Netzwert wird nichts gesendet, und der Problem-Sensor sagt es
        hass.states.set(NETZ, "unavailable")
        hass.services.calls.clear()
        await ctrl.priority.async_send()
        assert hass.services.calls == [] and ctrl.priority.sent is None
        await tick(ctrl)
        assert any("nichts an den go-e" in text for text in ctrl.problems)

    asyncio.run(run())


def test_anpassung_ist_begrenzt_und_uebersteht_den_neustart():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        await ctrl.priority.async_set_wallbox(offset_w=99999)
        await ctrl.priority.async_save(bad())
        await ctrl.async_stop()
        neu = type(ctrl)(hass, ctrl.entry)
        await neu.async_start()
        assert neu.priority.offset_w == p.OFFSET_LIMIT_W
        assert [e["name"] for e in neu.priority.entries] == ["Wärmepumpe", "Wallbox", "Bad"]

    asyncio.run(run())


def test_reihenfolge_schaltet_und_der_untere_weicht():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        hass.states.set("switch.flur", "off")
        await ctrl.priority.async_save(bad())
        await ctrl.priority.async_save({"kind": "switch", "name": "Flur", "switch_entity": "switch.flur", "power_w": 600})
        hass.states.set(NETZ, -2000)
        await minuten(ctrl, 5)
        assert schaltungen(hass) == [("turn_on", BAD)]
        hass.states.set(NETZ, -1000)  # das Bad zieht jetzt 1 kW
        await minuten(ctrl, 3)
        assert schaltungen(hass) == [("turn_on", BAD), ("turn_on", "switch.flur")]
        # Es wird dunkler: 400 W Bezug. Flur hat nur noch 200 W übrig, das Bad mit Flur zusammen 1.200 W
        hass.states.set(NETZ, 400)
        while len(schaltungen(hass)) < 3:
            await minuten(ctrl, 1)
        hass.states.set(NETZ, -200)
        await minuten(ctrl, 15)
        assert schaltungen(hass)[2:] == [("turn_off", "switch.flur")]
        titles = [e.get("title") for e in ctrl._data["log"]]
        assert "Bad eingeschaltet" in titles and "Flur ausgeschaltet" in titles

    asyncio.run(run())


def test_neustart_erinnert_sich_an_eigene_schaltung():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        entry_id = await ctrl.priority.async_save(bad())
        await minuten(ctrl, 6)
        await ctrl.async_stop()
        neu = type(ctrl)(hass, ctrl.entry)
        await neu.async_start()
        assert neu.priority.is_on(entry_id)
        hass.states.set(NETZ, 3000)
        await minuten(neu, 16)
        assert schaltungen(hass)[-1] == ("turn_off", BAD)

    asyncio.run(run())


def test_abschalten_loeschen_und_entfernen_schalten_aus():
    async def run():
        for ende in ("abschalten", "loeschen", "entfernen"):
            hass, ctrl = anlage()
            await ctrl.async_start()
            entry_id = await ctrl.priority.async_save(bad())
            await minuten(ctrl, 6)
            assert hass.states.get(BAD).state == "on"
            if ende == "abschalten":
                await ctrl.priority.async_set_active(entry_id, False)
            elif ende == "loeschen":
                await ctrl.priority.async_delete(entry_id)
            else:
                await ctrl.async_stop()
                await type(ctrl)(hass, ctrl.entry).async_release()
            assert hass.states.get(BAD).state == "off", ende

    asyncio.run(run())


def test_fehler_beim_schalten_wartet_und_wird_gemeldet():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        await ctrl.priority.async_save(bad())
        hass.services.fail = True
        await minuten(ctrl, 7)
        assert sum(e["kind"] == "error" for e in ctrl._data["log"]) == 1
        assert any("Bad ließ sich nicht schalten" in text for text in ctrl.problems)
        hass.services.fail = False
        await minuten(ctrl, 5)
        assert schaltungen(hass) == [("turn_on", BAD)] and not ctrl.problems

    asyncio.run(run())


def test_abgeschaltet_waehrend_der_schalter_fehlt_schaltet_spaeter_aus():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        entry_id = await ctrl.priority.async_save(bad())
        await minuten(ctrl, 6)
        hass.states.set(BAD, "unavailable")
        await ctrl.priority.async_set_active(entry_id, False)
        await minuten(ctrl, 3)
        assert schaltungen(hass) == [("turn_on", BAD)]
        assert ctrl.priority.is_on(entry_id)  # noch nicht vergessen
        hass.states.set(BAD, "on")
        await minuten(ctrl, 2)
        assert schaltungen(hass) == [("turn_on", BAD), ("turn_off", BAD)]

    asyncio.run(run())


def test_loeschen_waehrend_der_schalter_fehlt_warnt():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        entry_id = await ctrl.priority.async_save(bad())
        await minuten(ctrl, 6)
        hass.states.set(BAD, "unavailable")
        await ctrl.priority.async_delete(entry_id)
        assert ctrl.priority.entry(entry_id) is None
        assert any("vielleicht noch an" in e["text"] for e in ctrl._data["log"])

    asyncio.run(run())


def test_verlorenes_ausschalten_wird_wiederholt():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        entry_id = await ctrl.priority.async_save(bad())
        await minuten(ctrl, 6)
        hass.services.deaf.add(BAD)
        await ctrl.priority.async_set_active(entry_id, False)
        assert schaltungen(hass)[-1] == ("turn_off", BAD) and hass.states.get(BAD).state == "on"
        await minuten(ctrl, 2)
        hass.services.deaf.clear()
        await minuten(ctrl, 2)
        assert hass.states.get(BAD).state == "off" and not ctrl.problems
        # Danach von Hand ein: Das bleibt an
        davor = len(schaltungen(hass))
        hass.states.set(BAD, "on")
        await minuten(ctrl, 10)
        assert len(schaltungen(hass)) == davor and hass.states.get(BAD).state == "on"

    asyncio.run(run())


def test_geraet_laesst_sich_nicht_ausschalten_wird_einmal_gemeldet():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        entry_id = await ctrl.priority.async_save(bad())
        await minuten(ctrl, 6)
        hass.services.deaf.add(BAD)
        await ctrl.priority.async_set_active(entry_id, False)
        await minuten(ctrl, 20)
        assert schaltungen(hass).count(("turn_off", BAD)) == 1 + p.OFF_TRIES
        assert sum(e["kind"] == "error" for e in ctrl._data["log"]) == 1
        assert any("Reagiert nicht" in text for text in ctrl.problems)
        hass.states.set(BAD, "off")
        await minuten(ctrl, 1)
        assert not ctrl.problems

    asyncio.run(run())


@pytest.mark.parametrize("wert", ["nan", "inf", "-inf"])
def test_unsinniger_netzwert_geht_nicht_an_den_go_e(wert):
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        await ctrl.priority.async_set_active("wallbox", True)
        vorher = len(hass.services.calls)
        hass.states.set(NETZ, wert)
        await ctrl.priority.async_send()
        assert len(hass.services.calls) == vorher
        assert ctrl.priority.sent is None and "keinen Wert" in ctrl.priority.send_error

    asyncio.run(run())


def test_haengender_netzwert_geht_nach_zehn_minuten_nicht_mehr_an_den_go_e():
    async def run():
        hass, ctrl = anlage()
        await ctrl.async_start()
        await ctrl.priority.async_set_active("wallbox", True)
        wert = hass.states.get(NETZ).state
        CLOCK.advance(minutes=8)
        hass.states.set(NETZ, wert)  # derselbe Wert, aber frisch gemeldet
        CLOCK.advance(minutes=9)
        await ctrl.priority.async_send()
        assert ctrl.priority.sent is not None
        vorher = len(hass.services.calls)
        CLOCK.advance(minutes=2)
        await ctrl.priority.async_send()
        assert len(hass.services.calls) == vorher and ctrl.priority.sent is None
        assert "über 10 min nichts Neues" in ctrl.priority.problems()[0]
        hass.states.set(NETZ, wert)
        await ctrl.priority.async_send()
        assert len(hass.services.calls) == vorher + 1 and not ctrl.priority.problems()

    asyncio.run(run())


def test_meldung_kommt_auch_beim_kleinen_umfang():
    async def run():
        hass, ctrl = anlage(**{c.CONF_NOTIFY_SERVICE: "notify.mobile_app_handy"})
        hass.services.notify.add("mobile_app_handy")
        await ctrl.async_start()
        await ctrl.priority.async_save({"kind": "notify", "name": "Waschmaschine", "power_w": 1200})
        await minuten(ctrl, 8)
        titles = [data["title"] for _service, data in hass.services.sent]
        assert titles.count("Energy Hub · Waschmaschine jetzt möglich") == 1

    asyncio.run(run())


def test_feste_eintraege_und_doppelte_schalter():
    async def run():
        _hass, ctrl = anlage()
        await ctrl.async_start()
        await ctrl.priority.async_save(bad())
        for falsch in (ctrl.priority.async_delete("wallbox"), ctrl.priority.async_save(bad(name="Zweites Bad")),
                       ctrl.priority.async_save({**bad(), "id": "weg"})):
            with pytest.raises(ValueError):
                await falsch
        # Der Schalter der Wärmepumpe ist die Automatik
        await ctrl.priority.async_set_active("heat_pump", False)
        assert ctrl.automation is False

    asyncio.run(run())


def test_waermepumpe_sieht_was_unter_ihr_steht():
    async def run():
        hass, ctrl = anlage()
        hass.states.set(WALLBOX, 3000)
        await ctrl.async_start()
        entry_id = await ctrl.priority.async_save(bad())
        hass.states.set(BAD, "on")
        await tick(ctrl)
        assert ctrl.snapshot()["state"]["inputs"]["surplus_w"] == 5500
        # Wallbox und Bad nach oben: Ihr Strom fehlt der Wärmepumpe jetzt
        await ctrl.priority.async_move("wallbox", -1)
        assert ctrl.snapshot()["state"]["inputs"]["surplus_w"] == 2500
        for _ in range(2):
            await ctrl.priority.async_move(entry_id, -1)
        assert [e["id"] for e in ctrl.priority.entries][0] == entry_id
        assert ctrl.snapshot()["state"]["inputs"]["surplus_w"] == 1500

    asyncio.run(run())


def test_momentbild_laesst_sich_als_json_senden():
    async def run():
        _hass, ctrl = anlage()
        await ctrl.async_start()
        await ctrl.priority.async_save(bad(power_entity=BAD_W))
        await ctrl.priority.async_set_active("wallbox", True)
        await minuten(ctrl, 2)
        snap = json.loads(json.dumps(ctrl.snapshot()))["priority"]
        assert [e["kind"] for e in snap["entries"]] == ["heat_pump", "wallbox", "switch"]
        assert snap["wallbox"]["sent"]["pGrid"] == -1500
        assert snap["entries"][2]["available_w"] == 1500

    asyncio.run(run())
