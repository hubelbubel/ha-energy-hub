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

Die Bilder zeigen erfundene Beispieldaten aus `dev/preview.html`. Weitere: [Strom](docs/strom.png), [PV](docs/pv.png), [Wärme hell](docs/panel-hell.png), [Wärme dunkel](docs/panel-dunkel.png).

## Die vier Bereiche

**Übersicht**

- der Tag in einem Satz: wie weit sich das Haus heute selbst mit Strom versorgt hat, was es gerade verbraucht, was die Heizung tut
- Strombilanz von heute als zwei Balken auf gleicher Skala: woher der Strom kam (Dach, Batterie, Netz) und wohin er ging (Wärmepumpe, Wallbox, weitere Verbraucher, übriges Haus, Batterie, Einspeisung)
- „Heute, Stunde für Stunde“: Verbrauch je Stunde nach Herkunft, dazu die Erzeugung vom Dach als Linie
- Auswertung der letzten sieben Tage in drei Spalten: fällt auf, läuft gut, zur Einordnung

**Strom** – nur Anzeige, hier wird nichts geregelt. Batterie und Wallbox steuern sich weiter selbst.

- Bilanz jetzt und Kennwerte von heute: Verbrauch, Erzeugung, Eigenverbrauch, Autarkie, Netzbezug, Einspeisung, Batterie, Wärmepumpe, Wallbox
- Verlauf über 24 Stunden, 48 Stunden oder 7 Tage: Erzeugung und Verbrauch, Netz, Batterie, Ladestand, Verbraucher
- Rangliste der Verbraucher von heute

Die Tageswerte (Netzbezug, Einspeisung, Erzeugung, Batterie, „woher und wohin“, Stunde für Stunde) kommen aus Zählern in kWh, sobald welche hinterlegt sind, sonst aus der Leistung aufsummiert. Zähler sind genauer: Wechselt das Netz innerhalb von fünf Minuten zwischen Bezug und Einspeisung, heben sich beide in der aufsummierten Leistung teilweise auf, im Zähler nicht. Gesucht wird in dieser Reihenfolge:

| Größe | Zuerst | Sonst |
|---|---|---|
| Netzbezug, Einspeisung, PV-Erzeugung | Zähler aus dem Schritt Strom | Zähler „heute“, dann „gesamt“ aus dem Schritt Wechselrichter |
| Batterie geladen, entladen | Zähler aus dem Schritt Strom | Leistung der Batterie |

Unter dem Wert steht „laut Zähler“. Hat ein Leistungs-Sensor einen aktuellen Wert, aber keinen Verlauf (etwa weil er vom Recorder ausgeschlossen ist), weist der Bereich Strom darauf hin; ohne Zähler bleiben die Tageswerte dann leer. Verläufe im 5-Minuten-Raster und die Auswertung der Woche rechnen weiter mit der Leistung.

**PV** – Wechselrichter und Tigo-Optimierer zusammen, nur Anzeige.

- was das Dach gerade liefert, wie viel heute erzeugt wurde, ob sich alle Optimierer melden und welches Paneel gerade zurückfällt
- „Paneele jetzt“: eine Kachel je Optimierer mit aktueller Leistung, umschaltbar auf Spannung (V) oder Strom (A); ein Klick hebt das Paneel im Verlauf hervor. Mit „Anordnen“ liegen die Kacheln so wie die Module auf dem Dach
- Zeitleiste unter den Kacheln: die Leistung der Anlage über den Tag. Wer mit dem Finger darüber wischt oder mit der Maus darüberfährt, sieht auf den Kacheln die Leistung, Spannung oder den Strom jedes Paneels zu dieser Uhrzeit; beim Loslassen zeigen sie wieder die aktuellen Werte
- Kennwerte: Erzeugung heute (Wechselrichter, darunter die Optimierer), Spitze, Eigenverbrauch, Hausverbrauch, Spannung und Strom je MPPT, Status des Wechselrichters, Optimierer
- Verlauf über 24 Stunden, 48 Stunden oder 7 Tage, umschaltbar:
  - Anlage: Leistung am Wechselrichter gegen die Summe der Optimierer, Spannung am MPPT gegen die Summe der Ausgangsspannungen, Strom je MPPT
  - Paneele: Leistung, Spannung, Strom oder Temperatur aller Paneele; die übrigen grau, bis zu sieben farbig hervorgehoben, dazu der Median
