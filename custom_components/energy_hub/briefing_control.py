"""Morgenbriefing an Home Assistant: Prognose und Verbrauch holen, morgens verschicken."""
from __future__ import annotations

from dataclasses import replace
from datetime import date, datetime, time, timedelta, timezone
import logging
import math
from typing import TYPE_CHECKING, Any

from homeassistant.util import dt as dt_util

from . import const as c
from .alerts import Message
from .briefing import Battery, build, hourly_use, push_text, push_title
from .briefing_picture import draw

if TYPE_CHECKING:
    from .controller import Controller

_LOGGER = logging.getLogger(__name__)

# Prognose und Briefing alle 10 min neu, den Verbrauch aus der Statistik stündlich
REFRESH_MIN = 10
STATISTICS_MIN = 60
# So weit zurück reicht der Verbrauch: zwei Wochen Vergleich plus der angebrochene Tag
HISTORY_DAYS = 15
# Fehlt zur eingestellten Zeit etwas (Neustart, keine Prognose), kommt die Meldung noch so lange nach
SEND_WITHIN_H = 3
# Bis zu dieser Stunde zählt die Prognose des Tages als „vorhergesagt“ für den Vergleich am nächsten Tag
PREDICTED_UNTIL_H = 9

# Zähler für den Verbrauch: Name in briefing.hourly_use und Feld in den Einstellungen
COUNTERS = {
    "import": c.CONF_ENT_GRID_IMPORT_ENERGY,
    "export": c.CONF_ENT_GRID_EXPORT_ENERGY,
    "pv": c.CONF_ENT_PV_ENERGY,
    "charge": c.CONF_ENT_BATTERY_CHARGE_ENERGY,
    "discharge": c.CONF_ENT_BATTERY_DISCHARGE_ENERGY,
}

Series = dict[datetime, float]


def forecast_by_hour(wh_hours: dict[str, float]) -> Series:
    """Prognose der Energie-Schnittstelle (Wh je Zeitpunkt) als kWh je Stunde in UTC."""
    out: Series = {}
    for text, wh in wh_hours.items():
        try:
            at = datetime.fromisoformat(text)
        except ValueError:
            continue
        if at.tzinfo is None:
            continue
        hour = at.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
        out[hour] = out.get(hour, 0.0) + float(wh) / 1000
    return out


def spread(total_kwh: float, sunrise: datetime, sunset: datetime) -> Series:
    """Tagessumme glockenförmig auf die hellen Stunden verteilen, wenn nur die Summe bekannt ist."""
    length = (sunset - sunrise).total_seconds()
    hour = sunrise.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    weights: Series = {}
    while hour < sunset:
        x = ((hour - sunrise).total_seconds() + 1800) / length
        weights[hour] = math.sin(math.pi * x) ** 2 if 0 < x < 1 else 0.0
        hour += timedelta(hours=1)
    whole = sum(weights.values())
    return {at: total_kwh * w / whole for at, w in weights.items()} if whole else {}


