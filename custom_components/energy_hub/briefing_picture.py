"""Zeichnet das Morgenbriefing als PNG für die Benachrichtigung, frei von Home-Assistant-Importen.

Dieselben Daten und dieselbe Aufteilung wie im Panel (`_renderBriefing`), immer dunkel.
Maße in Punkten eines Handys, gezeichnet in doppelter Größe und verkleinert, damit Rundungen glatt sind.
Pillow bringt Home Assistant mit. Getestet in tests_ha/test_briefing.py.
"""
from __future__ import annotations

from collections.abc import Mapping, Sequence
from functools import lru_cache
import io
from pathlib import Path
from typing import Any

WIDTH, PAD = 358, 16
# Pixel je Punkt im fertigen Bild; beim Zeichnen das Doppelte
SCALE, OVER = 3, 2
Z = SCALE * OVER

# Tokens „Anthrazit & Gold“ (dunkel), Durchscheinendes auf der Fläche ausgerechnet
SURFACE, TILE, TRACK = "#1f1e1b", "#2a2925", "#353430"
TEXT, TEXT_2 = "#f5f2eb", "#bdb7ab"
GOLD, ON_GOLD, GOLD_SOFT, GOLD_DIM, GREY = "#edc96e", "#1d1b16", "#3a3426", "#8a7a4e", "#6b675e"

HOURS_H, DAYS_H = 96, 70


@lru_cache(maxsize=16)
def _font(size: float, bold: bool) -> Any:
    from PIL import ImageFont  # noqa: PLC0415

    name = "Inter-Bold.otf" if bold else "Inter-Medium.otf"
    return ImageFont.truetype(str(Path(__file__).parent / "fonts" / name), round(size * Z))


