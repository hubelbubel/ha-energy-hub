#!/usr/bin/env python3
"""Erzeugt translations/de.json und en.json.

Einrichtung (config) und Einstellungen (options) zeigen dieselben Formulare.
Damit die Texte nicht doppelt gepflegt werden, stehen sie hier einmal.
Aufruf:  python3 dev/build_translations.py
"""
from __future__ import annotations

import json
from pathlib import Path

OUT = Path(__file__).parents[1] / "custom_components" / "energy_hub" / "translations"

DE = {
    "steps": {
        "heatpump": {
            "title": "Wärmepumpe",
            "description": "Welche Entitäten zeigen die Werte der Wärmepumpe? Die Vorschläge passen zu packages/dimplex_wpm.yaml. Leere Felder werden im Panel weggelassen.",
            "data": {
                "ent_flow": "Vorlauftemperatur",
                "ent_return": "Rücklauftemperatur",
                "ent_return_target": "Rücklauf-Solltemperatur",
                "ent_dhw": "Warmwassertemperatur",
                "ent_dhw_target": "Warmwasser-Solltemperatur",
                "ent_outdoor": "Außentemperatur",
                "ent_status": "Betriebsstatus (Text)",
                "ent_compressor": "Verdichter läuft",
                "ent_fault": "Störung",
                "ent_power_el": "Elektrische Leistung",
                "ent_power_heat": "Heizleistung",
            },
            "data_description": {
                "ent_outdoor": "Wird auch für die Bedingung „nicht absenken, wenn es zu kalt ist“ benutzt.",
                "ent_dhw": "Wird auch für die Bedingung „nicht absenken, wenn das Warmwasser zu kalt ist“ benutzt.",
                "ent_power_el": "Damit rechnet die Regelung die Wärmepumpe aus dem Überschuss heraus und lernt, wie viel sie im Lauf zieht. Am besten ein Stromzähler oder eine Stromklemme: Manche Wärmepumpen rechnen ihre Leistung nur aus (Dimplex, Register 377). Mit Verdichter-Sensor zählt die Leistung nur, solange er läuft.",
                "ent_compressor": "Ob die Wärmepumpe läuft: für die elektrische Leistung, das Lernen und die Meldungen „Takten“ und „Anheben ohne Wirkung“. Ohne diesen Sensor zählt eine elektrische Leistung ab 300 W als Lauf.",
                "ent_fault": "Fehlercode (0 = keine Störung), Text wie „Kein Fehler“ oder ein binary_sensor. Steht eine Störung 1 min an, kommt eine Benachrichtigung.",
            },
        },
        "power": {
            "title": "Strom",
            "description": "Für den Bereich Strom und die Übersicht. Netzanschluss, Batterie und Wallbox braucht auch die Prioritätenliste im Bereich Vorrang. Gebraucht werden Leistungs-Sensoren in W oder kW. Die Energie je Tag wird daraus berechnet, oder aus Zählern in kWh, wenn du sie hinterlegst.",
            "data": {
                "ent_grid_power": "Leistung am Netzanschluss",
                "grid_sign": "Vorzeichen am Netzanschluss",
                "ent_pv_power": "Leistung der PV-Anlage",
                "ent_battery_power": "Leistung der Batterie",
                "battery_sign": "Vorzeichen der Batterie",
                "ent_battery_soc": "Ladestand der Batterie",
                "ent_house_power": "Verbrauch des Hauses",
                "ent_wallbox_power": "Leistung der Wallbox",
                "goe_topic": "Seriennummer des go-e-Chargers",
                "ent_grid_import_energy": "Zähler Netzbezug",
                "ent_grid_export_energy": "Zähler Einspeisung",
                "ent_pv_energy": "Zähler PV-Erzeugung",
                "ent_battery_charge_energy": "Zähler Batterie geladen",
                "ent_battery_discharge_energy": "Zähler Batterie entladen",
                "consumers": "Weitere Verbraucher",
            },
            "data_description": {
                "ent_grid_power": "Ein Sensor mit Vorzeichen: Bezug und Einspeisung.",
                "ent_grid_import_energy": "Zählerstände in kWh, wie im Energie-Dashboard (Zustandsklasse total_increasing oder total). Hinterlegt, kommen Tages- und Stundenwerte aus ihnen statt aus der Leistung. Das ist genauer, weil kurze Wechsel zwischen Bezug und Einspeisung nicht gegeneinander aufgerechnet werden. Ohne Zähler hier nimmt das Panel die aus dem Schritt „Zähler des Wechselrichters“.",
                "ent_battery_soc": "Aus Ladestand und Leistung der Batterie lernt Energy Hub ihre Kapazität. Damit erkennt die Regelung, ob die Batterie heute ohnehin voll wird.",
                "goe_topic": "Nur für einen go-e-Charger, den Energy Hub nach Überschuss führen soll: sechs Ziffern oder das MQTT-Thema, etwa go-eCharger/123456. Leer = aus dem Namen der Wallbox-Entität (sensor.go_echarger_123456_…). Gesendet wird erst, wenn im Panel unter Vorrang die Wallbox eingeschaltet ist.",
                "ent_house_power": "Leer lassen, dann wird der Verbrauch aus PV, Netz und Batterie berechnet.",
                "consumers": "Leistungs-Sensoren einzelner Geräte, zum Beispiel Badheizung, Waschmaschine, Trockner, Spülmaschine. Die Wärmepumpe kommt aus dem Schritt „Wärmepumpe“.",
            },
        },
        "pv": {
            "title": "Photovoltaik",
            "description": "Nach diesen Werten richtet sich die Regelung. Am einfachsten rechnet Energy Hub den Überschuss selbst aus dem Netzanschluss (Schritt Strom); eigene Template-Sensoren braucht es dann nicht. Ohne Überschuss bleibt die Heizung im Normalbetrieb.",
            "data": {
                "surplus_source": "Woher der PV-Überschuss kommt",
                "surplus_ignore": "Weitere Geräte herausrechnen",
                "ent_pv_surplus": "Eigener Sensor für den PV-Überschuss",
                "surplus_sign": "Vorzeichen des eigenen Sensors",
                "ent_forecast_today": "PV-Prognose für den Rest des heutigen Tages",
                "ent_forecast_tomorrow": "PV-Prognose für morgen",
            },
            "data_description": {
                "surplus_ignore": "Nur beim Rechnen aus dem Netzanschluss. Leistungs-Sensoren von Geräten, die der Wärmepumpe den Überschuss nicht wegnehmen sollen, etwa eine Badheizung, die selbst nach Überschuss schaltet. Wärmepumpe, Akku und alles aus der Prioritätenliste (Bereich Vorrang) gehören nicht hierher, das rechnet Energy Hub schon selbst.",
                "ent_pv_surplus": "Nur bei „Eigener Sensor“. Leistung in W oder kW, die gerade übrig ist, zum Beispiel die Einspeisung am Netzanschluss. Am besten der ungeglättete Wert; Energy Hub mittelt selbst (Schritt Regeln).",
                "ent_forecast_today": "Energie in kWh oder Wh, zum Beispiel aus Solcast oder Forecast.Solar. Wird für das Absenken gebraucht.",
                "ent_forecast_tomorrow": "Zählt beim Absenken vor Mitternacht, wenn das Absenkfenster über Mitternacht geht (etwa 21:00–10:00).",
            },
        },
        "inverter": {
            "title": "Zähler des Wechselrichters",
            "description": "Für die Strombilanz, wenn im Schritt Strom keine Zähler hinterlegt sind. Alles ist freiwillig. Paneele, MPPT und Status des Wechselrichters zeigt seit 1.0 die Integration Solar.",
            "data": {
                "ent_pv_energy_today": "Erzeugung heute",
                "ent_pv_energy_total": "Erzeugung gesamt",
                "ent_load_energy_today": "Hausverbrauch heute",
                "ent_load_energy_total": "Hausverbrauch gesamt",
                "ent_import_energy_today": "Netzbezug heute",
                "ent_import_energy_total": "Netzbezug gesamt",
                "ent_export_energy_today": "Einspeisung heute",
                "ent_export_energy_total": "Einspeisung gesamt",
            },
            "data_description": {
                "ent_pv_energy_today": "Zähler des Wechselrichters in kWh. Die Strombilanz nimmt sie, wenn im Schritt Strom keine Zähler hinterlegt sind.",
            },
        },
        "storage": {
            "title": "Kamin und Speicher",
            "description": "Für Anlagen mit wasserführendem Kamin und einem Speicher, aus dem sich die Heizung bedient. Alles ist freiwillig; ohne Speicher bleibt dieser Schritt leer.",
            "data": {
                "ent_storage": "Temperatur im Speicher",
                "storage_ready_delta_k": "Speicher gilt als bereit ab Rücklauf-Solltemperatur plus",
                "storage_ready_c": "Ersatz-Schwelle, wenn keine Rücklauf-Solltemperatur vorliegt",
                "storage_blocks_boost": "Nicht anheben, solange der Speicher bereit ist",
                "ent_lock": "Sperre der Wärmepumpe (Text oder Code)",
                "lock_regen_value": "Wert der Sperre, wenn der Speicher Wärme liefert",
                "ent_fireplace": "Temperatur am Kamin",
                "fireplace_on_c": "Kamin gilt als an ab",
                "ent_fireplace_status": "Status des Kamins (Text)",
            },
            "data_description": {
                "ent_storage": "Bei Dimplex der Fühler R13 im regenerativen Speicher.",
                "storage_ready_delta_k": "So rechnet auch der Dimplex-Regler. Hier denselben Wert eintragen, der am Wärmepumpenmanager als Übertemperatur für den regenerativen Speicher eingestellt ist (2 bis 20 K).",
                "storage_ready_c": "Gilt nur, solange unter „Wärmepumpe“ keine Rücklauf-Solltemperatur hinterlegt oder sie nicht verfügbar ist.",
                "storage_blocks_boost": "Im Smart-Grid-Zustand Grün entlädt eine Dimplex den Speicher nicht. Ohne diese Regel liefe die Wärmepumpe, obwohl Wärme vom Kamin da ist.",
                "ent_lock": "Daran wird erkannt, wann und wie oft Wärme aus dem Speicher geholt wurde.",
                "lock_regen_value": "Bei Dimplex „Regenerativ“ (Text) oder 14 (Code). Mehrere Werte mit Komma trennen.",
                "ent_fireplace": "Zum Beispiel die Abgastemperatur („Exhaust temperature“) einer Spartherm S-Thermatik NEO.",
                "fireplace_on_c": "Liegt die Temperatur am Kamin darüber, gilt er als brennend.",
            },
        },
        "rules": {
            "title": "Regeln",
            "description": "Angehoben wird, wenn genug eigener Strom für die Wärmepumpe übrig ist, stark angehoben, wenn beim Anheben noch mehr übrig bleibt. Abgesenkt wird im Absenkfenster, wenn die Prognose später genug Sonne verspricht.",
            "data": {
                "boost_on_w": "Anheben ab",
                "boost_on_learned": "Schwelle an die Wärmepumpe anpassen",
                "boost_on_min": "… wenn es so lange anliegt",
                "boost_off_w": "Anheben beenden unter",
                "boost_off_min": "… wenn er so lange darunter liegt",
                "off_without_battery": "Den Akku herausrechnen",
                "strong_enabled": "Stark anheben (zweite Stufe)",
                "strong_on_w": "Stark anheben, wenn beim Anheben noch übrig sind",
                "dhw_reload": "Warmwasser nachmittags nachladen",
                "dhw_reload_hyst_k": "Warmwasser-Hysterese beim Nachladen",
                "smoothing_min": "Überschuss mitteln über",
                "min_hold_min": "Mindesthaltezeit je Zustand",
                "setback_enabled": "Absenken, wenn Sonne vorhergesagt ist",
                "setback_start": "Absenkfenster von",
                "setback_end": "Absenkfenster bis",
                "setback_min_forecast_kwh": "Absenken ab Prognose",
                "setback_min_outdoor_c": "Nicht absenken unter Außentemperatur",
                "setback_min_dhw_c": "Nicht absenken unter Warmwassertemperatur",
            },
            "data_description": {
                "boost_on_w": "Verglichen wird, was für die Wärmepumpe übrig ist: der Überschuss plus das, was sie gerade selbst zieht (Schritt Wärmepumpe, elektrische Leistung). Ohne diese Leistung zählt der Überschuss allein.",
                "boost_on_learned": "Statt der festen Schwelle gilt, was die Wärmepumpe im Lauf zieht, sobald Energy Hub das aus 30 min Laufzeit gelernt hat. Der Wert folgt langsam der Jahreszeit.",
                "boost_off_w": "Negativ heißt: Das Anheben läuft weiter, solange höchstens so viel aus Akku oder Netz kommt.",
                "off_without_battery": "Das Anheben endet nach dem Überschuss plus Ladeleistung des Akkus. So läuft es weiter, solange die PV die Wärmepumpe trägt, und endet, wenn der Akku sie stützen müsste. Strom aus dem Akku zählt nicht als übrig für die Wärmepumpe. Wird der Akku laut Prognose heute ohnehin voll, zählt seine Ladeleistung beim Anheben mit (dafür braucht es den Ladestand der Batterie). Wirkt nur mit hinterlegter Leistung der Batterie (Schritt Strom). Ausschalten, wenn der Überschuss-Sensor den Akku schon herausrechnet.",
                "dhw_reload": "Einmal am Tag, nach Mittag: Wenn für die Wärmepumpe 10 min lang nur noch zwischen ihrer Leistung und dem 1,5-Fachen übrig ist, der Akku voll ist und das Warmwasser mindestens 4 K unter dem Soll liegt, setzt Energy Hub die Warmwasser-Hysterese vorübergehend herab. So lädt die Wärmepumpe mit dem letzten Sonnenstrom nach statt in der Nacht. Braucht die Hysterese-Entität (Schritt Eingriff) sowie Warmwasser-Temperatur und -Soll (Schritt Wärmepumpe).",
                "dhw_reload_hyst_k": "Nach dem Nachladen kommt der Wert von vorher zurück, auch nach einem Neustart.",
                "strong_enabled": "Ab Werk aus. Bei Dimplex ist die zweite Stufe „Dunkelgrün“ und fordert laut Dimplex-Wiki zusätzlich die elektrischen Heizungen an (Flanschheizung, Tauchheizkörper). Die machen aus 1 kWh Strom nur 1 kWh Wärme, die Wärmepumpe deutlich mehr. An der Anlage geprüft ist das nicht.",
                "strong_on_w": "Gemessen am Überschuss, während angehoben ist. Liegt er so lange darüber wie beim Anheben, geht es auf die zweite Stufe; trägt die PV sie nicht mehr, zurück auf die erste. Was die zweite Stufe tut, stellst du an der Wärmepumpe ein.",
                "smoothing_min": "Kurze Wolken zählen dann weniger. 0 = keine Glättung, etwa wenn der Sensor schon gemittelt ist. Fällt der Sensor aus, gilt sein letzter Wert noch 3 min.",
                "min_hold_min": "Schützt den Verdichter vor häufigem Umschalten. Handbetrieb und fehlende Messwerte wirken sofort.",
                "setback_min_forecast_kwh": "Prognose für den Rest des Tages; geht das Absenkfenster über Mitternacht, vor Mitternacht die Prognose für morgen.",
                "setback_min_outdoor_c": "Feld leeren, um die Bedingung abzuschalten.",
                "setback_min_dhw_c": "Feld leeren, um die Bedingung abzuschalten.",
            },
        },
        "actuator": {
            "title": "Eingriff an der Wärmepumpe",
            "description": "Womit wird angehoben und abgesenkt? Im Probebetrieb wird nur protokolliert, was die Regelung tun würde.",
            "data": {
                "actuator": "Stellgröße",
                "ent_smart_grid": "Smart-Grid-Auswahl",
                "opt_normal": "Option für Normalbetrieb",
                "opt_boost": "Option für Anheben",
                "opt_strong": "Option für stark anheben",
                "opt_setback": "Option für Absenken",
                "ent_shift": "Parallelverschiebung",
                "shift_boost_k": "Anheben um",
                "shift_strong_k": "Stark anheben um",
                "ent_dhw_hysteresis": "Warmwasser-Hysterese",
                "shift_setback_k": "Absenken um",
            },
            "data_description": {
                "ent_smart_grid": "Auswahl-Entität, die den Smart-Grid-Zustand der Wärmepumpe schreibt.",
                "opt_normal": "Muss genau so heißen wie in der Auswahl-Entität.",
                "opt_strong": "Gibt es diese Option in der Auswahl nicht, setzt Energy Hub die Option für Anheben.",
                "ent_dhw_hysteresis": "Zahl-Entität für die Hysterese des Warmwassers, fürs Nachladen am Nachmittag (Schritt Regeln). Geschrieben wird auch im Smart-Grid-Betrieb; im Probebetrieb nicht.",
                "ent_shift": "Zahl-Entität für die Parallelverschiebung der Heizkurve. Der Wert vor dem Eingriff wird gemerkt und danach wiederhergestellt.",
            },
        },
        "export": {
            "title": "Effizienz und Export",
            "description": "Zähler und Zusatzheizungen für die Effizienz-Auswertung, dazu weitere Sensoren, die in den Verlauf-Export aufgenommen werden. Alles ist freiwillig; was fehlt, bleibt im Export leer.",
            "data": {
                "ent_energy_el": "Stromzähler der Wärmepumpe",
                "ent_energy_heat": "Wärmemenge Heizen",
                "ent_energy_dhw": "Wärmemenge Warmwasser",
                "ent_energy_env": "Stromverbrauch laut Wärmepumpe",
                "ent_heater": "Heizstab oder Flanschheizung läuft",
                "ent_second_heat": "Zweiter Wärmeerzeuger läuft",
                "export_extra": "Weitere Sensoren für den Verlauf-Export",
            },
            "data_description": {
                "ent_energy_el": "Zählerstand in kWh, zum Beispiel von einem eigenen Stromzähler oder einer Stromklemme. Setzt er sich zurück (etwa jeden Monat), zählt der Export ab 0 weiter. Ohne Zähler wird der Strom aus der elektrischen Leistung aufsummiert.",
                "ent_energy_env": "Eigener Zähler der Wärmepumpe, nur für den Export. Bei Dimplex Register 334–336, im Dimplex-Wiki „Umweltenergie“ genannt.",
                "ent_energy_heat": "Zählerstand in kWh aus dem Wärmemengenzähler.",
                "export_extra": "Zum Beispiel Statuscodes, Sollwerte, Laufzeiten oder Pumpen.",
            },
        },
        "notify": {
            "title": "Benachrichtigung",
            "description": "Energy Hub meldet Auffälligkeiten an der Wärmepumpe und Fehler der Regelung, auf Wunsch auch jeden Eingriff. Jede Auffälligkeit kommt einmal und einmal mit „wieder in Ordnung“, dieselbe höchstens alle 6 Stunden. Im Logbuch des Panels stehen sie auch ohne Dienst. Nach dem Speichern kommt eine Testnachricht.",
            "data": {
                "notify_service": "Benachrichtigungsdienst",
                "notify_level": "Umfang",
                "briefing_enabled": "Morgenbriefing schicken",
                "briefing_time": "Morgenbriefing um",
            },
            "data_description": {
                "notify_service": "Ein Dienst aus notify, etwa notify.mobile_app_dein_handy für die Companion-App. Leer = keine Benachrichtigung.",
                "notify_level": "„Alles“ eignet sich zum Prüfen der Regelung, besonders im Probebetrieb: Dann kommt jeder Eintrag des Logbuchs aufs Handy.",
                "briefing_enabled": "Einmal am Tag: Sonne der nächsten Tage, Ziel für heute, Rat zur Wäsche und Stromverbrauch. Braucht die PV-Prognose im Schritt Photovoltaik.",
            },
        },
    },
    "menu_title": "Energy Hub einstellen",
    "errors": {
        "thresholds": "Die Schwelle zum Beenden muss unter der Schwelle zum Anheben liegen.",
        "grid_required": "Dafür zuerst im Schritt Strom die Leistung am Netzanschluss hinterlegen.",
        "entity_required": "Für diese Stellgröße wird eine Entität gebraucht.",
    },
    "abort": {"single_instance_allowed": "Energy Hub ist bereits eingerichtet."},
    "selector": {
        "grid_sign": {
            "options": {
                "import_positive": "Positiv bedeutet Bezug aus dem Netz",
                "export_positive": "Positiv bedeutet Einspeisung",
            }
        },
        "battery_sign": {
            "options": {
                "discharge_positive": "Positiv bedeutet Entladen",
                "charge_positive": "Positiv bedeutet Laden",
            }
        },
        "surplus_source": {
            "options": {
                "grid": "Aus dem Netzanschluss rechnen (Schritt Strom)",
                "sensor": "Eigener Sensor",
            }
        },
        "surplus_sign": {
            "options": {
                "surplus_positive": "Positiv bedeutet Überschuss",
                "export_negative": "Negativ bedeutet Einspeisung (Netzleistungs-Sensor)",
            }
        },
        "actuator": {
            "options": {
                "dry_run": "Probebetrieb: nur protokollieren",
                "smart_grid": "Smart Grid (SG Ready) der Wärmepumpe",
                "parallel_shift": "Parallelverschiebung der Heizkurve",
            }
        },
        "mode": {
            "options": {"normal": "Normalbetrieb", "boost": "Anheben", "strong": "Stark anheben", "setback": "Absenken"}
        },
        "notify_level": {
            "options": {
                "issues": "Nur Auffälligkeiten und Fehler",
                "all": "Alles: dazu jeder Eingriff (Debug)",
            }
        },
    },
    "entity": {
        "binary_sensor": {"problem": {"name": "Problem"}},
        "sensor": {
            "wallbox_grid": {"name": "Netzwert für go-e"},
            "briefing": {"name": "Morgenbriefing"},
            "mode": {
                "name": "Regelzustand",
                "state": {"normal": "Normalbetrieb", "boost": "Angehoben", "strong": "Stark angehoben", "setback": "Abgesenkt"},
            }
        },
        "number": {"wallbox_offset": {"name": "Anpassung Ladeleistung"}},
        "switch": {
            "automation": {"name": "Automatik"},
            "wallbox": {"name": "Wallbox nach Überschuss"},
            "wallbox_before_battery": {"name": "Wallbox dem Akku vorziehen"},
        },
    },
    "issues": {
        "strong_heater": {
            "title": "„Stark anheben“ kann die Flanschheizung einschalten",
            "description": "Die zweite Stufe stellt die Wärmepumpe auf „Dunkelgrün“. Laut Dimplex-Wiki fordert das zusätzlich die elektrischen Heizungen an (Flanschheizung, Tauchheizkörper), die aus 1 kWh Strom nur 1 kWh Wärme machen. An der Anlage geprüft ist das nicht.\n\nEmpfohlen ist aus: Einstellungen → Geräte & Dienste → Energy Hub → Konfigurieren → Regeln, „Stark anheben (zweite Stufe)“ ausschalten. Der Hinweis verschwindet dann. Soll die zweite Stufe anbleiben, kannst du ihn ignorieren.",
        },
    },
    "services": {
        "set_override": {
            "name": "Handbetrieb starten",
            "description": "Hält die Heizung unabhängig von den Regeln in einem Zustand.",
            "fields": {
                "mode": {"name": "Zustand", "description": "Normalbetrieb, Anheben, stark anheben oder Absenken."},
                "minutes": {
                    "name": "Dauer",
                    "description": "Leer lassen, damit der Handbetrieb bis zum Beenden gilt.",
                },
            },
        },
        "clear_override": {
            "name": "Handbetrieb beenden",
            "description": "Übergibt die Heizung wieder an die Automatik.",
        },
    },
}

