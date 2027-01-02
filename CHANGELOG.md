# Änderungen

Jede Version hat hier einen Abschnitt. Die CI übernimmt ihn als Text des Releases; den zeigt Home Assistant beim Update an. Ältere Versionen stehen nur im Verlauf auf GitHub.

## 1.5.3 – 2027-01-02

- Wallbox: Meldet der Sensor am Netzanschluss länger als 10 Minuten nichts Neues, schickt Energy Hub seinen alten Wert nicht mehr an den go-e und nennt das als Problem. Bisher konnte das Auto mit einem hängenden Wert weiterladen. Ein gleichbleibender, aber frisch gemeldeter Wert zählt als neu.

## 1.5.2 – 2027-01-02

- Behoben: Ging der Befehl zum Ausschalten eines Geräts aus der Prioritätenliste verloren, blieb es an, weil Energy Hub dachte, du hättest es von Hand eingeschaltet. Jetzt wiederholt er den Befehl bis zu dreimal und meldet danach ein Problem.
- Behoben: War der Schalter gerade nicht erreichbar, als du seinen Eintrag abgeschaltet hast, blieb das Gerät an. Jetzt geht es aus, sobald der Schalter wieder da ist.
- Behoben: Meldet ein Sensor eine unsinnige Zahl („nan“), zählt das jetzt wie kein Messwert. Sie geht weder in die Regelung noch an den go-e.
- Der Handbetrieb im Panel dauert höchstens 7 Tage oder bis du ihn beendest, wie schon beim Dienst.

## 1.5.1 – 2026-12-27

- Behoben: In der iPhone-App verschwand die Tagesauswahl beim Scrollen hinter der Statusleiste. Der Kopf mit Tagesauswahl, Export, Menü und Einstellungen bleibt jetzt darunter stehen.

## 1.5.0 – 2026-12-27

- Das Morgenbriefing kommt als Grafik: In der Meldung steht nur noch das Wichtigste. Gedrückt halten zeigt das Bild mit der Sonne heute, dem besten Zeitfenster zum Waschen, dem Tagesverlauf, den nächsten Tagen, dem Anteil an eigenem Strom und der Entwicklung des Verbrauchs.
- Gold heißt: Es reicht für ein großes Gerät. Grau heißt: Es ist zu wenig übrig.
- Ein Tipp auf die Meldung führt direkt zum Morgenbriefing in der Übersicht, auch wenn das Panel schon offen ist.
- Die Übersicht zeigt dieselbe Grafik. Die ausführlichen Sätze stehen darunter unter „Ausführlicher Text“.
- Dienste ohne Bild (alles außer der Companion-App) bekommen weiter den ausführlichen Text.

## 1.4.0 – 2026-12-24

- Neu: das Morgenbriefing. Jeden Morgen um 7 Uhr kommt eine Meldung aufs Handy: wie viel Sonne heute und die nächsten Tage bringen, was heute das Ziel ist, ob sich Waschen heute lohnt oder Warten besser ist und wie weit Dach und Akku reichen. Ein Tipp darauf öffnet das Panel.
- Uhrzeit ändern oder abschalten: Konfigurieren → Benachrichtigung. Ohne Benachrichtigungsdienst kommt keine Meldung.
- Die Übersicht zeigt das Briefing den ganzen Tag, mit bis zu sieben Tagen Vorschau, dem besten Zeitfenster je Tag und dem Stromverbrauch der letzten Woche im Vergleich zur Woche davor.
- Es nutzt die Prognose, die im Schritt Photovoltaik hinterlegt ist. Integrationen, die auch das Energie-Dashboard versorgen (etwa Helios Forecast, Solcast oder Forecast.Solar), liefern sie stundenweise für alle Tage; neue Sensoren sind nicht nötig.
- Neuer Sensor „Morgenbriefing“ mit dem Ziel für heute, die Sätze und Tage stehen als Attribute darin.

## 1.3.0 – 2026-12-24

- Die Karte „Energy Hub: Wärme“ zeigt jetzt dasselbe plastische Bild der Anlage wie das Panel der Dimplex-Wärmepumpe: Außengerät, Warmwasser, Kamin mit Feuer, Speicher und Heizkörper mit fließenden Leitungen. Der Bereich Wärme im Panel zeigt es ebenso.
- Neu im Bild: Wärmeleistung, Strom, Spreizung, Heizstab und Abtauen, soweit die Sensoren hinterlegt sind. Nicht hinterlegte Teile fehlen im Bild.
- Die Karte hat das Design „Anthrazit & Gold“, hell und dunkel wie Home Assistant.
- Eingebundene Karten bleiben, wie sie sind, es ist nichts umzustellen. Ein Klick auf einen Wert öffnet weiter seinen Verlauf.