- Wechselrichter und Optimierer im Vergleich, je String: jetzt und heute
- Paneele heute: Ertrag je Paneel und Anteil am Median im String
- Auswertung der letzten 7 Tage und Export

**Wärme** – Lage der Heizung mit Anlagenschema, Verlauf, Logbuch, Regeln, Handbetrieb und Export. Alles Weitere dazu steht unten.

**Tagesleiste** – unten in allen Bereichen, am unteren Rand angeheftet. Sie zeigt den Tag, um den es geht, etwa „Dienstag, 17. November, vor 3 Tagen“. Die Pfeile gehen einen Tag zurück oder vor, „Heute“ springt zurück. Wo in dieser Anleitung „heute“ steht, gilt an einem früheren Tag dieser Tag: Die Überschriften heißen dann etwa „Verbrauch gestern“ oder „Paneele am 17. November“.

| Fall | Verhalten |
|---|---|
| Was dem Tag folgt | Übersicht: Satz zur Autarkie, Strombilanz, Kennwerte, Stunde für Stunde. Strom: Kennwerte, Verlauf, Verbraucher. PV: Zeitleiste, Erzeugung, Spitze, Eigenverbrauch, Hausverbrauch, Tageswerte im Vergleich, Paneele. Wärme: Verlauf und „Wärme aus dem Speicher“ |
| Was live bleibt | alles, was „jetzt“ oder „gerade“ zeigt: Leistung im Haus und auf dem Dach, „Strom jetzt“, Kacheln „Paneele jetzt“, MPPT, Status des Wechselrichters, Lage und Kennwerte der Heizung, Bedienung, Logbuch |
| Was gleich bleibt | die Auswertung der letzten 7 Tage, immer bis jetzt |
| Verlauf an einem früheren Tag | „24 Stunden“ ist der Tag selbst, „48 Stunden“ der Tag mit dem Tag davor, „7 Tage“ die sieben Tage bis zu ihm. Heute reicht der Verlauf wie bisher bis jetzt |
| „Tag danach“ und „Heute“ | heute ausgegraut |
| „Tag davor“ | ausgegraut am ersten Tag, für den die Langzeitstatistik von Home Assistant Werte hat. Gefragt werden die ersten vier hinterlegten von Netz, PV-Anlage, Außentemperatur und PV-Überschuss (sonst Haus, MPPT 1, Vorlauf, Strom der Wärmepumpe), einmal beim ersten Schritt zurück. Ohne Statistik gehen zehn Tage zurück |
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
| Weitere Verbraucher | beliebig viele Leistungs-Sensoren, etwa Badheizung, Waschmaschine, Trockner, Spülmaschine |

Die Wärmepumpe kommt aus dem Schritt „Wärmepumpe“ (elektrische Leistung).

- **Eigenverbrauch** ist der Anteil des Solarstroms, der nicht eingespeist wurde. Laden der Batterie zählt dazu.
- **Autarkie** ist der Anteil des Verbrauchs, der nicht aus dem Netz kam.
- **Übriges Haus** ist der Verbrauch abzüglich Wärmepumpe, Wallbox und der hinterlegten Verbraucher.
- Die Werte von heute hinken bis zu zehn Minuten nach, weil Home Assistant die Statistik in 5-Minuten-Blöcken schreibt.
- Sensoren ohne Statistik (ohne `state_class: measurement`) werden aus dem Verlauf gelesen; das ist langsamer.

## PV: Wechselrichter und Optimierer

Im Schritt „Wechselrichter“ wählst du die Sensoren deines Wechselrichters. Alles ist freiwillig; was fehlt, wird im Bereich PV weggelassen.

| Einstellung | Hinweis |
|---|---|
| Status des Wechselrichters | Text oder Code. Die Codes 0 bis 7 von ZCS Azzurro und Sofar (Register 1028) werden übersetzt: 0 wartet, 1 prüft, 2 am Netz, 3 Notstrom, 4 behebbarer Fehler, 5 dauerhafter Fehler, 6 Update, 7 Selbstladung |
| MPPT 1 und 2: Leistung, Spannung, Strom | Leistung leer lassen, dann wird sie aus Spannung mal Strom berechnet |
| Erzeugung, Hausverbrauch, Netzbezug, Einspeisung | Zähler des Wechselrichters in kWh, je „heute“ und „gesamt“ |
| Netzfrequenz | Anzeige und Export |
| Tigo-String an MPPT 1 und 2 | Name des Strings wie in tigo_rs485, zum Beispiel `A`. Leer: Ein einziger String gehört zu MPPT 1, zwei Strings bei zwei MPPTs in ihrer Reihenfolge |

