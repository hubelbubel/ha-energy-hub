#!/usr/bin/env python3
"""Rendert dev/preview.html in mehreren Varianten und meldet Konsolenfehler.

Prüft dazu die Exporte, den gezeigten Tag im Kopf, die Reiterleiste unten und die Karte fürs Dashboard.
Die Vorschau ist dunkel; ?theme=light zeigt sie hell.

Aufruf (im Hauptordner):  python3 dev/screenshot.py /tmp/shots
Braucht Playwright und einen installierten Chrome.
"""
from __future__ import annotations

import functools
import http.server
import re
import sys
import threading
from pathlib import Path

import datetime

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parents[1]
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/shots")
OUT.mkdir(parents=True, exist_ok=True)

SHOTS = [
    ("overview-desktop-light", 1360, 900, "?tab=overview&mode=boost&theme=light"),
    ("overview-desktop-dark", 1360, 900, "?tab=overview&mode=setback&theme=dark"),
    ("overview-mobile-light", 390, 844, "?tab=overview&mode=boost&theme=light"),
    ("power-desktop-light", 1360, 900, "?tab=power&mode=boost&theme=light"),
    ("power-desktop-dark", 1360, 900, "?tab=power&mode=setback&theme=dark"),
    ("power-mobile-dark", 390, 844, "?tab=power&mode=normal&theme=dark"),
    ("vorrang-mobile-dark", 390, 844, "?tab=priority&mode=boost&theme=dark"),
    ("vorrang-desktop-light", 1360, 900, "?tab=priority&mode=boost&theme=light"),
    ("vorrang-mobile-empty", 390, 844, "?tab=priority&mode=empty&theme=dark"),
    ("overview-desktop-empty", 1360, 900, "?tab=overview&mode=empty"),
    ("desktop-light-boost", 1360, 900, "?tab=heat&mode=boost&theme=light"),
    # zweite Stufe: stark angehoben
    ("desktop-light-strong", 1360, 900, "?tab=heat&mode=strong&theme=light"),
    ("mobile-light-strong", 390, 844, "?tab=heat&mode=strong&theme=light"),
    # Warmwasser wird gerade nachgeladen
    ("mobile-light-nachladen", 390, 844, "?tab=heat&mode=boost&nachladen=1&theme=light"),
    # Auffälligkeiten aus der Benachrichtigung im Logbuch
    ("mobile-light-meldungen", 390, 844, "?tab=heat&mode=strong&meldungen=1&theme=light"),
    ("tablet-light-meldungen", 820, 1180, "?tab=heat&mode=strong&meldungen=1&theme=light"),
    ("desktop-dark-setback", 1360, 900, "?tab=heat&mode=setback&theme=dark"),
    # Absenkfenster über Mitternacht, abends mit der Prognose für morgen
    ("desktop-light-nacht", 1360, 900, "?tab=heat&mode=setback&fenster=nacht&theme=light", 22),
    ("desktop-light-empty", 1360, 900, "?tab=heat&mode=empty&theme=light"),
    ("mobile-light-override", 390, 844, "?tab=heat&mode=override&theme=light"),
    ("mobile-dark-normal", 390, 844, "?tab=heat&mode=normal&theme=dark"),
]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # keine Zugriffszeilen im Terminal
        pass


handler = functools.partial(Quiet, directory=str(ROOT))
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_address[1]}/dev/preview.html"