## 1.2.1 – 2026-12-22

- „Stark anheben (zweite Stufe)“ ist bei neuen Einrichtungen aus. Bei Dimplex fordert diese Stufe („Dunkelgrün“) laut Dimplex-Wiki auch die Flanschheizung und den Tauchheizkörper an, und die brauchen für dieselbe Wärme viel mehr Strom.
- Ist die zweite Stufe bei dir an, bleibt sie an. Du bekommst dazu einen Hinweis unter Einstellungen → Reparaturen und kannst sie unter Konfigurieren → Regeln ausschalten.
- Schaltest du die zweite Stufe aus, während stark angehoben ist, geht Energy Hub nach der Mindesthaltezeit zurück auf einfaches Anheben.

## 1.2.0 – 2026-12-22

- Neuer Bereich „Vorrang“: eine Prioritätenliste, wer den PV-Überschuss zuerst bekommt. Einträge anlegen, nach oben und unten schieben, bearbeiten und einzeln abschalten, auch über einen Schalter je Eintrag.
- Ein Eintrag schaltet ein Gerät (etwa die Badheizung) oder meldet nur, dass genug Strom da ist (etwa für die Waschmaschine). Je Eintrag gibt es Leistung, Bedingung (etwa Bad unter 27 °C), Zeiten und Mindestlaufzeit.
- Energy Hub kann einen go-e-Charger nach Überschuss führen und ersetzt die Automation dafür. Dazu gibt es „Anpassung Ladeleistung“ als Schieberegler sowie die Schalter „Wallbox nach Überschuss“ und „Wallbox dem Akku vorziehen“. Ab Werk ist das aus. Vor dem Einschalten eine eigene go-e-Automation abschalten, sonst senden beide.
- „Wallbox herausrechnen“ (Photovoltaik) gibt es nicht mehr. Dafür zählt jetzt die Reihenfolge von Wärmepumpe und Wallbox in der Liste; die bisherige Einstellung wird übernommen.

## 1.1.0 – 2026-12-22

- Energy Hub rechnet den PV-Überschuss jetzt selbst aus dem Netzanschluss. Ein eigener Template-Sensor dafür ist nicht mehr nötig. Umstellen unter Konfigurieren → Photovoltaik mit „Aus dem Netzanschluss rechnen“. Wer nichts ändert, behält seinen Sensor.
- Die Wallbox lässt sich dabei herausrechnen (ab Werk an): Lädt das Auto, hat die Wärmepumpe Vorrang. Weitere Geräte, etwa eine Badheizung, lassen sich dazu auswählen.
- Fehlt der Wert der Wallbox oder eines Geräts, zählt es als 0 W. Dann wird eher zu wenig als zu viel angehoben.
- Verlauf, Export und „So wird geregelt“ zeigen denselben Überschuss, mit dem geregelt wird.

## 1.0.2 – 2026-12-22

- Neu: Diagnose-Datei zum Herunterladen (Einstellungen → Geräte & Dienste → Energy Hub → ⋮). Sie enthält das Momentbild, das Logbuch und alles, womit der Regler rechnet: Schwellen, Messungen, Wartezeiten, Gelerntes.
- Dazu gehören jetzt: alle eigenen und gewählten Entitäten mit Werten, der Verlauf der letzten 48 Stunden, Tageswerte der letzten 14 Tage, Automationen, die diese Entitäten benutzen, und Warnungen und Fehler aus dem Protokoll von Home Assistant.
- Gewählte Entitäten, die es nicht mehr gibt, stehen mit ähnlich heißenden Vorschlägen darin.
- Die Datei lässt sich auch herunterladen, wenn die Einrichtung gerade scheitert. Adressen, Zugangsdaten und Standort sind geschwärzt.

## 1.0.1 – 2026-12-22

