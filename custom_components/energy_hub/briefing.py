"""Morgenbriefing: Was bringt die Sonne, reicht es, und was ist heute das Ziel?

Wie logic.py bewusst frei von Home-Assistant-Importen: briefing_control.py liefert Prognose
und Verbrauch, dieses Modul rechnet und formuliert. Panel, Sensor und Benachrichtigung
zeigen dieselben Sätze. Getestet in tests/test_briefing.py.
"""
from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from statistics import fmean, median
from typing import Any

# So viele Tage zeigt das Briefing höchstens, heute eingeschlossen
MAX_DAYS = 7
# Bestes Zeitfenster am Tag in Stunden, etwa eine Waschmaschine und ein Trockner nacheinander
WINDOW_H = 3
# So viel muss im Fenster über dem Grundverbrauch übrig sein: eine Maschine bzw. mehrere große Geräte
ONE_LOAD_KWH = 1.5
MORE_LOADS_KWH = 3.0
# So viele Tage darf die Wäsche warten; weiter reicht der Rat nicht
WASH_LOOKAHEAD = 3
# Ein späterer Tag gilt erst als deutlich besser, wenn im Fenster so viel mal mehr übrig ist
CLEARLY_BETTER = 1.5
# Ohne aufgezeichneten Verbrauch gilt dieser Grundverbrauch je Stunde
DEFAULT_BASE_KWH = 0.4
# Der Akku wird nicht ganz leer gemacht, und beim Laden geht etwas verloren
BATTERY_FLOOR = 0.10
BATTERY_FULL = 0.98
CHARGE_EFFICIENCY = 0.9
# Ab so viel freiem Strom am Tag lohnt der Hinweis aufs Auto (nur mit Wallbox)
CAR_KWH = 5.0
# Unter so viel restlichem Ertrag ist die Sonne für heute durch
SUN_DONE_KWH = 0.2
# Vergleich zweier Wochen: so viele Tage mit Daten je Woche, darunter „etwa gleich“
TREND_MIN_DAYS = 5
TREND_SAME = 0.05
TREND_TEMP_K = 1.0
# Ab diesem Ertrag je Stunde gehört eine Stunde zum hellen Teil des Tages in der Grafik
CHART_MIN_KWH = 0.02
# Ein Tag zählt nur mit so vielen gemessenen Stunden (Zeitumstellung: 23)
FULL_DAY_H = 22

RATING_LOW, RATING_ONE, RATING_MORE = "wenig", "eine", "mehrere"
RATING_ORDER = (RATING_LOW, RATING_ONE, RATING_MORE)

WEEKDAYS = ("Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag")


def kwh(value: float) -> str:
    """4.38 -> '4,4 kWh', ab 100 ohne Nachkommastelle."""
    text = f"{value:.0f}" if abs(value) >= 100 else f"{value:.1f}"
    return text.replace(".", ",") + " kWh"


@dataclass(frozen=True)
class Load:
    """Verbrauch je Stunde des Tages: base ist der Grundverbrauch, extra kommt in Schüben dazu."""

    base: tuple[float, ...] = (DEFAULT_BASE_KWH,) * 24
    extra: tuple[float, ...] = (0.0,) * 24
    known: bool = False


@dataclass(frozen=True)
class Battery:
    """Akku jetzt: Kapazität in kWh und Ladestand in Prozent."""

    kwh: float
    soc: float


@dataclass(frozen=True)
class Window:
    """Bestes Zeitfenster eines Tages; spare_kwh bleibt darin über dem Grundverbrauch übrig."""

    start: datetime
    end: datetime
    spare_kwh: float


@dataclass(frozen=True)
class Day:
    """Ein Tag der Vorschau. Verbrauch und Netz zählen heute erst ab jetzt."""

    day: date
    pv_kwh: float
    pv_left_kwh: float
    load_kwh: float
    grid_kwh: float
    spare_kwh: float
    window: Window | None
    rating: str
    full_at: datetime | None = None
    soc_max: float | None = None