class BriefingControl:
    """Hält das aktuelle Briefing und verschickt es einmal am Morgen."""

    def __init__(self, controller: Controller) -> None:
        self._ctrl = controller
        self._hass = controller.hass
        self.data: dict[str, Any] | None = None
        self.source: str | None = None
        self.error: str | None = None
        self.series: dict[str, Series] = {}
        # Bild der letzten Meldung; das Handy lädt es erst beim Ansehen
        self.picture: bytes | None = None
        self.picture_error: str | None = None
        self._refreshed: datetime | None = None
        self._statistics_at: datetime | None = None

    async def async_tick(self, _now: datetime | None = None) -> None:
        """Jede Minute: bei Bedarf neu rechnen, morgens verschicken. Stört die Regelung nie."""
        now = dt_util.now()
        try:
            last = self._refreshed
            if last is None or now - last >= timedelta(minutes=REFRESH_MIN) or last.date() != now.date():
                await self._refresh(now)
                self._ctrl._notify()
            await self._send_when_due(now)
        except Exception:  # noqa: BLE001 - ein Briefing darf HA nie mitreißen
            _LOGGER.exception("Das Morgenbriefing ist fehlgeschlagen")

    async def _refresh(self, now: datetime) -> None:
        self._refreshed = now
        self.error = None
        forecast = await self._forecast(now)
        if not forecast:
            self.data = None
            if self._ctrl.options.get(c.CONF_ENT_FORECAST_TODAY):
                self.error = "Die PV-Prognose liefert gerade keine Werte."
            return
        if self._statistics_at is None or now - self._statistics_at >= timedelta(minutes=STATISTICS_MIN):
            self.series = await self._statistics(now)
            self._statistics_at = now
        soc = self._ctrl._number(c.CONF_ENT_BATTERY_SOC)[0]
        size = self._ctrl.battery_kwh
        today = now.date()
        predicted: dict[str, float] = self._ctrl._data.setdefault("briefing_predicted", {})
        self.data = build(
            forecast, now,
            use=hourly_use(self.series),
            pv=self.series.get("pv"),
            outdoor=self.series.get("outdoor"),
            battery=Battery(size, soc) if size and soc is not None else None,
            wallbox=bool(self._ctrl.options.get(c.CONF_ENT_WALLBOX)),
            predicted_yesterday=predicted.get((today - timedelta(days=1)).isoformat()),
        )
        # Später am Tag kennt die Prognose schon das echte Wetter, das wäre kein fairer Vergleich
        if self.data and now.hour < PREDICTED_UNTIL_H:
            self._remember(today, self.data["days"][0]["pv_kwh"])

    def _remember(self, today: date, value: float) -> None:
        old = self._ctrl._data["briefing_predicted"]
        keep = {(today - timedelta(days=1)).isoformat(), today.isoformat()}
        new = {day: v for day, v in old.items() if day in keep} | {today.isoformat(): value}
        if new != old:
            self._ctrl._data["briefing_predicted"] = new
            self._ctrl._save()

    # ------------------------------------------------------------------ Prognose
    async def _forecast(self, now: datetime) -> Series:
        """Stundenweise aus der Integration der gewählten Prognose, sonst aus den beiden Sensoren."""
        entity_id = self._ctrl.options.get(c.CONF_ENT_FORECAST_TODAY)
        if not entity_id:
            self.source = None
            return {}
        hours = await self._forecast_from_platform(entity_id)
        if hours:
            return hours
        self.source = "sensoren"
        return self._forecast_from_sensors(now)

    async def _forecast_from_platform(self, entity_id: str) -> Series:
        """Die Schnittstelle, die auch das Energie-Dashboard nutzt (Helios, Solcast, Forecast.Solar …).

        Sie liefert alle Tage stundenweise, auch wenn die Sensoren dafür abgeschaltet sind.
        """
        from homeassistant.helpers import entity_registry as er  # noqa: PLC0415
        from homeassistant.loader import IntegrationNotFound, async_get_integration  # noqa: PLC0415

        found = er.async_get(self._hass).async_get(entity_id)
        if found is None or found.config_entry_id is None:
            return {}
        try:
            integration = await async_get_integration(self._hass, found.platform)
            platform = await integration.async_get_platform("energy")
            result = await platform.async_get_solar_forecast(self._hass, found.config_entry_id)
        except (IntegrationNotFound, ImportError, AttributeError):
            return {}  # diese Integration hat keine Prognose fürs Energie-Dashboard
        except Exception as err:  # noqa: BLE001 - fremde Integration, dann eben die Sensoren
            _LOGGER.warning("Stundenprognose von %s nicht lesbar: %s", found.platform, err)
            return {}
        if not result:
            return {}
        self.source = found.platform
        return forecast_by_hour(result["wh_hours"])

    def _forecast_from_sensors(self, now: datetime) -> Series:
        """Nur heute und morgen, aus den Tagessummen über die Tageslänge verteilt."""
        from homeassistant.helpers.sun import get_astral_event_date  # noqa: PLC0415

        out: Series = {}
        today = now.date()
        for offset, key in enumerate((c.CONF_ENT_FORECAST_TODAY, c.CONF_ENT_FORECAST_TOMORROW)):
            total = self._ctrl._energy_kwh(key)
            if total is None:
                break
            day = today + timedelta(days=offset)
            if offset == 0:
                # Der Sensor kann „verbleibend“ sein und schrumpft dann; der Morgenwert ist die Tagessumme
                total = max(total, self._ctrl._data.get("briefing_predicted", {}).get(day.isoformat(), 0.0))
            sunrise = get_astral_event_date(self._hass, "sunrise", day)
            sunset = get_astral_event_date(self._hass, "sunset", day)
            if sunrise is None or sunset is None:
                break
            out.update(spread(total, sunrise, sunset))
        return out

    # ----------------------------------------------------------------- Verbrauch
    async def _statistics(self, now: datetime) -> dict[str, Series]:
        """Stundenwerte der Zähler aus der Langzeitstatistik; leer ohne Recorder oder Zähler."""
        o = self._ctrl.options
        ids = {name: o[key] for name, key in COUNTERS.items() if o.get(key)}
        if "recorder" not in self._hass.config.components or not {"import", "pv"} <= set(ids):
            return {}
        means = {
            name: o[key]
            for name, key in (("outdoor", c.CONF_ENT_OUTDOOR), ("car", c.CONF_ENT_WALLBOX))
            if o.get(key)
        }
        from homeassistant.components.recorder import get_instance  # noqa: PLC0415
        from homeassistant.components.recorder.statistics import statistics_during_period  # noqa: PLC0415

        start = datetime.combine(now.date() - timedelta(days=HISTORY_DAYS), time(), now.tzinfo)
        rows = await get_instance(self._hass).async_add_executor_job(
            statistics_during_period,
            self._hass,
            start.astimezone(timezone.utc),
            None,
            {*ids.values(), *means.values()},
            "hour",
            {"energy": "kWh", "power": "kW", "temperature": "°C"},
            {"change", "mean"},
        )

        def read(entity_id: str, kind: str) -> Series:
            return {
                datetime.fromtimestamp(row["start"], timezone.utc): float(row[kind])
                for row in rows.get(entity_id, [])
                if row.get(kind) is not None
            }

        out = {name: read(entity_id, "change") for name, entity_id in ids.items()}
        return out | {name: read(entity_id, "mean") for name, entity_id in means.items()}

    # ------------------------------------------------------------ Benachrichtigung
    async def _send_when_due(self, now: datetime) -> None:
        o = self._ctrl.options
        service = self._ctrl.notify_service
        if not (o[c.CONF_BRIEFING_ENABLED] and service and self.data):
            return
        at = dt_util.parse_time(str(o[c.CONF_BRIEFING_TIME])) or time(7, 0)
        due = datetime.combine(now.date(), at, now.tzinfo)
        today = now.date().isoformat()
        if not due <= now < due + timedelta(hours=SEND_WITHIN_H) or self._ctrl._data.get("briefing_sent") == today:
            return
        if not self._hass.services.has_service("notify", service):
            return  # das Handy ist nach einem Neustart noch nicht angemeldet
        self._ctrl._data["briefing_sent"] = today
        self._ctrl._save()
        url = f"/{c.PANEL_URL_PATH}?tab=overview&briefing=1"
        message = Message("Morgenbriefing", push_text(self.data), issue=True, key="briefing", url=url)
        if service.startswith("mobile_app_") and await self._draw(self.data):
            # Ein Satz genügt, der Rest steht im Bild. Das Datum in der Adresse umgeht den Zwischenspeicher.
            message = replace(
                message, heading=push_title(self.data), text=self.data["push"], image=f"{c.BRIEFING_URL}/{today}.png"
            )
        await self._ctrl.async_send(message)

    async def _draw(self, data: dict[str, Any]) -> bytes | None:
        """Bild zeichnen; gelingt es nicht, kommt die Meldung mit dem ausführlichen Text."""
        try:
            self.picture = await self._hass.async_add_executor_job(draw, data)
            self.picture_error = None
        except Exception as err:  # noqa: BLE001 - ohne Bild ist besser als keine Meldung
            _LOGGER.warning("Die Grafik zum Morgenbriefing ließ sich nicht zeichnen: %s", err)
            self.picture = None
            self.picture_error = str(err)
        return self.picture

    async def async_picture(self) -> bytes | None:
        """Bild der letzten Meldung, nach einem Neustart neu gezeichnet."""
        return self.picture or (await self._draw(self.data) if self.data else None)

    def snapshot(self) -> dict[str, Any] | None:
        """Fürs Panel: das Briefing oder warum es fehlt."""
        return self.data or ({"error": self.error} if self.error else None)