- Diagramme am Handy: Ein Tipp zeigt die Werte, und sie bleiben stehen. Waagrecht wischen verschiebt die Ablesung, ein zweiter Tipp schließt sie.
- Behoben: Der Verlauf „ohne Akku“ passte nicht zur Kachel „Überschuss ohne Akku“. Hatte der Akku keinen Wert, rechnete der Verlauf mit seinem letzten Wert weiter, die Regelung dagegen mit 0 W. Beide rechnen jetzt gleich, und die Kachel sagt, wenn der Akku keinen Wert meldet.
- Hat ein Sensor keinen Wert, zeigt der Verlauf eine Lücke statt der alten Zahl.
- Behoben: Beim Wechsel auf Probebetrieb oder eine andere Stellgröße blieb die Wärmepumpe angehoben oder abgesenkt stehen. Energy Hub stellt sie jetzt vorher zurück, auch beim Entfernen der Integration.
- Behoben: Lag die Parallelverschiebung an ihrer Grenze, wurde sie alle fünf Minuten neu gesetzt.
- Der Problem-Sensor meldet Entitäten in den Einstellungen, die es nicht mehr gibt, etwa nach dem Umbenennen.

## 1.0.0 – 2026-12-18

- Der Bereich PV ist umgezogen in die eigene Integration „Solar“ (hubelbubel/ha-solar). Solar übernimmt bei der Einrichtung die Sensoren von hier und die Anordnung der Kacheln. Bitte Solar über HACS hinzufügen, bevor du hier die Einstellungen änderst.
- Energy Hub konzentriert sich auf Strombilanz und PV-Überschuss für die Wärmepumpe: Bereiche Übersicht, Strom und Wärme. Im Bereich Strom führt „Solar öffnen“ zu den Paneelen.
- Neues Design „Anthrazit & Gold“ wie in den anderen Panels: dunkel, Bereiche in einer schwebenden Leiste unten, der gezeigte Tag oben im Kopf.
- Ein Bereich lässt sich direkt öffnen, etwa mit /energy-hub?tab=heat.
- Der Schritt „Wechselrichter“ heißt jetzt „Zähler des Wechselrichters“ und enthält nur noch die Zähler für die Strombilanz.
- Die Dashboard-Karte „Energy Hub: Wärme“ bleibt unverändert.

## 0.9.0 – 2026-12-17

- Neu: Karte fürs Dashboard „Energy Hub: Wärme“ (`custom:energy-hub-heat-card`). Sie zeigt das Anlagenschema aus dem Bereich Wärme mit allen Werten, Kamin und Speicher, so wie im Panel. Zu finden unter „Karte hinzufügen“; nach dem Update die Seite einmal neu laden.
- Ein Klick auf einen Wert im Anlagenschema öffnet Verlauf und Informationen der Entität, in der Karte und im Panel.
- PV: Die Kacheln „Paneele“ zeigen auf Wunsch statt der Leistung die Spannung (V) oder den Strom (A) jedes Optimierers, umzuschalten mit W, V und A neben der Überschrift. Das gilt auch für die Zeitleiste: Beim Wischen zeigen die Kacheln dann Spannung oder Strom zu dieser Uhrzeit.

## 0.9.0b1 – 2026-12-09

- Neu: Karte fürs Dashboard „Energy Hub: Wärme“ (`custom:energy-hub-heat-card`). Sie zeigt das Anlagenschema aus dem Bereich Wärme mit allen Werten, Kamin und Speicher, so wie im Panel. Zu finden unter „Karte hinzufügen“; nach dem Update die Seite einmal neu laden.
- Ein Klick auf einen Wert im Anlagenschema öffnet Verlauf und Informationen der Entität, in der Karte und im Panel.

## 0.8.2 – 2026-12-09

- Behoben: Schein-Überschuss durch die elektrische Leistung der Wärmepumpe. Ist „Verdichter läuft“ hinterlegt, zählt die Leistung nur noch, solange der Verdichter läuft. Dimplex rechnet seine Leistung nur aus und zeigte im Stillstand 820 W, während eine Stromklemme 50 W maß; Energy Hub hob deshalb schon bei gut 500 W Einspeisung an.
- Die Schwelle zum Anheben wird nur noch im Lauf gelernt. Wechselt die Entität für die elektrische Leistung, lernt Energy Hub neu. Nach dem Update wird einmal neu gelernt (30 min Laufzeit), bis dahin gilt die feste Schwelle.
- Empfehlung: Bei „Elektrische Leistung“ eine Stromklemme oder einen Stromzähler eintragen statt des Werts der Wärmepumpe.
- Heizleistung, Leistungszahl und Arbeitszahl zeigt Energy Hub nicht mehr; das macht die Integration der Wärmepumpe genauer.
- Export: Ein Stromzähler, der sich zurücksetzt (etwa eine Stromklemme jeden Monat), zählt ab 0 weiter statt eine Lücke zu lassen. Die Spalte „umweltenergie_zaehler_kwh“ heißt jetzt „stromverbrauch_wp_zaehler_kwh“: Bei Dimplex ist das der Stromverbrauch laut Wärmepumpe.
- README: neuer Abschnitt „Strom der Wärmepumpe: gemessen oder gerechnet“.

