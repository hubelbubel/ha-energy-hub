// Tests der Rechenfunktionen für Strom und Übersicht. Aufruf:  node --test tests/test_energy.mjs
process.env.TZ = "Europe/Berlin";
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => undefined, define: () => {} };

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";

const m = await import("../custom_components/energy_hub/frontend/energy-hub-panel.js");
const card = await import("../custom_components/energy_hub/frontend/energy-hub-card.js");

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const HOUR = 3600e3;
const T0 = new Date("2026-11-16T00:00:00+01:00").getTime();

test("rowsToGrid legt Statistik-Zeilen ins Raster", () => {
  const rows = [[T0, 100], [T0 + HOUR, 200], [T0 + HOUR + 1000, 400], [T0 + 5 * HOUR, 1], [T0 - HOUR, 9], [T0 + 2 * HOUR, null]];
  assert.deepEqual(m.rowsToGrid(rows, T0, HOUR, 4), [100, 300, null, null]);
});

test("energyBalance: Sonne mittags, Batterie lädt, Rest wird eingespeist", () => {
  const bal = m.energyBalance({ grid: [-1500], pv: [5000], battery: [-2000], wp: [800], wallbox: [0], consumers: [[300], [null]] });
  assert.equal(bal.imp[0], 0);
  assert.equal(bal.exp[0], 1500);
  assert.equal(bal.chg[0], 2000);
  assert.equal(bal.dis[0], 0);
  assert.equal(bal.cons[0], 1500); // 5000 - 1500 - 2000
  assert.deepEqual([bal.fromPv[0], bal.fromBat[0], bal.fromGrid[0]], [1500, 0, 0]);
  assert.equal(bal.small[0], 300);
  assert.equal(bal.rest[0], 400); // 1500 - 800 - 300
  assert.deepEqual(bal.consumers.map((c) => c[0]), [300, null]);
});

test("counterPower: Zunahme je Raster als mittlere Leistung, Wh werden umgerechnet", () => {
  const t0 = 0;
  const step = 300e3; // 5 Minuten
  // 0,1 kWh in 5 Minuten sind im Mittel 1200 W; zwei Zeilen im selben Raster werden addiert
  const w = m.counterPower([[0, 0.1], [300e3, 0.05], [300e3, 0.05], [900e3, -3]], t0, step, 4);
  assert.deepEqual(w, [1200, 1200, null, 0]);
  assert.deepEqual(m.counterPower([[0, 250]], t0, 3600e3, 1, 0.001), [250]); // 250 Wh in einer Stunde
});

test("energyBalance: Zähler gelten statt der Leistung, wo sie einen Wert haben", () => {
  // Netz-Leistung fehlt ganz (etwa ohne Aufzeichnung), die Zähler liefern Bezug und Einspeisung
  const bal = m.energyBalance({
    grid: [null, null], pv: [0, 3000], battery: [0, 0], impE: [600, 0], expE: [0, 1000],
  });
  assert.deepEqual(bal.imp, [600, 0]);
  assert.deepEqual(bal.exp, [0, 1000]);
  assert.deepEqual(bal.cons, [600, 2000]);
  assert.deepEqual(bal.fromGrid, [600, 0]);
  // Ohne Zählerwert im Raster gilt die Leistung
  const mixed = m.energyBalance({ grid: [400, 400], impE: [null, 900] });
  assert.deepEqual(mixed.imp, [400, 900]);
  const t = m.energyTotals(m.energyBalance({ grid: [null], impE: [1200], expE: [0], pv: [0] }), 3600e3);
  assert.equal(t.imp, 1.2);
});

test("energyBalance: abends aus Batterie und Netz", () => {
  const bal = m.energyBalance({ grid: [1200], pv: [0], battery: [2500], wp: [2000], wallbox: [null] });
  assert.equal(bal.cons[0], 3700);
  assert.deepEqual([bal.fromPv[0], bal.fromBat[0], bal.fromGrid[0]], [0, 2500, 1200]);
  assert.equal(bal.rest[0], 1700);
  assert.equal(bal.small[0], null);
});

test("energyBalance: Vorzeichen umstellbar, eigener Verbrauchs-Sensor hat Vorrang, Lücken bleiben Lücken", () => {
  const bal = m.energyBalance(
    { grid: [1500, null], pv: [5000, null], battery: [2000, null], house: [1400, null] },
    { gridSign: "export_positive", batterySign: "charge_positive" });
  assert.equal(bal.exp[0], 1500);
  assert.equal(bal.chg[0], 2000);
  assert.equal(bal.cons[0], 1400);
  assert.equal(bal.cons[1], null);
  assert.equal(bal.fromPv[1], null);
  assert.equal(bal.rest[1], null);
});

test("energyTotals: Energie, Eigenverbrauch und Autarkie", () => {
  // drei Stunden: Nacht (Netz), Mittag (PV-Überschuss), Abend (Batterie)
  const bal = m.energyBalance({ grid: [1000, -2000, 0], pv: [0, 6000, 0], battery: [0, -1000, 1500], wp: [500, 1000, 500] });
  const t = m.energyTotals(bal, HOUR);
  near(t.cons, 5.5); // 1 + 3 + 1,5 kWh
  near(t.pv, 6);
  near(t.imp, 1);
  near(t.exp, 2);
  near(t.chg, 1);
  near(t.dis, 1.5);
  near(t.wp, 2);
  near(t.selfUse, 4 / 6);
  near(t.autarky, 1 - 1 / 5.5);
  near(m.energyTotals(bal, HOUR, 1, 2).cons, 3);

  const noGrid = m.energyTotals(m.energyBalance({ pv: [1000], house: [500] }), HOUR);
  assert.equal(noGrid.autarky, null); // ohne Netz-Sensor keine Aussage
  assert.equal(noGrid.selfUse, null);
  assert.equal(noGrid.wp, null);
});

