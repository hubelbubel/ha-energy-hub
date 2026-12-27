# CLAUDE.md

Home-Assistant-Integration „Energy Hub“ (Domain `energy_hub`, per HACS installierbar). Sie führt Strom und Wärme in einem Seitenleisten-Panel zusammen und regelt die Wärmepumpe nach PV-Überschuss und Prognose. Paneele und Wechselrichter zeigt seit 1.0 die Integration Solar (`hubelbubel/ha-solar`); sie liest beim ersten Start `pv_grid` aus dem Store `energy_hub.state`, das Feld bleibt deshalb gespeichert. Die ausführliche Beschreibung für Nutzer steht in `README.md`.

## Sprache und Stil

- Alles ist deutsch: Panel-Texte, Logbuch, README, Code-Kommentare, Docstrings, Testnamen und Commit-Messages. Nur die Bezeichner im Code sind englisch.
- Die Commit-Messages sind kurz und beschreiben das Ergebnis, zum Beispiel „Bereich PV: Wechselrichter und Tigo-Optimierer“.
- Die README ist sachlich und konkret. Schwellen und Bedingungen stehen als Tabellen mit echten Zahlen da. Wenn du ein Verhalten oder eine Schwelle änderst, passe die README im selben Commit an, auch die Testanzahl im Abschnitt „Stand“.

## Aufbau

```
custom_components/energy_hub/
  logic.py          Entscheidung aus Messwerten + Einstellungen – rein, ohne HA-Importe
  alerts.py         Auffälligkeiten und Benachrichtigungen (Prüfungen, Wiederholsperre) – rein, ohne HA-Importe
  briefing.py       Morgenbriefing: Vorschau, Ziel, Wäsche, Verbrauch, alle Sätze – rein, ohne HA-Importe
  briefing_control.py  Prognose (energy-Schnittstelle der Prognose-Integration) und Statistik holen, morgens senden
  briefing_picture.py  Bild für die Benachrichtigung (Pillow aus HA, Schrift in fonts/), gleiche Aufteilung wie _renderBriefing im Panel, gemeinsam ändern
  briefing_view.py  liefert das Bild, nur mit Anmeldung
  controller.py     liest Messwerte, ruft logic auf, stellt die Wärmepumpe, führt nach, schreibt das Logbuch
  priority.py       Prioritätenliste: was für wen übrig ist, Schalten, Werte für den go-e – rein, ohne HA-Importe
  priority_control.py  dieselbe Liste an HA: Messwerte, schalten, melden, alle 5 s an den go-e senden (mqtt.publish)
  entity.py         Basis der Entitäten, dazu Entitäten je Eintrag der Liste
  config_flow.py    Einrichtung in 9 Schritten; Optionen zeigen dieselben Formulare
  websocket_api.py  Schnittstelle Panel ↔ Regler
  const.py          Konstanten, Standardwerte, VERSION, STORAGE_VERSION
  sensor.py, binary_sensor.py, switch.py, services.yaml
  frontend/energy-hub-card.js    Anlagenbild (Panel und Dashboard) und die Karte „Energy Hub: Wärme“
  frontend/energy-hub-panel.js   das ganze Panel (~4400 Zeilen), ES-Modul ohne Build-Schritt und ohne Abhängigkeiten
  translations/de.json, en.json  GENERIERT – nicht von Hand ändern
  brand/            icon.png, dark_icon.png (+@2x) – GENERIERT mit dev/brand.py, Quelle docs/logo.svg
packages/dimplex_wpm.yaml   Modbus-Package für die Dimplex-Wärmepumpe; die Vorschläge im config_flow passen zu dessen Entitätsnamen
dev/                        preview.html (Panel mit Beispieldaten), screenshot.py, build_translations.py, brand.py
tests/                      pytest (fake_ha.py ersetzt Home Assistant) und node --test
docs/                       Screenshots für die README
```

## Regeln für Änderungen