## 0.8.1 – 2026-12-08

- Passt zur neuen Integration „Dimplex Wärmepumpe“: Smart Grid, Sperre und Status werden auch mit deren Schlüsseln erkannt (`boost`, `strong_boost`, `regenerative`, `hot_water`). Die gespeicherten Einstellungen mit den deutschen Namen des YAML-Packages müssen dafür nicht geändert werden.

## 0.8.0 – 2026-11-21

- Benachrichtigung: Energy Hub meldet Auffälligkeiten an der Wärmepumpe und Fehler der Regelung an einen Benachrichtigungsdienst, etwa die Companion-App aufs Handy. Neuer Schritt „Benachrichtigung“ mit Dienst und Umfang. „Nur Auffälligkeiten und Fehler“ ist der Standard; „Alles“ schickt dazu jeden Eintrag des Logbuchs, gut zum Prüfen im Probebetrieb. Nach dem Speichern kommt eine Testnachricht.
- Gemeldet werden: Takten des Verdichters, laufender Heizstab oder 2. Wärmeerzeuger (mit dem, was Energy Hub gerade vorgibt), Anheben ohne Wirkung, eine Vorgabe, die von außen immer wieder überschrieben wird, eine Störung der Wärmepumpe, Warmwasser, das lange kalt bleibt, ein vergessener Handbetrieb oder eine Automatik, die seit 12 Stunden aus ist, und alles, was der Problem-Sensor meldet. Eine eigene Automation für den Problem-Sensor braucht es nicht mehr.
- Jede Auffälligkeit kommt einmal und einmal mit „wieder in Ordnung“, dieselbe höchstens alle 6 Stunden, Takten höchstens einmal am Tag. In der Companion-App ersetzt „wieder in Ordnung“ die Warnung.
- Die Auffälligkeiten stehen auch ohne Benachrichtigungsdienst im Logbuch, mit eigenem Zeichen.
- Neu im Schritt Wärmepumpe: „Störung“ (Dimplex: `sensor.wp_storung`). Wer schon eingerichtet ist, trägt den Sensor dort nach.
- Schlägt das erneute Setzen einer verlorenen Vorgabe fehl, meldet das jetzt auch der Problem-Sensor.

## 0.7.0 – 2026-11-20