test("hourlyMix: Herkunft je Stunde für einen Tag", () => {
  const step = 1800e3; // halbe Stunden, beginnend eine Stunde vor Mitternacht
  const t0 = T0 - HOUR;
  const bal = m.energyBalance({
    grid: [500, 500, 1000, 1000, 0, 0], pv: [0, 0, 0, 0, 3000, 3000], battery: [0, 0, 0, 0, -1000, -1000],
  });
  const hours = m.hourlyMix(bal, t0, step, T0);
  assert.equal(hours.length, 24);
  near(hours[0].fromGrid, 1); // 2 x 0,5 h x 1 kW
  near(hours[1].fromPv, 2);
  near(hours[1].pv, 3);
  assert.equal(hours[1].fromGrid, 0);
  assert.equal(hours[2].known, false);
});

function week() {
  // 7 Tage in Stunden. Mittags viel Sonne und Einspeisung, die Batterie ist erst um 13 Uhr voll.
  // Abends läuft die Spülmaschine mit Netzstrom, während die Batterie noch geladen ist.
  const grid = [];
  const pv = [];
  const battery = [];
  const soc = [];
  const wp = [];
  const dish = [];
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      const sun = h >= 10 && h < 15;
      pv.push(sun ? 6000 : 0);
      wp.push(sun ? 2000 : h >= 20 ? 1500 : 0);
      dish.push(h === 21 ? 1000 : 0);
      battery.push(sun && h < 13 ? -1000 : h >= 20 && h < 22 ? 500 : 0);
      soc.push(h < 10 ? 15 : h < 13 ? 60 : h < 20 ? 100 : 70);
      const load = 300 + wp.at(-1) + dish.at(-1);
      grid.push(load - pv.at(-1) - battery.at(-1));
    }
  }
  return { bal: m.energyBalance({ grid, pv, battery, wp, consumers: [dish] }), soc };
}

test("powerFindings: nennt Auffälligkeiten mit Zahlen", () => {
  const { bal, soc } = week();
  const found = m.powerFindings(bal, soc, { consumers: ["Spülmaschine"] }, HOUR, T0);
  const titles = found.map((f) => f.title);
  const get = (part) => found.find((f) => f.title.includes(part));

  assert.ok(get("Eingespeist, obwohl die Batterie nicht voll war"), titles.join(" | "));
  // je Tag 3 Stunden mit 2,7 kW Einspeisung bei 60 % Ladestand
  assert.ok(get("Eingespeist").text.includes("56,7 kWh"), get("Eingespeist").text);
  assert.equal(get("Eingespeist").tone, "warn");

  assert.ok(get("Netzbezug, obwohl die Batterie geladen war"), titles.join(" | "));
  assert.ok(get("Spülmaschine läuft meist mit Netzstrom"), titles.join(" | "));
  assert.ok(get("Spülmaschine").text.startsWith("7,0 kWh, davon bis zu 100 %"), get("Spülmaschine").text);

  assert.equal(get("Grundlast").tone, "info");
  assert.ok(get("Grundlast").title.includes("300 W"));
  assert.ok(get("Viel Solarstrom geht ins Netz") || get("Fast aller Solarstrom"), titles.join(" | "));
  assert.ok(found.every((f) => f.area === "Strom" && f.text.length > 20));
});

test("powerFindings: ohne Verbrauch keine Aussagen, ohne Batterie keine Batterie-Aussagen", () => {
  assert.deepEqual(m.powerFindings(m.energyBalance({ grid: [0, 0] }), null, {}, HOUR, T0), []);
  const { bal } = week();
  const found = m.powerFindings(bal, null, { consumers: ["Spülmaschine"] }, HOUR, T0);
  assert.ok(!found.some((f) => f.title.includes("Batterie")));
});

