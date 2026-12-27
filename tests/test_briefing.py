"""Morgenbriefing (briefing.py) ohne Home Assistant, dazu die Zeiten der Meldung mit fake_ha."""
from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta, timezone
import importlib
from pathlib import Path
import sys
import types

import pytest

import fake_ha

_PKG = types.ModuleType("energy_hub_pure")
_PKG.__path__ = [str(Path(__file__).parents[1] / "custom_components" / "energy_hub")]
sys.modules.setdefault("energy_hub_pure", _PKG)
b = importlib.import_module("energy_hub_pure.briefing")

controller, c = fake_ha.install()
bc = importlib.import_module("energy_hub_under_test.briefing_control")

TZ = timezone(timedelta(hours=1))
TODAY = date(2026, 12, 24)  # Donnerstag
SEVEN = datetime(2026, 12, 24, 7, 0, tzinfo=TZ)
# Anteile der Stunden 9 bis 15 Uhr an einem Wintertag
SHAPE = {9: 0.08, 10: 0.16, 11: 0.21, 12: 0.21, 13: 0.17, 14: 0.12, 15: 0.05}


def sun(*totals: float) -> dict[datetime, float]:
    """Prognose ab heute mit diesen Tagessummen in kWh, alle Stunden belegt."""
    out = {}
    for i, total in enumerate(totals):
        start = datetime(2026, 12, 24, tzinfo=TZ) + timedelta(days=i)
        for h in range(24):
            out[(start + timedelta(hours=h)).astimezone(timezone.utc)] = total * SHAPE.get(h, 0.0)
    return out


def load(base: float = 0.4, extra: float = 0.0):
    return b.Load((base,) * 24, (extra,) * 24, True)


def days(*totals: float, now: datetime = SEVEN, use=None, battery=None):
    return b.preview(sun(*totals), use or load(), battery, now)[0]


# ------------------------------------------------------------------------ Vorschau
def test_vorschau_zaehlt_tage_fenster_und_einstufung():
    result = days(3, 6, 20)
    assert [round(d.pv_kwh, 1) for d in result] == [3, 6, 20]
    assert [d.rating for d in result] == ["wenig", "eine", "mehrere"]
    first = result[0].window
    # 11 bis 14 Uhr bringt die meiste Sonne: 0,59 · 3 kWh minus 3 · 0,4 kWh Grundverbrauch
    assert (first.start.hour, first.end.hour) == (11, 14)
    assert first.spare_kwh == pytest.approx(0.59 * 3 - 1.2)


def test_heute_zaehlt_nur_was_noch_kommt():
    now = datetime(2026, 12, 24, 13, 30, tzinfo=TZ)
    today = days(10, 10, now=now)[0]
    assert today.pv_kwh == pytest.approx(10)
    assert today.pv_left_kwh == pytest.approx(10 * (0.17 / 2 + 0.12 + 0.05))
    assert today.window.start.hour == 13
    assert today.load_kwh == pytest.approx(10.5 * 0.4)
    evening = days(10, 10, now=now.replace(hour=20))[0]
    assert evening.window is None and evening.rating == "wenig"


def test_nur_tage_die_die_prognose_ganz_abdeckt():
    forecast = sun(5, 5, 5)
    cut = datetime(2026, 12, 26, 10, tzinfo=TZ)
    forecast = {t: v for t, v in forecast.items() if t < cut}
    assert len(b.forecast_days(forecast, TODAY, TZ)) == 2
    assert b.forecast_days({}, TODAY, TZ) == []
    assert b.preview({}, load(), None, SEVEN) == ([], None)