@dataclass(frozen=True)
class Used:
    """Verbrauch eines vergangenen Tages, dazu Ertrag und Außentemperatur, soweit bekannt."""

    day: date
    kwh: float
    pv_kwh: float | None = None
    outdoor_c: float | None = None


# ------------------------------------------------------------------------ Verbrauch
def hourly_use(series: Mapping[str, Mapping[datetime, float]]) -> dict[datetime, float]:
    """Verbrauch des Hauses je Stunde aus den Zählern: Bezug + PV − Einspeisung − Laden + Entladen.

    Stunden ohne Bezug oder PV fallen weg, sonst sähe eine Lücke wie Sparsamkeit aus. Die übrigen
    Zähler zählen ohne Wert als 0. Das Auto (car) wird abgezogen: Es lädt, wann es soll, und würde
    sonst als fester Verbrauch mittags gelten.
    """
    grid, pv = series.get("import", {}), series.get("pv", {})

    def get(key: str, hour: datetime) -> float:
        return series.get(key, {}).get(hour, 0.0)

    return {
        hour: max(0.0, grid[hour] + pv[hour] - get("export", hour) - get("charge", hour)
                  + get("discharge", hour) - get("car", hour))
        for hour in grid
        if hour in pv
    }


def daily_use(
    use: Mapping[datetime, float], pv: Mapping[datetime, float], outdoor: Mapping[datetime, float],
    today: date, tz: Any,
) -> list[Used]:
    """Vergangene, vollständig gemessene Tage, die ältesten zuerst."""
    hours: dict[date, list[datetime]] = {}
    for hour in use:
        hours.setdefault(hour.astimezone(tz).date(), []).append(hour)
    out = []
    for day, items in sorted(hours.items()):
        if day >= today or len(items) < FULL_DAY_H:
            continue
        temps = [outdoor[h] for h in items if h in outdoor]
        out.append(Used(
            day, sum(use[h] for h in items), sum(pv.get(h, 0.0) for h in items),
            fmean(temps) if len(temps) >= FULL_DAY_H else None,
        ))
    return out


def learn_load(use: Mapping[datetime, float], days: Sequence[Used], tz: Any) -> Load:
    """Typischer Tag: Der Median je Stunde ist der Grundverbrauch, der Rest bis zum Mittel sind Schübe.

    Wärmepumpe und Herd laufen in Schüben. Würde man sie gleichmäßig verteilen, bliebe an trüben
    Tagen rechnerisch nie etwas übrig, obwohl der Akku zwischen den Schüben lädt.
    """
    wanted = {used.day for used in days}
    if len(wanted) < TREND_MIN_DAYS:
        return Load()
    slots: list[list[float]] = [[] for _ in range(24)]
    for hour, value in use.items():
        local = hour.astimezone(tz)
        if local.date() in wanted:
            slots[local.hour].append(value)
    if not all(slots):
        return Load()
    base = [median(slot) for slot in slots]
    extra = [max(0.0, fmean(slot) - b) for slot, b in zip(slots, base, strict=True)]
    # Einzelne Ausreißertage (Auto, Besuch) sollen den Tag nicht größer machen als üblich
    rest = max(0.0, median(used.kwh for used in days) - sum(base))
    factor = rest / sum(extra) if sum(extra) > 0 else 0.0
    return Load(tuple(base), tuple(value * factor for value in extra), True)


# -------------------------------------------------------------------------- Vorschau
def forecast_days(forecast: Mapping[datetime, float], today: date, tz: Any) -> list[date]:
    """Tage ab heute, die die Prognose bis in den Nachmittag abdeckt, ohne Lücke."""
    last: dict[date, int] = {}
    for hour in forecast:
        local = hour.astimezone(tz)
        last[local.date()] = max(last.get(local.date(), 0), local.hour)
    out: list[date] = []
    while len(out) < MAX_DAYS and last.get(today + timedelta(days=len(out)), 0) >= 14:
        out.append(today + timedelta(days=len(out)))
    return out