class _Canvas:
    """Zeichnet in Punkten; Texte sitzen auf der Grundlinie."""

    def __init__(self, height: float) -> None:
        from PIL import Image, ImageDraw  # noqa: PLC0415

        self.image = Image.new("RGB", (WIDTH * Z, round(height * Z)), SURFACE)
        self._draw = ImageDraw.Draw(self.image)

    def text(self, x: float, y: float, text: str, size: float, color: str = TEXT, bold: bool = False, at: str = "l") -> None:
        self._draw.text((x * Z, y * Z), text, fill=color, font=_font(size, bold), anchor=f"{at}s")

    def width(self, text: str, size: float, bold: bool = False) -> float:
        return float(self._draw.textlength(text, font=_font(size, bold))) / Z

    def box(self, x: float, y: float, w: float, h: float, color: str, radius: float = 0, top_only: bool = False) -> None:
        corners = (True, True, not top_only, not top_only)
        r = min(radius, w / 2, h if top_only else h / 2)
        self._draw.rounded_rectangle((x * Z, y * Z, (x + w) * Z - 1, (y + h) * Z - 1), r * Z, color, corners=corners)

    def washer(self, x: float, y: float, size: float, color: str) -> None:
        """Waschmaschine, Mitte bei x, y."""
        w, h, line = size * 0.82, size, max(1, round(size * 0.11 * Z))
        self._draw.rounded_rectangle(
            ((x - w / 2) * Z, (y - h / 2) * Z, (x + w / 2) * Z, (y + h / 2) * Z), size * 0.18 * Z, outline=color, width=line
        )
        r = size * 0.25
        cy = y + size * 0.09
        self._draw.ellipse(((x - r) * Z, (cy - r) * Z, (x + r) * Z, (cy + r) * Z), outline=color, width=line)

    def dashes(self, x0: float, x1: float, y: float, color: str = TEXT) -> None:
        x = x0
        while x < x1:
            self.box(x, y - 0.8, min(4, x1 - x), 1.6, color)
            x += 8

    def png(self) -> bytes:
        from PIL import Image  # noqa: PLC0415

        size = (self.image.width // OVER, self.image.height // OVER)
        out = io.BytesIO()
        self.image.resize(size, Image.Resampling.LANCZOS).save(out, "PNG")
        return out.getvalue()


def _number(value: float) -> str:
    return f"{value:.1f}".replace(".", ",")


def _head(c: _Canvas, day: Mapping[str, Any], chart: Mapping[str, Any]) -> None:
    c.text(PAD, 31, "Sonne heute", 13, TEXT_2)
    value = _number(day["pv_kwh"])
    c.text(PAD, 74, value, 46, bold=True)
    c.text(PAD + c.width(value, 46, True) + 7, 74, "kWh", 19, TEXT_2, bold=True)
    c.text(PAD, 98, chart["next"], 13, TEXT_2)
    badge = chart["wash"]
    ink, fill = (ON_GOLD, GOLD) if badge["good"] else (TEXT, TILE)
    width = max(c.width(badge["title"], 13), c.width(badge["text"], 16, True)) + 56
    x = WIDTH - PAD - width
    c.box(x, 18, width, 54, fill, 16)
    c.washer(x + 24, 45, 20, ink)
    c.text(x + 43, 40, badge["title"], 13, ink)
    c.text(x + 43, 60, badge["text"], 16, ink, bold=True)


def _hours(c: _Canvas, y: float, hours: Sequence[Mapping[str, Any]], good: bool) -> None:
    c.text(PAD, y, "Tagesverlauf", 14, bold=True)
    legend = "Grundverbrauch"
    x = WIDTH - PAD - c.width(legend, 12)
    c.text(x, y, legend, 12, TEXT_2)
    c.dashes(x - 26, x - 6, y - 4)
    step = (WIDTH - 2 * PAD) / len(hours)
    top = max(max(h["pv_kwh"], h["base_kwh"]) for h in hours)
    floor = y + 14 + HOURS_H
    best = [i for i, h in enumerate(hours) if h["best"]]
    if best:
        c.box(PAD + best[0] * step, y + 10, len(best) * step, HOURS_H + 4, GOLD_SOFT, 8, top_only=True)
    gap = min(4, step * 0.14)
    every = 1 if len(hours) <= 12 else 2
    for i, h in enumerate(hours):
        size = max(1.5, h["pv_kwh"] / top * (HOURS_H - 8))
        color = GOLD if h["best"] and good else GOLD_DIM
        c.box(PAD + i * step + gap, floor - size, step - 2 * gap, size, color, 4, top_only=True)
        if i % every == 0:
            c.text(PAD + (i + 0.5) * step, floor + 17, str(h["hour"]), 12, TEXT if h["best"] else TEXT_2, bold=h["best"], at="m")
    for i, h in enumerate(hours):
        c.dashes(PAD + i * step, PAD + (i + 1) * step, floor - h["base_kwh"] / top * (HOURS_H - 8))


def _days(c: _Canvas, y: float, days: Sequence[Mapping[str, Any]]) -> None:
    c.text(PAD, y, "Nächste Tage", 14, bold=True)
    c.text(WIDTH - PAD, y, "kWh am Tag", 12, TEXT_2, at="r")
    step = (WIDTH - 2 * PAD) / len(days)
    top = max(1.0, *(d["pv_kwh"] for d in days))
    floor = y + 52 + DAYS_H
    for i, d in enumerate(days):
        mid = PAD + (i + 0.5) * step
        size = max(2.0, d["pv_kwh"] / top * DAYS_H)
        good = d["rating"] != "wenig"
        c.box(mid - 13, floor - size, 26, size, GOLD if good else GREY, 4, top_only=True)
        c.text(mid, floor - size - 6, _number(d["pv_kwh"]), 12, bold=True, at="m")
        if good:
            c.washer(mid, floor - size - 28, 16, GOLD)
        c.text(mid, floor + 18, "Heute" if i == 0 else d["short"], 12, TEXT if i == 0 else TEXT_2, bold=i == 0, at="m")


def _tiles(c: _Canvas, y: float, tiles: Sequence[Mapping[str, Any]]) -> None:
    width = (WIDTH - 2 * PAD - 10 * (len(tiles) - 1)) / len(tiles)
    for i, tile in enumerate(tiles):
        x = PAD + i * (width + 10)
        c.box(x, y, width, 92, TILE, 14)
        c.text(x + 13, y + 23, tile["label"], 12, TEXT_2)
        size = 20.0
        while size > 14 and c.width(tile["value"], size, True) > width - 26:
            size -= 1
        c.text(x + 13, y + 46, tile["value"], size, bold=True)
        line = y + 65
        if tile["share"] is not None:
            c.box(x + 13, y + 55, width - 26, 8, TRACK, 4)
            c.box(x + 13, y + 55, max(8, (width - 26) * tile["share"]), 8, GOLD, 4)
            line = y + 80
        for note in tile["notes"]:
            c.text(x + 13, line, note, 12, TEXT_2)
            line += 16


def draw(briefing: Mapping[str, Any]) -> bytes:
    """PNG, 1074 Pixel breit; Abschnitte ohne Daten entfallen."""
    chart, days = briefing["chart"], briefing["days"]
    y = 128.0
    hours_at = y if chart["hours"] else None
    y += 14 + HOURS_H + 17 + 32 if chart["hours"] else 0
    days_at = y
    y += 52 + DAYS_H + 18 + 16
    tiles_at = y if chart["tiles"] else None
    y += 92 + PAD if chart["tiles"] else 0
    c = _Canvas(y)
    _head(c, days[0], chart)
    if hours_at is not None:
        _hours(c, hours_at, chart["hours"], days[0]["rating"] != "wenig")
    _days(c, days_at, days)
    if tiles_at is not None:
        _tiles(c, tiles_at, chart["tiles"])
    return c.png()