def test_akku_wird_voll_und_reicht_bis_in_den_abend():
    result, empty_at = b.preview(sun(20, 5), load(0.5), b.Battery(5, 10), SEVEN)
    assert result[0].full_at.hour in (11, 12, 13)
    assert result[0].soc_max == pytest.approx(100)
    # 4,5 kWh nutzbar, ab 16 Uhr 0,5 kWh je Stunde, davor hilft die Sonne noch etwas
    assert empty_at == datetime(2026, 12, 25, 1, tzinfo=TZ) or empty_at.date() == date(2026, 12, 25)
    text = b.outlook_text(result[0], load(0.5), b.Battery(5, 10), empty_at)
    assert "wird gegen" in text and "voll und reicht dann bis etwa" in text


def test_energie_geht_auf():
    """Verbrauch = Sonne selbst genutzt + Akku + Netz, ohne Akku genau."""
    day = days(12, use=load(0.4, 0.2))[0]
    assert day.pv_left_kwh - day.spare_kwh == pytest.approx(day.load_kwh - day.grid_kwh)


def test_zeitumstellung_hat_25_stunden():
    tz = __import__("zoneinfo").ZoneInfo("Europe/Berlin")
    start = datetime(2026, 10, 25, tzinfo=tz)
    forecast = {start.astimezone(timezone.utc) + timedelta(hours=h): 0.1 for h in range(25)}
    result, _ = b.preview(forecast, load(1.0), None, start)
    assert result[0].load_kwh == pytest.approx(25)


# ------------------------------------------------------------------------- Wäsche
def test_heute_waschen_wenn_es_danach_nicht_mehr_reicht():
    assert b.wash_text(days(8, 1, 2, 1, 20), TODAY) == (
        "Am besten heute waschen, zwischen 11 und 14 Uhr. "
        "Bis einschließlich Sonntag reicht die Sonne dann nicht mehr dafür."
    )


def test_heute_passt_es_und_morgen_noch_besser():
    assert b.wash_text(days(6, 20), TODAY) == (
        "Heute passt eine Maschine gut hinein, am besten zwischen 11 und 14 Uhr. Noch mehr übrig ist morgen."
    )
    assert b.wash_text(days(20, 21), TODAY) == (
        "Heute passen Waschmaschine und Trockner gut hinein, am besten zwischen 11 und 14 Uhr."
    )


def test_warten_lohnt_sich():
    assert b.wash_text(days(2, 1, 7), TODAY) == (
        "Mit der Wäsche besser warten: Am Samstag reicht die Sonne dafür, am besten zwischen 11 und 14 Uhr."
    )


def test_an_keinem_tag_genug_nennt_den_besten():
    assert b.wash_text(days(1, 1.5, 3, 2, 30), TODAY) == (
        "In den nächsten Tagen reicht die Sonne nicht für eine ganze Maschine. "
        "Am meisten hilft sie am Samstag zwischen 11 und 14 Uhr."
    )
    assert "kaum Sonne" in b.wash_text(days(0, 0, 0), TODAY)


# --------------------------------------------------------------------------- Ziel
def test_ziel_je_nach_sonne():
    title, text = b.goal(days(20, 5), TODAY, wallbox=True)
    assert title == "Die Sonne selbst nutzen" and "fürs Auto" in text
    assert "Auto" not in b.goal(days(20, 5), TODAY, wallbox=False)[1]
    assert b.goal(days(6), TODAY, wallbox=True)[0] == "Ein großes Gerät in die Sonne legen"
    assert b.goal(days(2), TODAY, wallbox=True)[0] == "Sparsam durch den Tag"
    title, text = b.goal(days(6, 4.2, now=SEVEN.replace(hour=19)), TODAY, wallbox=True)
    assert title == "Große Verbraucher aufschieben" and "Morgen sind es voraussichtlich 4,2 kWh" in text


# ---------------------------------------------------------------------- Verbrauch
def past(n: int, per_hour) -> dict[datetime, float]:
    """Stundenwerte der letzten n Tage; per_hour(Tage zurück, Stunde)."""
    out = {}
    for back in range(1, n + 1):
        start = datetime(2026, 12, 24, tzinfo=TZ) - timedelta(days=back)
        for h in range(24):
            out[(start + timedelta(hours=h)).astimezone(timezone.utc)] = per_hour(back, h)
    return out