def _best_window(hours: Sequence[tuple[datetime, float, float]]) -> Window | None:
    """Drei zusammenhängende Stunden mit dem meisten Überschuss, bei Gleichstand mit der meisten Sonne."""
    best: tuple[tuple[float, float], Window] | None = None
    for i in range(max(1, len(hours) - WINDOW_H + 1)):
        part = hours[i:i + WINDOW_H]
        sun = sum(pv for _t, pv, _s in part)
        if not part or sun < SUN_DONE_KWH:
            continue
        spare = sum(s for _t, _pv, s in part)
        rank = (round(spare, 2), sun)
        if best is None or rank > best[0]:
            best = rank, Window(part[0][0], part[-1][0] + timedelta(hours=1), spare)
    return best[1] if best else None


def rate(window: Window | None) -> str:
    spare = window.spare_kwh if window else 0.0
    if spare >= MORE_LOADS_KWH:
        return RATING_MORE
    return RATING_ONE if spare >= ONE_LOAD_KWH else RATING_LOW


def preview(
    forecast: Mapping[datetime, float], load: Load, battery: Battery | None, now: datetime
) -> tuple[list[Day], datetime | None]:
    """Rechnet Stunde für Stunde ab jetzt durch alle Tage der Prognose.

    forecast: kWh je Stunde, Schlüssel ist der Beginn der Stunde in UTC. In jeder Stunde deckt die
    Sonne zuerst den Grundverbrauch, dann lädt der Akku, dann kommen die Schübe. Was fehlt, liefert
    der Akku, danach das Netz. Dazu kommt, wann der Akku nach dem heutigen Laden leer ist.
    """
    tz = now.tzinfo
    today = now.date()
    dates = forecast_days(forecast, today, tz)
    if not dates:
        return [], None
    floor = battery.kwh * BATTERY_FLOOR if battery else 0.0
    size = battery.kwh if battery else 0.0
    stored = battery.kwh * battery.soc / 100 if battery else 0.0
    empty_at: datetime | None = None
    charged = False
    out: list[Day] = []
    hour = now.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    for day in dates:
        left = need_sum = grid_sum = spare_sum = 0.0
        full_at = None
        soc_max = stored
        slots: list[tuple[datetime, float, float]] = []
        while hour.astimezone(tz).date() == day:
            local = hour.astimezone(tz)
            share = min(1.0, 1 - (now - local).total_seconds() / 3600) if local <= now else 1.0
            pv = forecast.get(hour, 0.0) * share
            base, extra = load.base[local.hour] * share, load.extra[local.hour] * share
            over = max(0.0, pv - base)
            slots.append((local, pv, over))
            charge = min(over * CHARGE_EFFICIENCY, max(0.0, size - stored))
            stored += charge
            free = over - charge / CHARGE_EFFICIENCY
            missing = max(0.0, base - pv) + max(0.0, extra - free)
            spare_sum += max(0.0, free - extra)
            soc_max = max(soc_max, stored)
            if day == today and charge > 0.05:
                charged, empty_at = True, None
            if battery and full_at is None and charge > 0 and stored >= size * BATTERY_FULL:
                full_at = local + timedelta(hours=1)
            give = min(missing, max(0.0, stored - floor))
            stored -= give
            if charged and empty_at is None and missing > 0 and stored <= floor + 0.01:
                empty_at = local + timedelta(hours=1)
            left += pv
            need_sum += base + extra
            grid_sum += missing - give
            hour += timedelta(hours=1)
        whole = sum(value for t, value in forecast.items() if t.astimezone(tz).date() == day)
        window = _best_window(slots)
        out.append(Day(
            day, whole, left, need_sum, grid_sum, spare_sum, window, rate(window), full_at,
            soc_max / size * 100 if size else None,
        ))
    return out, empty_at


# ----------------------------------------------------------------------------- Sätze
def day_name(day: date, today: date) -> str:
    """heute, morgen, sonst der Wochentag."""
    return {0: "heute", 1: "morgen"}.get((day - today).days, WEEKDAYS[day.weekday()])


def on_day(day: date, today: date) -> str:
    """heute, morgen, am Samstag."""
    name = day_name(day, today)
    return name if name in ("heute", "morgen") else f"am {name}"


