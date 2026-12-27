"""Liefert das Bild zum Morgenbriefing; nur mit Anmeldung, die Companion-App meldet sich selbst an."""
from __future__ import annotations

from aiohttp import web

from homeassistant.components.http import HomeAssistantView

from . import const as c


class BriefingPictureView(HomeAssistantView):
    """Das Datum in der Adresse hält nur den Zwischenspeicher frisch, es gibt immer das letzte Bild."""

    url = c.BRIEFING_URL + "/{day}.png"
    name = "api:energy_hub:briefing"

    async def get(self, request: web.Request, day: str) -> web.Response:
        hass = request.app["hass"]
        entries = hass.config_entries.async_loaded_entries(c.DOMAIN)
        picture = await entries[0].runtime_data.briefing.async_picture() if entries else None
        if picture is None:
            raise web.HTTPNotFound
        return web.Response(body=picture, content_type="image/png", headers={"Cache-Control": "private, max-age=86400"})