test("heatFindings: Taktung, Heizstab, Probebetrieb (Arbeitszahl macht die Wärmepumpen-Integration)", () => {
  const base = { days: 7, starts: 35, cycles: 34, meanRunMin: 95, elKwh: 60, heatKwh: 222, heaterMin: 0, draws: 0, drawMin: 0, boostMin: 0, dryRun: false };
  const good = m.heatFindings(base);
  assert.deepEqual(good.map((f) => [f.tone, f.title]), [
    ["good", "Die Wärmepumpe läuft in langen Zügen"],
  ]);
  assert.ok(good[0].text.includes("5 Starts am Tag") && good[0].text.includes("1 h 35 min"));

  const bad = m.heatFindings({ ...base, starts: 300, cycles: 290, meanRunMin: 6, heatKwh: 130, heaterMin: 75, dryRun: true, draws: 4, drawMin: 200, boostMin: 90 });
  const tones = Object.fromEntries(bad.map((f) => [f.title, f.tone]));
  assert.equal(tones["Die Regelung läuft im Probebetrieb"], "warn");
  assert.equal(tones["Die Wärmepumpe taktet"], "warn");
  assert.equal(tones["Arbeitszahl 2,2"], undefined);
  assert.equal(tones["Der Heizstab lief 1 h 15 min"], "warn");
  assert.equal(tones["Der Kamin-Speicher hat mitgeheizt"], "good");
  // Im Probebetrieb wurde nichts angehoben, nur protokolliert
  assert.equal(tones["Im Probebetrieb hätte die Regelung angehoben"], "info");
  assert.equal(tones["PV-Überschuss floss in die Heizung"], undefined);
  const real = m.heatFindings({ ...base, boostMin: 90 });
  assert.equal(real.find((f) => f.title === "PV-Überschuss floss in die Heizung")?.tone, "good");

  assert.deepEqual(m.heatFindings({ days: 0, starts: 0, cycles: 0, meanRunMin: null, elKwh: 0, heatKwh: 0, heaterMin: null, draws: 0, drawMin: 0, boostMin: 0, dryRun: false }), []);
});

/* ---- Tage: Tagesleiste und Zeitfenster ---- */

const at = (text) => new Date(text).getTime();

test("shiftDay: ganze Kalendertage, auch über die Zeitumstellung", () => {
  const day = at("2026-11-20T00:00:00+01:00");
  assert.equal(m.midnightOf(at("2026-11-20T17:40:00+01:00")), day);
  assert.equal(m.shiftDay(day, -1), at("2026-11-19T00:00:00+01:00"));
  assert.equal(m.shiftDay(at("2026-11-20T09:15:00+01:00"), 3), at("2026-11-23T00:00:00+01:00"));
  // 29. März 2026 hat 23 Stunden, 25. Oktober 2026 hat 25
  const spring = at("2026-03-29T00:00:00+01:00");
  assert.equal(m.shiftDay(spring, 1) - spring, 23 * HOUR);
  const autumn = at("2026-10-25T00:00:00+02:00");
  assert.equal(m.shiftDay(autumn, 1) - autumn, 25 * HOUR);
  assert.equal(m.shiftDay(m.shiftDay(autumn, 1), -1), autumn);
});

test("dayWindow: heute rückwärts ab jetzt, frühere Tage als ganze Kalendertage", () => {
  const now = at("2026-11-20T10:31:00+01:00");
  const today = m.dayWindow(null, 48, 300e3, now);
  assert.equal(today.t1, at("2026-11-20T10:35:00+01:00"));
  assert.equal(today.t1 - today.t0, 48 * HOUR);
  assert.equal(today.n, 576);
  const day = at("2026-11-17T00:00:00+01:00");
  assert.deepEqual(m.dayWindow(day, 24, 300e3, now), { t0: day, t1: at("2026-11-18T00:00:00+01:00"), n: 288 });
  assert.deepEqual(m.dayWindow(day, 48, HOUR, now), { t0: at("2026-11-16T00:00:00+01:00"), t1: at("2026-11-18T00:00:00+01:00"), n: 48 });
  assert.equal(m.dayWindow(day, 168, HOUR, now).t0, at("2026-11-11T00:00:00+01:00"));
  // der Tag der Zeitumstellung im Herbst hat 25 Raster zu einer Stunde
  assert.equal(m.dayWindow(at("2026-10-25T00:00:00+02:00"), 24, HOUR, now).n, 25);
});

test("dayWord: heute, gestern, sonst das Datum, im Vorjahr mit Jahreszahl", () => {
  const now = at("2026-11-20T08:00:00+01:00");
  assert.equal(m.dayWord(at("2026-11-20T00:00:00+01:00"), now), "heute");
  assert.equal(m.dayWord(at("2026-11-19T00:00:00+01:00"), now), "gestern");
  assert.equal(m.dayWord(at("2026-11-03T00:00:00+01:00"), now), "am 3. November");
  assert.equal(m.dayWord(at("2026-11-03T00:00:00+01:00"), now, true), "am 3.11.");
  assert.equal(m.dayWord(at("2025-12-31T00:00:00+01:00"), now), "am 31. Dezember 2025");
  assert.equal(m.dayWord(at("2025-12-31T00:00:00+01:00"), now, true), "am 31.12.2025");
});

test("dayNav: zurück bis zum ersten Tag mit Daten, vor bis heute", () => {
  const now = at("2026-11-20T08:00:00+01:00");
  const first = at("2026-11-02T00:00:00+01:00");
  assert.deepEqual(m.dayNav(null, null, now),
    { label: "Freitag, 20. November", rel: "Heute", today: true, prev: true, next: false });
  assert.deepEqual(m.dayNav(at("2026-11-19T00:00:00+01:00"), first, now),
    { label: "Donnerstag, 19. November", rel: "Gestern", today: false, prev: true, next: true });
  const atFirst = m.dayNav(first, first, now);
  assert.deepEqual([atFirst.rel, atFirst.prev, atFirst.next], ["vor 18 Tagen", false, true]);
  assert.equal(m.dayNav(at("2025-11-20T00:00:00+01:00"), null, now).label, "Donnerstag, 20. November 2025");
  // ein Tag in der Zukunft wird zu heute
  assert.equal(m.dayNav(at("2026-11-22T00:00:00+01:00"), first, now).today, true);
});