def test_verbrauch_aus_den_zaehlern_ohne_auto():
    t = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
    late = t + timedelta(hours=1)
    series = {
        "import": {t: 1.0, late: 1.0}, "pv": {t: 5.0}, "export": {t: 0.5}, "charge": {t: 1.0},
        "discharge": {}, "car": {t: 3.0},
    }
    assert b.hourly_use(series) == {t: 1.5}  # die Stunde ohne PV-Wert fällt weg


def test_typischer_tag_trennt_grundverbrauch_und_schuebe():
    # jede vierte Stunde läuft die Wärmepumpe mit 2 kWh, sonst 0,3 kWh
    use = past(14, lambda back, h: 2.0 if (h + back) % 4 == 0 else 0.3)
    used = b.daily_use(use, {}, {}, TODAY, TZ)
    assert len(used) == 14
    learned = b.learn_load(use, used, TZ)
    assert learned.known
    assert learned.base[12] == pytest.approx(0.3)
    assert sum(learned.base) + sum(learned.extra) == pytest.approx(6 * 2.0 + 18 * 0.3)
    assert not b.learn_load(use, used[:3], TZ).known


def test_vergleich_der_wochen_mit_aussentemperatur():
    use = past(14, lambda back, h: 1.2 if back <= 7 else 1.0)
    outdoor = past(14, lambda back, h: 2.0 if back <= 7 else 5.0)
    used = b.daily_use(use, {}, outdoor, TODAY, TZ)
    assert b.trend_text(used, TODAY) == (
        "In den letzten 7 Tagen waren es im Schnitt 28,8 kWh am Tag, 20 % mehr als in der Woche davor. "
        "Draußen war es um 3 °C kälter."
    )
    same = b.daily_use(past(14, lambda back, h: 1.0), {}, {}, TODAY, TZ)
    assert b.trend_text(same, TODAY).endswith("etwa so viel wie in der Woche davor.")
    assert b.trend_text(same[-3:], TODAY) == ""


def test_gestern_mit_vorhersage():
    pv = past(1, lambda back, h: 0.25)
    used = b.daily_use(past(1, lambda back, h: 1.0), pv, {}, TODAY, TZ)
    assert b.yesterday_text(used, 5.5, TODAY) == "Gestern: 24,0 kWh verbraucht, 6,0 kWh vom Dach (vorhergesagt 5,5 kWh)."
    assert b.yesterday_text([], 5.5, TODAY) == ""


def test_ganzes_briefing_auch_ohne_verbrauch():
    data = b.build(sun(4.4, 1.2, 6, 5.1, 2), SEVEN)
    assert data["sun"] == "Heute 4,4 kWh, morgen 1,2 kWh vom Dach. Danach Sa 6,0, So 5,1, Mo 2,0 kWh."
    assert data["outlook"] == "" and data["trend"] == "" and data["days"][0]["load_kwh"] is None
    assert [d["name"] for d in data["days"][:3]] == ["Heute", "Morgen", "Samstag"]
    assert b.push_text(data).splitlines()[1].startswith("Ziel: ")
    assert b.build({}, SEVEN) is None


def test_grafik_zeigt_heute_je_stunde_mit_bestem_fenster():
    data = b.build(sun(8, 1, 2, 1), SEVEN)
    hours = data["chart"]["hours"]
    assert sum(x["pv_kwh"] for x in hours) == pytest.approx(8, abs=0.1)
    assert [x["hour"] for x in hours] == list(range(hours[0]["hour"], hours[-1]["hour"] + 1))
    best = [x["hour"] for x in hours if x["best"]]
    assert len(best) == 3
    assert data["chart"]["wash"] == {"title": "Heute waschen", "text": f"{best[0]}–{best[0] + 3} Uhr", "good": True}
    assert data["chart"]["next"] == "morgen nur 1,0 kWh ↘"
    assert data["chart"]["tiles"] == []
    assert b.push_title(data) == "Heute 8,0 kWh Sonne"
    assert data["push"] == f"Große Geräte zwischen {best[0]} und {best[0] + 3} Uhr laufen lassen."