def _between(window: Window) -> str:
    return f"zwischen {window.start.hour} und {window.end.hour or 24} Uhr"


def _good(day: Day) -> bool:
    return day.rating != RATING_LOW


def _spare(day: Day) -> float:
    return day.window.spare_kwh if day.window else 0.0


def wash_text(days: Sequence[Day], today: date) -> str:
    """Heute waschen oder warten? Verglichen wird mit den nächsten drei Tagen."""
    first, later = days[0], list(days[1:1 + WASH_LOOKAHEAD])
    best = max(later, key=_spare, default=None)
    if _good(first) and first.window:
        when = _between(first.window)
        what = "Waschmaschine und Trockner" if first.rating == RATING_MORE else "eine Maschine"
        fits = f"{'passen' if first.rating == RATING_MORE else 'passt'} {what} gut hinein"
        if later and not any(_good(day) for day in later):
            until = on_day(later[-1].day, today)
            return f"Am besten heute waschen, {when}. Bis einschließlich {_bare(until)} reicht die Sonne dann nicht mehr dafür."
        text = f"Heute {fits}, am besten {when}."
        if best and _spare(best) >= CLEARLY_BETTER * _spare(first) and best.rating != first.rating:
            text += f" Noch mehr übrig ist {on_day(best.day, today)}."
        return text
    good = next((day for day in later if _good(day)), None)
    if good and good.window:
        return (
            f"Mit der Wäsche besser warten: {_cap(on_day(good.day, today))} reicht die Sonne dafür, "
            f"am besten {_between(good.window)}."
        )
    candidates = [day for day in (first, *later) if day.window]
    if not candidates:
        return "In den nächsten Tagen kommt kaum Sonne. Für die Wäsche lohnt das Warten nicht."
    top = max(candidates, key=lambda day: (round(_spare(day), 2), day.pv_left_kwh))
    span = "Heute" if len(candidates) == 1 and top is first else "In den nächsten Tagen"
    assert top.window
    return (
        f"{span} reicht die Sonne nicht für eine ganze Maschine. Am meisten hilft sie "
        f"{on_day(top.day, today)} {_between(top.window)}."
    )


def _bare(name: str) -> str:
    return name.removeprefix("am ")


def _cap(text: str) -> str:
    return text[:1].upper() + text[1:]


def goal(days: Sequence[Day], today: date, *, wallbox: bool) -> tuple[str, str]:
    """Ziel für heute: Überschrift und ein, zwei Sätze."""
    first = days[0]
    if first.pv_left_kwh < SUN_DONE_KWH or first.window is None:
        text = "Heute kommt vom Dach nichts Nennenswertes mehr."
        if len(days) > 1:
            text += f" Morgen sind es voraussichtlich {kwh(days[1].pv_kwh)}."
        return "Große Verbraucher aufschieben", text
    when = _between(first.window)
    spare = kwh(first.window.spare_kwh)
    if first.rating == RATING_MORE:
        text = f"Große Verbraucher {when} laufen lassen, dann sind etwa {spare} über dem Grundverbrauch übrig."
        if wallbox and first.spare_kwh >= CAR_KWH:
            text += f" Über den Tag bleiben rund {kwh(first.spare_kwh)} frei, genug auch fürs Auto."
        return "Die Sonne selbst nutzen", text
    if first.rating == RATING_ONE:
        return (
            "Ein großes Gerät in die Sonne legen",
            f"{_cap(when)} sind etwa {spare} über dem Grundverbrauch übrig. "
            "Geräte nacheinander laufen lassen, nicht gleichzeitig.",
        )
    return (
        "Sparsam durch den Tag",
        f"Für ein großes Gerät bleibt heute zu wenig Sonne übrig, am meisten kommt {when}. "
        "Was warten kann, besser aufschieben.",
    )