test("Stundenwerte füllen im 5-Minuten-Raster die ganze Stunde", () => {
  const step = 300e3;
  const grid = m.rowsToGrid([[T0, 600, HOUR], [T0 + HOUR, 900, step], [T0 + HOUR + step, 300, step]], T0, step, 14);
  assert.deepEqual(grid, [...new Array(12).fill(600), 900, 300]);
  // 1,2 kWh in einer Stunde sind 1.200 W in jedem der zwölf Raster; Wh werden umgerechnet
  const w = m.counterPower([[T0, 1.2, HOUR]], T0, step, 12);
  assert.equal(w.length, 12);
  w.forEach((x) => near(x, 1200));
  m.counterPower([[T0, 600, HOUR]], T0, step, 12, 0.001).forEach((w) => near(w, 600));
  // ragt die Stunde über das Raster hinaus, zählt nur ihr Anteil darin
  m.counterPower([[T0 - 0.5 * HOUR, 1.2, HOUR]], T0, step, 12).forEach((x, b) => (b < 6 ? near(x, 1200) : assert.equal(x, null)));
});

test("usesBalance: nur mit Schalter und hinterlegtem Akku", () => {
  assert.equal(m.usesBalance({ off_without_battery: true }, { ent_battery_power: "sensor.akku" }), true);
  assert.equal(m.usesBalance({ off_without_battery: false }, { ent_battery_power: "sensor.akku" }), false);
  assert.equal(m.usesBalance({ off_without_battery: true }, { ent_battery_power: null }), false);
  assert.equal(m.usesBalance(undefined, undefined), false);
});

test("balanceSeries: Überschuss plus Ladeleistung, ohne Akku-Wert zählt der Überschuss", () => {
  // Einspeisung 0, Akku entlädt 800 W  →  -800 W; Akku lädt 200 W → 200 W; Lücke im Akku → Überschuss
  assert.deepEqual(m.balanceSeries([0, 0, 1500, null], [-800, 200, null, 100]), [-800, 200, 1500, null]);
  assert.deepEqual(m.balanceSeries([300], undefined), [300]);
});

test("shownSurplus: PV-Überschuss nie unter 0, Lücken bleiben Lücken", () => {
  assert.equal(m.shownSurplus(-380), 0);
  assert.equal(m.shownSurplus(2140), 2140);
  assert.equal(m.shownSurplus(null), null);
  assert.equal(m.shownSurplus(undefined), null);
});

/* ---- Wärmepumpe: für sie übrig, Herkunft ihres Stroms ---- */

test("availableSeries: Überschuss plus Wärmepumpe, Entladen zählt nicht als übrig", () => {
  assert.deepEqual(
    m.availableSeries([400, 400, -300, null], [1600, null, 2000, 1000], [500, 0, -900, 0]),
    [2000, 400, 800, null]); // Laden bleibt beim Akku, Entladen wird abgezogen, fehlende Wärmepumpe zählt 0
  assert.deepEqual(m.availableSeries([100], null, null), [100]);
});

test("heatPumpSupply: Netz und Akku zählen zuerst bei der Wärmepumpe", () => {
  const bal = m.energyBalance({
    // 1. Sonne: alles vom Dach  2. Wolke: Akku hilft  3. Abend: Netz und Akku  4. ohne Netzwert
    grid: [-1000, 0, 800, null], pv: [5000, 1500, 0, 0], battery: [-1500, 700, 1500, 0], wp: [2000, 2000, 2000, 2000],
  });
  const r3 = (list) => list.map((v) => (v === null ? null : Math.round(v * 1000) / 1000));
  const all = m.heatPumpSupply(bal, HOUR);
  assert.deepEqual(r3([all.wp, all.pv, all.bat, all.grid]), [6, 3.3, 1.9, 0.8]);
  assert.equal(all.raised.min, null);

  const raised = m.heatPumpSupply(bal, HOUR, 0, 4, ["boost", "strong", "normal", "boost"]).raised;
  assert.deepEqual(r3([raised.wp, raised.pv, raised.bat, raised.grid, raised.min]), [4, 3.3, 0.7, 0, 180]);
  // ab Raster 2: nur der Abend
  const evening = m.heatPumpSupply(bal, HOUR, 2);
  assert.deepEqual(r3([evening.wp, evening.pv, evening.grid]), [2, 0, 0.8]);

  assert.equal(m.supplyText(all), "3,3 kWh vom Dach, 1,9 aus dem Akku, 0,8 aus dem Netz");
  assert.equal(m.supplyText(evening, false), "0,0 kWh vom Dach, 0,8 aus dem Netz");
  assert.equal(m.supplyText(m.heatPumpSupply(m.energyBalance({ grid: [null], wp: [1000] }), HOUR)), "");
});

