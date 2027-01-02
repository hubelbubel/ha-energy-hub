<img src="docs/logo.svg" alt="" width="72" align="right">

# Energy Hub

> [!WARNING]
> **Nutzung auf eigene Verantwortung. Keine Verantwortung und keine Haftung für Eingriffe an der Wärmepumpe.**
>
> Energy Hub kann Vorgaben an deine Wärmepumpe senden (Smart Grid oder Parallelverschiebung), sobald du in den Einstellungen einen Eingriff wählst. Falsche Einstellungen, Fehler in der Software oder in der Anbindung können Heizung und Warmwasser beeinträchtigen, die Effizienz verschlechtern oder die Anlage belasten.
>
> - Der Autor übernimmt keine Verantwortung und keine Haftung für Schäden an Wärmepumpe, Heizungsanlage oder Gebäude, für höhere Energiekosten oder für sonstige Folgen der Nutzung.
> - Die Integration ist von keinem Hersteller geprüft oder freigegeben. Ob Eingriffe über Schnittstellen Garantie oder Gewährleistung berühren, klärst du selbst mit dem Hersteller oder deinem Heizungsfachbetrieb.
> - Standard ist der Probebetrieb, in dem nichts gesendet wird. Wechsle erst daraus, wenn du die Einstellungen deiner Wärmepumpe kennst und die Entscheidungen im Logbuch eine Weile beobachtet hast.