- **`logic.py`, `alerts.py`, `priority.py` und `briefing.py` bleiben frei von Home-Assistant-Importen**, damit sie ohne HA testbar sind. Der Kontakt zu HA gehört in `controller.py` und `websocket_api.py`.
- **Die Texte für Einrichtung und Optionen stehen in `dev/build_translations.py`.** Nach jeder Änderung dort `python3 dev/build_translations.py` ausführen und beide erzeugten JSON-Dateien mit committen.
- **Panel:** Rechenfunktionen werden als `export function …` aus `energy-hub-panel.js` exportiert und in `tests/*.mjs` direkt getestet. Neue Rechnungen gehören in solche reinen Funktionen, nicht in die Darstellung. Design „Anthrazit & Gold“: Tokens `--ds-*` (Abschrift aus `ha-mova-vacuum-card/frontend/src/design.ts`, gemeinsam ändern), Attribut `hell`, Reiter `TABS` unten als `.nav`, gezeigter Tag im Kopf. Keine externen Bibliotheken und kein Bundler.
- **Die Version steht an vier Stellen:** `const.py` (`VERSION`), `manifest.json`, `dev/preview.html` und README („Stand“). Bei einer neuen Version alle vier ändern. `VERSION` dient auch als Cache-Buster für die Panel-URL. Jede neue Version bekommt im selben Commit einen Abschnitt in `CHANGELOG.md` („## 0.5.3 – Datum“, darunter Punkte für Nutzer, deutsch, ohne Interna); ein Test prüft das. Nach dem Push auf `main` legt die CI zur Version in `manifest.json` ein Release an (Tag ohne „v“, etwa `0.5.3`) und nimmt diesen Abschnitt als Text, den Home Assistant beim Update anzeigt. Nur Releases bietet der Marketplace als Update an.
- **Testbibliotheken:** CI und `dev/setup.sh` installieren die `.lock`-Datei. Änderungen nur in der `.txt`, dann `bash dev/sperren.sh` und beide committen; das setzt auch die Version von hassfest in der CI.
- **Anlagenbild:** Der Abschnitt zwischen `>>> gemeinsam: anlage.js` und `<<< gemeinsam` in `energy-hub-card.js` kommt aus `ha-integration-vorlage` (`gemeinsam/anlage.js`, `python dev/gemeinsam.py`). Nie hier ändern, ein Test prüft die Prüfsumme. `sceneData` übersetzt die Entitäten des Hubs in die Daten des Bildes; Panel und Karte zeigen es wie Dimplex.
- **Gemeinsamer Test:** Die CI startet alle eigenen Integrationen zusammen (`ha-zuhause/tests_gemeinsam`), vor dem Release. Lokal: `cd ../ha-zuhause && pytest tests_gemeinsam -q -n auto`. Schlüssel, Attribute und Zustände, die andere Integrationen lesen, nicht einfach umbenennen.
- **Diagnose:** `diagnose.py` ist der gemeinsame Teil aller Integrationen (Abschrift aus `ha-integration-vorlage`, dort getestet, gemeinsam ändern), `diagnostics.py` ergänzt die eigenen Teile. Der Nutzer schickt nur diese Datei: Neue Zustände und Quellen dort aufnehmen. Teile als `lambda`, weil sie erst bei geladenem Eintrag gerechnet werden.
- **Prioritätenliste:** Eine Regel für alle: Wer unten steht, weicht, sein Verbrauch zählt für die oberen als übrig (`below`). Das gilt auch für den Überschuss der Wärmepumpe (`surplus_parts`) und `pGrid` der Wallbox. Der eigene Verbrauch der Wallbox bleibt in `pGrid`. Die Formel gleicht der früheren go-e-Automation des Nutzers; ein Test vergleicht beide, nicht ohne Auftrag ändern.
- Ändert sich das Format der gespeicherten Daten (`Store` im Controller), `STORAGE_VERSION` erhöhen und die Migration bedenken.
- Die Integration bleibt **herstellerneutral**. Sie arbeitet nur mit Entitäten, die bei der Einrichtung ausgewählt werden, und spricht nicht selbst Modbus. Ausnahme auf Wunsch des Nutzers: Werte an einen go-e-Charger über `mqtt.publish`. Dimplex, ZCS Azzurro und Tigo sind nur die Vorschläge und Beispiele.
- **Strom der Wärmepumpe:** Leistungen, die eine Wärmepumpe nur ausrechnet (Dimplex Register 377), fallen im Stillstand nicht auf 0 (an der Anlage 820 W bei 50 W an der Klemme) und täuschten Überschuss vor. Deshalb zählt `Controller._heat_pump_w` die Leistung nur bei laufendem Verdichter, gelernt wird nur im Lauf, und ein Wechsel der Leistungs-Entität verwirft das Gelernte (`run_entity` im Store). Empfohlen ist eine Stromklemme; die des Nutzers erfasst auch die Flanschheizung und setzt ihren kWh-Zähler monatlich zurück. Leistungs- und Arbeitszahl gehören in die Integration der Wärmepumpe, nicht in den Hub. README „Strom der Wärmepumpe: gemessen oder gerechnet“.
- **Sicherheit der Anlage:** Standard ist der Probebetrieb, in dem nichts an die Wärmepumpe gesendet wird. Das bleibt so. Die Mindesthaltezeit gegen Takten des Verdichters darf nicht umgangen werden. Jede Schaltung braucht eine Begründung im Logbuch.
- Unterstützt wird Home Assistant ab 2025.1 (`hacs.json`). Keine neueren HA-APIs ohne Rückfall verwenden.

## Arbeitsweise (Claude Code in der Cloud, Nutzer am Handy)

- Beim Sitzungsstart richtet `dev/setup.sh` (über `.claude/settings.json`) eine `.venv` mit pytest und Playwright ein und aktiviert sie.
- Keine Pull Requests, direkt auf `main`; gepusht wird erst nach ausdrücklichem „pushen“.
- Neues zum Ausprobieren an der Anlage zuerst als Beta-Version (`0.9.0b1`); die CI macht daraus eine Vorabversion, HACS zeigt sie nur mit „Beta-Versionen anzeigen“.
- Rückmeldungen von der Anlage kommen als Screenshot, Export oder Diagnose im Chat. Die Cloud-Sitzung erreicht das HA des Nutzers nicht.
- Die Wärmepumpe kommt über die Integration „Dimplex Wärmepumpe“ (`hubelbubel/ha-dimplex-wpm`). Deren Zustände sind Schlüssel (`boost`, `regenerative`, `hot_water`); `logic.match_option`, `lock_values` und `is_hot_water` verstehen sie und den deutschen Text des früheren Packages.
- Gemeinsame Regeln für alle Integrationen stehen in `hubelbubel/ha-integration-vorlage` (CLAUDE.md).

## Prüfen

```bash
pytest tests -q
python -m pytest tests_ha -q   # Diagnose, braucht requirements_ha.lock (Python 3.14)
node --test tests/test_export.mjs tests/test_energy.mjs
python3 dev/screenshot.py /tmp/shots   # Panel mit Beispieldaten rendern, meldet Konsolenfehler (Playwright + Chromium)
```

Die CI (`.github/workflows/pruefen.yml`) führt beide Testläufe aus (Python 3.13, Node 22) und dazu `hassfest`. Neue `.mjs`-Testdateien müssen dort und in der README im Befehl ergänzt werden.

Die Integration ist noch nie in einem laufenden Home Assistant oder an der echten Wärmepumpe gelaufen. Die Tests und `fake_ha.py` ersetzen das nicht. Behaupte also nicht, dass etwas „in HA funktioniert“, nur weil die Tests grün sind. Sag stattdessen, was der Nutzer an der echten Anlage prüfen sollte.

## Anlage des Nutzers (Bezug für Beispiele und Vorschläge)

Dimplex-Wärmepumpe (WPM, Modbus RTU), wasserführender Kamin (Spartherm S-Thermatik NEO) mit Speicher (Bivalent-Regenerativ), PV mit ZCS-Azzurro-HYD-Wechselrichter und 16 Tigo-Optimierern an einem MPPT (tigo_rs485), Batterie und go-e-Wallbox.