test("heatFindings: woher der Strom beim Anheben kam", () => {
  const base = { days: 7, starts: 0, cycles: 0, meanRunMin: null, elKwh: 0, heatKwh: 0, heaterMin: null, draws: 0, drawMin: 0, boostMin: 300, dryRun: false };
  const sunny = m.heatFindings({ ...base, raised: { wp: 10, pv: 8.5, bat: 1, grid: 0.5, min: 300 } });
  assert.deepEqual(sunny.map((f) => [f.tone, f.title]), [["good", "Beim Anheben 85 % Solarstrom"]]);
  assert.equal(sunny[0].text, "Die Heizung war 5 h 0 min angehoben. Die Wärmepumpe brauchte dabei 10,0 kWh: 8,5 kWh vom Dach, 1,0 aus dem Akku, 0,5 aus dem Netz.");
  const grey = m.heatFindings({ ...base, raised: { wp: 10, pv: 3, bat: 2, grid: 5, min: 300 }, battery: true });
  assert.equal(grey[0].tone, "warn");
  assert.ok(grey[0].text.endsWith("ist die Schwelle zum Anheben zu niedrig."), grey[0].text);
  // ohne Strombilanz bleibt es bei der Dauer
  assert.equal(m.heatFindings({ ...base, raised: null })[0].title, "PV-Überschuss floss in die Heizung");
});

test("powerFindings: Herkunft des Stroms der Wärmepumpe", () => {
  const { bal, soc } = week();
  const found = m.powerFindings(bal, soc, { consumers: ["Spülmaschine"] }, HOUR, T0);
  const wp = found.find((f) => f.title.includes("Wärmepumpe"));
  // je Tag 5 h mit 2 kW vom Dach, abends 4 h mit 1,5 kW aus Akku und Netz
  assert.equal(wp.title, "Die Wärmepumpe läuft überwiegend mit Solarstrom");
  assert.ok(wp.text.startsWith("Die Wärmepumpe brauchte 112,0 kWh"), wp.text);
  assert.ok(wp.text.includes("70,0 kWh vom Dach"), wp.text);
});

test("entryTitle: Stufen beim Anheben", () => {
  assert.equal(m.entryTitle({ kind: "switch", from: "boost", to: "strong" }), "Stark angehoben");
  assert.equal(m.entryTitle({ kind: "switch", from: "strong", to: "boost" }), "Zurück auf Anheben");
  assert.equal(m.entryTitle({ kind: "switch", from: "normal", to: "boost" }), "Angehoben");
  assert.equal(m.entryTitle({ kind: "switch", from: "strong", to: "normal" }), "Anheben beendet");
  assert.equal(m.entryTitle({ kind: "dhw_start" }), "Warmwasser nachladen");
  assert.equal(m.entryTitle({ kind: "dhw_end" }), "Nachladen beendet");
});

test("entryTitle: Auffälligkeiten mit eigenem Titel", () => {
  assert.equal(m.entryTitle({ kind: "alert", title: "Takten" }), "Takten");
  assert.equal(m.entryTitle({ kind: "alert" }), "Auffällig");
  assert.equal(m.entryTitle({ kind: "alert_end", title: "Wieder in Ordnung" }), "Wieder in Ordnung");
});

test("heatPumpPower: Leistung der Wärmepumpe nur bei laufendem Verdichter", () => {
  // Dimplex rechnet die Leistung nur aus und zeigt im Stillstand 820 W
  assert.equal(m.heatPumpPower(820, "off"), 0);
  assert.equal(m.heatPumpPower(2780, "on"), 2780);
  assert.equal(m.heatPumpPower(2780, "an"), 2780);
  assert.equal(m.heatPumpPower(820, "unavailable"), 0);
  // ohne Verdichter-Sensor bleibt der Wert, wie er ist
  assert.equal(m.heatPumpPower(820, undefined), 820);
  assert.equal(m.heatPumpPower(null, "on"), null);
});

test("liveAux: Speicher bereit ab Rücklaufsoll plus Differenz, Kamin und Sperre wie im Panel", () => {
  const snap = {
    entities: { ent_storage: "sensor.speicher", ent_fireplace: "sensor.kamin", ent_lock: "sensor.sperre",
      ent_return_target: "sensor.ruecklauf_soll", ent_fireplace_status: "sensor.kamin_status", ent_flow: "sensor.vorlauf" },
    settings: { storage_ready_delta_k: 5, storage_ready_c: 45, fireplace_on_c: 60, lock_regen_value: "Regenerativ, regenerative" },
  };
  const hass = { states: {
    "sensor.speicher": { state: "38.5" }, "sensor.kamin": { state: "72" }, "sensor.sperre": { state: "regenerative" },
    "sensor.ruecklauf_soll": { state: "33" }, "sensor.kamin_status": { state: "unavailable" },
  } };
  const live = card.liveAux(snap, hass);
  assert.equal(live.readyAt, 38);
  assert.equal(live.ready, true);
  assert.equal(live.fireOn, true);
  assert.equal(live.fireStatus, "");
  assert.equal(live.drawing, true);
  assert.ok(card.hasHeatPump(snap));
  assert.ok(!card.hasHeatPump({ entities: { ent_storage: "sensor.speicher" } }));
  // ohne Rücklaufsoll gilt die feste Schwelle, ohne Sperre ist „liefert“ unbekannt
  delete hass.states["sensor.ruecklauf_soll"];
  hass.states["sensor.sperre"] = { state: "unknown" };
  const fixed = card.liveAux(snap, hass);
  assert.equal(fixed.readyAt, 45);
  assert.equal(fixed.ready, false);
  assert.equal(fixed.drawing, null);
});