EN = {
    "steps": {
        "heatpump": {
            "title": "Heat pump",
            "description": "Which entities carry the heat pump values? The suggestions match packages/dimplex_wpm.yaml. Empty fields are left out of the panel.",
            "data": {
                "ent_flow": "Flow temperature",
                "ent_return": "Return temperature",
                "ent_return_target": "Return target temperature",
                "ent_dhw": "Hot water temperature",
                "ent_dhw_target": "Hot water target temperature",
                "ent_outdoor": "Outdoor temperature",
                "ent_status": "Operating status (text)",
                "ent_compressor": "Compressor running",
                "ent_fault": "Fault",
                "ent_power_el": "Electrical power",
                "ent_power_heat": "Heat output",
            },
            "data_description": {
                "ent_outdoor": "Also used for the condition \"do not lower when it is too cold\".",
                "ent_dhw": "Also used for the condition \"do not lower when the hot water is too cold\".",
                "ent_power_el": "Lets the control take the heat pump out of the surplus and learn how much it draws while running. Preferably an electricity meter or current clamp: some heat pumps only calculate their power (Dimplex, register 377). With a compressor sensor the power only counts while it runs.",
                "ent_compressor": "Whether the heat pump is running: for the electrical power, the learning and the notifications \u201cshort cycling\u201d and \u201craising without effect\u201d. Without this sensor, an electrical power of 300 W or more counts as running.",
                "ent_fault": "Fault code (0 = no fault), a text such as \u201cKein Fehler\u201d or a binary_sensor. A fault present for 1 min is notified.",
            },
        },
        "power": {
            "title": "Electricity",
            "description": "For the electricity section and the overview. Grid connection, battery and wallbox are also used by the priority list. Power sensors in W or kW are needed. Daily energy is calculated from them, or from kWh counters if you add them.",
            "data": {
                "ent_grid_power": "Power at the grid connection",
                "grid_sign": "Sign at the grid connection",
                "ent_pv_power": "Power of the PV system",
                "ent_battery_power": "Power of the battery",
                "battery_sign": "Sign of the battery",
                "ent_battery_soc": "Battery state of charge",
                "ent_house_power": "House consumption",
                "ent_wallbox_power": "Power of the wallbox",
                "goe_topic": "Serial number of the go-e charger",
                "ent_grid_import_energy": "Grid import counter",
                "ent_grid_export_energy": "Grid export counter",
                "ent_pv_energy": "PV generation counter",
                "ent_battery_charge_energy": "Battery charged counter",
                "ent_battery_discharge_energy": "Battery discharged counter",
                "consumers": "Further consumers",
            },
            "data_description": {
                "ent_grid_import_energy": "Meter readings in kWh as in the energy dashboard (state class total_increasing or total). When set, daily and hourly values come from them instead of power. This is more accurate because short switches between import and export do not cancel out. Without counters here the panel uses those from the inverter step.",
                "ent_grid_power": "One signed sensor: import and export.",
                "ent_battery_soc": "From state of charge and battery power Energy Hub learns the battery capacity. The control uses it to see whether the battery will be full today anyway.",
                "goe_topic": "Only for a go-e charger that Energy Hub should guide by surplus: six digits or the MQTT topic, for example go-eCharger/123456. Empty = taken from the name of the wallbox entity (sensor.go_echarger_123456_…). Nothing is sent until the wallbox is switched on in the panel under Vorrang.",
                "ent_house_power": "Leave empty to calculate consumption from PV, grid and battery.",
                "consumers": "Power sensors of single appliances, for example bathroom heater, washing machine, dryer, dishwasher. The heat pump comes from the step \"Heat pump\".",
            },
        },
        "pv": {
            "title": "Photovoltaics",
            "description": "The control follows these values. The easiest way is to let Energy Hub calculate the surplus from the grid connection (step Electricity); no template sensors are needed then. Without a surplus the heating stays in normal operation.",
            "data": {
                "surplus_source": "Where the PV surplus comes from",
                "surplus_ignore": "Leave out further appliances",
                "ent_pv_surplus": "Own sensor for the PV surplus",
                "surplus_sign": "Sign of the own sensor",
                "ent_forecast_today": "PV forecast for the rest of today",
                "ent_forecast_tomorrow": "PV forecast for tomorrow",
            },
            "data_description": {
                "surplus_ignore": "Only when calculating from the grid connection. Power sensors of appliances that should not take the surplus away from the heat pump, for example a bathroom heater that follows the surplus itself. Heat pump, battery and everything in the priority list do not belong here, Energy Hub already accounts for them.",
                "ent_pv_surplus": "Only with \"Own sensor\". Power in W or kW that is currently left over, for example the grid export. Preferably the raw value; Energy Hub averages by itself (step Rules).",
                "ent_forecast_today": "Energy in kWh or Wh, for example from Solcast or Forecast.Solar. Needed for lowering.",
                "ent_forecast_tomorrow": "Counts for lowering before midnight when the lowering window spans midnight (for example 21:00–10:00).",
            },
        },
        "inverter": {
            "title": "Inverter counters",
            "description": "For the power balance when no counters are set in the power step. Everything is optional. Panels, MPPT and inverter status are shown by the Solar integration since 1.0.",
            "data": {
                "ent_pv_energy_today": "Generation today",
                "ent_pv_energy_total": "Generation total",
                "ent_load_energy_today": "House consumption today",
                "ent_load_energy_total": "House consumption total",
                "ent_import_energy_today": "Grid import today",
                "ent_import_energy_total": "Grid import total",
                "ent_export_energy_today": "Grid export today",
                "ent_export_energy_total": "Grid export total",
            },
            "data_description": {
                "ent_pv_energy_today": "Counters of the inverter in kWh. The power balance uses them when no counters are set in the power step.",
            },
        },
        "storage": {
            "title": "Fireplace and storage tank",
            "description": "For systems with a water-jacket fireplace and a storage tank the heating draws from. Everything is optional; without a tank leave this step empty.",
            "data": {
                "ent_storage": "Temperature in the storage tank",
                "storage_ready_delta_k": "Tank counts as ready from return target temperature plus",
                "storage_ready_c": "Fallback threshold when no return target temperature is available",
                "storage_blocks_boost": "Do not raise while the tank is ready",
                "ent_lock": "Heat pump lock (text or code)",
                "lock_regen_value": "Lock value while the tank supplies heat",
                "ent_fireplace": "Temperature at the fireplace",
                "fireplace_on_c": "Fireplace counts as on from",
                "ent_fireplace_status": "Fireplace status (text)",
            },
            "data_description": {
                "ent_storage": "With Dimplex the sensor R13 in the renewable storage tank.",
                "storage_ready_delta_k": "This is how the Dimplex controller decides as well. Enter the value set on the heat pump manager as excess temperature for the renewable storage tank (2 to 20 K).",
                "storage_ready_c": "Only applies while no return target temperature is configured under \"Heat pump\" or it is unavailable.",
                "storage_blocks_boost": "In smart grid state green a Dimplex does not discharge the tank. Without this rule the heat pump would run although heat from the fireplace is available.",
                "ent_lock": "Used to detect when and how often heat was drawn from the tank.",
                "lock_regen_value": "With Dimplex \"Regenerativ\" (text) or 14 (code). Separate several values with commas.",
                "ent_fireplace": "For example the exhaust temperature of a Spartherm S-Thermatik NEO.",
                "fireplace_on_c": "Above this temperature the fireplace counts as burning.",
            },
        },
        "rules": {
            "title": "Rules",
            "description": "The heating is raised when enough own power is left over for the heat pump, and raised strongly when even more is left while raising. It is lowered within the lowering window when the forecast promises enough sun later.",
            "data": {
                "boost_on_w": "Raise from",
                "boost_on_learned": "Adapt the threshold to the heat pump",
                "boost_on_min": "… once it has lasted",
                "boost_off_w": "Stop raising below",
                "boost_off_min": "… once it has stayed below for",
                "off_without_battery": "Leave the battery out",
                "strong_enabled": "Raise strongly (second stage)",
                "strong_on_w": "Raise strongly when still left over while raising",
                "dhw_reload": "Top up hot water in the afternoon",
                "dhw_reload_hyst_k": "Hot water hysteresis while topping up",
                "smoothing_min": "Average the surplus over",
                "min_hold_min": "Minimum hold time per state",
                "setback_enabled": "Lower when sun is forecast",
                "setback_start": "Lowering window from",
                "setback_end": "Lowering window until",
                "setback_min_forecast_kwh": "Lower from forecast",
                "setback_min_outdoor_c": "Do not lower below outdoor temperature",
                "setback_min_dhw_c": "Do not lower below hot water temperature",
            },
            "data_description": {
                "boost_on_w": "Compared with what is left over for the heat pump: the surplus plus what it draws itself right now (step Heat pump, electrical power). Without that power the surplus alone counts.",
                "boost_on_learned": "Instead of the fixed threshold, what the heat pump draws while running applies once Energy Hub has learned it from 30 min of runtime. The value slowly follows the season.",
                "boost_off_w": "Negative means: raising continues as long as at most this much comes from battery or grid.",
                "off_without_battery": "Raising stops by the surplus plus the battery charging power. It keeps going while PV carries the heat pump and stops when the battery would have to help. Power from the battery does not count as left over for the heat pump. If the forecast fills the battery today anyway, its charging power counts when raising (needs the battery state of charge). Only with a battery power sensor (step Power). Switch off if the surplus sensor already leaves the battery out.",
                "dhw_reload": "Once a day, after noon: when for 10 min only between the heat pump's power and 1.5 times that is left over, the battery is full and the hot water is at least 4 K below its target, Energy Hub lowers the hot water hysteresis for a while. The heat pump then tops up with the last solar power instead of at night. Needs the hysteresis entity (step Actuator) and hot water temperature and target (step Heat pump).",
                "dhw_reload_hyst_k": "Afterwards the previous value is restored, also after a restart.",
                "strong_enabled": "Off by default. On Dimplex the second stage is “dark green”, which according to the Dimplex wiki also requests the electric heaters (flange heater, immersion heater). They turn 1 kWh of electricity into only 1 kWh of heat, the heat pump into considerably more. Not verified on a real system.",
                "strong_on_w": "Measured on the surplus while raised. If it stays above for as long as for raising, the second stage starts; when PV no longer carries it, back to the first. What the second stage does is set on the heat pump.",
                "smoothing_min": "Short clouds count less. 0 = no smoothing, for example if the sensor is already averaged. If the sensor drops out, its last value counts for 3 more minutes.",
                "min_hold_min": "Protects the compressor from frequent switching. Manual mode and missing readings apply immediately.",
                "setback_min_forecast_kwh": "Forecast for the rest of today; if the lowering window spans midnight, before midnight the forecast for tomorrow.",
                "setback_min_outdoor_c": "Clear the field to switch the condition off.",
                "setback_min_dhw_c": "Clear the field to switch the condition off.",
            },
        },
        "actuator": {
            "title": "Action on the heat pump",
            "description": "What is used to raise and lower? In trial mode the control only logs what it would do.",
            "data": {
                "actuator": "Actuator",
                "ent_smart_grid": "Smart grid select",
                "opt_normal": "Option for normal operation",
                "opt_boost": "Option for raising",
                "opt_strong": "Option for raising strongly",
                "opt_setback": "Option for lowering",
                "ent_shift": "Parallel shift",
                "shift_boost_k": "Raise by",
                "shift_strong_k": "Raise strongly by",
                "ent_dhw_hysteresis": "Hot water hysteresis",
                "shift_setback_k": "Lower by",
            },
            "data_description": {
                "ent_smart_grid": "Select entity that writes the smart grid state of the heat pump.",
                "opt_normal": "Must be spelled exactly as in the select entity.",
                "opt_strong": "If the select has no such option, Energy Hub sets the option for raising.",
                "ent_dhw_hysteresis": "Number entity for the hot water hysteresis, used to top up in the afternoon (step Rules). Written with Smart Grid too; not in trial mode.",
                "ent_shift": "Number entity for the parallel shift of the heating curve. The value before the action is remembered and restored afterwards.",
            },
        },
        "export": {
            "title": "Efficiency and export",
            "description": "Meters and auxiliary heaters for the efficiency analysis, plus further sensors to include in the history export. Everything is optional; whatever is missing stays empty in the export.",
            "data": {
                "ent_energy_el": "Electricity meter of the heat pump",
                "ent_energy_heat": "Heat quantity heating",
                "ent_energy_dhw": "Heat quantity hot water",
                "ent_energy_env": "Electricity use according to the heat pump",
                "ent_heater": "Immersion or flange heater running",
                "ent_second_heat": "Second heat generator running",
                "export_extra": "Further sensors for the history export",
            },
            "data_description": {
                "ent_energy_el": "Meter reading in kWh, for example from a dedicated electricity meter or a current clamp. If it resets (for example monthly), the export counts on from 0. Without a meter the electricity is summed from the electrical power.",
                "ent_energy_env": "The heat pump\u2019s own counter, for the export only. For Dimplex registers 334\u2013336, called \u201cenvironmental energy\u201d in the Dimplex wiki.",
                "ent_energy_heat": "Meter reading in kWh from the heat meter.",
                "export_extra": "For example status codes, setpoints, runtimes or pumps.",
            },
        },
        "notify": {
            "title": "Notifications",
            "description": "Energy Hub reports anomalies at the heat pump and errors of the control, optionally every action as well. Each anomaly is sent once and once more with \u201cback to normal\u201d, the same one at most every 6 hours. They are listed in the panel log even without a service. After saving, a test message is sent.",
            "data": {
                "notify_service": "Notification service",
                "notify_level": "Scope",
                "briefing_enabled": "Send morning briefing",
                "briefing_time": "Morning briefing at",
            },
            "data_description": {
                "notify_service": "A service from notify, for example notify.mobile_app_your_phone for the companion app. Empty = no notifications.",
                "notify_level": "\u201cEverything\u201d helps to check the control, especially in trial mode: every log entry is sent to the phone.",
                "briefing_enabled": "Once a day: sun of the next days, goal for today, advice for the laundry and electricity use. The texts are in German. Needs the PV forecast in the step Photovoltaics.",
            },
        },
    },
    "menu_title": "Configure Energy Hub",
    "errors": {
        "thresholds": "The threshold to stop must be below the threshold to raise.",
        "grid_required": "Set the power at the grid connection in the step Electricity first.",
        "entity_required": "This actuator needs an entity.",
    },
    "abort": {"single_instance_allowed": "Energy Hub is already set up."},
    "selector": {
        "grid_sign": {
            "options": {
                "import_positive": "Positive means import from the grid",
                "export_positive": "Positive means export",
            }
        },
        "battery_sign": {
            "options": {
                "discharge_positive": "Positive means discharging",
                "charge_positive": "Positive means charging",
            }
        },
        "surplus_source": {
            "options": {
                "grid": "Calculate from the grid connection (step Electricity)",
                "sensor": "Own sensor",
            }
        },
        "surplus_sign": {
            "options": {
                "surplus_positive": "Positive means surplus",
                "export_negative": "Negative means export (grid power sensor)",
            }
        },
        "actuator": {
            "options": {
                "dry_run": "Trial mode: log only",
                "smart_grid": "Smart grid (SG Ready) of the heat pump",
                "parallel_shift": "Parallel shift of the heating curve",
            }
        },
        "mode": {
            "options": {"normal": "Normal operation", "boost": "Raise", "strong": "Raise strongly", "setback": "Lower"}
        },
        "notify_level": {
            "options": {
                "issues": "Anomalies and errors only",
                "all": "Everything: every action as well (debug)",
            }
        },
    },
    "entity": {
        "binary_sensor": {"problem": {"name": "Problem"}},
        "sensor": {
            "wallbox_grid": {"name": "Grid value for go-e"},
            "briefing": {"name": "Morning briefing"},
            "mode": {
                "name": "Control state",
                "state": {"normal": "Normal operation", "boost": "Raised", "strong": "Raised strongly", "setback": "Lowered"},
            }
        },
        "number": {"wallbox_offset": {"name": "Charging power adjustment"}},
        "switch": {
            "automation": {"name": "Automatic control"},
            "wallbox": {"name": "Wallbox follows surplus"},
            "wallbox_before_battery": {"name": "Prefer wallbox over battery"},
        },
    },
    "issues": {
        "strong_heater": {
            "title": "“Raise strongly” may switch on the electric heater",
            "description": "The second stage sets the heat pump to “dark green”. According to the Dimplex wiki this also requests the electric heaters (flange heater, immersion heater), which turn 1 kWh of electricity into only 1 kWh of heat. Not verified on a real system.\n\nRecommended is off: Settings → Devices & services → Energy Hub → Configure → Rules, switch off “Raise strongly (second stage)”. This notice then disappears. If you want to keep the second stage, you can ignore it.",
        },
    },
    "services": {
        "set_override": {
            "name": "Start manual mode",
            "description": "Holds the heating in one state regardless of the rules.",
            "fields": {
                "mode": {"name": "State", "description": "Normal operation, raise, raise strongly or lower."},
                "minutes": {
                    "name": "Duration",
                    "description": "Leave empty to keep manual mode until it is ended.",
                },
            },
        },
        "clear_override": {
            "name": "End manual mode",
            "description": "Hands the heating back to the automatic control.",
        },
    },
}


def build(src: dict) -> dict:
    steps = src["steps"]
    return {
        "config": {
            "step": {
                "user": steps["heatpump"],
                "power": steps["power"],
                "pv": steps["pv"],
                "inverter": steps["inverter"],
                "storage": steps["storage"],
                "rules": steps["rules"],
                "actuator": steps["actuator"],
                "export": steps["export"],
                "notify": steps["notify"],
            },
            "error": src["errors"],
            "abort": src["abort"],
        },
        "options": {
            "step": {
                "init": {
                    "title": src["menu_title"],
                    "menu_options": {key: step["title"] for key, step in steps.items()},
                },
                **steps,
            },
            "error": src["errors"],
        },
        "selector": src["selector"],
        "entity": src["entity"],
        "issues": src["issues"],
        "services": src["services"],
    }


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for lang, src in (("de", DE), ("en", EN)):
        path = OUT / f"{lang}.json"
        path.write_text(json.dumps(build(src), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("geschrieben:", path.relative_to(OUT.parents[2]))