def outlook_text(day: Day, load: Load, battery: Battery | None, empty_at: datetime | None) -> str:
    """Wie kommt man heute rum? Verbrauch, eigener Strom, Netz und Akku."""
    parts = []
    if load.known and day.load_kwh > 0:
        own = max(0.0, day.load_kwh - day.grid_kwh)
        parts.append(
            f"Bis Mitternacht braucht das Haus etwa {kwh(day.load_kwh)}. Davon kommen rund {kwh(own)} "
            f"({own / day.load_kwh * 100:.0f} %) vom Dach und aus dem Akku, {kwh(day.grid_kwh)} aus dem Netz."
            if battery else
            f"Bis Mitternacht braucht das Haus etwa {kwh(day.load_kwh)}. Davon kommen rund {kwh(own)} "
            f"({own / day.load_kwh * 100:.0f} %) vom Dach, {kwh(day.grid_kwh)} aus dem Netz."
        )
    if battery and day.soc_max is not None:
        if day.full_at:
            text = f"Der Akku wird gegen {day.full_at.hour} Uhr voll"
        elif day.soc_max >= battery.soc + 5:
            text = f"Der Akku lädt nur bis etwa {day.soc_max:.0f} %"
        else:
            return " ".join([*parts, "Zum Laden des Akkus bleibt heute kaum etwas übrig."])
        if load.known and empty_at:
            next_day = " am nächsten Tag" if empty_at.date() > day.day and empty_at.hour > 0 else ""
            text += f" und reicht dann bis etwa {empty_at.hour or 24} Uhr{next_day}"
        parts.append(text + ".")
    return " ".join(parts)


@dataclass(frozen=True)
class Trend:
    """Verbrauch je Tag in den letzten sieben Tagen; change und warmer gegen die sieben davor."""

    kwh: float
    change: float | None = None
    warmer: float | None = None


def trend(used: Sequence[Used], today: date) -> Trend | None:
    """Vergleicht zwei Wochen; None, solange zu wenige volle Tage da sind."""
    def week(first: int) -> list[Used]:
        return [u for u in used if first <= (today - u.day).days < first + 7]

    last, before = week(1), week(8)
    if len(last) < TREND_MIN_DAYS:
        return None
    now = fmean(u.kwh for u in last)
    old = fmean(u.kwh for u in before) if before else 0.0
    if len(before) < TREND_MIN_DAYS or old <= 0:
        return Trend(now)
    temps = [[u.outdoor_c for u in part if u.outdoor_c is not None] for part in (last, before)]
    warmer = None
    if all(len(part) >= TREND_MIN_DAYS for part in temps):
        diff = fmean(temps[0]) - fmean(temps[1])
        warmer = diff if abs(diff) >= TREND_TEMP_K else None
    return Trend(now, now / old - 1, warmer)


def trend_text(used: Sequence[Used], today: date) -> str:
    """Verbrauch der letzten sieben Tage gegen die sieben davor, mit der Außentemperatur."""
    found = trend(used, today)
    if found is None:
        return ""
    text = f"In den letzten 7 Tagen waren es im Schnitt {kwh(found.kwh)} am Tag"
    if found.change is None:
        return text + "."
    if abs(found.change) < TREND_SAME:
        return text + ", etwa so viel wie in der Woche davor."
    text += f", {abs(found.change) * 100:.0f} % {'mehr' if found.change > 0 else 'weniger'} als in der Woche davor."
    if found.warmer is not None:
        text += f" Draußen war es um {abs(found.warmer):.0f} °C {'wärmer' if found.warmer > 0 else 'kälter'}."
    return text


def yesterday_text(used: Sequence[Used], predicted: float | None, today: date) -> str:
    """Gestern: Verbrauch und Ertrag, dazu was vorhergesagt war."""
    last = next((u for u in used if (today - u.day).days == 1), None)
    if last is None:
        return ""
    text = f"Gestern: {kwh(last.kwh)} verbraucht"
    if last.pv_kwh is None:
        return text + "."
    text += f", {kwh(last.pv_kwh)} vom Dach"
    if predicted is not None:
        text += f" (vorhergesagt {kwh(predicted)})"
    return text + "."