test("tabFromQuery: Bereich aus der Adresse, der frühere Bereich PV gilt nicht mehr", () => {
  assert.equal(m.tabFromQuery("?tab=power"), "power");
  assert.equal(m.tabFromQuery("?tab=Strom"), "power");
  assert.equal(m.tabFromQuery("?tab=waerme"), "heat");
  assert.equal(m.tabFromQuery("?tab=vorrang"), "priority");
  assert.equal(m.tabFromQuery("?tab=pv"), null);
  assert.equal(m.tabFromQuery(""), null);
});

test("Reiterleiste: vier Bereiche, jeder mit eigenem Symbol", () => {
  assert.deepEqual(m.TABS.map(([key]) => key), ["overview", "power", "priority", "heat"]);
  const icons = m.TABS.map(([key]) => m.navIcon(key));
  assert.ok(icons.every((svg) => svg.startsWith("<svg")));
  assert.equal(new Set(icons).size, 4);
});

test("historyGrid: ohne Wert des Sensors bleibt eine Lücke statt der alten Zahl", () => {
  const MIN5 = 300e3;
  // Akku entlädt mit 1.600 W, dann meldet sein Sensor nichts mehr
  const raw = [[T0, "-1600"], [T0 + 2 * MIN5, "unavailable"]];
  const charge = m.historyGrid(null, raw, T0, MIN5, 5, T0 + 5 * MIN5);
  assert.deepEqual(charge, [-1600, -1600, null, null, null]);
  // ohne Wert zählt der Akku als 0, wie im Regler: Verlauf und Kachel zeigen dasselbe
  assert.deepEqual(m.balanceSeries([-308, -308, -308, -308, -308], charge), [-1908, -1908, -308, -308, -308]);
});

test("historyGrid: zeitgewichtet, kurze Spitzen zählen nur ihre Dauer", () => {
  const MIN5 = 300e3;
  const raw = [[T0, "0"], [T0 + 60e3, "3000"], [T0 + 90e3, "0"]];
  assert.deepEqual(m.historyGrid(null, raw, T0, MIN5, 2, T0 + 2 * MIN5, 2), [600, 0]);
});

test("historyGrid: Statistik füllt am Ende höchstens zwei Raster auf", () => {
  const row = (b, v) => [T0 + b * HOUR, v, HOUR];
  assert.deepEqual(m.historyGrid([row(0, 1), row(1, 2)], null, T0, HOUR, 5, T0 + 4 * HOUR), [1, 2, 2, 2, null]);
  assert.deepEqual(m.historyGrid([row(0, 1), row(1, 2)], null, T0, HOUR, 5, T0 + 5 * HOUR), [1, 2, null, null, null]);
});

test("segments: zusammenhängende Stücke ohne Lücken", () => {
  assert.deepEqual(m.segments([null, 1, 2, null, 3]), [[1, 2], [4, 4]]);
  assert.deepEqual(m.segments([null]), []);
});

/** Diagramm mit 10 Rastern zu je 30 Pixeln; log enthält, was gezeigt wird. */
function readoutHost(host = { getBoundingClientRect: () => ({ left: 0 }) }, t0 = 0) {
  const log = [];
  m.bindReadout(host, {
    g: { n: 10, t0, step: 1 },
    at: (px) => (px < 0 || px >= 300 ? null : Math.floor(px / 30)),
    x: (i) => (i + 0.5) * 30,
    show: (i) => { log.push(i); },
    hide: () => { log.push("zu"); },
  });
  const finger = (type, x) => host[`on${type}`]?.({ clientX: x, pointerType: "touch" });
  return { host, log, finger };
}

test("Ablesung: ein Tipp zeigt sie, sie bleibt stehen, der zweite Tipp schließt", () => {
  const { host, log, finger } = readoutHost();
  finger("pointerdown", 100);
  finger("pointerup", 100);
  finger("pointerleave", 100);
  assert.deepEqual(log, [3]);
  // Neu gezeichnet, das Fenster ist um zwei Raster weitergerückt: dieselbe Uhrzeit
  const again = readoutHost(host, 2);
  assert.deepEqual(again.log, [1]);
  again.finger("pointerdown", 50);
  again.finger("pointerup", 50);
  assert.deepEqual(again.log, [1, "zu"]);
  assert.equal(host.readoutAt, null);
});

test("Ablesung: waagrecht wischen verschiebt sie, Blättern der Seite öffnet nichts", () => {
  const { log, finger } = readoutHost();
  finger("pointerdown", 10);
  finger("pointermove", 100);
  finger("pointermove", 200);
  finger("pointerup", 200);
  assert.deepEqual(log, [3, 6]);
  const other = readoutHost();
  other.finger("pointerdown", 100);
  other.finger("pointercancel", 100);
  other.finger("pointerup", 100);
  assert.deepEqual(other.log, []);
});

test("Ablesung: die Maus zeigt sie beim Überfahren", () => {
  const { host, log } = readoutHost();
  host.onpointermove({ clientX: 40, pointerType: "mouse" });
  host.onpointerleave({ pointerType: "mouse" });
  assert.deepEqual(log, [1, "zu"]);
});

test("surplusSeries rechnet Wallbox dazu, lässt Lücken des Netzes und zählt fehlende Geräte als 0", () => {
  assert.deepEqual(m.surplusSeries([[1000, null, -500], [3000, 3000, null]]), [4000, null, -500]);
  assert.deepEqual(m.surplusSeries([[1, 2]]), [1, 2]);
  assert.equal(m.hasSurplus({ surplus_parts: [] }), false);
  assert.equal(m.hasSurplus({ surplus_parts: [{ id: "sensor.netz", sign: -1 }] }), true);
});