- Stark anheben: eine zweite Stufe. Bleiben beim Anheben 10 min lang noch mehr als 2.000 W übrig, stellt Energy Hub auf „Verstärkt Stufe 3 (dunkelgrün)“ bzw. hebt die Heizkurve um 4 K statt 2 K an. Trägt die PV das nicht mehr, geht es zurück auf einfaches Anheben. Kennt die Smart-Grid-Auswahl keine zweite Stufe, bleibt es bei Grün. Neu im Schritt Regeln: „Stark anheben (zweite Stufe)“ (an) und die Schwelle; im Schritt Eingriff die Option bzw. der Betrag. Auch von Hand und im Dienst `set_override` als `strong`.
- Angehoben wird jetzt nach dem, was für die Wärmepumpe übrig ist: Überschuss plus das, was sie gerade selbst zieht. Läuft sie im Normalbetrieb schon mit Solarstrom, hebt Energy Hub sie trotzdem an. Strom aus dem Akku zählt dabei nicht als übrig. Dafür braucht es die elektrische Leistung der Wärmepumpe.
- Die Schwelle zum Anheben passt sich an: Energy Hub lernt, wie viel die Wärmepumpe im Lauf zieht, und hebt an, sobald so viel übrig ist. Der Wert folgt langsam der Jahreszeit. Abschaltbar mit „Schwelle an die Wärmepumpe anpassen“; dann gilt wieder die feste Schwelle.
- Wird der Akku laut Prognose heute ohnehin voll, zählt seine Ladeleistung beim Anheben mit. Die Wärmepumpe muss dann nicht warten, bis der Akku voll ist. Die Kapazität des Akkus lernt Energy Hub aus Ladung und Ladestand; dafür braucht es den Ladestand der Batterie.
- Bereich Wärme: neuer Kennwert „Für die Wärmepumpe übrig“, im Verlauf gepunktet, dazu die Schwelle für die zweite Stufe. Für den gezeigten Tag steht da, woher der Strom der Wärmepumpe kam (vom Dach, aus dem Akku, aus dem Netz) und wie viel beim Anheben vom Dach kam.
- Auswertung der letzten 7 Tage: „Beim Anheben … % Solarstrom“ statt nur der Dauer. Die Aussage zur Wärmepumpe rechnet jetzt vorsichtig: Netzbezug und Akku zählen zuerst bei der Wärmepumpe.
- Neuer Problem-Sensor: an, wenn die Wärmepumpe eine Vorgabe nicht annimmt, der Überschuss oder die Prognose keinen Wert liefert, die Stellgröße fehlt oder die Wärmepumpe nichts meldet. Die Gründe stehen im Attribut `problems`. Damit lässt sich eine Benachrichtigung als normale Automation bauen.
- Effizienz-Export: neue Spalte `stark_angehoben_min`; `angehoben_min` zählt beide Stufen.
- Warmwasser nachmittags nachladen: Einmal am Tag, wenn die Sonne nachlässt und die PV gerade noch eine Ladung trägt, setzt Energy Hub die Warmwasser-Hysterese vorübergehend auf 2 K. Die Wärmepumpe lädt dann mit Sonnenstrom nach statt in der Nacht. Voraussetzungen: Akku voll, Warmwasser mindestens 4 K unter dem Soll. Danach kommt die alte Hysterese zurück, auch nach einem Neustart. Neu im Schritt Eingriff die Hysterese-Entität (Dimplex: `number.wp_warmwasser_hysterese_setzen`), im Schritt Regeln Schalter und Wert. Im Panel: Kennwert „Warmwasser nachladen“, Einträge im Logbuch und in „So wird geregelt“.

## 0.6.0 – 2026-11-20

- Die Regelung rechnet mit dem Mittel des PV-Überschusses über die letzten 5 Minuten (einstellbar, 0 = aus). Kurze Wolken setzen die Wartezeit bis zum Anheben nicht mehr zurück.
- Fällt der Überschuss-Sensor kurz aus, gilt sein letzter Wert noch 3 Minuten. Erst danach geht die Heizung zur Sicherheit in den Normalbetrieb.
- Das Anheben endet nach dem Überschuss ohne Akku, also dem Überschuss plus der Ladeleistung des Akkus. So läuft es weiter, solange die PV die Wärmepumpe trägt, und endet, wenn der Akku sie stützen müsste. Neu im Schritt Regeln: „Beim Beenden den Akku herausrechnen“ (an). Wirkt nur mit hinterlegter Leistung der Batterie.
- Neue Ausschaltschwelle −300 W statt 300 W. Wer die Regeln schon einmal gespeichert hat, behält seinen Wert und sollte ihn prüfen.
- Absenken über Nacht: Geht das Absenkfenster über Mitternacht (etwa 21:00 bis 10:00 Uhr), zählt vor Mitternacht die Prognose für morgen.
- Bereich Wärme: Kennwert „Überschuss ohne Akku“, im Verlauf als gestrichelte Linie, im Logbuch bei jedem Eintrag.
- Bereich Wärme: Der PV-Überschuss wird nie unter 0 W angezeigt, auch nicht im Verlauf und im Logbuch. Netzbezug zählt dort als 0 W. Im Export stehen weiter die echten Werte.
- Bereich PV: Die Erklärung unter „Wechselrichter und Optimierer“ steht jetzt hinter einem i-Knopf neben der Überschrift und nimmt so keinen Platz mehr weg.

## 0.5.6 – 2026-11-20

- Tagesleiste unten in allen Bereichen: Sie zeigt, welcher Tag zu sehen ist. Mit den Pfeilen geht es einen Tag zurück oder vor, „Heute“ springt zurück auf heute. Gibt es keine älteren Daten mehr, ist der Pfeil zurück ausgegraut.
- An einem früheren Tag zeigen Übersicht, Strom, PV und Wärme dessen Tageswerte, Verläufe und Ranglisten, etwa „Verbrauch gestern“ oder „Paneele am 17. November“. Was gerade passiert, bleibt live: Leistung jetzt, Kacheln „Paneele jetzt“, Lage der Heizung.
- Tage, die länger zurückliegen, als Home Assistant die genauen Werte aufhebt (von sich aus zehn Tage), kommen aus den Stundenwerten der Statistik und sind entsprechend gröber.