def sun_text(days: Sequence[Day], today: date) -> str:
    """Die Sonne in einer Zeile: heute, morgen, dann drei weitere Tage."""
    text = f"Heute {kwh(days[0].pv_kwh)}"
    if len(days) > 1:
        text += f", morgen {kwh(days[1].pv_kwh)}"
    text += " vom Dach."
    if more := days[2:5]:
        text += " Danach " + ", ".join(f"{WEEKDAYS[d.day.weekday()][:2]} {kwh(d.pv_kwh)[:-4]}" for d in more) + " kWh."
    return text


# --------------------------------------------------------------------------- Grafik
def _hours(window: Window) -> str:
    return f"{window.start.hour}–{window.end.hour or 24} Uhr"


def _washday(days: Sequence[Day]) -> Day | None:
    """Der erste Tag, an dem es für eine Maschine reicht, so weit der Rat zur Wäsche schaut."""
    return next((day for day in days[:1 + WASH_LOOKAHEAD] if _good(day) and day.window), None)


def wash_badge(days: Sequence[Day], today: date) -> dict[str, Any]:
    """Der Rat zur Wäsche in zwei kurzen Zeilen; good: heute reicht es."""
    day = _washday(days)
    if day is None or day.window is None:
        return {"title": "Zum Waschen", "text": "zu wenig Sonne", "good": False}
    if day.day == today:
        return {"title": "Heute waschen", "text": _hours(day.window), "good": True}
    name = _cap(day_name(day.day, today))
    return {"title": "Waschen besser", "text": f"{name if name == 'Morgen' else name[:2]}, {_hours(day.window)}", "good": False}


def next_day(days: Sequence[Day]) -> str:
    """Die Tendenz für morgen mit Pfeil; ohne zweiten Tag leer."""
    if len(days) < 2:
        return ""
    now, then = days[0].pv_kwh, days[1].pv_kwh
    if abs(then - now) < max(0.5, 0.1 * now):
        return f"morgen {kwh(then)} →"
    return f"morgen {kwh(then)} ↗" if then > now else f"morgen {'nur ' if then < now / 2 else ''}{kwh(then)} ↘"


def _battery_note(day: Day, battery: Battery | None, empty_at: datetime | None) -> str:
    if battery is None or day.soc_max is None:
        return "vom Dach"
    if day.full_at:
        return f"Akku voll gegen {day.full_at.hour or 24} Uhr"
    if day.soc_max < battery.soc + 5:
        return "Akku lädt heute kaum"
    if empty_at and empty_at.date() == day.day:
        return f"Akku bis etwa {empty_at.hour} Uhr"
    return f"Akku lädt bis etwa {day.soc_max:.0f} %"


def tiles(day: Day, load: Load, battery: Battery | None, empty_at: datetime | None, week: Trend | None) -> list[dict[str, Any]]:
    """Kennzahlen unter der Grafik: eigener Strom und Verbrauch, soweit bekannt."""
    out: list[dict[str, Any]] = []
    if load.known and day.load_kwh > 0:
        own = min(1.0, max(0.0, day.load_kwh - day.grid_kwh) / day.load_kwh)
        out.append({"label": "Eigener Strom heute", "value": f"{own * 100:.0f} %", "share": round(own, 3),
                    "notes": [_battery_note(day, battery, empty_at)]})
    if week:
        notes = [f"{kwh(week.kwh)} am Tag"]
        if week.change is None:
            value, notes = kwh(week.kwh), ["im Schnitt am Tag"]
        elif abs(week.change) < TREND_SAME:
            value = "→ wie zuvor"
        else:
            value = f"{'↗' if week.change > 0 else '↘'} {abs(week.change) * 100:.0f} % {'mehr' if week.change > 0 else 'weniger'}"
            if week.warmer is not None:
                notes.append(f"draußen {abs(week.warmer):.0f} °C {'wärmer' if week.warmer > 0 else 'kälter'}")
        out.append({"label": "Verbrauch, 7 Tage", "value": value, "share": None, "notes": notes})
    return out