test("mergeSurplusRows setzt den Verlauf aus Netz und Wallbox zusammen", () => {
  const rows = m.mergeSurplusRows([
    { rows: [[10, "-1000"], [30, "unavailable"], [40, "200"]], factor: -1 },
    { rows: [[10, "0"], [20, "3"], [50, "unknown"]], factor: 1000 },
  ]);
  assert.deepEqual(rows, [[10, "1000"], [20, "4000"], [30, "unavailable"], [40, "2800"], [50, "-200"]]);
  assert.deepEqual(m.mergeSurplusRows([]), []);
});

const prio = (over = {}) => ({
  entries: [
    { id: "heat_pump", kind: "heat_pump", name: "Wärmepumpe", active: true, on: true, text: "Läuft." },
    { id: "wallbox", kind: "wallbox", name: "Wallbox", active: true, before_battery: true, shown: true, draw_w: 4000, on: true },
    { id: "a", kind: "switch", name: "Bad", active: false, power_w: 1000, text: null },
  ],
  wallbox: { topic: "go-eCharger/123456/ids/set", offset_w: 0, sent: { pGrid: -1200 }, error: null, ...over },
});

test("priorityRows: Platz, Text und mögliche Bewegungen", () => {
  const rows = m.priorityRows(prio());
  assert.deepEqual(rows.map((r) => [r.rank, r.up, r.down, r.editable]), [[1, false, true, false], [2, true, true, false], [3, true, false, true]]);
  assert.equal(rows[1].text, "Der go-e rechnet mit 1.200 W Überschuss. Er lädt mit 4.000 W.");
  assert.equal(rows[1].sub, "regelt sich selbst, vor dem Akku");
  assert.equal(rows[2].sub, "bis 1.000 W, wird geschaltet");
  const hidden = prio();
  hidden.entries[1].shown = false;
  assert.deepEqual(m.priorityRows(hidden).map((r) => r.rank), [1, 2]);
});

test("wallboxText und offsetText: ohne go-e, aus, Fehler, Vorzeichen", () => {
  const entry = { active: true, draw_w: 0 };
  assert.match(m.wallboxText(entry, prio({ topic: null }).wallbox), /^Kein go-e/);
  assert.match(m.wallboxText({ active: false }, prio().wallbox), /^Abgeschaltet/);
  assert.equal(m.wallboxText(entry, prio({ error: "Kein Netzwert." }).wallbox), "Kein Netzwert.");
  assert.equal(m.wallboxText(entry, prio({ sent: { pGrid: 300 } }).wallbox), "Der go-e rechnet mit 300 W Bezug.");
  assert.match(m.offsetText(500), /500 W mehr/);
  assert.match(m.offsetText(-500), /^500 W vom Überschuss bleiben/);
});

test("entityOptions: passende Entitäten nach Namen, die gewählte bleibt", () => {
  const states = {
    "switch.b": { attributes: { friendly_name: "Bad" } }, "input_boolean.a": { attributes: { friendly_name: "Ägypten" } },
    "sensor.w": { attributes: { unit_of_measurement: "W" } }, "sensor.t": { attributes: { unit_of_measurement: "°C" } },
  };
  assert.deepEqual(m.entityOptions(states, "switch", "switch.weg").map((o) => o.id), ["input_boolean.a", "switch.b", "switch.weg"]);
  assert.deepEqual(m.entityOptions(states, "power").map((o) => o.id), ["sensor.w"]);
  assert.deepEqual(m.entityOptions(states, "limit").map((o) => o.id), ["sensor.t"]);
});

test("entryTitle: Einträge der Prioritätenliste tragen ihren eigenen Titel", () => {
  assert.equal(m.entryTitle({ kind: "load_on", title: "Bad eingeschaltet" }), "Bad eingeschaltet");
});

test("sceneData: Werte des Hubs fürs Anlagenbild, Feuer nach Status, sonst nach der Schwelle", () => {
  const snap = {
    entities: { ent_compressor: "b.v", ent_status: "s.st", ent_flow: "s.vl", ent_return: "s.rl", ent_return_target: "s.soll", ent_dhw: "s.ww",
      ent_storage: "s.sp", ent_lock: "s.lock", ent_fireplace: "s.kamin", ent_fireplace_status: "s.ks", ent_power_el: "s.el" },
    settings: { storage_ready_delta_k: 5, storage_ready_c: 45, fireplace_on_c: 80, lock_regen_value: "regenerative" },
  };
  const states = { "b.v": { state: "on" }, "s.st": { state: "hot_water" }, "s.vl": { state: "36.4" }, "s.rl": { state: "31.2" }, "s.soll": { state: "33" },
    "s.ww": { state: "unavailable" }, "s.sp": { state: "40" }, "s.lock": { state: "none" }, "s.kamin": { state: "184" }, "s.ks": { state: "Glowing" },
    "s.el": { state: "1.84", attributes: { unit_of_measurement: "kW" } } };
  const hass = { states, formatEntityState: () => "Warmwasser" };
  const d = card.sceneData(snap, hass);
  assert.deepEqual([d.art, d.running, d.dhw, d.heating, d.regen], ["laeuft", true, true, false, false]);
  assert.deepEqual([d.fire, d.fireText, d.stoveLoads, d.storeState], ["glut", "Glut", true, "bereit"]);
  assert.deepEqual([d.wpPower, d.wpHeat, d.wpStatus, d.spread, d.dhwTemp, d.outdoor], ["Strom 1,8 kW", null, "Warmwasser", "5,2 K", "–", null]);
  // Kaminsteuerung nicht erreichbar: die Schwelle „Kamin gilt als an ab“ entscheidet
  states["s.ks"] = { state: "unavailable" };
  assert.equal(card.sceneData(snap, hass).fire, "mittel");
  states["s.kamin"] = { state: "79" };
  assert.equal(card.sceneData(snap, hass).fire, "aus");
  states["s.st"] = { state: "Abtauen" };
  assert.equal(card.sceneData(snap, hass).art, "abtauen");
});