[![In Home Assistant öffnen: Repository im Marketplace beziehungsweise in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=hubelbubel&repository=ha-energy-hub&category=integration)
[![In Home Assistant öffnen: Energy Hub einrichten](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=energy_hub)

Eine Integration für Home Assistant, die Strom und Wärme eines Hauses in der Seitenleiste zusammenführt: woher der Strom kommt und wohin er geht, was die Wärmepumpe tut, und was in der letzten Woche gut lief und was auffiel. Die Heizung wird nach PV-Überschuss und PV-Prognose angehoben oder abgesenkt; jede Schaltung steht mit Uhrzeit und Begründung im Logbuch.

Entstanden für ein Haus mit Dimplex-Wärmepumpe (Modbus RTU), wasserführendem Kamin, PV mit ZCS-Azzurro-Wechselrichter und Tigo-Optimierern, Batterie und Wallbox. Die Integration selbst ist herstellerneutral: Sie arbeitet mit beliebigen Entitäten, die du bei der Einrichtung auswählst.

![Übersicht mit Beispieldaten](docs/uebersicht.png)

Die Bilder zeigen erfundene Beispieldaten aus `dev/preview.html`. Weitere: [Strom](docs/strom.png), [Wärme hell](docs/panel-hell.png), [Wärme dunkel](docs/panel-dunkel.png).

## Die vier Bereiche

Unten schwebt die Reiterleiste mit Übersicht, Strom, Vorrang und Wärme; direkt öffnen etwa mit `/energy-hub?tab=heat`. Das Panel ist dunkel im Design „Anthrazit & Gold“, hell nur, wenn Home Assistant hell eingestellt ist. Paneele, Wechselrichter und Auswertung der PV-Anlage zeigt seit 1.0 die Integration [Solar](https://github.com/hubelbubel/ha-solar); im Bereich Strom führt „Solar öffnen“ dorthin.

**Übersicht**

- der Tag in einem Satz: wie weit sich das Haus heute selbst mit Strom versorgt hat, was es gerade verbraucht, was die Heizung tut
- Strombilanz von heute als zwei Balken auf gleicher Skala: woher der Strom kam (Dach, Batterie, Netz) und wohin er ging (Wärmepumpe, Wallbox, weitere Verbraucher, übriges Haus, Batterie, Einspeisung)
- Briefing: Ziel für heute, Rat zur Wäsche, wie weit Dach und Akku reichen, Verbrauch im Vergleich zur Vorwoche und die Sonne der nächsten Tage als Grafik, dazu der ausführliche Text (siehe „Morgenbriefing“)
- „Heute, Stunde für Stunde“: Verbrauch je Stunde nach Herkunft, dazu die Erzeugung vom Dach als Linie
- Auswertung der letzten sieben Tage in drei Spalten: fällt auf, läuft gut, zur Einordnung

**Strom** – nur Anzeige, hier wird nichts geregelt.

- Bilanz jetzt und Kennwerte von heute: Verbrauch, Erzeugung, Eigenverbrauch, Autarkie, Netzbezug, Einspeisung, Batterie, Wärmepumpe, Wallbox
- Verlauf über 24 Stunden, 48 Stunden oder 7 Tage: Erzeugung und Verbrauch, Netz, Batterie, Ladestand, Verbraucher
- Rangliste der Verbraucher von heute

Die Tageswerte (Netzbezug, Einspeisung, Erzeugung, Batterie, „woher und wohin“, Stunde für Stunde) kommen aus Zählern in kWh, sobald welche hinterlegt sind, sonst aus der Leistung aufsummiert. Zähler sind genauer: Wechselt das Netz innerhalb von fünf Minuten zwischen Bezug und Einspeisung, heben sich beide in der aufsummierten Leistung teilweise auf, im Zähler nicht. Gesucht wird in dieser Reihenfolge:

| Größe | Zuerst | Sonst |
|---|---|---|
| Netzbezug, Einspeisung, PV-Erzeugung | Zähler aus dem Schritt Strom | Zähler „heute“, dann „gesamt“ aus dem Schritt Zähler des Wechselrichters |
| Batterie geladen, entladen | Zähler aus dem Schritt Strom | Leistung der Batterie |

Unter dem Wert steht „laut Zähler“. Hat ein Leistungs-Sensor einen aktuellen Wert, aber keinen Verlauf (etwa weil er vom Recorder ausgeschlossen ist), weist der Bereich Strom darauf hin; ohne Zähler bleiben die Tageswerte dann leer. Verläufe im 5-Minuten-Raster und die Auswertung der Woche rechnen weiter mit der Leistung.

**Vorrang** – die Prioritätenliste: wer den PV-Überschuss zuerst bekommt, dazu die Wallbox (siehe „Prioritätenliste“ und „Wallbox (go-e)“).

**Wärme** – Lage der Heizung mit Anlagenschema, Verlauf, Logbuch, Regeln, Handbetrieb und Export. Alles Weitere dazu steht unten.

**Gezeigter Tag** – oben im Kopf, in allen Bereichen. Er zeigt den Tag, um den es geht, etwa „Di., 17.11.“ mit „vor 3 Tagen“ darunter. Die Pfeile gehen einen Tag zurück oder vor, „Heute“ springt zurück. Wo in dieser Anleitung „heute“ steht, gilt an einem früheren Tag dieser Tag: Die Überschriften heißen dann etwa „Verbrauch gestern“.

| Fall | Verhalten |
|---|---|
| Was dem Tag folgt | Übersicht: Satz zur Autarkie, Strombilanz, Kennwerte, Stunde für Stunde. Strom: Kennwerte, Verlauf, Verbraucher. Wärme: Verlauf und „Wärme aus dem Speicher“ |
| Was live bleibt | alles, was „jetzt“ oder „gerade“ zeigt: Leistung im Haus und auf dem Dach, „Strom jetzt“, Lage und Kennwerte der Heizung, Bedienung, Logbuch |
| Was gleich bleibt | die Auswertung der letzten 7 Tage, immer bis jetzt |
| Verlauf an einem früheren Tag | „24 Stunden“ ist der Tag selbst, „48 Stunden“ der Tag mit dem Tag davor, „7 Tage“ die sieben Tage bis zu ihm. Heute reicht der Verlauf wie bisher bis jetzt |
| „Tag danach“ und „Heute“ | heute ausgegraut |
| „Tag davor“ | ausgegraut am ersten Tag, für den die Langzeitstatistik von Home Assistant Werte hat. Gefragt werden die ersten vier hinterlegten von Netz, PV-Anlage, Außentemperatur und PV-Überschuss (sonst Haus, Vorlauf, Strom der Wärmepumpe), einmal beim ersten Schritt zurück. Ohne Statistik gehen zehn Tage zurück |
| Ältere Tage | Home Assistant hebt Verlauf und 5-Minuten-Werte von sich aus zehn Tage auf (`purge_keep_days`), die Stundenwerte dauerhaft. Davor kommen Tageswerte und Verläufe aus den Stundenwerten und sind gröber; Zähler in kWh gelten weiter. Was nur im Verlauf steht, fehlt dann: Eingriffe, „Speicher liefert“, „Wärme aus dem Speicher“ |
| Laden | die Werte des vorigen Tages bleiben blass stehen, bis die neuen da sind. Ein früherer Tag wird nicht alle fünf Minuten neu geladen |

## Strom: was hinterlegt wird und wie gerechnet wird

Im Schritt „Strom“ wählst du Leistungs-Sensoren (W oder kW). Energie in kWh braucht die Integration nicht; sie summiert die Leistung aus der Statistik von Home Assistant in 5-Minuten-Schritten auf.

| Einstellung | Hinweis |
|---|---|
| Leistung am Netzanschluss | ein Sensor mit Vorzeichen; welche Richtung positiv ist, stellst du ein |
| Leistung der PV-Anlage | |
| Leistung der Batterie | ein Sensor mit Vorzeichen, zum Beispiel aus der Integration deiner Batterie |
| Ladestand der Batterie | in Prozent; daraus und aus der Leistung lernt die Regelung die Kapazität |
| Verbrauch des Hauses | freiwillig; ohne ihn gilt Verbrauch = PV + Bezug − Einspeisung + Entladen − Laden |
| Leistung der Wallbox | zum Beispiel aus der go-e-Integration |
| Seriennummer des go-e-Chargers | nur, wenn Energy Hub ihn führen soll; leer = aus dem Namen der Wallbox-Entität |
| Weitere Verbraucher | beliebig viele Leistungs-Sensoren, etwa Badheizung, Waschmaschine, Trockner, Spülmaschine |

Die Wärmepumpe kommt aus dem Schritt „Wärmepumpe“ (elektrische Leistung).

- **Eigenverbrauch** ist der Anteil des Solarstroms, der nicht eingespeist wurde. Laden der Batterie zählt dazu.
- **Autarkie** ist der Anteil des Verbrauchs, der nicht aus dem Netz kam.
- **Übriges Haus** ist der Verbrauch abzüglich Wärmepumpe, Wallbox und der hinterlegten Verbraucher.
- Die Werte von heute hinken bis zu zehn Minuten nach, weil Home Assistant die Statistik in 5-Minuten-Blöcken schreibt.
- Sensoren ohne Statistik (ohne `state_class: measurement`) werden aus dem Verlauf gelesen; das ist langsamer.

## PV: jetzt in Solar

Bis 0.9 hatte das Panel einen Bereich PV mit Wechselrichter und Tigo-Optimierern. Seit 1.0 steht das in der eigenen Integration [Solar](https://github.com/hubelbubel/ha-solar). Solar übernimmt bei der Einrichtung die Sensoren von hier und die Anordnung der Kacheln. Im Schritt „Zähler des Wechselrichters“ bleiben nur die Tages- und Gesamtzähler für die Strombilanz; früher gewählte MPPT-, Status- und String-Felder bleiben gespeichert, werden aber nicht mehr benutzt.

## Auswertung der letzten sieben Tage

Die Aussagen in der Übersicht sind feste Regeln mit Zahlen, kein Sprachmodell. Jede erscheint nur, wenn die nötigen Sensoren hinterlegt sind. Die Schwellen sind Setzungen dieses Projekts.

| Aussage | Bedingung |
|---|---|
| Das Haus versorgt sich überwiegend selbst | Autarkie mindestens 60 %; darunter steht der Wert unter „zur Einordnung“ |
| Fast aller Solarstrom bleibt im Haus / Viel Solarstrom geht ins Netz | Eigenverbrauch mindestens 80 % / unter 50 %, bei mindestens 1 kWh Erzeugung |
| Eingespeist, obwohl die Batterie nicht voll war | mindestens 1 kWh und 20 % der Einspeisung bei Ladestand unter 95 % |
| Netzbezug, obwohl die Batterie geladen war | mindestens 1 kWh und 20 % des Bezugs bei Ladestand über 20 % |
| Grundlast nachts | Median des Verbrauchs zwischen 1 und 5 Uhr ohne Wärmepumpe und Wallbox; ohne Bewertung |
| Wärmepumpe: Anteil Solarstrom | Herkunft ihres Stroms, vorsichtig gerechnet: Netzbezug und Strom aus der Batterie zählen zuerst bei der Wärmepumpe, erst der Rest gilt als Solarstrom; „überwiegend mit Solarstrom“ ab 50 % |
| … läuft meist mit Netzstrom | Verbraucher mit mindestens 1 kWh, davon mindestens 60 % zeitgleich mit Netzbezug, während mindestens halb so viel eingespeist wurde; höchstens drei |
| Die Wärmepumpe taktet / läuft in langen Zügen | mittlere Laufzeit unter 10 min / mindestens 30 min, bei mindestens fünf vollständigen Läufen |
| Der Heizstab lief | jede Laufzeit über null |
| Der Kamin-Speicher hat mitgeheizt | mindestens eine Entnahme |
| Beim Anheben … % Solarstrom | Zeit im Zustand „angehoben“ (beide Stufen) über null, mit gewähltem Eingriff, und mindestens 0,5 kWh Strom der Wärmepumpe dabei; gerechnet wie die Zeile zur Wärmepumpe. Gut ab 70 %, auffällig unter 40 %: dann ist die Schwelle zum Anheben zu niedrig |
| PV-Überschuss floss in die Heizung | dasselbe ohne Strombilanz (kein Netzanschluss hinterlegt) |
| Im Probebetrieb hätte die Regelung angehoben | dasselbe im Probebetrieb; ohne Bewertung, gesendet wurde nichts |
| Die Regelung läuft im Probebetrieb | solange kein Eingriff gewählt ist |

Die Aussagen zur Wärme erscheinen nur, wenn mindestens ein Sensor der Wärmepumpe hinterlegt ist.

„Bis zu“ in einer Aussage heißt: zeitgleich gemessen, nicht einzeln zugeordnet. Läuft die Spülmaschine, während das Haus Strom aus dem Netz bezieht, zählt ihr Verbrauch bis zur Höhe des Bezugs als Netzstrom.

## Stand

Version 1.5.3. Die Regellogik und die Abläufe im Regler sind durch 109 automatische Tests abgedeckt, die Prioritätenliste und die Wallbox durch 148, darunter der Vergleich mit der früheren go-e-Automation, die Auffälligkeiten und Benachrichtigungen durch 21, das Änderungsprotokoll durch 2, das Morgenbriefing durch 27, die Exporte durch 16 und die Rechnungen für Strom, Wärmepumpe, Auswertung, Tage, Logbuch, Anlagenbild, Reiter, Ablesung, Überschuss, Kopf, Vorrang und Briefing durch 49 weitere. Das Morgenbriefing läuft dazu in einem echten Home Assistant mit erfundener Prognose und Langzeitstatistik; dort ist auch das Bild für die Benachrichtigung geprüft, samt Abruf nur mit Anmeldung. Mit echten Werten von Helios Forecast und in der Companion-App ist es nicht geprüft. Die zweite Stufe, „für die Wärmepumpe übrig“, die gelernte Leistung der Wärmepumpe, die gelernte Kapazität des Akkus, das Nachladen des Warmwassers, die Benachrichtigungen, die Prioritätenliste und das Senden an den go-e sind nur mit nachgebildetem Home Assistant und Beispieldaten geprüft; ob die Companion-App die Meldungen wie beschrieben gruppiert und ersetzt, ist nicht geprüft. Mit Beispieldaten geprüft ist auch, wie das Panel ohne Wärmepumpe, mit nicht erreichbarer Wärmepumpe und nur mit Strom aussieht. Das Panel ist mit Beispieldaten in Chromium geprüft, einschließlich Erstellen und Herunterladen beider Exporte, der Reiterleiste mit `?tab=` und dem gezeigten Tag bis zum ersten Tag mit Daten, auch für Tage, von denen nur noch Stundenwerte da sind. In der Home-Assistant-App ist das neue Design nicht geprüft. Die Karte fürs Dashboard ist nur in der Vorschau mit Beispieldaten geprüft, einschließlich Klick und Tastatur auf die Werte; ob sie im Karten-Dialog von Home Assistant erscheint und der Dialog mit dem Verlauf aufgeht, ist nicht geprüft. **In einem laufenden Home Assistant und an einer echten Wärmepumpe ist die Integration noch nicht gelaufen.** Deshalb startet sie im Probebetrieb: Sie protokolliert, was sie tun würde, und sendet nichts.

## Strom der Wärmepumpe: gemessen oder gerechnet

Die Regelung rechnet „für die Wärmepumpe übrig“ als Überschuss plus das, was die Wärmepumpe gerade zieht, und lernt daraus die Schwelle zum Anheben. Ist dieser Wert zu hoch, sieht Energy Hub Überschuss, den es nicht gibt, hebt an, und die Wärmepumpe holt den Strom aus Netz oder Akku.

Genau das passierte mit der elektrischen Leistung einer Dimplex-Wärmepumpe (Register 377). Der Wärmepumpenmanager misst seinen Strom nicht, er rechnet ihn aus. Vergleich mit einer Stromklemme an einer HPL 12S-TUW am 08.12.2026:

| Lage | Stromklemme | Register 377 |
|---|---|---|
| Verdichter steht | etwa 50 W | konstant etwa 820 W |
| nach dem Abschalten | sofort etwa 0 W | fällt über etwa 30 min langsam von 2,0 kW auf 820 W |
| im Lauf | 2,7–2,8 kW | 2,1–2,2 kW, etwa 20 % weniger |

Mit Register 377 rechnete Energy Hub im Stillstand 820 W zum Überschuss dazu und lernte eine Schwelle um 1,3–1,5 kW statt rund 2,8 kW, weil auch die 820 W als „läuft“ zählten. Schon gut 500 W Einspeisung reichten zum Anheben. Deshalb gilt seit 0.8.2:

| Wofür | Quelle |
|---|---|
| Elektrische Leistung (Schritt Wärmepumpe) | ein Stromzähler oder eine Stromklemme an der Wärmepumpe, möglichst mit Heizstab |
| Läuft die Wärmepumpe | „Verdichter läuft“ (Schritt Wärmepumpe); nur ohne diesen Sensor eine Leistung ab 300 W |
| Leistung in „übrig“ und im Panel | nur, solange der Verdichter läuft; sonst 0 W (auch ein Heizstab ohne Verdichter zählt nicht als übrig) |
| Lernen der Schwelle | nur, solange der Verdichter läuft; neue Entität für die Leistung = neu lernen |
| Stromzähler (Schritt Effizienz und Export) | Zählerstand in kWh, auch einer, der sich monatlich zurücksetzt: Der Export zählt nach dem Zurücksetzen ab 0 weiter |
| Heizleistung, Leistungszahl, Arbeitszahl | nicht im Energy Hub; das macht die Integration der Wärmepumpe (bei Dimplex mit der Stromklemme) |

Die Integration [Dimplex Wärmepumpe](https://github.com/hubelbubel/ha-dimplex-wpm) zeigt Heizleistung und elektrische Leistung ab 0.2.0b5 ebenfalls mit 0 W, solange der Verdichter steht. Im Lauf bleibt Register 377 aber rund 20 % zu niedrig; für die Regelung ist die Klemme deshalb besser.

## Wärme: was der Bereich macht

- **Lage:** ein Satz, was die Heizung gerade tut und warum, daneben ein plastisches Bild der Anlage mit Außen-, Vorlauf-, Rücklauf- und Warmwassertemperatur, Wärmeleistung und Strom. Ein Klick auf einen Wert öffnet den Dialog von Home Assistant mit Verlauf und Informationen der Entität. Das Bild gibt es auch als Karte fürs Dashboard (siehe unten).
- **Kennwerte:** PV-Überschuss (gemittelt, nie unter 0 W; Netzbezug zählt als 0), für die Wärmepumpe übrig (nie unter 0 W), Überschuss ohne Akku (darf negativ sein: so viel liefern Akku oder Netz), Prognose für den Rest des Tages und für morgen, Stromaufnahme der Wärmepumpe (0 W, solange der Verdichter steht). Heizleistung, Leistungs- und Arbeitszahl zeigt die Integration der Wärmepumpe, etwa „Dimplex Wärmepumpe“. Dazu für den gezeigten Tag, woher der Strom der Wärmepumpe kam (vom Dach, aus dem Akku, aus dem Netz) und wie viel davon beim Anheben vom Dach kam; gerechnet wie in der Auswertung.
- **Verlauf:** Überschuss, für die Wärmepumpe übrig (gepunktet) und mit hinterlegtem Akku ohne Akku (gestrichelt), dazu die Schwellen; Temperaturen und Eingriffe (stark angehoben als höherer, kräftigerer Balken) auf einer gemeinsamen Zeitachse (24 Stunden, 48 Stunden, 7 Tage), mit Ablesung und Tabellenansicht. Am Handy zeigt ein Tipp die Werte, und sie bleiben stehen; waagrecht wischen verschiebt die Ablesung, ein zweiter Tipp schließt sie. Mit der Maus reicht Überfahren. Hat ein Sensor keinen Wert, bleibt die Linie leer; nur der Akku zählt dann als 0 W, wie in der Regelung.
- **Regelung:** hebt an, wenn genug eigener Strom für die Wärmepumpe übrig ist, in zwei Stufen, und senkt im Absenkfenster ab, morgens oder über Nacht, wenn die Prognose später Sonne verspricht.
- **Logbuch:** jede Schaltung mit Begründung, den Messwerten zum Zeitpunkt und dem Ergebnis (gesendet, nur protokolliert, fehlgeschlagen), dazu die Auffälligkeiten aus der Benachrichtigung. Die Einträge erscheinen auch im Logbuch von Home Assistant.
- **Handbetrieb:** Normalbetrieb, Anheben, stark anheben oder Absenken für eine Dauer oder bis du ihn beendest.
- **Export:** zwei CSV-Dateien zum Auswerten, eine mit Verlauf und Entscheidungen, eine für die Effizienz.
- **Kamin und Speicher:** zeigt, wann der Kamin brennt, wann der Speicher bereit ist und wie oft Wärme aus ihm geholt wurde, und hebt nicht an, solange der Speicher die Heizung versorgen kann.

## Voraussetzungen

- Home Assistant 2025.1 oder neuer.
- Für die Bereiche, die du nutzen willst, die passenden Sensoren (siehe „Was gebraucht wird“). Keiner davon ist Pflicht.
- Für die Regelung: Entitäten für die Wärmepumpe. Für Dimplex gibt es die Integration [Dimplex Wärmepumpe](https://github.com/hubelbubel/ha-dimplex-wpm); nach ihrem Umzug vom YAML-Package haben die Entitäten dieselben IDs, auf die die Vorschläge bei der Einrichtung passen. Das frühere Package [`packages/dimplex_wpm.yaml`](packages/dimplex_wpm.yaml) bleibt als Rückfall liegen. Energy Hub versteht beide: den deutschen Text des Packages (etwa „Verstärkter Betrieb (grün)“, „Regenerativ“, „Warmwasser“) und die Schlüssel der Integration (`boost`, `regenerative`, `hot_water`).
- Für den PV-Überschuss: die Leistung am Netzanschluss (Schritt Strom), dann rechnet Energy Hub ihn selbst, oder ein eigener Sensor in W oder kW (siehe „Woher der Überschuss kommt“). Am besten ein ungeglätteter Wert, Energy Hub mittelt selbst.
- Für das Absenken: ein Sensor „PV-Prognose Rest heute“ (kWh oder Wh), zum Beispiel aus Solcast oder Forecast.Solar. Für ein Absenkfenster über Mitternacht zusätzlich „PV-Prognose morgen“.
- Damit das Anheben nicht den Akku leert: die Leistung der Batterie im Schritt Strom; damit die Regelung erkennt, ob der Akku ohnehin voll wird, dazu ihr Ladestand.
- Damit die Regelung die Wärmepumpe aus dem Überschuss herausrechnet und ihre Leistung lernt: die elektrische Leistung der Wärmepumpe, am besten von einem Stromzähler oder einer Stromklemme, dazu „Verdichter läuft“ (siehe „Strom der Wärmepumpe: gemessen oder gerechnet“).
- Damit das Warmwasser nachmittags nachgeladen wird: Warmwasser-Temperatur und -Soll (Schritt Wärmepumpe) und die Warmwasser-Hysterese als Zahl-Entität (Schritt Eingriff).
- Für Benachrichtigungen: ein Dienst aus `notify`, etwa die Companion-App (siehe „Benachrichtigung“).

## Was gebraucht wird

Energy Hub braucht nicht alle Teile. Was fehlt, lässt das Panel weg oder sagt, was zu hinterlegen wäre. Bei der Einrichtung werden nur Entitäten vorgeschlagen, die es in deinem Home Assistant gibt.

| Bereich | Mindestens | Fehlt etwas |
|---|---|---|
| Übersicht | Netzanschluss oder Leistung der PV-Anlage (Schritt Strom) | Ohne Wärmepumpe wird die Heizung nicht erwähnt, die Aussagen zur Wärme entfallen |
| Strom | Netzanschluss und Leistung der PV-Anlage; für genaue Tageswerte Zähler in kWh | Batterie, Wallbox und Verbraucher erscheinen nur, wenn sie hinterlegt sind |
| Wärme | ein Sensor der Wärmepumpe | Ohne Wärmepumpe kein Anlagenschema. Mit PV-Überschuss läuft die Regelung trotzdem mit und schreibt ins Logbuch, wann sie angehoben oder abgesenkt hätte |
| Briefing | Prognose für heute (Schritt Photovoltaik) | Ohne Zähler für Netzbezug und PV-Erzeugung fehlen Verbrauch und Netzanteil; das Zeitfenster rechnet dann mit 0,4 kWh Grundverbrauch je Stunde |
| Regelung | Netzanschluss oder eigener Sensor für den PV-Überschuss, für das Absenken die Prognose | Ohne Überschuss bleibt die Heizung im Normalbetrieb |

Ist die Wärmepumpe hinterlegt, meldet aber keiner ihrer Sensoren einen Wert (etwa weil die Modbus-Karte fehlt), zeigt der Bereich Wärme einen Hinweis statt leerer Werte. Ist ein Eingriff gewählt, stehen die fehlgeschlagenen Versuche als Fehler im Logbuch.

## Installation

**Mit dem Marketplace** (ab Home Assistant 2026.11, vorher HACS): Der erste Knopf oben öffnet dieses Repository direkt in deinem Home Assistant; dort „Energy Hub“ herunterladen und Home Assistant neu starten. Ohne Knopf: Einstellungen, Marketplace (oder HACS), Menü „Benutzerdefinierte Repositories“, die Adresse dieses Repositories mit Typ „Integration“ eintragen. Updates erscheinen danach wie bei anderen Integrationen, sobald es ein neues Release gibt. Das Zeichen von Energy Hub zeigt Home Assistant erst nach der Installation, und erst ab Version 2026.3.

**Von Hand:** den Ordner `custom_components/energy_hub` nach `/config/custom_components/` kopieren und Home Assistant neu starten.

Danach: Einstellungen, Geräte & Dienste, Integration hinzufügen, „Energy Hub“, oder der zweite Knopf oben. Die Einrichtung fragt in neun Schritten nach Wärmepumpe, Strom, Photovoltaik, Wechselrichter, Kamin und Speicher, Regeln, Eingriff, Effizienz und Export sowie Benachrichtigung. Jeder Schritt kann leer bleiben und später unter „Konfigurieren“ nachgeholt werden. In der Seitenleiste erscheint anschließend „Energie“.

## Wie geregelt wird

Die Regeln werden alle 30 Sekunden in dieser Reihenfolge geprüft:

1. **Handbetrieb** gilt sofort und vor allem anderen.
2. **Automatik aus:** Die Integration stellt einmal auf Normalbetrieb und fasst danach nichts mehr an.
3. **Kein Überschuss-Messwert:** Normalbetrieb, sofort. Ohne Daten wird nicht geregelt. Fällt der Sensor nur kurz aus, gilt sein letzter Wert noch 3 min weiter.
4. **Anheben:** wenn für die Wärmepumpe eine einstellbare Zeit lang genug übrig ist (Standard 10 min über 1.500 W, mit gelernter Schwelle so viel, wie sie im Lauf zieht). Es endet, wenn der Überschuss ohne Akku eine einstellbare Zeit unter der Ausschaltschwelle liegt (−300 W für 15 min).
   **Stark anheben** (ab Werk aus)**:** wenn beim Anheben ebenso lange noch mehr als 2.000 W übrig sind. Trägt die PV das nicht mehr (Ausschaltregel wie oben), geht es zurück auf einfaches Anheben, solange für die Wärmepumpe genug übrig ist, sonst gleich in den Normalbetrieb.
5. **Absenken:** im Absenkfenster (Standard 05:00 bis 10:00 Uhr), wenn die Prognose reicht (10 kWh), es draußen nicht zu kalt ist (3 °C) und das Warmwasser warm genug ist (42 °C). Die beiden Temperaturgrenzen lassen sich abschalten, indem man das Feld leert.
6. Sonst **Normalbetrieb**.

Wechsel aus den Regeln 4 bis 6 warten eine Mindesthaltezeit ab (20 min), damit der Verdichter nicht taktet. Das gilt auch zwischen den beiden Stufen des Anhebens.

**Woher der Überschuss kommt:** Im Schritt „Photovoltaik“ stellst du ein, ob Energy Hub ihn aus dem Netzanschluss rechnet (ab 1.1, kein Template-Sensor nötig) oder ein eigener Sensor gilt.

| Einstellung | Wirkung |
|---|---|
| Aus dem Netzanschluss rechnen | Überschuss = Einspeisung − Bezug, aus der Leistung am Netzanschluss mit ihrem Vorzeichen (Schritt Strom) |
| Reihenfolge im Bereich Vorrang | was unter der Wärmepumpe steht, kommt mit seiner Leistung dazu, ab Werk die Wallbox: Die Wärmepumpe hat Vorrang. Was über ihr steht, nimmt ihr den Überschuss weg |
| Weitere Geräte herausrechnen | ihre Leistung kommt ebenso dazu, etwa eine Badheizung, die selbst nach Überschuss schaltet |
| Eigener Sensor | wie bis 1.0; Wallbox, Einträge der Prioritätenliste und weitere Geräte rechnet Energy Hub dann nicht heraus |

Beispiel: 1.000 W Einspeisung, die Wallbox lädt mit 3.000 W, die Badheizung zieht 500 W: Der Überschuss ist 4.500 W. Fehlt der Wert der Wallbox oder eines Geräts, zählt es als 0 W; fehlt der Netzanschluss, gibt es keinen Überschuss. Wärmepumpe und Akku zählen hier nie, auch wenn sie ausgewählt sind; sie haben eigene Regeln (siehe unten).

**Mittelwert:** Die Regeln rechnen mit dem Mittel des Überschusses über die letzten 5 min (einstellbar, 0 = aus). Jeder Messwert zählt, bis der nächste kommt. Eine kurze Wolke setzt die 10 min bis zum Anheben so nicht zurück. Ist der Sensor schon gemittelt, stellst du 0 ein.

**Überschuss ohne Akku:** Hebt die Wärmepumpe an, verbraucht sie den Überschuss, der sie eingeschaltet hat. Am Netzanschluss bleibt dann wenig übrig, und wenn die Sonne nachlässt, stützt der Akku die Wärmepumpe, ohne dass es dort zu sehen ist. Deshalb endet das Anheben nach dem Überschuss plus der Ladeleistung des Akkus (Entladen zählt negativ):

| Lage während des Anhebens | Überschuss | Überschuss ohne Akku | Folge |
|---|---|---|---|
| Akku lädt noch mit 200 W | 0 W | 200 W | läuft weiter |
| Akku entlädt 200 W | 0 W | −200 W | läuft weiter |
| Wolke, Akku entlädt 900 W | 0 W | −900 W | endet nach 15 min |

Das gilt nur mit hinterlegter Leistung der Batterie (Schritt Strom); fehlt ihr Wert, zählt der Überschuss. Rechnet dein Überschuss-Sensor den Akku schon heraus, schaltest du „Den Akku herausrechnen“ aus, sonst zählt er doppelt.

**Für die Wärmepumpe übrig:** Läuft die Wärmepumpe gerade im Normalbetrieb, verbraucht sie den Überschuss selbst, und am Netzanschluss sieht es nach „zu wenig“ aus, obwohl die PV sie trägt. Deshalb wird nicht nach dem Überschuss angehoben, sondern nach dem, was für die Wärmepumpe übrig ist: Überschuss plus ihre elektrische Leistung (Schritt Wärmepumpe). Der Akku lädt zuerst; was er entlädt, zählt nicht als übrig. Ohne Leistung der Wärmepumpe und ohne Akku zählt der Überschuss allein, wie bis Version 0.6.

| Lage im Normalbetrieb | Überschuss | Wärmepumpe | Akku | Übrig für die Wärmepumpe |
|---|---|---|---|---|
| Wärmepumpe steht, Sonne | 2.000 W | 40 W | lädt 1.000 W | 2.040 W |
| Wärmepumpe läuft, Sonne | 400 W | 1.600 W | lädt 1.000 W | 2.000 W |
| Wärmepumpe läuft, Akku stützt | 0 W | 1.600 W | entlädt 900 W | 700 W |

**Gelernte Schwelle:** Statt der festen 1.500 W gilt, was die Wärmepumpe im Lauf zieht, sobald Energy Hub das aus 30 min Laufzeit gelernt hat. Gelernt wird nur, solange der Verdichter läuft (ohne Verdichter-Sensor: elektrische Leistung ab 300 W). Wechselt die Entität für die elektrische Leistung, verwirft Energy Hub das Gelernte und lernt neu. Bis 6 h Laufzeit ist es der Mittelwert, danach ein gleitender Mittelwert über rund 6 h Laufzeit; so folgt der Wert langsam der Jahreszeit (bei Kälte zieht eine Luft-Wärmepumpe mehr). Der Wert ist auf 50 W gerundet, übersteht Neustarts und steht im Panel unter „So wird geregelt“. Abschalten lässt sich das mit „Schwelle an die Wärmepumpe anpassen“; dann gilt wieder die feste Schwelle.

**Akku wird ohnehin voll:** Mit Ladestand der Batterie (Schritt Strom) lernt Energy Hub ihre Kapazität: Energie, die in den Akku floss, geteilt durch die Änderung des Ladestands, geschätzt je 20 Prozentpunkte und über die letzten fünf Schätzungen gemittelt. Reicht die Prognose für den Rest des Tages für mindestens das Doppelte dessen, was dem Akku zum Vollladen fehlt, zählt auch seine Ladeleistung als übrig. Die Wärmepumpe darf dann schon anheben, während der Akku noch lädt, statt mittags auf einen vollen Akku zu warten.

| Akku | Ladestand | fehlt | Prognose Rest heute | Ladeleistung zählt als übrig |
|---|---|---|---|---|
| 10 kWh | 60 % | 4 kWh | 9 kWh | ja |
| 10 kWh | 60 % | 4 kWh | 7 kWh | nein, der Akku lädt zuerst |
| noch nicht gelernt | | | | nein |

**Stark anheben:** gemessen am Überschuss, während angehoben ist, also an dem, was trotz Anheben noch eingespeist wird (wird der Akku ohnehin voll, am Überschuss ohne Akku). Was die zweite Stufe tut, stellst du an der Wärmepumpe ein; bei Dimplex ist es „Verstärkt Stufe 3 (dunkelgrün)“. Kennt die Smart-Grid-Auswahl diese Option nicht, setzt Energy Hub die für Anheben und schreibt das ins Logbuch. Mit Parallelverschiebung hebt die zweite Stufe um 4 K statt 2 K an. Ab Werk ist die zweite Stufe seit 1.2.1 aus; einschalten lässt sie sich mit „Stark anheben (zweite Stufe)“ (Schritt Regeln).

| Stufe bei Dimplex | Fordert an (laut Dimplex-Wiki, an der Anlage nicht geprüft) | Ab Werk |
|---|---|---|
| Anheben, „grün“ | Wärmepumpe | an |
| Stark anheben, „dunkelgrün“ | Wärmepumpe und die elektrischen Heizungen (Flanschheizung, Tauchheizkörper): aus 1 kWh Strom wird dort nur 1 kWh Wärme | aus |

Wer die Regeln vor 1.2.1 gespeichert hat, behält seine Einstellung. Ist die zweite Stufe an und der Eingriff ist Smart Grid mit Dunkelgrün, steht dazu ein Hinweis unter Einstellungen → Reparaturen; er lässt sich ignorieren. Schaltest du sie aus, während stark angehoben ist, geht es nach der Mindesthaltezeit zurück auf einfaches Anheben.

**Warmwasser nachmittags nachladen:** Mittags lädt Grün das Warmwasser auf die Maximaltemperatur. Danach kühlt es langsam ab, bleibt aber innerhalb der Hysterese, und die Wärmepumpe lädt erst nachts nach, mit Strom aus Akku oder Netz. Deshalb setzt Energy Hub einmal am Tag die Warmwasser-Hysterese herab, solange die Sonne gerade noch reicht. Die Bedingungen:

| Bedingung | Wert |
|---|---|
| Nachmittag | nach dem Sonnenhöchststand (`sun.sun`), ohne Sonne-Integration ab 13 Uhr |
| Die Sonne lässt nach | für die Wärmepumpe 10 min lang zwischen ihrer Leistung (Einschaltschwelle) und dem 1,5-Fachen übrig |
| Akku | voll (ab 95 %) oder wird es ohnehin; ohne Ladestand entfällt die Bedingung |
| Warmwasser | mindestens 4 K unter dem Soll, das gerade gilt (bei Dimplex „WP Warmwasser Soll aktuell“) |
| Wärmepumpe | macht nicht gerade Warmwasser (Status) |
| Häufigkeit | höchstens einmal am Tag, nicht im Handbetrieb und nicht mit Automatik aus |

Dann geht die Hysterese auf 2 K (einstellbar), und die Wärmepumpe lädt mit dem letzten Sonnenstrom. Beendet wird, wenn das Warmwasser bis auf 0,5 K am Soll ist, nach 90 min oder wenn die PV die Wärmepumpe nicht mehr trägt (Ausschaltregel wie beim Anheben). Danach kommt die Hysterese von vorher zurück. Energy Hub merkt sich den alten Wert dauerhaft und stellt ihn auch nach einem Neustart zurück; schlägt das fehl, alle 5 min erneut. Smart Grid bleibt dabei, wie die Regeln es wollen: Am Nachmittag ist meist ohnehin angehoben, dann gilt die Maximaltemperatur als Soll.

Bei Dimplex ist die Hysterese die Zahl-Entität `number.wp_warmwasser_hysterese_setzen` aus dem Package (Schritt Eingriff). Im Probebetrieb wird nichts geschrieben, nur protokolliert.

**Absenkfenster über Mitternacht:** Stellst du das Fenster etwa auf 21:00 bis 10:00 Uhr, zählt vor Mitternacht die Prognose für morgen, danach die für den Rest des Tages. Abgesenkt wird also nur in Nächten vor einem sonnigen Tag; die Wärme holt die Wärmepumpe dann mit eigenem Strom nach. Wer jede Nacht absenken will, stellt das im Zeitprogramm der Wärmepumpe ein. Mit Smart Grid stellt Energy Hub im Normalbetrieb „gelb“ ein und setzt es nach fünf Minuten erneut; eine Absenkung über dieselbe Auswahl aus einer anderen Automation würde also überschrieben.

Alle Werte lassen sich unter Einstellungen, Geräte & Dienste, Energy Hub, „Konfigurieren“ ändern.

### Eingriff an der Wärmepumpe

| Stellgröße | Was passiert |
|---|---|
| Probebetrieb (Standard) | Nichts wird gesendet. Entscheidungen stehen als „nur protokolliert“ im Logbuch. |
| Smart Grid | Eine Auswahl-Entität wird auf die Option für Normal, Anheben, stark anheben oder Absenken gestellt. Bei Dimplex hebt „grün“ Heizung und Warmwasser an, „dunkelgrün“ ist die zweite Stufe, „rot“ senkt beide ab; die Beträge stellt man am Wärmepumpenmanager ein. |
| Parallelverschiebung | Eine Zahl-Entität wird um einen Betrag erhöht oder verringert (Standard +2 K, stark +4 K, −2 K). Der Wert vor dem Eingriff wird gemerkt und danach wiederhergestellt. |

Geht eine Vorgabe an der Wärmepumpe verloren (bei Dimplex etwa nach einem Spannungsreset), setzt die Integration sie nach fünf Minuten erneut und schreibt das ins Logbuch. Schlägt ein Schreiben fehl, steht der Grund im Logbuch und im Panel; der nächste Versuch folgt nach fünf Minuten.

Wechselst du den Eingriff, etwa zurück auf Probebetrieb, oder entfernst du die Integration, während angehoben oder abgesenkt ist, stellt Energy Hub die Wärmepumpe vorher auf Normalbetrieb bzw. den Grundwert zurück.

Im Normalbetrieb stellt die Smart-Grid-Variante standardmäßig „Normalbetrieb (gelb)“ ein. Wer stattdessen die Hardware-Eingänge der Wärmepumpe gelten lassen will, trägt als Option für Normalbetrieb „Hardware-Eingang“ ein.

## Prioritätenliste

Im Bereich Vorrang steht, wer den PV-Überschuss zuerst bekommt. Wärmepumpe und Wallbox sind immer dabei und lassen sich verschieben; weitere Einträge legst du an, sie kommen hinten dazu. Anlegen, ändern, verschieben und löschen dürfen nur Administratoren.

**Eine Regel für alle:** Wer weiter unten steht, muss weichen. Was ein Eintrag weiter unten gerade verbraucht, zählt für die oberen als übrig. Geräte, die nur gemeldet werden, weichen nicht: Eine laufende Waschmaschine ist normaler Verbrauch.

Übrig für einen Eintrag = Einspeisung − Bezug + eigener Verbrauch + Verbrauch der Einträge darunter − Entladen des Akkus. Was der Akku lädt, zählt nur mit „Vor dem Akku“ dazu.

Beispiel mit der Reihenfolge Wärmepumpe, Badheizung, Wallbox: 100 W Einspeisung, Badheizung 900 W, Wallbox 3.000 W. Für die Badheizung sind 4.000 W übrig.

| Art | Was passiert |
|---|---|
| Gerät schalten | Energy Hub schaltet die Entität (`switch`, `input_boolean`, `light`, `fan`) ein und aus |
| Nur benachrichtigen | eine Meldung am Tag, sobald genug übrig ist, auch beim Umfang „Nur Auffälligkeiten“; braucht den Schritt Benachrichtigung. Läuft das Gerät laut Leistungs-Sensor schon (ab 10 % seiner Leistung), kommt keine |
| Wärmepumpe | die Regeln unter „Wie geregelt wird“ gelten weiter, auch der Probebetrieb; ihr Schalter in der Liste ist die Automatik |
| Wallbox | regelt sich selbst, siehe unten |

| Einstellung je Eintrag | Standard | Wirkung |
|---|---|---|
| Leistung | 1.000 W | eingeschaltet wird, wenn so viel übrig ist; aus geht es unter 80 % davon |
| Ein nach, Aus nach | je 5 min | so lange muss es ohne Unterbrechung reichen oder fehlen; fehlt der Wert vom Netzanschluss, zählt das als „fehlt“ |
| Mindestens an/aus | 10 min | gegen häufiges Schalten |
| Leistungs-Sensor | keiner | ohne ihn zählt die eingestellte Leistung, solange das Gerät an ist |
| Bedingung | keine | etwa Bad unter 27 °C; ist sie nicht mehr erfüllt oder ohne Messwert, geht das Gerät sofort aus |
| Vor dem Akku | aus | an: Die Ladeleistung des Akkus zählt als übrig |

- Nach jedem Einschalten warten die anderen 2 min, bis der neue Verbraucher im Messwert steckt.
- **Von Hand eingeschaltet:** Energy Hub greift nicht ein und schaltet auch nicht aus.
- **Ausschalten kam nicht an:** Bleibt ein Gerät nach dem Befehl an, wiederholt Energy Hub ihn bis zu dreimal, je Minute einmal. Danach steht es unter den Problemen und als Fehler im Logbuch.
- **Schalter nicht erreichbar:** Energy Hub merkt sich, dass das Gerät aus soll, und schaltet es aus, sobald es wieder da ist. Wird der Eintrag vorher gelöscht, steht im Logbuch, dass es vielleicht noch an ist.
- **Von Hand ausgeschaltet:** Pause bis Mitternacht, oder bis du den Eintrag aus- und wieder einschaltest.
- **Eintrag abgeschaltet, gelöscht oder Integration entfernt:** Was Energy Hub eingeschaltet hat, geht aus. Der Platz eines abgeschalteten Eintrags zählt weiter: Sein Verbrauch wird für die oberen herausgerechnet.
- Ein angelegter Eintrag schaltet wirklich, auch wenn die Wärmepumpe im Probebetrieb ist. Jede Schaltung steht mit Begründung im Logbuch.
- Scheitert eine Schaltung, kommt der nächste Versuch nach 5 min; Problem-Sensor und Logbuch nennen den Grund.

## Wallbox (go-e)

Der go-e-Charger hat eine eigene Überschussregelung, misst aber den Netzanschluss nicht selbst. Energy Hub schickt ihm deshalb alle 5 s die Werte per MQTT, und er regelt den Ladestrom. Nötig sind MQTT in Home Assistant und im go-e, die Leistung am Netzanschluss und am go-e der Eco-Modus mit „PV-Überschuss nutzen“.

| Wert | Bedeutung | Was Energy Hub sendet |
|---|---|---|
| `pGrid` | Leistung am Netzanschluss, plus = Bezug | Netz − Anpassung − Verbrauch der Einträge unter der Wallbox − Ladeleistung des Akkus (nur mit „Wallbox dem Akku vorziehen“; Entladen zählt dann als Bezug) |
| `pPv` | Erzeugung | Leistung der PV-Anlage; ohne Sensor weggelassen |
| `pAkku` | Akku, minus = lädt | immer 0, weil der Akku schon in `pGrid` steckt |

Gesendet wird an `go-eCharger/<Seriennummer>/ids/set`, QoS 0, ohne „retain“. Der Verbrauch der Wallbox selbst bleibt in `pGrid`, so erwartet es der go-e. Fehlt der Wert vom Netzanschluss oder meldet sich der Sensor länger als 10 min nicht, sendet Energy Hub nichts und nennt ein Problem; laut Hersteller gelten die letzten Werte höchstens 10 s.

- **Anpassung Ladeleistung** (−5.000 bis 5.000 W): Plus heißt, das Auto lädt um so viel mehr, aus Akku oder Netz. Minus heißt, so viel bleibt für Akku oder Einspeisung.
- **Wallbox dem Akku vorziehen:** an = was der Akku lädt, darf auch das Auto nehmen.
- **Wallbox nach Überschuss:** ab Werk aus. Vor dem Einschalten eine eigene Automation, die an dasselbe Thema sendet, abschalten.

Beispiel: 1.500 W Einspeisung, der Akku lädt mit 1.000 W, vorziehen an, Anpassung 500 W: `pGrid` ist −3.000 W.

Quelle: [API-Schlüssel des go-e, `ids`](https://github.com/goecharger/go-eCharger-API-v2/blob/main/API_KEYS_FIRMWARE/apikeys-de.md).

## Kamin und Speicher

Für Anlagen mit wasserführendem Kamin und einem Speicher, aus dem sich die Heizung bedient (bei Dimplex die Betriebsart „Bivalent-Regenerativ“). Alles im Schritt „Kamin und Speicher“ ist freiwillig.

| Einstellung | Wofür | Beispiel |
|---|---|---|
| Temperatur im Speicher | Anzeige, „bereit“, Regel | `sensor.wp_regenerativspeicher_temperatur` (Fühler R13, Modbus-Register 10) |
| Bereit ab Rücklauf-Solltemperatur plus | Differenz für „bereit“ | 5 K |
| Ersatz-Schwelle | gilt nur ohne Rücklauf-Solltemperatur | 40 °C |
| Sperre der Wärmepumpe | erkennt, wann der Speicher liefert | `sensor.wp_sperre` mit dem Wert „Regenerativ“ |
| Temperatur am Kamin | Anzeige, „brennt“ | Abgastemperatur einer Spartherm S-Thermatik NEO über [esphome-thermatik](https://github.com/vk496/esphome-thermatik) |
| Kamin gilt als an ab | Schwelle für „brennt“ | 80 °C |
| Status des Kamins | Text und Größe des Feuers im Bild | Sensor „Status“ aus demselben Package |

Im Panel erscheint dann:

- im Anlagenbild Kamin und Speicher; das Feuer brennt je nach Zustand größer oder kleiner, die Leitungen fließen, wenn der Kamin brennt und wenn der Speicher liefert
- bei den Kennwerten Speicher- und Kamintemperatur sowie „Wärme aus dem Speicher heute“ mit Anzahl, Dauer und der Anzahl der letzten sieben Tage; an einem früheren Tag nur Anzahl und Dauer dieses Tages
- im Verlauf die Speichertemperatur mit der mitlaufenden Bereit-Schwelle (gestrichelt) und drei Balkenzeilen: Kamin brennt, Speicher bereit, Speicher liefert

„Bereit“ wird so berechnet wie im Regler der Wärmepumpe: Der Speicher muss um die eingestellte Differenz wärmer sein als die aktuelle Rücklauf-Solltemperatur. Bei mildem Wetter reicht also ein kühlerer Speicher als bei Frost. Trage als Differenz denselben Wert ein, der am Wärmepumpenmanager als Übertemperatur für den regenerativen Speicher eingestellt ist (bei Dimplex 2 bis 20 K). Der Regler vergleicht außerdem mit der jeweils anstehenden Anforderung, bei Warmwasser also mit dessen Sollwert; die Integration rechnet nur mit dem Rücklaufsoll der Heizung.

„Wärme aus dem Speicher geholt“ heißt: Die Wärmepumpe meldet die Sperre „Regenerativ“. Gezählt wird jeder zusammenhängende Abschnitt.

**Regel:** Solange der Speicher bereit ist, wird nicht angehoben, und ein laufendes Anheben endet nach der Mindesthaltezeit. Hintergrund: Im Smart-Grid-Zustand Grün entlädt eine Dimplex den regenerativen Speicher nicht und gibt der Wärmepumpe Vorrang. Die Regel lässt sich abschalten.

## Benachrichtigung

Energy Hub meldet Auffälligkeiten an der Wärmepumpe und Fehler der Regelung an einen Dienst aus `notify`, etwa `notify.mobile_app_dein_handy` für die Companion-App. Dienst und Umfang wählst du im Schritt „Benachrichtigung“; ohne Dienst stehen die Auffälligkeiten nur im Logbuch.

| Umfang | Was kommt |
|---|---|
| Nur Auffälligkeiten und Fehler (Standard) | die Meldungen aus der Tabelle unten |
| Alles | dazu jeder Eintrag des Logbuchs mit Begründung: Anheben, stark anheben, Absenken, Normalbetrieb, Nachladen, Handbetrieb, Automatik, erneut gesetzte Vorgaben und Fehler. Im Probebetrieb steht „(Probebetrieb, nicht gesendet)“ dahinter. Gut, um die Regelung vor dem echten Eingriff zu prüfen |

Gemeldet wird:

| Meldung | Wann | Braucht |
|---|---|---|
| Takten | mehr als 3 Verdichterstarts in einer Stunde oder ein Lauf unter 10 min; höchstens einmal am Tag | Verdichter läuft (Schritt Wärmepumpe); ersatzweise die elektrische Leistung, Lauf ab 300 W (nur mit gemessener Leistung sinnvoll) |
| Heizstab läuft | Heizstab oder 2. Wärmeerzeuger ist an; dazu, was Energy Hub gerade vorgibt | die beiden Sensoren aus dem Schritt Effizienz und Export |
| Anheben ohne Wirkung | 45 min angehoben, der Verdichter ist in der Zeit nicht gelaufen und das Warmwasser liegt um mehr als die Hysterese unter dem Soll (ohne Hysterese-Entität 2 K). Nicht im Probebetrieb und nicht, solange die Sperre der Wärmepumpe etwas anderes als „Keine“ zeigt | Verdichter, Warmwasser und Soll |
| Vorgabe wird überschrieben | die Vorgabe ging in einer Stunde mehr als 2× an der Wärmepumpe verloren und wurde neu gesetzt | Smart Grid oder Parallelverschiebung |
| Störung | steht 1 min an: Fehlercode ungleich 0, ein Text außer „Kein Fehler“ oder ein binary_sensor, der an ist | Störung (Schritt Wärmepumpe; Dimplex: `sensor.wp_storung`) |
| Warmwasser kalt | länger als 1 h unter 40 °C; wieder in Ordnung ab 42 °C | Warmwasser |
| Handbetrieb läuft lange | Handbetrieb ohne Ende seit 12 h | – |
| Automatik aus | seit 12 h | – |
| Problem | ein Problem des Problem-Sensors steht 5 min an (siehe „Entitäten und Dienste“) | – |

Jede Meldung kommt einmal und, wenn es vorbei ist, noch einmal als „Wieder in Ordnung“ mit der Dauer. Dieselbe Meldung kommt höchstens alle 6 h, das Takten höchstens einmal am Tag. Hat ein Sensor kurz keinen Wert, gilt das weder als neu noch als vorbei; in den ersten 5 min nach einem Neustart gibt es kein „wieder in Ordnung“. Die Companion-App bekommt alle Meldungen in einer Gruppe, und „wieder in Ordnung“ ersetzt dort die Warnung. Im Logbuch des Panels stehen die Auffälligkeiten mit gelbem Ausrufezeichen, „wieder in Ordnung“ mit Haken. Die Schwellen sind fest.

Nach dem Speichern eines neuen Dienstes oder Umfangs kommt eine Testnachricht. Gibt es den Dienst nicht (mehr), meldet das der Problem-Sensor.

## Morgenbriefing

Einmal am Tag (Standard 07:00 Uhr) geht das Briefing an denselben Dienst, unabhängig vom Umfang. In der Companion-App steht nur der Ertrag für heute und ein Satz dazu; gedrückt halten zeigt die Grafik, ein Tipp öffnet das Morgenbriefing in der Übersicht. Andere Dienste bekommen den ausführlichen Text ohne Bild. Uhrzeit und Schalter stehen im Schritt „Benachrichtigung“. Fehlt zur eingestellten Zeit die Prognose oder ist das Handy nach einem Neustart noch nicht angemeldet, kommt die Meldung bis zu 3 h später nach, danach an dem Tag nicht mehr. In der Übersicht steht das Briefing immer und wird alle 10 min neu gerechnet; für heute zählt nur, was noch kommt.

**Grafik:** in Meldung und Übersicht gleich, die Zahlen unter der Grafik nur mit Langzeitstatistik der Zähler.

| Teil | Bedeutung |
|---|---|
| Sonne heute | Prognose für den ganzen Tag; „nur“ steht dabei, wenn morgen weniger als die Hälfte kommt |
| Tagesverlauf | kWh je Stunde ab 0,02 kWh, gestrichelt der Grundverbrauch, hinterlegt das beste Zeitfenster |
| Nächste Tage | gold mit Waschmaschine: reicht für ein großes Gerät; grau: zu wenig übrig |
| Eigener Strom heute | Anteil aus Dach und Akku am Verbrauch von jetzt bis Mitternacht |
| Verbrauch, 7 Tage | gegen die 7 Tage davor |

Das Bild liegt unter `/api/energy_hub/briefing/<Datum>.png`, nur mit Anmeldung. Unterwegs lädt es das Handy nur, wenn es Home Assistant von dort erreicht. Lässt es sich nicht zeichnen, kommt der ausführliche Text; der Grund steht in der Diagnose. Die Schrift darin ist Inter (SIL Open Font License, `fonts/OFL.txt`).

**Prognose:** Energy Hub fragt die Integration, zu der die Prognose aus dem Schritt Photovoltaik gehört, über dieselbe Schnittstelle wie das Energie-Dashboard. Helios Forecast liefert so sieben Tage stundenweise, auch wenn die Sensoren der späteren Tage abgeschaltet sind. Hat die Integration diese Schnittstelle nicht, nimmt Energy Hub die beiden Sensoren für heute und morgen und verteilt die Tagessumme auf die hellen Stunden.

**Verbrauch:** aus der Langzeitstatistik der Zähler im Schritt Strom, die letzten 14 vollständigen Tage: Netzbezug + PV − Einspeisung − Laden + Entladen. Der Median je Stunde ist der Grundverbrauch; was darüber liegt (Wärmepumpe, Herd), zählt als Schub. Das Auto wird herausgerechnet, wenn die Leistung der Wallbox eine Langzeitstatistik hat (Sensor mit `state_class`), sonst steckt es im Verbrauch.

| Aussage | Schwelle |
|---|---|
| Zeitfenster eines Tages | die 3 zusammenhängenden Stunden mit dem meisten Strom über dem Grundverbrauch |
| Reicht für ein großes Gerät | ab 1,5 kWh über dem Grundverbrauch im Zeitfenster |
| Reicht für mehrere Geräte | ab 3 kWh im Zeitfenster |
| Heute waschen oder warten | verglichen mit den nächsten 3 Tagen; „noch mehr übrig“ ab dem 1,5-Fachen und einer besseren Einstufung |
| Genug fürs Auto | mit Wallbox, ab 5 kWh, die über den Tag nach Haus und Akku frei bleiben, wenn es für mehrere Geräte reicht |
| Akku | gelernte Kapazität, Ladestand jetzt, nutzbar bis 10 %, 10 % Verlust beim Laden |
| Verbrauch der Woche | die letzten 7 Tage gegen die 7 davor, je mindestens 5 volle Tage; unter 5 % Unterschied „etwa so viel“. Die Außentemperatur steht ab 1 °C Unterschied dabei |
| Vorhergesagt für gestern | letzter Stand der Prognose vor 09:00 Uhr |

Die Schwellen sind Setzungen dieses Projekts. Die Prognose kennt das Wetter nur ungefähr, spätere Tage sind unsicherer. Das Briefing gibt nur Rat, es schaltet nichts.

## Export

Im Bereich Wärme öffnet „Export“ oben einen Dialog mit Inhalt und Zeitraum (24 Stunden, 7 Tage, 30 Tage). Den Export der PV-Anlage gibt es in Solar. Die Datei wird im Browser aus dem Verlauf von Home Assistant berechnet und dann heruntergeladen; wo der Browser es unterstützt, erscheint zusätzlich „Teilen“.

![Export-Dialog mit Auswahl von Inhalt und Zeitraum](docs/export-dialog.png)

Alle Dateien sind UTF-8 mit Komma als Trenner und Dezimalpunkt. Am Anfang stehen Zeilen mit `#`: Version, Zeitraum, Erklärung der Spalten, alle Regeln und welcher Sensor hinter welcher Spalte steckt. Nicht hinterlegte Sensoren ergeben leere Spalten, das Spaltenschema bleibt gleich.

**Verlauf und Entscheidungen** – eine Zeile je Zeitraster (1, 5 oder 15 Minuten):

- PV-Überschuss, Prognosen, Außen-, Vorlauf-, Rücklauf- und Warmwassertemperatur mit Sollwerten, Strom und Heizleistung als zeitgewichtete Mittelwerte
- Verdichter: Laufanteil und Einschaltvorgänge im Raster
- Betriebsstatus, Regelzustand und Smart-Grid-Auswahl am Ende des Rasters
- Zählerstände, Heizstab, zweiter Wärmeerzeuger, Speicher- und Kamintemperatur, Sperre und die frei gewählten weiteren Sensoren
- `ereignisse`: die Logbuch-Einträge, die in das Raster fallen, mit Uhrzeit, Ergebnis und Begründung

**Effizienz** – drei Tabellen in einer Datei, jede beginnt mit `# tabelle: name`:

- `stundenwerte`: Außentemperatur, Vorlauf und Rücklauf nur während der Verdichter läuft, Vorlauf-Maximum, Warmwasser, Laufminuten und Starts, Minuten je Betriebsstatus (zum Beispiel Abtauen), Minuten mit Heizstab und zweitem Wärmeerzeuger, Strom und Wärme aus den Leistungs-Sensoren aufsummiert, Zunahme der Zähler, PV-Überschuss und Netzbezug als Energie, Minuten angehoben und abgesenkt
- `verdichterlaeufe`: eine Zeile je Lauf mit Beginn, Ende, Dauer, Pause davor, Betriebsart, Regelzustand, mittleren Temperaturen, Warmwasser am Anfang und Ende, Strom und Wärme des Laufs
- `speicherentnahmen`: eine Zeile je Abschnitt, in dem der Speicher statt der Wärmepumpe geliefert hat, mit Dauer und Speichertemperatur am Anfang und Ende

Die Stundenwerte enthalten dazu Speicher- und Kamintemperatur, Minuten mit brennendem Kamin, mit bereitem Speicher und mit Sperre „Regenerativ“. So lässt sich Kamin-Wärme von der Arbeit der Wärmepumpe trennen; in deren Wärmemengen steckt sie nicht.

Daraus lassen sich Arbeitszahl je Tag, je Betriebsart und je Lauf, Taktung, Abtauanteil, Heizstab-Einsatz und der Einfluss des Anhebens berechnen. Je mehr unter „Effizienz und Export“ hinterlegt ist (Stromzähler, Wärmemengen, Heizstab), desto belastbarer wird die Auswertung. Ohne Zähler wird aus den Leistungs-Sensoren aufsummiert.

Zu beachten:

- Home Assistant bewahrt den genauen Verlauf standardmäßig zehn Tage auf. Ältere Zeiträume bleiben leer und werden am Rand abgeschnitten.
- Der Export für 30 Tage lädt viele Daten und kann auf dem Handy eine Weile dauern.
- Das Herunterladen ist in Chrome geprüft. Ob es in der Home-Assistant-App funktioniert, ist nicht getestet; notfalls Home Assistant im Browser öffnen.

## Karte fürs Dashboard

Das Anlagenbild aus dem Bereich Wärme gibt es als Karte fürs Dashboard, hell und dunkel. Es ist dieselbe Grafik wie im Panel der Integration [Dimplex Wärmepumpe](https://github.com/hubelbubel/ha-dimplex-wpm): Der Lüfter dreht und die Leitungen fließen, solange der Verdichter läuft, Warmwasser, Kamin und Speicher erscheinen, wenn sie hinterlegt sind. Ein Klick (oder Enter) auf einen Wert öffnet den Dialog von Home Assistant mit Verlauf und Informationen der Entität, im Panel genauso.

Hinzufügen: Dashboard bearbeiten → Karte hinzufügen → „Energy Hub: Wärme“. Oder im YAML-Editor:

```yaml
type: custom:energy-hub-heat-card
title: Wärme        # optional; leer lassen ("") für keine Überschrift
show_link: true     # optional; Verweis „Energy Hub“ oben rechts öffnet das Panel
```

Die Karte wird mit der Integration geladen, eine Ressource unter „Dashboards → Ressourcen“ braucht es nicht. Direkt nach Installation oder Update die Seite im Browser bzw. in der App einmal neu laden. Ist keine Wärmepumpe hinterlegt, zeigt die Karte einen Hinweis statt des Bildes.

Welche Entität ein Klick öffnet:

| Klick auf | Entität |
|---|---|
| Außentemperatur | Außentemperatur |
| Außengerät, „Verdichter an/aus“ | Verdichter läuft |
| „Wärme …“, „Strom …“ | Wärmeleistung, elektrische Leistung |
| Zeile darunter | Status |
| „Heizstab an“ | Heizstab |
| Warmwasser, „Soll …“ | Warmwassertemperatur, Warmwasser-Soll |
| Vorlauf (auch der Heizkörper), Rücklauf, „Soll Rücklauf …“ | Vorlauf-, Rücklauf-, Rücklauf-Solltemperatur |
| Kaminofen, Zustand darunter | Kamintemperatur, Kaminstatus (sonst Kamintemperatur) |
| Speicher, Zustand darin | Speichertemperatur, Sperre (sonst Speichertemperatur) |

## Entitäten und Dienste

- `sensor.energy_hub_regelzustand`: `normal`, `boost`, `strong` (stark angehoben) oder `setback`, mit Begründung (`reason`), Zeitpunkt (`since`) und Handbetrieb als Attributen.
- `sensor.energy_hub_morgenbriefing`: das Ziel für heute; Attribute `sun`, `goal_text`, `wash`, `outlook`, `yesterday`, `trend` (Sätze) und `days` (Tage mit `pv_kwh`, `rating`, `from`, `to`, `spare_kwh`).
- `binary_sensor.energy_hub_problem`: an, solange etwas die Regelung behindert; die Gründe in Klartext stehen im Attribut `problems`. Benachrichtigen kann Energy Hub selbst (siehe „Benachrichtigung“); für eigene Automationen oder ein Dashboard bleibt der Sensor.
- `switch.energy_hub_automatik`: Automatik ein oder aus.
- `switch.energy_hub_<name>`: je Eintrag der Prioritätenliste, nimmt teil oder nicht (etwa die Badheizung im Sommer aus).
- `binary_sensor.energy_hub_<name>_bei_uberschuss`: je Eintrag, an, solange Energy Hub das Gerät eingeschaltet hat oder genug für ein gemeldetes Gerät übrig ist; der Grund steht im Attribut `status`.
- `switch.energy_hub_wallbox_nach_uberschuss`, `switch.energy_hub_wallbox_dem_akku_vorziehen`, `number.energy_hub_anpassung_ladeleistung`: siehe „Wallbox (go-e)“.
- `sensor.energy_hub_netzwert_fur_go_e`: der zuletzt gesendete Wert `pGrid`, alle 30 s nachgeführt.
- `energy_hub.set_override` (`mode`, optional `minutes`) und `energy_hub.clear_override`: Handbetrieb aus Automationen heraus.

Der Problem-Sensor meldet:

| Problem | Wann |
|---|---|
| Die Wärmepumpe hat die letzte Vorgabe nicht angenommen | Schreiben an die Stellgröße ist fehlgeschlagen, auch beim erneuten Setzen einer verlorenen Vorgabe, bis eine Vorgabe wieder klappt |
| Der PV-Überschuss liefert keinen Wert | Netzanschluss oder eigener Sensor hinterlegt, aber länger als 3 min ohne Wert (Automatik an) |
| Die Stellgröße ist nicht verfügbar | Smart-Grid-Auswahl oder Parallelverschiebung gewählt, Entität fehlt oder ist nicht verfügbar |
| Die Wärmepumpe meldet keine Werte | Sensoren der Wärmepumpe hinterlegt, keiner hat einen Wert |
| Die PV-Prognose liefert keinen Wert | Absenken an, Prognose hinterlegt, aber ohne Wert |
| Die Warmwasser-Hysterese ist nicht verfügbar | Nachladen an und eingerichtet, Entität fehlt oder ist nicht verfügbar (nicht im Probebetrieb) |
| Die Warmwasser-Hysterese ließ sich nicht setzen | Schreiben beim Nachladen oder Zurückstellen fehlgeschlagen, bis es klappt |
| In den Einstellungen stehen Entitäten, die es nicht gibt | eine eingetragene Entität fehlt in Home Assistant, etwa nach dem Umbenennen |
| Der Benachrichtigungsdienst ist nicht vorhanden | Dienst eingestellt, aber in Home Assistant nicht (mehr) da, etwa nach dem Umbenennen des Handys |

Die Entitäts-IDs richten sich nach der Sprache von Home Assistant bei der Einrichtung.

## Diagnose

Die Diagnose-Datei (Einstellungen → Geräte & Dienste → Energy Hub → ⋮ → Diagnose herunterladen) reicht für eine Fehlersuche ohne weitere Angaben:

| Inhalt | Umfang |
|---|---|
| Energy Hub | Momentbild, Logbuch, Schwellen, Messungen der letzten Minuten, Wartezeiten, Gelerntes |
| Entitäten | eigene und gewählte mit Zustand, Attributen und Gerät; fehlende mit ähnlichen Namen |
| Verlauf | 48 Stunden, Zahlen als Viertelstunden-Mittel, höchstens 80 Entitäten |
| Statistik | Tageswerte der letzten 14 Tage |
| Automationen, Skripte | die eine dieser Entitäten benutzen, mit Konfiguration |
| Protokoll | Warnungen und Fehler seit dem Start von Home Assistant, höchstens 30 |

Geschwärzt sind IP- und MAC-Adressen, Zugangsdaten, E-Mail-Adressen und Standort; der Benachrichtigungsdienst ebenso. Vor dem Veröffentlichen, etwa in einem Issue, trotzdem durchsehen: Der Verlauf zeigt, wann jemand zu Hause war.

## Grenzen

- Die Texte im Panel und im Logbuch sind deutsch. Die Einrichtungsdialoge gibt es deutsch und englisch.
- Eine Installation je Home Assistant.
- Die Integration liest und schreibt über Entitäten. Sie spricht nicht selbst Modbus.

## Entwicklung

```bash
pytest tests                       # Regellogik, Abläufe im Regler, Auffälligkeiten, ohne Home Assistant
pytest tests_ha                    # Diagnose und Einrichtung in einem echten Home Assistant (requirements_ha.lock, Python 3.14)
node --test tests/test_export.mjs tests/test_energy.mjs   # Rechenfunktionen für Exporte, Strom und Auswertung
python3 -m http.server 8000        # dann http://localhost:8000/dev/preview.html
python3 dev/screenshot.py /tmp/shots   # Panel rendern, beide Exporte erzeugen, Anordnen, Zeitleiste und Tagesleiste prüfen (braucht Playwright und Chrome)
python3 dev/build_translations.py  # translations/de.json und en.json neu erzeugen
```

Versionen: Steigt `version` in `manifest.json` und ist die Prüfung auf GitHub grün, legt die CI ein Release mit dieser Nummer an. Als Text nimmt sie den Abschnitt der Version aus [`CHANGELOG.md`](CHANGELOG.md); den zeigt Home Assistant beim Update. Nur Releases bietet der Marketplace als Update an; Commits ohne neue Version erreichen also niemanden.

Aufbau:

| Datei | Aufgabe |
|---|---|
| `logic.py` | Entscheidung aus Messwerten und Einstellungen, ohne Home-Assistant-Importe |
| `controller.py` | Messwerte lesen, entscheiden lassen, stellen, nachführen, Logbuch führen, benachrichtigen |
| `config_flow.py` | Einrichtung und Einstellungen |
| `websocket_api.py` | Schnittstelle zwischen Panel und Regler |
| `alerts.py` | Auffälligkeiten erkennen, Meldungen und Wiederholsperre, ohne Home-Assistant-Importe |
| `frontend/energy-hub-panel.js` | Panel mit den drei Bereichen, Rechenfunktionen und Exporte, ohne Build-Schritt und ohne externe Abhängigkeiten |
| `brand/` | Zeichen für die Integrationsseite (ab Home Assistant 2026.3), erzeugt mit `dev/brand.py` aus den Farben des Panels |

## Lizenz

MIT, siehe [`LICENSE`](LICENSE). Die Nutzung erfolgt ohne Gewähr; das gilt besonders für Eingriffe an der Wärmepumpe.