def chart_hours(forecast: Mapping[datetime, float], load: Load, day: Day, tz: Any) -> list[dict[str, Any]]:
    """Heute je Stunde: Ertrag und Grundverbrauch, von der ersten bis zur letzten Stunde mit Sonne."""
    sun: dict[int, float] = {}
    for at, value in forecast.items():
        local = at.astimezone(tz)
        if local.date() == day.day:
            sun[local.hour] = sun.get(local.hour, 0.0) + value
    light = [hour for hour, value in sun.items() if value >= CHART_MIN_KWH]
    if not light:
        return []
    window = day.window
    first, end = (window.start.hour, window.end.hour or 24) if window else (0, 0)
    return [
        {"hour": hour, "pv_kwh": round(sun.get(hour, 0.0), 3), "base_kwh": round(load.base[hour], 3), "best": first <= hour < end}
        for hour in range(min(light), max(light) + 1)
    ]


def build(
    forecast: Mapping[datetime, float],
    now: datetime,
    *,
    use: Mapping[datetime, float] | None = None,
    pv: Mapping[datetime, float] | None = None,
    outdoor: Mapping[datetime, float] | None = None,
    battery: Battery | None = None,
    wallbox: bool = False,
    predicted_yesterday: float | None = None,
) -> dict[str, Any] | None:
    """Das ganze Briefing, JSON-tauglich; None ohne Prognose für heute."""
    today = now.date()
    used = daily_use(use or {}, pv or {}, outdoor or {}, today, now.tzinfo)
    recent = [u for u in used if (today - u.day).days <= 14]
    load = learn_load(use or {}, recent, now.tzinfo)
    days, empty_at = preview(forecast, load, battery, now)
    if not days:
        return None
    title, text = goal(days, today, wallbox=wallbox)
    return {
        "at": now.isoformat(),
        "sun": sun_text(days, today),
        "goal": title,
        "goal_text": text,
        "wash": wash_text(days, today),
        "outlook": outlook_text(days[0], load, battery, empty_at),
        "yesterday": yesterday_text(used, predicted_yesterday, today),
        "trend": trend_text(used, today),
        "load_known": load.known,
        # Für die Grafik in Panel und Benachrichtigung
        "chart": {
            "next": next_day(days),
            "wash": wash_badge(days, today),
            "hours": chart_hours(forecast, load, days[0], now.tzinfo),
            "tiles": tiles(days[0], load, battery, empty_at, trend(used, today)),
        },
        "push": push_line(days, today),
        "days": [
            {
                "date": day.day.isoformat(),
                "name": _cap(day_name(day.day, today)),
                "short": WEEKDAYS[day.day.weekday()][:2],
                "pv_kwh": round(day.pv_kwh, 2),
                "rating": day.rating,
                "from": day.window.start.isoformat() if day.window else None,
                "to": day.window.end.isoformat() if day.window else None,
                "spare_kwh": round(_spare(day), 2),
                "load_kwh": round(day.load_kwh, 2) if load.known else None,
                "grid_kwh": round(day.grid_kwh, 2) if load.known else None,
            }
            for day in days
        ],
    }


def push_line(days: Sequence[Day], today: date) -> str:
    """Der eine Satz unter der Grafik in der Benachrichtigung."""
    day = _washday(days)
    if day is None or day.window is None:
        return "Für große Geräte bleibt heute und in den nächsten Tagen zu wenig Sonne übrig."
    if day.day != today:
        return f"Große Geräte besser aufschieben: {_cap(on_day(day.day, today))} {_between(day.window)} reicht die Sonne."
    what = "Große Geräte" if day.rating == RATING_MORE else "Ein großes Gerät"
    return f"{what} {_between(day.window)} laufen lassen."


def push_title(briefing: Mapping[str, Any]) -> str:
    """Titel der Benachrichtigung in der Companion-App."""
    return f"Heute {kwh(briefing['days'][0]['pv_kwh'])} Sonne"


def push_text(briefing: Mapping[str, Any]) -> str:
    """Ausführlicher Text für Dienste ohne Bild (nicht Companion-App), das Wichtigste zuerst."""
    lines = [
        briefing["sun"],
        f"Ziel: {briefing['goal']}. {briefing['goal_text']}",
        f"Wäsche: {briefing['wash']}",
        briefing["outlook"],
        briefing["yesterday"],
    ]
    return "\n".join(line for line in lines if line)