def test_grafik_bei_wenig_sonne():
    warten = b.build(sun(0.05, 1, 9, 1), SEVEN)
    assert warten["chart"]["wash"]["title"] == "Waschen besser" and warten["chart"]["wash"]["text"].startswith("Sa, ")
    assert warten["push"].startswith("Große Geräte besser aufschieben: Am Samstag zwischen")
    assert warten["chart"]["next"] == "morgen 1,0 kWh ↗"
    nie = b.build(sun(0, 0.1, 0.1, 0.1), SEVEN)
    assert nie["chart"]["hours"] == [] and nie["chart"]["next"] == "morgen 0,1 kWh →"
    assert not nie["chart"]["wash"]["good"] and "zu wenig Sonne" in nie["push"]


def test_kennzahlen_unter_der_grafik():
    day = b.Day(TODAY, 7, 7, 10, 6, 1, None, "wenig", None, 60)
    load = b.Load(known=True)
    own, week = b.tiles(day, load, b.Battery(10, 20), SEVEN.replace(hour=19), b.Trend(23.1, 0.09, -3))
    assert (own["value"], own["share"], own["notes"]) == ("40 %", 0.4, ["Akku bis etwa 19 Uhr"])
    assert (week["value"], week["notes"]) == ("↗ 9 % mehr", ["23,1 kWh am Tag", "draußen 3 °C kälter"])
    assert b.tiles(day, load, None, None, b.Trend(20, 0.01))[1]["value"] == "→ wie zuvor"
    assert b.tiles(day, b.Load(), None, None, b.Trend(20)) == [
        {"label": "Verbrauch, 7 Tage", "value": "20,0 kWh", "share": None, "notes": ["im Schnitt am Tag"]}]


# ----------------------------------------------------------------- Home Assistant
def test_prognose_der_schnittstelle_je_stunde():
    got = bc.forecast_by_hour({
        "2026-12-24T10:00:00+01:00": 300, "2026-12-24T10:30:00+01:00": 200, "2026-12-24T11:00:00": 9, "kaputt": 1,
    })
    assert got == {datetime(2026, 12, 24, 9, tzinfo=timezone.utc): 0.5}


def test_tagessumme_verteilt_sich_auf_die_hellen_stunden():
    rise, down = datetime(2026, 12, 24, 8, 20, tzinfo=TZ), datetime(2026, 12, 24, 16, 20, tzinfo=TZ)
    got = bc.spread(6.0, rise, down)
    assert sum(got.values()) == pytest.approx(6.0)
    top = max(got, key=got.get).astimezone(TZ).hour
    assert top in (11, 12)


PHONE = "mobile_app_anna"


def make(**extra):
    fake_ha.Store.saved = None
    hass = fake_ha.HomeAssistant()
    hass.services.notify.add(PHONE)
    ctrl = controller.Controller(hass, fake_ha.ConfigEntry({
        **c.DEFAULTS, c.CONF_NOTIFY_SERVICE: f"notify.{PHONE}", c.CONF_ENT_FORECAST_TODAY: "sensor.prognose", **extra,
    }))

    async def forecast(_now):
        return sun(8, 1, 2, 1)

    async def statistics(_now):
        return {}

    ctrl.briefing._forecast = forecast
    ctrl.briefing._statistics = statistics
    return hass, ctrl


@pytest.fixture(autouse=True)
def bild(monkeypatch):
    """Pillow gibt es hier nicht; das echte Bild prüft tests_ha/test_briefing.py."""
    monkeypatch.setattr(bc, "draw", lambda data: b"PNG")


def sent(hass):
    return [data for _service, data in hass.services.sent
            if "Morgenbriefing" in data["title"] or data.get("data", {}).get("clickAction", "").endswith("briefing=1")]