test("Anlagenbild: nicht Hinterlegtes fehlt, ohne leere Beschriftungen", () => {
  const snap = { entities: { ent_flow: "s.vl" }, settings: { fireplace_on_c: 80 } };
  const d = card.sceneData(snap, { states: { "s.vl": { state: "30" } } });
  const bild = card.anlageSzene(d);
  for (const teil of ["Warmwasser", "Kamin", "Speicher", "Außenluft", "Rücklauf", "Verdichter", "null", "undefined", "NaN"]) assert.ok(!bild.includes(teil), teil);
  assert.match(bild, /30,0 °C/);
  assert.equal(card.linkEntity(snap, "flow_temperature"), "s.vl");
  assert.equal(card.linkEntity(snap, "store_state"), null);
});

test("Anlagenbild: Abschrift stimmt mit der Quelle in ha-integration-vorlage überein", () => {
  const text = readFileSync(new URL("../custom_components/energy_hub/frontend/energy-hub-card.js", import.meta.url), "utf8");
  const [, summe, inhalt] = text.match(/\/\* >>> gemeinsam: anlage\.js (\w+) \*\/\n([\s\S]*?)\/\* <<< gemeinsam: anlage\.js \*\//);
  assert.equal(createHash("sha256").update(inhalt).digest("hex").slice(0, 12), summe, "nur in gemeinsam/anlage.js ändern, dann dev/gemeinsam.py");
});

test("briefingDays: Balken im Verhältnis zum sonnigsten Tag, Zeitfenster in Ortszeit", () => {
  const days = m.briefingDays([
    { name: "Heute", pv_kwh: 4, rating: "wenig", from: "2026-12-24T11:00:00+01:00", to: "2026-12-24T14:00:00+01:00" },
    { name: "Morgen", pv_kwh: 8, rating: "eine", from: null, to: null },
  ]);
  assert.deepEqual(days.map((d) => d.share), [0.5, 1]);
  assert.equal(days[0].when, "11–14 Uhr");
  assert.equal(days[0].kwh, "4,0 kWh");
  assert.equal(days[1].when, "");
  assert.equal(days[0].value, "4,0");
  assert.match(days[1].text, /ein großes Gerät/);
  assert.deepEqual(m.briefingDays(undefined), []);
  assert.equal(m.windowText("2026-12-24T22:00:00+01:00", "2026-12-25T00:00:00+01:00"), "22–24 Uhr");
});

test("briefingHours: Höhen am höchsten Wert, lange Tage nur jede zweite Stunde beschriftet", () => {
  const rows = m.briefingHours([{ hour: 11, pv_kwh: 2, base_kwh: 0.5, best: true }, { hour: 12, pv_kwh: 1, base_kwh: 0.5, best: false }]);
  assert.deepEqual(rows.map((x) => [x.height, x.base, x.label]), [[100, 25, "11"], [50, 25, "12"]]);
  assert.equal(rows[0].title, "11–12 Uhr: 2,0 kWh Sonne, 0,5 kWh Grundverbrauch");
  const long = m.briefingHours(Array.from({ length: 16 }, (_, i) => ({ hour: 5 + i, pv_kwh: 1, base_kwh: 0, best: false })));
  assert.deepEqual(long.slice(0, 3).map((x) => x.label), ["5", "", "7"]);
  assert.deepEqual(m.briefingHours(undefined), []);
});

test("wantsBriefing: nur der Link aus der Benachrichtigung", () => {
  assert.equal(m.wantsBriefing("?tab=overview&briefing=1"), true);
  assert.equal(m.wantsBriefing("?tab=overview"), false);
});

test("Kopf: reicht unter die Statusleiste, Tagesauswahl bleibt beim Scrollen darunter", () => {
  const css = readFileSync(new URL("../custom_components/energy_hub/frontend/energy-hub-panel.js", import.meta.url), "utf8");
  const kopf = css.match(/^\.bar \{[^}]*\}/m)[0];
  assert.match(kopf, /--oben: var\(--safe-area-inset-top, 0px\)/);
  assert.match(kopf, /margin-top: calc\(-1 \* var\(--oben\)\)/);
  // jede Regel, die den Innenabstand des Kopfes setzt, muss den Rand mitnehmen
  const abstaende = [...css.matchAll(/^\s*\.bar \{[^}]*padding: ([^;]*);/gm)].map((t) => t[1]);
  assert.equal(abstaende.length, 2);
  for (const a of abstaende) assert.match(a, /var\(--oben\)/);
});