## 0.5.5 – 2026-11-20

- Zeitleiste im Bereich PV: Unter „Paneele jetzt“ steht die Leistung der Anlage über den Tag. Wer mit dem Finger darüber wischt oder mit der Maus darüberfährt, sieht auf den Kacheln die Leistung jedes Paneels zu dieser Uhrzeit, etwa um zu erkennen, wann ein Modul im Schatten liegt. Beim Loslassen zeigen die Kacheln wieder die aktuellen Werte.
- Vor dem ersten Licht des Tages zeigt die Zeitleiste den Tag davor. Mit der Tastatur geht es über die Pfeiltasten.

## 0.5.4 – 2026-11-20

- Optimierer anordnen: Im Bereich PV lassen sich die Kacheln unter „Paneele jetzt“ mit „Anordnen“ in ein Raster ziehen, so wie die Module auf dem Dach liegen. Sie rasten in den Feldern ein, auf einem belegten Feld tauschen zwei Kacheln die Plätze. Mit der Tastatur geht es über die Pfeiltasten.
- Die Anordnung wird in Home Assistant gespeichert und gilt für alle Benutzer und Geräte. Anordnen dürfen Administratoren. „Zurücksetzen“ stellt die Sortierung nach String wieder her.
- Neue Optimierer erscheinen unter der Anordnung. Bei mehreren Strings zeigt ein farbiger Streifen, zu welchem String eine Kachel gehört.

## 0.5.3 – 2026-11-19

- Tageswerte im Bereich Strom und in der Übersicht kommen aus Zählern in kWh, sobald welche da sind: Netzbezug, Einspeisung, Erzeugung, Batterie, „woher und wohin“ und Stunde für Stunde. Das ist genauer als die aufsummierte Leistung, weil sich schnelle Wechsel zwischen Bezug und Einspeisung nicht gegenseitig aufheben.
- Neu im Schritt Strom: Zähler für Netzbezug, Einspeisung, PV-Erzeugung, Batterie geladen und Batterie entladen. Ohne sie nimmt Energy Hub die Zähler aus dem Schritt „Wechselrichter“.
- Unter den Werten steht „laut Zähler“, wenn ein Zähler die Quelle ist.
- Hinweis im Bereich Strom, wenn ein Leistungs-Sensor einen Wert, aber keinen Verlauf hat, etwa weil er vom Recorder ausgeschlossen ist.

## 0.5.2 – 2026-11-19

- Zeichen für Energy Hub, ein „E“ aus den Bilanzbalken des Panels. Es erscheint nach der Installation auf der Integrationsseite und im Marketplace, ab Home Assistant 2026.3.
- Releases tragen die Versionsnummer; der Marketplace zeigt sie statt der Commit-Kennung.

## 0.5.1 – 2026-11-19

- Die Einrichtung schlägt nur Entitäten vor, die es in deinem Home Assistant gibt.
- Bereich Wärme ohne Wärmepumpe: ein Hinweis statt eines leeren Anlagenschemas. Mit Sensor für den PV-Überschuss läuft die Regelung im Probebetrieb mit und schreibt ins Logbuch, was sie getan hätte.
- Ist die Wärmepumpe hinterlegt, meldet aber keine Werte (etwa ohne Modbus-Karte), zeigt der Bereich Wärme das an.
- Die Übersicht erwähnt die Heizung nur, wenn es eine Wärmepumpe gibt. Im Probebetrieb heißt es „hätte angehoben“ statt „PV-Überschuss floss in die Heizung“.
- Für den Bereich PV reicht schon die Leistung der PV-Anlage aus dem Schritt Strom.

## 0.5.0 – 2026-11-19

- Neuer Bereich PV: Wechselrichter und Tigo-Optimierer (Integration tigo_rs485) zusammen.
  - Paneele jetzt als Kacheln, Verlauf je Paneel einzeln oder mehrere übereinander
  - Abgleich von Optimierern und Wechselrichter, Ertrag je Paneel im Vergleich zum Median
  - Auswertung der letzten 7 Tage: schwache Paneele, Schatten zu bestimmten Uhrzeiten, Aussetzer, Fehler am Wechselrichter
  - PV-Export als CSV
- Neuer Einrichtungsschritt „Wechselrichter“.