problems = []
# Feste Uhrzeit, damit die Bilder unabhängig von der Tageszeit einen gefüllten Tag zeigen
FIXED = datetime.datetime.now().replace(hour=17, minute=40, second=0, microsecond=0)
if FIXED > datetime.datetime.now():
    FIXED -= datetime.timedelta(days=1)
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome") if __import__("shutil").which("google-chrome") else p.chromium.launch()
    for name, w, h, query, *rest in SHOTS:
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        page.clock.set_fixed_time(FIXED.replace(hour=rest[0], minute=20) if rest and rest[0] is not None else FIXED)
        page.on("console", lambda m, n=name: m.type == "error" and "404" not in m.text and problems.append(f"{n}: {m.text}"))
        page.on("pageerror", lambda e, n=name: problems.append(f"{n}: {e}"))
        page.goto(base + query)
        page.wait_for_timeout(900)
        if name.startswith("desktop-light-boost"):
            box = page.evaluate(
                "() => { const r = document.querySelector('energy-hub-panel').shadowRoot"
                ".querySelector('main:not([hidden]) .plots').getBoundingClientRect(); return [r.left, r.top, r.width]; }"
            )
            page.mouse.move(box[0] + box[2] * 0.62, box[1] + 120)
            page.wait_for_timeout(100)
        overflow = page.evaluate("() => document.documentElement.scrollWidth - innerWidth")
        if overflow > 0:
            problems.append(f"{name}: Seite ist {overflow}px breiter als das Fenster")
        page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
        page.close()
    # Export: Dialog öffnen, beide Exporte erstellen und die heruntergeladenen Dateien ablegen
    DIALOG = "document.querySelector('energy-hub-panel').shadowRoot"
    for name, w, h in (("export-desktop", 1360, 900), ("export-mobile", 390, 844)):
        page = browser.new_page(viewport={"width": w, "height": h}, accept_downloads=True)
        page.clock.set_fixed_time(FIXED)
        page.on("pageerror", lambda e, n=name: problems.append(f"{n}: {e}"))
        page.goto(base + "?tab=heat&mode=boost")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Export", exact=True).click()
        page.screenshot(path=str(OUT / f"{name}-dialog.png"))
        for kind, label in (("verlauf", "Verlauf und Entscheidungen"), ("effizienz", "Effizienz")):
            page.get_by_label(label).check()
            page.get_by_role("button", name="Export erstellen").click()
            page.get_by_role("button", name="Herunterladen").wait_for(timeout=20000)
            status = page.evaluate(f"() => {DIALOG}.querySelector('.dlg-status').textContent")
            if name == "export-desktop":
                with page.expect_download() as info:
                    page.get_by_role("button", name="Herunterladen").click()
                info.value.save_as(str(OUT / f"{kind}.csv"))
                print(f"{kind}: {info.value.suggested_filename} | {status}")
            else:
                page.screenshot(path=str(OUT / f"{name}-{kind}-fertig.png"))
        page.close()
    ROOT_JS = "document.querySelector('energy-hub-panel').shadowRoot"
    # Ablesung am Handy: ein Tipp zeigt sie, sie bleibt stehen, der zweite Tipp schließt sie
    for tab, sel in (("overview", ".plots"), ("power", ".plots"), ("heat", ".plots")):
        page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        page.clock.set_fixed_time(FIXED)
        page.on("pageerror", lambda e, n=tab: problems.append(f"tippen-{n}: {e}"))
        page.goto(base + f"?tab={tab}&mode=boost")
        page.wait_for_timeout(900)
        host = page.locator(f"energy-hub-panel main:not([hidden]) {sel}").first
        host.evaluate("(e) => e.scrollIntoView({ block: 'center' })")
        page.wait_for_timeout(200)
        box = host.bounding_box()
        spot = (box["x"] + box["width"] * 0.55, min(max(box["y"] + 90, 200), 600))
        shown = lambda: host.locator(".tip").evaluate("(e) => getComputedStyle(e).display !== 'none'")
        page.touchscreen.tap(*spot)
        page.wait_for_timeout(300)
        if not shown():
            problems.append(f"tippen-{tab}: Ablesung fehlt nach dem Tipp")
        page.screenshot(path=str(OUT / f"tippen-{tab}.png"))
        page.touchscreen.tap(*spot)
        page.wait_for_timeout(100)
        if shown():
            problems.append(f"tippen-{tab}: Ablesung bleibt nach dem zweiten Tipp stehen")
        page.close()
    # Gezeigter Tag im Kopf: zurück, vor, heute; ältere Tage aus Stundenwerten; Schluss beim ersten Tag mit Daten
    get = lambda page, sel: page.evaluate(f"() => {ROOT_JS}.querySelector(\"{sel}\")?.textContent ?? ''")
    flag = lambda page, sel: page.evaluate(f"() => {ROOT_JS}.querySelector(\"{sel}\").disabled")

    def settle(page):
        page.wait_for_timeout(350)
        page.wait_for_function("() => !document.querySelector('energy-hub-panel').hasAttribute('day-busy')", timeout=30000)
        page.wait_for_timeout(150)

    def back(page, times=1):
        for _ in range(times):
            page.get_by_role("button", name="Tag davor").click()
        settle(page)

    def expect(name, what, got, want):
        ok = got.startswith(want[:-1]) if want.endswith("…") else got == want
        if not ok:
            problems.append(f"{name}: {what} ist „{got}“, erwartet „{want}“")

    TAGE = [
        ("tage-strom-desktop", 1360, 900, "?tab=power&mode=boost", 17),
        ("tage-uebersicht-desktop", 1360, 900, "?tab=overview&mode=boost&seit=14", 17),
        ("tage-waerme-desktop", 1360, 900, "?tab=heat&mode=boost", 17),
        ("tage-uebersicht-mobile", 390, 844, "?tab=overview&mode=boost", 17),
    ]
    for name, w, h, query, hour in TAGE:
        page = browser.new_page(viewport={"width": w, "height": h})
        page.clock.set_fixed_time(FIXED.replace(hour=hour, minute=20))
        page.on("pageerror", lambda e, n=name: problems.append(f"{n}: {e}"))
        page.on("console", lambda m, n=name: m.type == "error" and "404" not in m.text and problems.append(f"{n}: {m.text}"))
        page.goto(base + query)
        page.wait_for_timeout(900)
        expect(name, "Tag", get(page, ".day-label b"), "Heute")
        if not (flag(page, ".day-step[aria-label='Tag danach']") and flag(page, ".day-today")):
            problems.append(f"{name}: heute sind „Tag danach“ und „Heute“ nicht ausgegraut")
        if name == "tage-strom-desktop":
            back(page)
            expect(name, "Tag", get(page, ".day-label b"), "Gestern")
            expect(name, "Rangliste", get(page, "main:not([hidden]) section:has(.rank) h2"), "Verbraucher gestern")
            expect(name, "Kennwert", get(page, "main:not([hidden]) .facts dt"), "Verbrauch gestern")
            if flag(page, ".day-step[aria-label='Tag danach']") or flag(page, ".day-today"):
                problems.append(f"{name}: gestern sind „Tag danach“ oder „Heute“ ausgegraut")
            page.get_by_role("button", name="7 Tage").click()
            page.wait_for_timeout(600)
            page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
            page.get_by_role("button", name="Heute").click()
            settle(page)
            expect(name, "nach „Heute“", get(page, "main:not([hidden]) .facts dt"), "Verbrauch heute")
        elif name == "tage-uebersicht-desktop":
            # vor zwölf Tagen: 5-Minuten-Werte und Verlauf sind gelöscht, die Stundenwerte tragen
            back(page, 12)
            expect(name, "Tag", get(page, ".day-label small"), "vor 12 Tagen")
            expect(name, "Überschrift", get(page, "main:not([hidden]) .headline"), "Am …")
            if "selbst mit Strom versorgt" not in get(page, "main:not([hidden]) .headline"):
                problems.append(f"{name}: vor 12 Tagen keine Autarkie aus den Stundenwerten")
            if page.evaluate(f"() => {ROOT_JS}.querySelectorAll('main:not([hidden]) .sheet .col-pv').length") < 6:
                problems.append(f"{name}: vor 12 Tagen keine Balken für Stunde für Stunde")
            page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
            back(page, 2)
            expect(name, "erster Tag", get(page, ".day-label small"), "vor 14 Tagen")
            if not flag(page, ".day-step[aria-label='Tag davor']"):
                problems.append(f"{name}: am ersten Tag mit Daten ist „Tag davor“ nicht ausgegraut")
        elif name == "tage-waerme-desktop":
            back(page, 12)
            if page.evaluate(f"() => {ROOT_JS}.querySelectorAll('main:not([hidden]) .plots path.line').length") < 3:
                problems.append(f"{name}: vor 12 Tagen kein Verlauf aus den Stundenwerten")
            page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
        else:
            back(page)
            overflow = page.evaluate("() => document.documentElement.scrollWidth - innerWidth")
            if overflow > 0:
                problems.append(f"{name}: Seite ist {overflow}px breiter als das Fenster")
            page.screenshot(path=str(OUT / f"{name}.png"), full_page=False)
        page.close()

    # Adresse: ?tab=pv (gibt es nicht mehr) zeigt die Übersicht, ein Reiterwechsel schreibt ?tab= mit
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.clock.set_fixed_time(FIXED)
    page.on("pageerror", lambda e: problems.append(f"reiter: {e}"))
    page.goto(base + "?tab=pv&mode=boost")
    page.wait_for_timeout(700)
    shown = page.evaluate(f"() => {ROOT_JS}.querySelector('.nav [aria-selected=true]').textContent")
    if shown != "Übersicht":
        problems.append(f"reiter: ?tab=pv zeigt „{shown}“")
    page.get_by_role("tab", name="Wärme").click()
    page.wait_for_timeout(200)
    if "tab=heat" not in page.url:
        problems.append(f"reiter: Adresse nach Wechsel {page.url}")
    page.close()
    # Vorrang: Formular öffnen, ausfüllen und speichern; der Befehl muss alle Angaben tragen
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.clock.set_fixed_time(FIXED)
    page.on("pageerror", lambda e: problems.append(f"vorrang: {e}"))
    rufe = []
    page.on("console", lambda m: m.text.startswith("WS") and rufe.append(m.args[1].json_value()))
    page.goto(base + "?tab=priority&mode=boost&theme=dark")
    page.wait_for_timeout(500)
    page.get_by_role("button", name="Eintrag hinzufügen").click()
    page.screenshot(path=str(OUT / "vorrang-formular.png"))
    page.get_by_label("Name").fill("Trockner")
    page.get_by_label("Was soll passieren?").select_option("notify")
    page.get_by_label("Leistung, höchstens (W)").fill("900")
    page.get_by_role("button", name="Speichern").click()
    page.get_by_role("button", name="Badheizung nach oben").click()
    page.get_by_role("button", name="Badheizung bearbeiten").click()
    page.screenshot(path=str(OUT / "vorrang-bearbeiten.png"))
    page.get_by_role("button", name="Löschen").click()
    page.get_by_role("button", name="Wirklich löschen").click()
    page.wait_for_timeout(200)
    got = [(r["type"].split("/")[1], r.get("entry_id") or (r["entry"]["name"], r["entry"]["kind"], r["entry"]["power_w"])) for r in rufe]
    want = [("priority_save", ("Trockner", "notify", 900)), ("priority_move", "bad1"), ("priority_delete", "bad1")]
    if got != want:
        problems.append(f"vorrang: Befehle {got}")
    page.close()
    # Karte fürs Dashboard und Klick auf Werte im Schema: Panel und Karte öffnen den Dialog der Entität
    for name, w, h, query, host in (
        ("karte-desktop-light", 1360, 900, "?karte=1&mode=boost&theme=light", "energy-hub-heat-card"),
        ("karte-desktop-dark", 1360, 900, "?karte=1&mode=boost&theme=dark", "energy-hub-heat-card"),
        ("karte-mobile-light", 390, 844, "?karte=1&mode=boost&theme=light", "energy-hub-heat-card"),
        ("karte-desktop-empty", 1360, 900, "?karte=1&mode=empty", "energy-hub-heat-card"),
        ("panel-klick", 1360, 900, "?tab=heat&mode=boost", "energy-hub-panel"),
    ):
        page = browser.new_page(viewport={"width": w, "height": h})
        page.clock.set_fixed_time(FIXED)
        page.on("console", lambda m, n=name: m.type == "error" and "404" not in m.text and problems.append(f"{n}: {m.text}"))
        page.on("pageerror", lambda e, n=name: problems.append(f"{n}: {e}"))
        opened = []
        page.on("console", lambda m: m.text.startswith("MORE-INFO") and opened.append(m.text.split()[1]))
        page.goto(base + query)
        page.wait_for_timeout(700)
        page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
        if "empty" not in name:
            page.locator(f"{host} .schema .hit[aria-label^='Vorlauf']").first.click()
            page.locator(f"{host} .schema .hit[aria-label^='Speicher, Zustand']").first.focus()
            page.keyboard.press("Enter")
            page.wait_for_timeout(100)
            if opened != ["sensor.wp_vorlauftemperatur", "sensor.wp_sperre"]:
                problems.append(f"{name}: Klick auf Werte öffnete {opened}")
        page.close()
    browser.close()
server.shutdown()

print("Bilder in", OUT)
print("\n".join(problems) if problems else "Keine Konsolenfehler, kein horizontales Überlaufen")
sys.exit(1 if problems else 0)