Die Vorschläge passen zu einer Modbus-Konfiguration für ZCS Azzurro HYD mit Entitäten wie `sensor.pv_power` (Register 1414, Leistung an PV1), `sensor.azzurro_pv1_spannung` und `sensor.pv_generation_today`. Wer Energy Hub schon eingerichtet hatte, bekommt sie beim ersten Öffnen des Schritts eingetragen, soweit es die Entitäten gibt.

Die **Gesamtleistung** kommt aus „Leistung der PV-Anlage“ im Schritt Strom, sonst aus der Summe der MPPTs.

Die **Optimierer** findet das Panel selbst, wenn die Integration [tigo_rs485](https://github.com/Zwer2k/ha-tigo-rs485) eingerichtet ist. Gelesen wird das Entitätsregister, nicht die Namen der Entitäten: Umbenennen stört also nicht. Es zählen nur Optimierer mit Label; der String kommt aus deren Einstellungen (sonst aus dem Label, A1 gehört zu A). Die Werte stammen aus der Statistik von Home Assistant, für 24 und 48 Stunden in 5-Minuten-Schritten, für 7 Tage als Stundenwerte.

**Anordnen:** Solange nichts angeordnet ist, stehen die Kacheln nach String sortiert. Mit „Anordnen“ erscheint ein Raster mit einem freien Rand rundherum; zu Beginn stehen darin acht Kacheln je Zeile, jeder String in eigenen Zeilen. Jede Kachel lässt sich mit Maus oder Finger in ein Feld ziehen und rastet dort ein. Auf einem belegten Feld tauschen zwei Kacheln die Plätze. Mit der Tastatur geht es auch: Kachel wählen, dann Pfeiltasten. Lücken innerhalb der Anordnung bleiben stehen, etwa für ein Dachfenster.

| Fall | Verhalten |
|---|---|
| Speichern | sofort nach jedem Zug, in Home Assistant; gilt für alle Benutzer und Geräte |
| Wer anordnen darf | nur Administratoren, die anderen sehen die Anordnung |
| Neuer Optimierer | kommt unter die Anordnung, jeder String in eine neue Zeile |
| Optimierer entfernt | erscheint nicht mehr |
| Mehrere Strings | farbiger Streifen oben an der Kachel, darunter die Legende |
| „Zurücksetzen“ | Anordnung löschen, wieder nach String sortiert |

Eine Kachel ist ein Modul im Hochformat, gedreht wird nicht. Ein Klick auf eine Kachel hebt sie außerhalb des Anordnens wie gewohnt im Verlauf hervor.

**Zeitleiste:** Unter den Kacheln steht die Leistung der Anlage über den hellen Teil des Tages, darüber der Ertrag des Tages. Wischen oder Darüberfahren wählt eine Uhrzeit: Die Kacheln zeigen dann die Leistung jedes Paneels zu diesem Zeitpunkt, die Überschrift heißt etwa „Paneele um 14:55 Uhr“, und über der Zeitleiste steht die Leistung der Anlage. So sieht man, wann welches Modul im Schatten liegt.

Die Knöpfe W, V und A neben der Überschrift schalten die Kacheln, jetzt und auf der Zeitleiste, zwischen Leistung, Eingangsspannung und Strom der Optimierer um. Die Werte kommen von tigo_rs485 (Sensoren „voltage_in“ und „current“ je Optimierer), nicht vom Wechselrichter; für die Zeitleiste braucht es deren Langzeitstatistik, so wie für den Verlauf unter „Paneele“. Der Balken in der Kachel zeigt den Wert im Verhältnis zum größten Paneel, die Markierung für schwache oder ausgefallene Paneele richtet sich weiter nach der Leistung.

| Fall | Verhalten |
|---|---|
| Zeitraum | von der ersten bis zur letzten Stunde mit Licht, zu vollen Stunden gerundet; heute mindestens so weit wie gestern, damit die Achse über den Tag stehen bleibt |
| Licht | sobald die Anlage mehr als 20 W liefert (am Wechselrichter, sonst die Summe der Optimierer) |
| Vor dem ersten Licht des Tages | die Zeitleiste von gestern, beschriftet mit „Gestern“ |
| Früherer Tag (Tagesleiste) | der helle Teil dieses Tages, die Überschrift heißt dann etwa „Paneele am 17. November um 14:55 Uhr“; ohne Licht an dem Tag keine Zeitleiste |
| Werte | 5-Minuten-Mittel aus der Statistik von Home Assistant, dieselben wie im Verlauf; die Uhrzeit ist der Beginn der fünf Minuten |
| Finger | waagrecht wischen wählt die Uhrzeit, Loslassen zeigt wieder jetzt; senkrecht wischen scrollt die Seite |
| Maus | Darüberfahren wählt die Uhrzeit, Verlassen der Zeitleiste zeigt wieder jetzt |
| Tastatur | Pfeiltasten je 5 Minuten, Bild auf und ab je Stunde, Pos1 und Ende, Escape zeigt wieder jetzt |
| Rahmen der Kacheln | wie bei den aktuellen Werten: rot unter 80 % des Medians im String, rot gestrichelt bei 0 W; beides nur, wenn der Median zu diesem Zeitpunkt mindestens 50 W betrug |
| Beim Anordnen | ausgeblendet |

Was verglichen wird:

- **Leistung:** Die Optimierer messen am Modul, der Wechselrichter am Eingang des MPPT. Ein paar Prozent Unterschied sind Verluste in Optimierern und Kabeln und die Messgenauigkeit.
- **Spannung:** Die Ausgangsspannungen der Optimierer eines Strings addieren sich und sollten nahe an der Spannung des MPPT liegen.
- **Paneele untereinander:** jedes Paneel gegen den Median der Paneele im selben String. Der Median ist robust gegen einzelne Ausreißer.

### Auswertung der PV

Die Aussagen erscheinen im Bereich PV und in der Übersicht. Grundlage sind Stundenwerte der letzten sieben Kalendertage. Ein Tag zählt nur, wenn das mittlere Paneel mindestens 0,15 kWh geliefert hat.

| Aussage | Bedingung |
|---|---|
| Der Wechselrichter meldete einen Fehler | Status 4 oder 5 (oder ein Text mit „Fehler“, „Fault“, „Störung“) |
| PV-Ertrag in 7 Tagen | Summe am Wechselrichter, sonst der Optimierer; ohne Bewertung |
| Optimierer und Wechselrichter stimmen überein | höchstens 6 % Unterschied über die Woche, je String |
| Am Wechselrichter kommt weniger an | über 12 % weniger als die Optimierer messen |
| Der Wechselrichter misst mehr als die Optimierer | über 6 % mehr, etwa wenn Module ohne Optimierer im String hängen |
| Paneel liefert dauerhaft weniger | unter 90 % des Medians an mindestens 60 % der Tage, bei mindestens 3 Tagen; höchstens drei |
| Paneel fällt zu einer Tageszeit ab | aufeinanderfolgende Stunden unter 80 % des Medians, sonst mindestens 90 %; gezählt werden Stunden mit mindestens 15 % der stärksten Stunde |
| Optimierer meldet sich zeitweise nicht | in mindestens 2 Stunden fiel er auf 0 W, während der Median der anderen mindestens 20 W betrug |
| Optimierer wurde heiß | ab 75 °C |
| Alle Paneele liefern gleichmäßig | jedes Paneel mindestens 95 % des Medians |

Die Schwellen sind Setzungen dieses Projekts und stehen in `PV_LIMITS` im Panel.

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

Version 0.9.0b2. Die Regellogik und die Abläufe im Regler sind durch 95 automatische Tests abgedeckt, die Auffälligkeiten und Benachrichtigungen durch 21, das Änderungsprotokoll durch 2, die Erkennung der Tigo-Optimierer durch 5, die Exporte durch 16, die Rechnungen für Strom, Wärmepumpe, Auswertung, Tage, Logbuch und Anlagenschema durch 27 und die für PV durch 18 weitere. Die zweite Stufe, „für die Wärmepumpe übrig“, die gelernte Leistung der Wärmepumpe, die gelernte Kapazität des Akkus, das Nachladen des Warmwassers und die Benachrichtigungen sind nur mit nachgebildetem Home Assistant und Beispieldaten geprüft; ob die Companion-App die Meldungen wie beschrieben gruppiert und ersetzt, ist nicht geprüft. Der Bereich PV ist mit Beispieldaten geprüft (16 Optimierer an einem MPPT), noch nicht an der echten Anlage. Mit Beispieldaten geprüft ist auch, wie das Panel ohne Wärmepumpe, mit nicht erreichbarer Wärmepumpe, nur mit PV und nur mit Strom aussieht. Das Panel ist mit Beispieldaten in Chrome geprüft, einschließlich Erstellen und Herunterladen beider Exporte, dem Anordnen der Optimierer und der Zeitleiste unter den Kacheln, jeweils mit Maus, Tastatur und simuliertem Finger, und der Tagesleiste bis zum ersten Tag mit Daten, auch für Tage, von denen nur noch Stundenwerte da sind. In der Home-Assistant-App sind Anordnen, Zeitleiste und Tagesleiste nicht geprüft. Die Karte fürs Dashboard ist nur in der Vorschau mit Beispieldaten geprüft, einschließlich Klick und Tastatur auf die Werte; ob sie im Karten-Dialog von Home Assistant erscheint und der Dialog mit dem Verlauf aufgeht, ist nicht geprüft. **In einem laufenden Home Assistant und an einer echten Wärmepumpe ist die Integration noch nicht gelaufen.** Deshalb startet sie im Probebetrieb: Sie protokolliert, was sie tun würde, und sendet nichts.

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

- **Lage:** ein Satz, was die Heizung gerade tut und warum, daneben ein Anlagenschema mit Außen-, Vorlauf-, Rücklauf- und Warmwassertemperatur. Ein Klick auf einen Wert öffnet den Dialog von Home Assistant mit Verlauf und Informationen der Entität. Das Schema gibt es auch als Karte fürs Dashboard (siehe unten).
- **Kennwerte:** PV-Überschuss (gemittelt, nie unter 0 W; Netzbezug zählt als 0), für die Wärmepumpe übrig (nie unter 0 W), Überschuss ohne Akku (darf negativ sein: so viel liefern Akku oder Netz), Prognose für den Rest des Tages und für morgen, Stromaufnahme der Wärmepumpe (0 W, solange der Verdichter steht). Heizleistung, Leistungs- und Arbeitszahl zeigt die Integration der Wärmepumpe, etwa „Dimplex Wärmepumpe“. Dazu für den gezeigten Tag, woher der Strom der Wärmepumpe kam (vom Dach, aus dem Akku, aus dem Netz) und wie viel davon beim Anheben vom Dach kam; gerechnet wie in der Auswertung.
- **Verlauf:** Überschuss, für die Wärmepumpe übrig (gepunktet) und mit hinterlegtem Akku ohne Akku (gestrichelt), dazu die Schwellen; Temperaturen und Eingriffe (stark angehoben als höherer, kräftigerer Balken) auf einer gemeinsamen Zeitachse (24 Stunden, 48 Stunden, 7 Tage), mit Ablesung beim Überfahren und Tabellenansicht.
- **Regelung:** hebt an, wenn genug eigener Strom für die Wärmepumpe übrig ist, in zwei Stufen, und senkt im Absenkfenster ab, morgens oder über Nacht, wenn die Prognose später Sonne verspricht.
- **Logbuch:** jede Schaltung mit Begründung, den Messwerten zum Zeitpunkt und dem Ergebnis (gesendet, nur protokolliert, fehlgeschlagen), dazu die Auffälligkeiten aus der Benachrichtigung. Die Einträge erscheinen auch im Logbuch von Home Assistant.
- **Handbetrieb:** Normalbetrieb, Anheben, stark anheben oder Absenken für eine Dauer oder bis du ihn beendest.
- **Export:** zwei CSV-Dateien zum Auswerten, eine mit Verlauf und Entscheidungen, eine für die Effizienz.
- **Kamin und Speicher:** zeigt, wann der Kamin brennt, wann der Speicher bereit ist und wie oft Wärme aus ihm geholt wurde, und hebt nicht an, solange der Speicher die Heizung versorgen kann.

## Voraussetzungen

- Home Assistant 2025.1 oder neuer.
- Für die Bereiche, die du nutzen willst, die passenden Sensoren (siehe „Was gebraucht wird“). Keiner davon ist Pflicht.
- Für die Regelung: Entitäten für die Wärmepumpe. Für Dimplex gibt es die Integration [Dimplex Wärmepumpe](https://github.com/hubelbubel/ha-dimplex-wpm); nach ihrem Umzug vom YAML-Package haben die Entitäten dieselben IDs, auf die die Vorschläge bei der Einrichtung passen. Das frühere Package [`packages/dimplex_wpm.yaml`](packages/dimplex_wpm.yaml) bleibt als Rückfall liegen. Energy Hub versteht beide: den deutschen Text des Packages (etwa „Verstärkter Betrieb (grün)“, „Regenerativ“, „Warmwasser“) und die Schlüssel der Integration (`boost`, `regenerative`, `hot_water`).
- Ein Sensor für den PV-Überschuss (W oder kW). Geeignet ist auch ein Netzleistungs-Sensor, bei dem Einspeisung negativ ist; das Vorzeichen stellst du ein. Am besten ein ungeglätteter Wert, Energy Hub mittelt selbst.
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
| PV | Leistung der PV-Anlage, Sensoren des Wechselrichters oder die Integration tigo_rs485 | Ohne Wechselrichter kein Abgleich mit den Optimierern, ohne Optimierer keine Paneele |
| Wärme | ein Sensor der Wärmepumpe | Ohne Wärmepumpe kein Anlagenschema. Mit Sensor für den PV-Überschuss läuft die Regelung trotzdem mit und schreibt ins Logbuch, wann sie angehoben oder abgesenkt hätte |
| Regelung | Sensor für den PV-Überschuss, für das Absenken die Prognose | Ohne Überschuss bleibt die Heizung im Normalbetrieb |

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
   **Stark anheben:** wenn beim Anheben ebenso lange noch mehr als 2.000 W übrig sind. Trägt die PV das nicht mehr (Ausschaltregel wie oben), geht es zurück auf einfaches Anheben, solange für die Wärmepumpe genug übrig ist, sonst gleich in den Normalbetrieb.
5. **Absenken:** im Absenkfenster (Standard 05:00 bis 10:00 Uhr), wenn die Prognose reicht (10 kWh), es draußen nicht zu kalt ist (3 °C) und das Warmwasser warm genug ist (42 °C). Die beiden Temperaturgrenzen lassen sich abschalten, indem man das Feld leert.
6. Sonst **Normalbetrieb**.

Wechsel aus den Regeln 4 bis 6 warten eine Mindesthaltezeit ab (20 min), damit der Verdichter nicht taktet. Das gilt auch zwischen den beiden Stufen des Anhebens.

**Mittelwert:** Die Regeln rechnen mit dem Mittel des Überschusses über die letzten 5 min (einstellbar, 0 = aus). Jeder Messwert zählt, bis der nächste kommt. Eine kurze Wolke setzt die 10 min bis zum Anheben so nicht zurück. Ist der Sensor schon gemittelt, stellst du 0 ein.

**Überschuss ohne Akku:** Hebt die Wärmepumpe an, verbraucht sie den Überschuss, der sie eingeschaltet hat. Am Netzanschluss bleibt dann wenig übrig, und wenn die Sonne nachlässt, stützt der Akku die Wärmepumpe, ohne dass es dort zu sehen ist. Deshalb endet das Anheben nach dem Überschuss plus der Ladeleistung des Akkus (Entladen zählt negativ):

| Lage während des Anhebens | Überschuss | Überschuss ohne Akku | Folge |
|---|---|---|---|
| Akku lädt noch mit 200 W | 0 W | 200 W | läuft weiter |
| Akku entlädt 200 W | 0 W | −200 W | läuft weiter |
| Wolke, Akku entlädt 900 W | 0 W | −900 W | endet nach 15 min |

Das gilt nur mit hinterlegter Leistung der Batterie (Schritt Strom); fehlt ihr Wert, zählt der Überschuss. Rechnet dein Überschuss-Sensor den Akku schon heraus, schaltest du „Den Akku herausrechnen“ aus, sonst zählt er doppelt. Zählt dein Sensor die Wallbox nicht mit, hat die Wärmepumpe Vorrang vor dem Auto.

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

**Stark anheben:** gemessen am Überschuss, während angehoben ist, also an dem, was trotz Anheben noch eingespeist wird (wird der Akku ohnehin voll, am Überschuss ohne Akku). Was die zweite Stufe tut, stellst du an der Wärmepumpe ein; bei Dimplex ist es „Verstärkt Stufe 3 (dunkelgrün)“. Kennt die Smart-Grid-Auswahl diese Option nicht, setzt Energy Hub die für Anheben und schreibt das ins Logbuch. Mit Parallelverschiebung hebt die zweite Stufe um 4 K statt 2 K an. Abschalten lässt sie sich mit „Stark anheben (zweite Stufe)“.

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

Im Normalbetrieb stellt die Smart-Grid-Variante standardmäßig „Normalbetrieb (gelb)“ ein. Wer stattdessen die Hardware-Eingänge der Wärmepumpe gelten lassen will, trägt als Option für Normalbetrieb „Hardware-Eingang“ ein.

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
| Status des Kamins | Text im Schema | Sensor „Status“ aus demselben Package |

Im Panel erscheint dann:

- im Anlagenschema eine zweite Reihe mit Kamin und Speicher; die Leitungen färben sich, wenn der Kamin brennt und wenn der Speicher liefert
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

## Export

Im Bereich Wärme öffnet „Export“ oben einen Dialog mit Inhalt und Zeitraum (24 Stunden, 7 Tage, 30 Tage). Im Bereich PV öffnet derselbe Knopf den PV-Export (siehe unten). Die Datei wird im Browser aus dem Verlauf von Home Assistant berechnet und dann heruntergeladen; wo der Browser es unterstützt, erscheint zusätzlich „Teilen“.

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

**Photovoltaik** (im Bereich PV) – eine Datei mit vier Tabellen, Zeitraum 24 Stunden oder 7 Tage in 5-Minuten-Schritten, 30 Tage in Stunden. Die Werte kommen aus der Statistik von Home Assistant; nur der Status des Wechselrichters aus dem Verlauf.

- `anlage`: Leistung, Spannung und Strom je MPPT, Netzfrequenz, die Tageszähler des Wechselrichters, Status als Text und die Summe der Optimierer (bei mehreren Strings auch je String)
- `paneele`: eine Zeile je Zeitpunkt und Paneel mit Leistung, Eingangs- und Ausgangsspannung, Strom, Temperatur und PWM; Nachtzeilen ohne Leistung und Temperatur entfallen
- `tage_paneele`: Ertrag je Tag und Paneel, Anteil am Median im String, Spitze und höchste Temperatur
- `tage_anlage`: Erzeugung laut Wechselrichter (Zähler, sonst aus der Leistung), Summe der Optimierer, Abweichung, Hausverbrauch, Netzbezug, Einspeisung und Minuten im Fehlerzustand

Mit 16 Optimierern sind 7 Tage gut 1 MB groß. Die 5-Minuten-Werte bewahrt Home Assistant standardmäßig zehn Tage auf, Stundenwerte dauerhaft.

Zu beachten:

- Home Assistant bewahrt den genauen Verlauf standardmäßig zehn Tage auf. Ältere Zeiträume bleiben leer und werden am Rand abgeschnitten.
- Der Export für 30 Tage lädt viele Daten und kann auf dem Handy eine Weile dauern.
- Das Herunterladen ist in Chrome geprüft. Ob es in der Home-Assistant-App funktioniert, ist nicht getestet; notfalls Home Assistant im Browser öffnen.

## Karte fürs Dashboard

Das Anlagenschema aus dem Bereich Wärme gibt es als Karte fürs Dashboard, mit denselben Werten und Farben, hell und dunkel, mit laufendem Lüfter und Pulsen in den Leitungen, solange der Verdichter läuft, sowie Kamin und Speicher, wenn hinterlegt. Ein Klick (oder Enter) auf einen Wert öffnet den Dialog von Home Assistant mit Verlauf und Informationen der Entität, im Panel genauso.

Hinzufügen: Dashboard bearbeiten → Karte hinzufügen → „Energy Hub: Wärme“. Oder im YAML-Editor:

```yaml
type: custom:energy-hub-heat-card
title: Wärme        # optional; leer lassen ("") für keine Überschrift
show_link: true     # optional; Verweis „Energy Hub“ oben rechts öffnet das Panel
```

Die Karte wird mit der Integration geladen, eine Ressource unter „Dashboards → Ressourcen“ braucht es nicht. Direkt nach Installation oder Update die Seite im Browser bzw. in der App einmal neu laden. Ist keine Wärmepumpe hinterlegt, zeigt die Karte einen Hinweis statt des Schemas.

Welche Entität ein Klick öffnet:

| Klick auf | Entität |
|---|---|
| Außentemperatur | Außentemperatur |
| Außengerät, „Verdichter läuft/steht“ | Verdichter läuft |
| Zeile darunter | Status |
| Warmwasser, „Soll …“ | Warmwassertemperatur, Warmwasser-Soll |
| Vorlauf, Rücklauf, „Rücklauf, Soll …“ | Vorlauf-, Rücklauf-, Rücklauf-Solltemperatur |
| Kamin, Zustand darunter | Kamintemperatur, Kaminstatus (sonst Kamintemperatur) |
| Speicher, Zustand darunter | Speichertemperatur, Sperre (sonst Speichertemperatur) |

## Entitäten und Dienste

- `sensor.energy_hub_regelzustand`: `normal`, `boost`, `strong` (stark angehoben) oder `setback`, mit Begründung (`reason`), Zeitpunkt (`since`) und Handbetrieb als Attributen.
- `binary_sensor.energy_hub_problem`: an, solange etwas die Regelung behindert; die Gründe in Klartext stehen im Attribut `problems`. Benachrichtigen kann Energy Hub selbst (siehe „Benachrichtigung“); für eigene Automationen oder ein Dashboard bleibt der Sensor.
- `switch.energy_hub_automatik`: Automatik ein oder aus.
- `energy_hub.set_override` (`mode`, optional `minutes`) und `energy_hub.clear_override`: Handbetrieb aus Automationen heraus.

Der Problem-Sensor meldet:

| Problem | Wann |
|---|---|
| Die Wärmepumpe hat die letzte Vorgabe nicht angenommen | Schreiben an die Stellgröße ist fehlgeschlagen, auch beim erneuten Setzen einer verlorenen Vorgabe, bis eine Vorgabe wieder klappt |
| Der PV-Überschuss liefert keinen Wert | Sensor hinterlegt, aber länger als 3 min ohne Wert (Automatik an) |
| Die Stellgröße ist nicht verfügbar | Smart-Grid-Auswahl oder Parallelverschiebung gewählt, Entität fehlt oder ist nicht verfügbar |
| Die Wärmepumpe meldet keine Werte | Sensoren der Wärmepumpe hinterlegt, keiner hat einen Wert |
| Die PV-Prognose liefert keinen Wert | Absenken an, Prognose hinterlegt, aber ohne Wert |
| Die Warmwasser-Hysterese ist nicht verfügbar | Nachladen an und eingerichtet, Entität fehlt oder ist nicht verfügbar (nicht im Probebetrieb) |
| Die Warmwasser-Hysterese ließ sich nicht setzen | Schreiben beim Nachladen oder Zurückstellen fehlgeschlagen, bis es klappt |
| Der Benachrichtigungsdienst ist nicht vorhanden | Dienst eingestellt, aber in Home Assistant nicht (mehr) da, etwa nach dem Umbenennen des Handys |

Die Entitäts-IDs richten sich nach der Sprache von Home Assistant bei der Einrichtung.

## Grenzen

- Die Texte im Panel und im Logbuch sind deutsch. Die Einrichtungsdialoge gibt es deutsch und englisch.
- Eine Installation je Home Assistant.
- Die Integration liest und schreibt über Entitäten. Sie spricht nicht selbst Modbus.

## Entwicklung

```bash
pytest tests                       # Regellogik, Abläufe im Regler, Auffälligkeiten, Erkennung der Optimierer, ohne Home Assistant
node --test tests/test_export.mjs tests/test_energy.mjs tests/test_pv.mjs   # Rechenfunktionen für Exporte, Strom, PV und Auswertung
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
| `websocket_api.py` | Schnittstelle zwischen Panel und Regler, dazu die Liste der Tigo-Optimierer und ihre Plätze im Raster |
| `tigo.py` | Optimierer, Strings und ihre Entitäten aus dem Entitätsregister von tigo_rs485, ohne Home-Assistant-Importe |
| `alerts.py` | Auffälligkeiten erkennen, Meldungen und Wiederholsperre, ohne Home-Assistant-Importe |
| `frontend/energy-hub-panel.js` | Panel mit den vier Bereichen, Rechenfunktionen und Exporte, ohne Build-Schritt und ohne externe Abhängigkeiten |
| `brand/` | Zeichen für die Integrationsseite (ab Home Assistant 2026.3), erzeugt mit `dev/brand.py` aus den Farben des Panels |

## Lizenz

MIT, siehe [`LICENSE`](LICENSE). Die Nutzung erfolgt ohne Gewähr; das gilt besonders für Eingriffe an der Wärmepumpe.