def test_meldung_kommt_einmal_am_morgen_und_oeffnet_das_panel():
    async def run():
        hass, ctrl = make()
        await ctrl.async_start()
        for hour, minute, count in ((6, 59, 0), (7, 0, 1), (7, 1, 1), (9, 0, 1)):
            fake_ha.CLOCK.now = SEVEN.replace(hour=hour, minute=minute)
            await ctrl.briefing.async_tick()
            assert len(sent(hass)) == count, (hour, minute)
        data = sent(hass)[0]
        assert data["title"] == "Heute 8,0 kWh Sonne"
        assert data["message"].startswith("Große Geräte zwischen") and "\n" not in data["message"]
        assert data["data"]["clickAction"] == data["data"]["url"] == "/energy-hub?tab=overview&briefing=1"
        assert data["data"]["image"] == "/api/energy_hub/briefing/2026-12-24.png"
        # Neustart am selben Morgen: keine zweite Meldung
        again = controller.Controller(hass, ctrl.entry)
        again.briefing._forecast, again.briefing._statistics = ctrl.briefing._forecast, ctrl.briefing._statistics
        await again.async_start()
        await again.briefing.async_tick()
        assert len(sent(hass)) == 1
        assert ctrl.snapshot()["briefing"]["goal"]
        assert ctrl._data["briefing_predicted"] == {"2026-12-24": 8.0}
    asyncio.run(run())


@pytest.mark.parametrize("service", [PHONE, "telegram"])
def test_ohne_bild_kommt_der_ausfuehrliche_text(monkeypatch, service):
    def kaputt(_data):
        raise OSError("keine Schrift")

    monkeypatch.setattr(bc, "draw", kaputt)

    async def run():
        hass, ctrl = make(**{c.CONF_NOTIFY_SERVICE: f"notify.{service}"})
        hass.services.notify.add(service)
        await ctrl.async_start()
        fake_ha.CLOCK.now = SEVEN
        await ctrl.briefing.async_tick()
        data = sent(hass)[0]
        assert data["title"] == "Energy Hub · Morgenbriefing"
        assert "Wäsche: Am besten heute waschen" in data["message"]
        assert "image" not in data.get("data", {})
        assert ctrl.briefing.picture_error == ("keine Schrift" if service == PHONE else None)
    asyncio.run(run())


def test_meldung_wartet_auf_das_handy_und_verfaellt_nach_drei_stunden():
    async def run():
        hass, ctrl = make()
        await ctrl.async_start()
        hass.services.notify.clear()
        fake_ha.CLOCK.now = SEVEN
        await ctrl.briefing.async_tick()
        assert ctrl._data["briefing_sent"] is None
        hass.services.notify.add(PHONE)
        fake_ha.CLOCK.now = SEVEN.replace(hour=10)
        await ctrl.briefing.async_tick()
        assert not sent(hass)
        fake_ha.CLOCK.now = SEVEN.replace(hour=9, minute=59)
        await ctrl.briefing.async_tick()
        assert len(sent(hass)) == 1
    asyncio.run(run())


def test_abgeschaltet_kommt_keine_meldung_das_panel_zeigt_es_trotzdem():
    async def run():
        hass, ctrl = make(**{c.CONF_BRIEFING_ENABLED: False})
        await ctrl.async_start()
        fake_ha.CLOCK.now = SEVEN
        await ctrl.briefing.async_tick()
        assert not sent(hass) and ctrl.snapshot()["briefing"]["wash"]
    asyncio.run(run())


def test_ohne_werte_steht_der_grund_im_panel():
    async def run():
        hass, ctrl = make()

        async def nothing(_now):
            return {}

        ctrl.briefing._forecast = nothing
        await ctrl.async_start()
        fake_ha.CLOCK.now = SEVEN
        await ctrl.briefing.async_tick()
        assert not sent(hass)
        assert ctrl.snapshot()["briefing"] == {"error": "Die PV-Prognose liefert gerade keine Werte."}
    asyncio.run(run())
