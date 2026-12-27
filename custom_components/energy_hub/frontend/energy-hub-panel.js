/*
 * Energy Hub – Panel für die Seitenleiste von Home Assistant.
 * Reines JavaScript ohne Build-Schritt und ohne externe Abhängigkeiten, Design „Anthrazit & Gold“.
 *
 * Bereiche (schwebende Leiste unten, direkt per ?tab=overview|power|heat):
 *   Übersicht – der Tag in einem Satz, Strombilanz, Verbrauch je Stunde nach Herkunft, Auswertung der Woche
 *   Strom     – Bilanz jetzt, Kennwerte von heute, Verlauf von Netz, Batterie und Verbrauchern, Rangliste
 *   Wärme     – PV-Überschuss für die Wärmepumpe: Lage, Anlagenbild, Verlauf, Logbuch und Regeln, Export
 * Paneele, Wechselrichter und PV-Auswertung zeigt seit 1.0 die Integration „Solar“.
 * Oben im Kopf der gezeigte Tag: Tageswerte und Verläufe folgen ihm, Live-Werte bleiben live.
 */

// Anlagenbild und Karte fürs Dashboard. Mit derselben Adresse (samt ?v=…) wie die Datei, die
// Home Assistant auf jeder Seite lädt, damit es das Modul nur einmal gibt.
const card = await import(new URL(`./energy-hub-card.js${new URL(import.meta.url).search}`, import.meta.url).href);
const { HEATPUMP_KEYS, SZENE_CSS, buildScene, renderScene, liveAux, isGap } = card;
export const { matcher, TOKENS } = card;

const DOMAIN = "energy_hub";
const SVG_NS = "http://www.w3.org/2000/svg";
const RANGES = [
  { hours: 24, label: "24 Stunden", buckets: 288 },
  { hours: 48, label: "48 Stunden", buckets: 288 },
  { hours: 168, label: "7 Tage", buckets: 168 },
];
const DURATIONS = [
  { minutes: 60, label: "1 Stunde" },
  { minutes: 120, label: "2 Stunden" },
  { minutes: 240, label: "4 Stunden" },
  { minutes: 480, label: "8 Stunden" },
  { minutes: null, label: "bis ich es beende" },
];
const MODE_NAME = { normal: "Normalbetrieb", boost: "Anheben", strong: "Stark anheben", setback: "Absenken" };
// Zustände, in denen die Heizung angehoben ist, und wie der Eingriff in Verlauf und Tabelle heißt
const RAISED = ["boost", "strong"];
// Kurze Namen für die Knöpfe „Von Hand“ auf schmalen Bildschirmen
const MODE_SHORT = { normal: "Normal", boost: "Anheben", strong: "Stark", setback: "Absenken" };
const MODE_DONE = { normal: "keiner", boost: "angehoben", strong: "stark angehoben", setback: "abgesenkt" };
const SERIES = [
  { key: "flow", ent: "ent_flow", name: "Vorlauf", cls: "s-flow" },
  { key: "return", ent: "ent_return", name: "Rücklauf", cls: "s-return" },
  { key: "dhw", ent: "ent_dhw", name: "Warmwasser", cls: "s-dhw" },
  { key: "outdoor", ent: "ent_outdoor", name: "Außen", cls: "s-outdoor" },
];

// Zähler in kWh je Größe. Zuerst die aus dem Schritt Strom, sonst die des Wechselrichters
// (heute vor gesamt, weil Tageszähler meist feiner auflösen).
const ENERGY_COUNTERS = {
  imp: ["ent_grid_import_energy", "ent_import_energy_today", "ent_import_energy_total"],
  exp: ["ent_grid_export_energy", "ent_export_energy_today", "ent_export_energy_total"],
  pv: ["ent_pv_energy", "ent_pv_energy_today", "ent_pv_energy_total"],
  chg: ["ent_battery_charge_energy"],
  dis: ["ent_battery_discharge_energy"],
};


/* ---------------------------------------------------------------- Helfer */

const nf0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const tfTime = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });
const tfDay = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" });
const tfShortDay = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const fmtW = (v) => (isNum(v) ? `${nf0.format(v)} W` : "–");
const fmtKw = (v) => (!isNum(v) ? "–" : Math.abs(v) < 1000 ? `${nf0.format(v)} W` : `${nf1.format(v / 1000)} kW`);
const fmtKwh = (v) => (isNum(v) ? `${nf1.format(v)} kWh` : "–");
const fmtC = (v) => (isNum(v) ? `${nf1.format(v)} °C` : "–");
const fmtClock = (iso) => (iso ? `${tfTime.format(new Date(iso))} Uhr` : "");
const hhmm = (text) => String(text || "").slice(0, 5);
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
// Sensoren, deren Langzeitstatistik den ersten Tag mit Daten liefert; gefragt werden die ersten vier hinterlegten
const FIRST_DAY_KEYS = ["ent_grid_power", "ent_pv_power", "ent_outdoor", "ent_pv_surplus", "ent_house_power",
  "ent_flow", "ent_power_el"];

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

function s(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v !== null && v !== undefined) el.setAttribute(k, v);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** Erstes Raster der Ansicht „24 Stunden“: heute die letzten 24 Stunden, ein früherer Tag ab Mitternacht. */
const dayFrom = (set) => Math.max(0, set.day === null
  ? set.n - Math.round(86400e3 / set.step) : Math.round((set.day - set.t0) / set.step));

function minutesSince(iso) {
  return iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)) : null;
}

function niceTicks(min, max, count = 4) {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((st) => st >= raw) || raw;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
  }
  return ticks;
}

/* ------------------------------------------------------------------ Tage */

/** Mitternacht (Ortszeit) des Tages, in den ms fällt. */
export function midnightOf(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Mitternacht k Tage nach dem Tag von day (k < 0: davor). Tage mit Zeitumstellung haben 23 oder 25 Stunden. */
export function shiftDay(day, k) {
  const d = new Date(midnightOf(day));
  d.setDate(d.getDate() + k);
  return d.getTime();
}

/**
 * Zeitfenster für Verläufe und Tageswerte. day: Mitternacht des gewählten Tages, null für heute.
 * Heute endet das Fenster jetzt (auf das Raster aufgerundet) und reicht hours zurück.
 * Ein früherer Tag endet um Mitternacht danach und umfasst hours / 24 ganze Kalendertage.
 * Liefert { t0, t1, n } mit n Rastern der Breite step.
 */
export function dayWindow(day, hours, step, now) {
  if (day === null) {
    const t1 = Math.ceil(now / step) * step;
    return { t0: t1 - hours * 3600e3, t1, n: Math.round((hours * 3600e3) / step) };
  }
  const t1 = shiftDay(day, 1);
  const t0 = shiftDay(day, 1 - Math.max(1, Math.round(hours / 24)));
  return { t0, t1, n: Math.round((t1 - t0) / step) };
}

/** „heute“, „gestern“ oder „am 17. November“ (kurz „am 17.11.“); in einem anderen Jahr mit Jahreszahl. */
export function dayWord(day, now, short = false) {
  const k = Math.round((midnightOf(now) - midnightOf(day)) / 86400e3);
  if (k === 0) return "heute";
  if (k === 1) return "gestern";
  const d = new Date(day);
  const opts = short ? { day: "numeric", month: "numeric" } : { day: "numeric", month: "long" };
  if (d.getFullYear() !== new Date(now).getFullYear()) opts.year = "numeric";
  return `am ${new Intl.DateTimeFormat("de-DE", opts).format(d)}`;
}

/**
 * Zustand der Tagesleiste. day: Mitternacht des gewählten Tages, null für heute.
 * first: Mitternacht des ersten Tages mit Daten, null solange unbekannt.
 * Zurück geht es bis zum ersten Tag, vor bis heute.
 */
export function dayNav(day, first, now) {
  const today = midnightOf(now);
  const d = day === null ? today : Math.min(midnightOf(day), today);
  const k = Math.round((today - d) / 86400e3);
  const date = new Date(d);
  const opts = { weekday: "long", day: "numeric", month: "long" };
  if (date.getFullYear() !== new Date(now).getFullYear()) opts.year = "numeric";
  return {
    label: new Intl.DateTimeFormat("de-DE", opts).format(date),
    rel: k === 0 ? "Heute" : k === 1 ? "Gestern" : `vor ${k} Tagen`,
    today: k === 0,
    prev: first === null || d > midnightOf(first),
    next: k > 0,
  };
}

/* ---------------------------------------------------------------- Export */

export const EXPORT_RANGES = [
  { hours: 24, step: 60e3, label: "24 Stunden", detail: "ein Wert je Minute" },
  { hours: 168, step: 300e3, label: "7 Tage", detail: "ein Wert je 5 Minuten" },
  { hours: 720, step: 900e3, label: "30 Tage", detail: "ein Wert je 15 Minuten" },
];


/**
 * Zeitgewichteter Mittelwert je Raster. Home Assistant speichert nur Änderungen,
 * deshalb gilt ein Wert so lange, bis der nächste kommt. Zeiten ohne gültigen
 * Wert (unbekannt, nicht verfügbar) zählen nicht mit.
 * rows: [[Millisekunden, Rohzustand]] aufsteigend; tEnd: bis wann Daten vorliegen.
 */
export function stepSeries(rows, t0, step, n, tEnd, toNumber = Number) {
  const out = new Array(n).fill(null);
  const read = (raw) => {
    if (isGap(raw)) return null;
    const v = toNumber(raw);
    return Number.isFinite(v) ? v : null;
  };
  let i = 0;
  let value = null;
  while (i < rows.length && rows[i][0] <= t0) value = read(rows[i++][1]);
  for (let b = 0; b < n; b++) {
    const start = t0 + b * step;
    const end = Math.min(start + step, tEnd);
    if (end <= start) break;
    let cursor = start;
    let area = 0;
    let covered = 0;
    while (i < rows.length && rows[i][0] < end) {
      const t = rows[i][0];
      if (value !== null) {
        area += value * (t - cursor);
        covered += t - cursor;
      }
      cursor = t;
      value = read(rows[i++][1]);
    }
    if (value !== null) {
      area += value * (end - cursor);
      covered += end - cursor;
    }
    if (covered > 0) out[b] = area / covered;
  }
  return out;
}

/** Textzustand am Ende jedes Rasters. */
export function stepText(rows, t0, step, n, tEnd) {
  const out = new Array(n).fill(null);
  let i = 0;
  let value = null;
  for (let b = 0; b < n; b++) {
    const start = t0 + b * step;
    if (start >= tEnd) break;
    const end = Math.min(start + step, tEnd);
    while (i < rows.length && rows[i][0] <= end) {
      const raw = rows[i++][1];
      value = isGap(raw) ? null : String(raw);
    }
    out[b] = value;
  }
  return out;
}

/** Zusammenhängende Stücke ohne Lücke als [[erstes, letztes Raster]]. */
export function segments(vals) {
  const out = [];
  vals.forEach((v, i) => {
    if (v === null) return;
    if (i > 0 && vals[i - 1] !== null) out.at(-1)[1] = i;
    else out.push([i, i]);
  });
  return out;
}

/** Für Ein/Aus-Zustände: Anteil der Zeit "on" (0 bis 1) und Einschaltvorgänge je Raster. */
export function stepBinary(rows, t0, step, n, tEnd) {
  const share = stepSeries(rows, t0, step, n, tEnd, (raw) => (raw === "on" ? 1 : raw === "off" ? 0 : NaN));
  const starts = share.map((v) => (v === null ? null : 0));
  let prev = null;
  for (const [t, raw] of rows) {
    if (raw === "on" && prev === "off" && t > t0) {
      const b = Math.floor((t - t0) / step);
      if (b < n && starts[b] !== null) starts[b] += 1;
    }
    if (raw === "on" || raw === "off") prev = raw;
  }
  return { share, starts };
}

/**
 * Zeitabschnitte, in denen ein Zustand aktiv ist, beschnitten auf t0 bis tEnd.
 * began = der Abschnitt hat innerhalb des Zeitraums begonnen; open = er läuft bei tEnd noch.
 * Kurze Ausfälle des Sensors (nicht verfügbar) trennen einen Abschnitt nicht.
 */
export function episodes(rows, isActive, t0, tEnd) {
  const out = [];
  let start = null;
  for (const [t, raw] of rows) {
    if (isGap(raw) || t >= tEnd) continue;
    const active = Boolean(isActive(raw));
    if (active && start === null) start = t;
    else if (!active && start !== null) {
      if (t > t0) out.push({ start: Math.max(start, t0), end: t, began: start > t0, open: false });
      start = null;
    }
  }
  if (start !== null) out.push({ start: Math.max(start, t0), end: tEnd, began: start > t0, open: true });
  return out;
}

/** Ortszeit mit Zeitzonenversatz, z. B. 2026-11-16T12:05:00+01:00. */
export function isoLocal(ms) {
  const d = new Date(ms);
  const p = (v, l = 2) => String(v).padStart(l, "0");
  const off = -d.getTimezoneOffset();
  const sign = off < 0 ? "-" : "+";
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    + `${sign}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}

export function csvCell(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : "";
  const text = String(v);
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replaceAll('"', '""')}"` : text;
}

export function entryTitle(e) {
  if (e.kind === "alert") return e.title || "Auffällig";
  if (e.kind === "alert_end") return "Wieder in Ordnung";
  if (e.title) return e.title; // Prioritätenliste: „Badheizung eingeschaltet“
  if (e.kind === "switch") {
    if (e.to === "strong") return "Stark angehoben";
    if (e.to === "boost") return e.from === "strong" ? "Zurück auf Anheben" : "Angehoben";
    if (e.to === "setback") return "Abgesenkt";
    if (e.from === "boost" || e.from === "strong") return "Anheben beendet";
    if (e.from === "setback") return "Absenken beendet";
    return "Normalbetrieb";
  }
  return { override: "Handbetrieb", automation: "Automatik", error: "Fehler", reapply: "Erneut gesetzt",
    dhw_start: "Warmwasser nachladen", dhw_end: "Nachladen beendet" }[e.kind] || "Hinweis";
}

const RESULT_TEXT = { sent: "gesendet", simulated: "nur protokolliert", failed: "fehlgeschlagen" };

/**
 * Baut die CSV-Datei: Kopfzeilen mit "#" (Regeln, Zuordnung der Spalten), dann
 * eine Zeile je Raster. Logbuch-Einträge stehen in der Spalte "ereignisse" der
 * Zeile, in deren Raster sie fallen. Leere Zeilen am Anfang und Ende entfallen.
 * columns: [{ name, entity, unit, values: [n Werte] }]
 */
export function buildExport({ version, created, t0, step, n, columns, log, settings }) {
  const events = new Array(n).fill(null);
  for (const e of [...(log || [])].sort((a, b) => a.ts.localeCompare(b.ts))) {
    const t = new Date(e.ts).getTime();
    const b = Math.floor((t - t0) / step);
    if (!(b >= 0 && b < n)) continue;
    const result = RESULT_TEXT[e.result] ? ` [${RESULT_TEXT[e.result]}]` : "";
    const detail = e.detail ? ` (${e.detail})` : "";
    const line = `${isoLocal(t).slice(11, 19)} ${entryTitle(e)}${result}: ${e.text}${detail}`;
    events[b] = events[b] ? `${events[b]} | ${line}` : line;
  }
  const filled = (b) => events[b] !== null || columns.some((col) => col.values[b] !== null && col.values[b] !== undefined);
  let first = 0;
  let last = n - 1;
  while (first < n && !filled(first)) first++;
  while (last >= first && !filled(last)) last--;
  const rowCount = Math.max(0, last - first + 1);

  const meta = [
    "Energy Hub Export",
    `version: ${version}`,
    `erstellt: ${isoLocal(created)}`,
    `von: ${rowCount ? isoLocal(t0 + first * step) : ""}`,
    `bis: ${rowCount ? isoLocal(Math.min(created, t0 + (last + 1) * step)) : ""}`,
    `raster_sekunden: ${step / 1000}`,
    "zeit: Beginn des Rasters in Ortszeit",
    "zahlen: zeitgewichteter Mittelwert im Raster, Dezimalpunkt; leer = kein Wert aufgezeichnet",
    "texte: Zustand am Ende des Rasters",
    "_anteil: Anteil der Zeit im Zustand Ein (0 bis 1); _starts: Einschaltvorgänge im Raster",
    "pv_ueberschuss_w: positiv = Überschuss",
    "regelzustand: normal, boost (angehoben), strong (stark angehoben) oder setback (abgesenkt)",
    "ereignisse: Logbuch-Einträge im Raster, mehrere durch | getrennt",
    ...Object.entries(settings || {}).map(([k, v]) => `einstellung.${k}: ${v ?? ""}`),
    ...columns.map((col) => `spalte.${col.name}: ${col.entity || "nicht hinterlegt"}${col.unit ? ` [${col.unit}]` : ""}`),
  ];
  const lines = meta.map((m) => `# ${m.replace(/[\r\n]+/g, " ")}`);
  lines.push(["zeit", ...columns.map((col) => col.name), "ereignisse"].map(csvCell).join(","));
  for (let b = first; b <= last; b++) {
    lines.push([isoLocal(t0 + b * step), ...columns.map((col) => col.values[b]), events[b]].map(csvCell).join(","));
  }
  return { csv: `\ufeff${lines.join("\r\n")}\r\n`, rows: rowCount, columns: columns.length + 2 };
}

/* ------------------------------------------------------- Effizienz-Export */

/**
 * Läuft über mehrere Zustandsverläufe gleichzeitig und ruft onSegment für jeden
 * Abschnitt auf, in dem sich kein Wert ändert. Abschnitte enden außerdem an den
 * Rastergrenzen. values[i] ist der Rohzustand der i-ten Reihe (null = unbekannt).
 */
export function sweep(series, t0, tEnd, step, onSegment) {
  const k = series.length;
  const idx = new Array(k).fill(0);
  const values = new Array(k).fill(null);
  const advance = (limit) => {
    for (let i = 0; i < k; i++) {
      const rows = series[i];
      while (idx[i] < rows.length && rows[idx[i]][0] <= limit) values[i] = rows[idx[i]++][1];
    }
  };
  advance(t0);
  let cursor = t0;
  while (cursor < tEnd) {
    const bucket = Math.floor((cursor - t0) / step);
    let next = Math.min(tEnd, t0 + (bucket + 1) * step);
    for (let i = 0; i < k; i++) {
      const rows = series[i];
      if (idx[i] < rows.length && rows[idx[i]][0] < next) next = rows[idx[i]][0];
    }
    onSegment(bucket, cursor, next, values);
    advance(next);
    cursor = next;
  }
}

export const EFF_KEYS = [
  "comp", "status", "mode", "outdoor", "flow", "ret", "retTarget", "dhw", "dhwTarget",
  "pEl", "pHeat", "surplus", "heater", "second", "eEl", "eHeat", "eDhw", "eEnv",
  "storage", "fireplace", "lock",
];
const EFF_COUNTERS = ["eEl", "eHeat", "eDhw", "eEnv"];

export const HOUR_HEADER = [
  "zeit", "aussen_c", "vorlauf_lauf_c", "vorlauf_max_c", "ruecklauf_lauf_c", "ruecklauf_soll_c",
  "warmwasser_c", "warmwasser_soll_c", "verdichter_min", "verdichter_starts", "status_min",
  "heizstab_min", "zweiter_waermeerzeuger_min", "strom_aus_leistung_kwh", "waerme_aus_leistung_kwh",
  "strom_zaehler_kwh", "waerme_heizen_zaehler_kwh", "waerme_warmwasser_zaehler_kwh",
  "stromverbrauch_wp_zaehler_kwh", "pv_ueberschuss_kwh", "netzbezug_kwh", "angehoben_min", "stark_angehoben_min", "abgesenkt_min",
  "speicher_c", "kamin_c", "kamin_min", "speicher_bereit_min", "sperre_regenerativ_min", "speicher_entnahmen",
];
export const DRAW_HEADER = [
  "start", "ende", "dauer_min", "speicher_start_c", "speicher_ende_c", "aussen_c", "hinweis",
];
export const CYCLE_HEADER = [
  "start", "ende", "dauer_min", "pause_davor_min", "betriebsart", "status_min", "regelzustand",
  "aussen_c", "vorlauf_c", "vorlauf_max_c", "ruecklauf_c", "warmwasser_start_c", "warmwasser_ende_c",
  "strom_kwh", "waerme_kwh", "heizstab_min", "hinweis",
];

const minutes = (ms) => Math.round(ms / 6000) / 10;
const mean = (pair) => (pair[1] > 0 ? pair[0] / pair[1] : null);
const statusText = (map) => [...map.entries()].sort((a, b) => b[1] - a[1])
  .map(([name, ms]) => `${name}=${minutes(ms)}`).join(";") || null;
const dominant = (map) => [...map.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

/**
 * Wertet die Zustandsverläufe für die Effizienz aus.
 * data: { comp: [[ms, Zustand]], ... } mit den Schlüsseln aus EFF_KEYS (fehlende = nicht hinterlegt)
 * factors: Umrechnung je Schlüssel in W bzw. kWh (z. B. kW -> 1000)
 * Liefert Stundenwerte und eine Zeile je Verdichterlauf.
 */
export function analyseEfficiency(data, factors, t0, tEnd, step = 3600e3, opts = {}) {
  const regen = opts.regen || (() => false);
  const fireOn = opts.fireplaceOnC ?? null;
  const readyFixed = opts.storageReadyC ?? null;
  const readyDelta = opts.storageReadyDeltaK ?? null;
  const I = Object.fromEntries(EFF_KEYS.map((key, i) => [key, i]));
  const series = EFF_KEYS.map((key) => data[key] || []);
  const has = Object.fromEntries(EFF_KEYS.map((key) => [key, Boolean(data[key])]));
  const num = (values, key) => {
    const raw = values[I[key]];
    if (isGap(raw)) return null;
    const v = Number(raw) * (factors?.[key] ?? 1);
    return Number.isFinite(v) ? v : null;
  };
  const add = (pair, v, dt) => {
    if (v === null) return;
    pair[0] += v * dt;
    pair[1] += dt;
  };
  const n = Math.max(0, Math.ceil((tEnd - t0) / step));
  const hours = Array.from({ length: n }, () => ({
    outdoor: [0, 0], dhw: [0, 0], retTarget: [0, 0], dhwTarget: [0, 0], flowOn: [0, 0], retOn: [0, 0],
    flowMax: null, compMs: null, starts: null, status: new Map(), heaterMs: null, secondMs: null,
    elWh: null, heatWh: null, pvWh: null, gridWh: null, boostMs: null, strongMs: null, setbackMs: null, end: {}, first: {},
    storage: [0, 0], fireplace: [0, 0], fireMs: null, readyMs: null, drawMs: null, draws: null,
  }));
  const draws = [];
  let draw = null;
  let drawState = null;
  const closeDraw = (end, note) => {
    const d = draw;
    draw = null;
    draws.push([
      isoLocal(d.start), isoLocal(end), minutes(end - d.start), d.storageStart, d.storageEnd, mean(d.outdoor),
      [d.note, note].filter(Boolean).join("; ") || null,
    ]);
  };
  const cycles = [];
  let cycle = null;
  let compState = null;
  let lastEnd = null;

  const closeCycle = (end, note) => {
    const c = cycle;
    cycle = null;
    lastEnd = end;
    cycles.push([
      isoLocal(c.start), isoLocal(end), minutes(end - c.start),
      c.pause === null ? null : minutes(c.pause), dominant(c.status), statusText(c.status), dominant(c.mode),
      mean(c.outdoor), mean(c.flow), c.flowMax, mean(c.ret), c.dhwStart, c.dhwEnd,
      c.elWh === null ? null : c.elWh / 1000, c.heatWh === null ? null : c.heatWh / 1000,
      c.heaterMs === null ? null : minutes(c.heaterMs), [c.note, note].filter(Boolean).join("; ") || null,
    ]);
  };

  sweep(series, t0, tEnd, step, (b, a, e, values) => {
    const dt = e - a;
    const h = hours[b];
    const raw = values[I.comp];
    if (raw === "on" || raw === "off") {
      if (raw === "on" && !cycle) {
        if (compState === "off") h.starts = (h.starts ?? 0) + 1;
        cycle = {
          start: a, pause: lastEnd === null ? null : a - lastEnd, note: compState === null ? "Beginn vor dem Exportzeitraum" : null,
          outdoor: [0, 0], flow: [0, 0], ret: [0, 0], flowMax: null, status: new Map(), mode: new Map(),
          dhwStart: null, dhwEnd: null, elWh: null, heatWh: null, heaterMs: null,
        };
      }
      if (raw === "off" && cycle) closeCycle(a, null);
      compState = raw;
    }
    const on = compState === "on";
    if (compState !== null) {
      h.compMs = (h.compMs ?? 0) + (on ? dt : 0);
      h.starts ??= 0;
    }
    const outdoor = num(values, "outdoor");
    const flow = num(values, "flow");
    const ret = num(values, "ret");
    const dhw = num(values, "dhw");
    const pEl = num(values, "pEl");
    const pHeat = num(values, "pHeat");
    const surplus = num(values, "surplus");
    const status = values[I.status];
    const mode = values[I.mode];
    const heater = values[I.heater];
    const second = values[I.second];

    add(h.outdoor, outdoor, dt);
    add(h.dhw, dhw, dt);
    add(h.retTarget, num(values, "retTarget"), dt);
    add(h.dhwTarget, num(values, "dhwTarget"), dt);
    if (!isGap(status)) h.status.set(status, (h.status.get(status) || 0) + dt);
    if (heater === "on" || heater === "off") h.heaterMs = (h.heaterMs ?? 0) + (heater === "on" ? dt : 0);
    if (second === "on" || second === "off") h.secondMs = (h.secondMs ?? 0) + (second === "on" ? dt : 0);
    if (pEl !== null) h.elWh = (h.elWh ?? 0) + (pEl * dt) / 3.6e6;
    if (pHeat !== null) h.heatWh = (h.heatWh ?? 0) + (pHeat * dt) / 3.6e6;
    if (surplus !== null) {
      h.pvWh = (h.pvWh ?? 0) + (Math.max(0, surplus) * dt) / 3.6e6;
      h.gridWh = (h.gridWh ?? 0) + (Math.max(0, -surplus) * dt) / 3.6e6;
    }
    if (!isGap(mode)) {
      h.boostMs = (h.boostMs ?? 0) + (RAISED.includes(mode) ? dt : 0);
      h.strongMs = (h.strongMs ?? 0) + (mode === "strong" ? dt : 0);
      h.setbackMs = (h.setbackMs ?? 0) + (mode === "setback" ? dt : 0);
    }
    const storage = num(values, "storage");
    const fireplace = num(values, "fireplace");
    const lock = values[I.lock];
    add(h.storage, storage, dt);
    add(h.fireplace, fireplace, dt);
    if (fireplace !== null && fireOn !== null) h.fireMs = (h.fireMs ?? 0) + (fireplace >= fireOn ? dt : 0);
    if (storage !== null && readyFixed !== null) {
      // Bereit wie im Regler: Rücklaufsoll plus Differenz, sonst die feste Ersatz-Schwelle
      const target = readyDelta === null ? null : num(values, "retTarget");
      const limit = target === null ? readyFixed : target + readyDelta;
      h.readyMs = (h.readyMs ?? 0) + (storage >= limit ? dt : 0);
    }
    if (!isGap(lock)) {
      const active = Boolean(regen(lock));
      if (active && !draw) {
        if (drawState === false) h.draws = (h.draws ?? 0) + 1;
        draw = {
          start: a, storageStart: null, storageEnd: null, outdoor: [0, 0],
          note: drawState === null ? "Beginn vor dem Exportzeitraum" : null,
        };
      }
      if (!active && draw) closeDraw(a, null);
      drawState = active;
    }
    if (drawState !== null) {
      h.drawMs = (h.drawMs ?? 0) + (drawState ? dt : 0);
      h.draws ??= 0;
    }
    if (draw) {
      add(draw.outdoor, outdoor, dt);
      if (storage !== null) {
        draw.storageStart ??= storage;
        draw.storageEnd = storage;
      }
    }
    for (const key of EFF_COUNTERS) {
      const v = num(values, key);
      if (v === null) continue;
      h.first[key] ??= v;
      h.end[key] = v;
    }
    if (on) {
      add(h.flowOn, flow, dt);
      add(h.retOn, ret, dt);
      if (flow !== null) h.flowMax = h.flowMax === null ? flow : Math.max(h.flowMax, flow);
    }
    if (on && cycle) {
      const c = cycle;
      add(c.outdoor, outdoor, dt);
      add(c.flow, flow, dt);
      add(c.ret, ret, dt);
      if (flow !== null) c.flowMax = c.flowMax === null ? flow : Math.max(c.flowMax, flow);
      if (!isGap(status)) c.status.set(status, (c.status.get(status) || 0) + dt);
      if (!isGap(mode)) c.mode.set(mode, (c.mode.get(mode) || 0) + dt);
      if (dhw !== null) {
        c.dhwStart ??= dhw;
        c.dhwEnd = dhw;
      }
      if (pEl !== null) c.elWh = (c.elWh ?? 0) + (pEl * dt) / 3.6e6;
      if (pHeat !== null) c.heatWh = (c.heatWh ?? 0) + (pHeat * dt) / 3.6e6;
      if (heater === "on" || heater === "off") c.heaterMs = (c.heaterMs ?? 0) + (heater === "on" ? dt : 0);
    }
  });
  if (cycle) closeCycle(tEnd, "läuft bei Exportende noch");
  if (draw) closeDraw(tEnd, "läuft bei Exportende noch");

  const delta = (b, key) => {
    const end = hours[b].end[key];
    const before = b > 0 ? hours[b - 1].end[key] ?? hours[b].first[key] : hours[b].first[key];
    if (end === undefined || before === undefined) return null;
    // Zähler auf 0 zurückgesetzt (etwa eine Stromklemme jeden Monat): zählt ab 0 weiter.
    return end < before ? end : end - before;
  };
  const kwh = (wh) => (wh === null ? null : wh / 1000);
  const min = (ms) => (ms === null ? null : minutes(ms));
  const hourRows = hours.map((h, b) => [
    isoLocal(t0 + b * step), mean(h.outdoor), mean(h.flowOn), h.flowMax, mean(h.retOn), mean(h.retTarget),
    mean(h.dhw), mean(h.dhwTarget), min(h.compMs), h.starts, statusText(h.status),
    min(h.heaterMs), min(h.secondMs), kwh(h.elWh), kwh(h.heatWh),
    delta(b, "eEl"), delta(b, "eHeat"), delta(b, "eDhw"), delta(b, "eEnv"),
    kwh(h.pvWh), kwh(h.gridWh), min(h.boostMs), min(h.strongMs), min(h.setbackMs),
    mean(h.storage), mean(h.fireplace), min(h.fireMs), min(h.readyMs), min(h.drawMs), h.draws,
  ]);
  return { hourRows, cycleRows: cycles, drawRows: draws, has };
}

/** CSV mit drei Tabellen: Stundenwerte, Verdichterläufe, Speicherentnahmen. Leere Stunden am Rand entfallen. */
export function buildEfficiencyExport({ version, created, t0, step, analysis, settings, entities }) {
  const { hourRows, cycleRows, drawRows = [] } = analysis;
  const filled = (row) => row.slice(1).some((v) => v !== null && v !== undefined);
  let first = 0;
  let last = hourRows.length - 1;
  while (first <= last && !filled(hourRows[first])) first++;
  while (last >= first && !filled(hourRows[last])) last--;
  const rows = hourRows.slice(first, last + 1);
  const meta = [
    "Energy Hub Effizienz-Export",
    `version: ${version}`,
    `erstellt: ${isoLocal(created)}`,
    `von: ${rows.length ? isoLocal(t0 + first * step) : ""}`,
    `bis: ${rows.length ? isoLocal(Math.min(created, t0 + (last + 1) * step)) : ""}`,
    "aufbau: drei Tabellen, jede beginnt mit einer Zeile '# tabelle: name'",
    "zahlen: Dezimalpunkt; leer = kein Wert aufgezeichnet oder Sensor nicht hinterlegt",
    "mittelwerte: zeitgewichtet; _lauf_ = nur während der Verdichter läuft",
    "_min: Minuten in der Stunde; status_min: Minuten je Betriebsstatus als name=minuten, getrennt durch ;",
    "strom_aus_leistung_kwh, waerme_aus_leistung_kwh: aus den Leistungs-Sensoren aufsummiert",
    "_zaehler_kwh: Zunahme des Zähler-Sensors in der Stunde",
    "pv_ueberschuss_kwh: aufsummierter positiver Anteil des Überschuss-Sensors; netzbezug_kwh: aufsummierter negativer Anteil",
    "angehoben_min: beide Stufen zusammen; stark_angehoben_min: davon die zweite Stufe",
    "verdichterlaeufe: eine Zeile je Lauf; betriebsart = Betriebsstatus mit dem größten Zeitanteil; strom_kwh und waerme_kwh aus den Leistungs-Sensoren",
    "kamin_min: Minuten mit Kamin über der Schwelle",
    "speicher_bereit_min: Minuten mit Speicher mindestens einstellung.storage_ready_delta_k über ruecklauf_soll; ohne Rücklaufsoll gilt einstellung.storage_ready_c",
    "sperre_regenerativ_min: Minuten, in denen die Wärmepumpe gesperrt war, weil der Speicher liefert; speicher_entnahmen: Beginne solcher Abschnitte",
    "speicherentnahmen: eine Zeile je Abschnitt mit Sperre Regenerativ. Wärme aus dem Speicher steht nicht in den Wärmemengen der Wärmepumpe",
    ...Object.entries(entities || {}).map(([k, v]) => `entitaet.${k}: ${v || "nicht hinterlegt"}`),
    ...Object.entries(settings || {}).map(([k, v]) => `einstellung.${k}: ${v ?? ""}`),
  ];
  const line = (cells) => cells.map(csvCell).join(",");
  const lines = [
    ...meta.map((m) => `# ${m.replace(/[\r\n]+/g, " ")}`),
    "# tabelle: stundenwerte",
    line(HOUR_HEADER), ...rows.map(line),
    "",
    "# tabelle: verdichterlaeufe",
    line(CYCLE_HEADER), ...cycleRows.map(line),
    "",
    "# tabelle: speicherentnahmen",
    line(DRAW_HEADER), ...drawRows.map(line),
  ];
  return { csv: `\ufeff${lines.join("\r\n")}\r\n`, rows: rows.length, cycles: cycleRows.length, draws: drawRows.length };
}

/* ----------------------------------------------------------------- Strom */

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const fmtPct = (v) => (isNum(v) ? `${nf0.format(v * 100)} %` : "–");
const fmtDur = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} min` : `${Math.round(min)} min`);

/** Erstes und letztes Raster, das eine Zeile ab t mit der Dauer dur überdeckt. */
function rowSpan(t, dur, t0, step) {
  const a = Math.floor((t - t0) / step);
  return [a, dur > step ? Math.ceil((t + dur - t0) / step) - 1 : a];
}

/**
 * Verteilt Statistik-Zeilen [[Startzeit, Mittelwert, Dauer?]] auf ein festes Raster.
 * Ist eine Zeile länger als das Raster (ein Stundenwert im 5-Minuten-Raster), gilt sie in jedem Raster, das sie überdeckt.
 */
export function rowsToGrid(rows, t0, step, n) {
  const sum = new Array(n).fill(0);
  const cnt = new Array(n).fill(0);
  for (const [t, v, dur = 0] of rows) {
    if (!isNum(v)) continue;
    const [a, z] = rowSpan(t, dur, t0, step);
    for (let b = Math.max(0, a); b <= Math.min(n - 1, z); b++) {
      sum[b] += v;
      cnt[b] += 1;
    }
  }
  return sum.map((total, b) => (cnt[b] ? total / cnt[b] : null));
}

/**
 * Verlauf eines Sensors im Raster, gerechnet wie im Regler: zeitgewichtet, und ohne Wert des
 * Sensors (nicht verfügbar) bleibt eine Lücke, statt den letzten Wert fortzuschreiben.
 * stats: Zeilen der Statistik [[Beginn, Mittelwert, Dauer]], falls vorhanden, sonst zählt der
 * Verlauf raw [[Zeit, Rohzustand]]. Die Statistik hinkt etwas nach: Fehlen am Ende höchstens
 * zwei Raster bis tEnd, gilt dort der letzte Wert.
 */
export function historyGrid(stats, raw, t0, step, n, tEnd, factor = 1) {
  const out = stats?.length ? rowsToGrid(stats, t0, step, n) : stepSeries(raw || [], t0, step, n, tEnd);
  if (stats?.length) {
    const end = Math.min(n - 1, Math.ceil((tEnd - t0) / step) - 1);
    let last = end;
    while (last >= 0 && out[last] === null) last--;
    if (last >= 0 && end - last <= 2) for (let b = last + 1; b <= end; b++) out[b] = out[last];
  }
  return out.map((v) => (v === null ? null : v * factor));
}

/**
 * Zunahme eines Zählers je Raster als mittlere Leistung in Watt.
 * rows: [[Beginn ms, Zunahme, Dauer?]] aus der Statistik (Typ "change"); factor rechnet in kWh um.
 * Die Zunahme einer längeren Zeile verteilt sich gleichmäßig auf die überdeckten Raster.
 */
export function counterPower(rows, t0, step, n, factor = 1) {
  const out = new Array(n).fill(null);
  for (const [t, change, dur = 0] of rows) {
    if (!isNum(change)) continue;
    const [a, z] = rowSpan(t, dur, t0, step);
    const share = (Math.max(0, change) * factor) / (z - a + 1);
    for (let b = Math.max(0, a); b <= Math.min(n - 1, z); b++) out[b] = (out[b] ?? 0) + share;
  }
  return out.map((kwh) => (kwh === null ? null : (kwh * 3.6e9) / step));
}

/**
 * Was die Wärmepumpe gerade zieht, wie die Regelung es rechnet: Mit Verdichter-Sensor zählt
 * die Leistung nur, solange er läuft. Manche Wärmepumpen (Dimplex, Register 377) rechnen ihre
 * Leistung nur aus und zeigen im Stillstand weiter mehrere Hundert Watt.
 */
export function heatPumpPower(powerW, compressorState) {
  if (powerW === null || powerW === undefined) return null;
  if (compressorState === undefined) return powerW;
  return ["on", "true", "an", "1"].includes(String(compressorState).toLowerCase()) ? powerW : 0;
}

/**
 * PV-Überschuss zum Anzeigen: nie unter 0. Ein negativer Wert des Sensors ist Netzbezug;
 * die Regelung rechnet weiter mit dem echten Wert, der Export auch.
 */
export function shownSurplus(v) {
  return isNum(v) ? Math.max(0, v) : null;
}

/** So weit darf ein zweiter Tipp neben der Ablesung liegen, damit er sie schließt (Pixel). */
export const TAP_CLOSE_PX = 14;
/** Höhe des Kopfs, unter dem das Kästchen der Ablesung sichtbar bleiben soll (Pixel). */
const READOUT_HEAD_PX = 72;

/**
 * Ablesung in Diagrammen. Maus: Sie folgt dem Zeiger und geht beim Verlassen weg. Finger: Ein Tipp
 * zeigt sie, und sie bleibt stehen; waagrecht wischen verschiebt sie, ein Tipp auf dieselbe Stelle
 * oder neben das Diagramm schließt sie. Nach dem Neuzeichnen steht sie wieder an derselben Uhrzeit.
 * g: { n, t0, step } Raster; at(px): Raster an dieser Stelle oder null; x(i): Mitte des Rasters in px;
 * show(i) zeichnet und liefert false, wenn es dort nichts gibt; hide() blendet aus. tip: das Kästchen
 * mit den Werten; es rückt auf die Höhe des Fingers und in den sichtbaren Teil hoher Diagramme.
 */
export function bindReadout(host, { g, at, x, show, hide, tip = null }) {
  const px = (ev) => ev.clientX - host.getBoundingClientRect().left;
  const place = () => {
    if (!tip) return;
    const rect = host.getBoundingClientRect();
    const top = Math.max(4, READOUT_HEAD_PX - rect.top);
    const wish = isNum(host.readoutY) ? host.readoutY - tip.offsetHeight / 2 : top;
    tip.style.top = `${Math.max(top, Math.min(wish, rect.height - tip.offsetHeight))}px`;
  };
  const close = () => { host.readoutAt = null; host.readoutY = null; hide(); };
  const open = (i, keep) => {
    if (i === null || show(i) === false) { close(); return; }
    host.readoutAt = keep ? g.t0 + (i + 0.5) * g.step : null;
    place();
  };
  let press = null;
  host.onpointerdown = (ev) => {
    if (ev.pointerType === "mouse") { open(at(px(ev)), false); return; }
    press = { x: px(ev), y: ev.clientY - host.getBoundingClientRect().top, moved: false };
  };
  host.onpointermove = (ev) => {
    if (ev.pointerType === "mouse") { open(at(px(ev)), false); return; }
    if (!press) return;
    if (Math.abs(px(ev) - press.x) > 8) press.moved = true;
    if (!press.moved || at(px(ev)) === null) return;
    host.readoutY = press.y;
    open(at(px(ev)), true);
  };
  host.onpointerup = (ev) => {
    if (ev.pointerType === "mouse" || !press) return;
    const tapped = !press.moved;
    press = null;
    if (!tapped) return;
    const i = at(px(ev));
    const shown = isNum(host.readoutAt) ? Math.floor((host.readoutAt - g.t0) / g.step) : null;
    if (i === null || (shown !== null && (shown === i || Math.abs(x(shown) - px(ev)) <= TAP_CLOSE_PX))) close();
    else {
      host.readoutY = ev.clientY - host.getBoundingClientRect().top;
      open(i, true);
    }
  };
  host.onpointercancel = () => { press = null; };
  host.onpointerleave = (ev) => { if (ev.pointerType === "mouse") close(); };
  if (isNum(host.readoutAt)) {
    const i = Math.floor((host.readoutAt - g.t0) / g.step);
    if (i >= 0 && i < g.n) open(i, true);
    else close();
  }
}

/** Ist ein PV-Überschuss hinterlegt, als eigener Sensor oder aus dem Netzanschluss gerechnet? */
export function hasSurplus(snap) {
  return Boolean(snap?.surplus_parts?.length);
}

/**
 * PV-Überschuss je Raster aus seinen Teilen (in W, mit Vorzeichen): zuerst der Netzanschluss oder
 * der eigene Sensor, dann Wallbox und andere Geräte. Ohne den ersten Wert bleibt eine Lücke, ein
 * fehlendes Gerät zählt als 0, wie im Regler.
 */
export function surplusSeries(grids) {
  const [main, ...added] = grids;
  return main.map((v, i) => (v === null ? null : added.reduce((sum, g) => sum + (g[i] ?? 0), v)));
}

/**
 * Dasselbe für Verlaufszeilen [[Zeit, Rohzustand]] mit je einem Faktor: eine gemeinsame Reihe in W,
 * mit einer Zeile bei jeder Änderung eines Teils.
 */
export function mergeSurplusRows(parts) {
  const events = parts.flatMap(({ rows, factor }, p) => rows.map(([t, s]) => {
    const v = isGap(s) ? NaN : Number(s);
    return [t, p, Number.isFinite(v) ? v * factor : null];
  }));
  events.sort((a, b) => a[0] - b[0]);
  const now = parts.map(() => null);
  const out = [];
  events.forEach(([t, p, v], i) => {
    now[p] = v;
    if (i + 1 < events.length && events[i + 1][0] === t) return;
    out.push([t, now[0] === null ? "unavailable" : String(now.reduce((sum, x) => sum + (x ?? 0), 0))]);
  });
  return out;
}

/** Endet das Anheben nach dem Überschuss ohne Akku? Nur mit hinterlegter Leistung der Batterie. */
export function usesBalance(settings, entities) {
  return Boolean(settings?.off_without_battery && entities?.ent_battery_power);
}

/**
 * Überschuss ohne Akku je Raster: Überschuss plus Ladeleistung des Akkus (Entladen negativ).
 * Fehlt der Wert des Akkus, zählt der Überschuss, so wie im Regler.
 */
export function balanceSeries(surplus, charge) {
  return surplus.map((v, i) => (v === null ? null : v + (charge?.[i] ?? 0)));
}

/**
 * Für die Wärmepumpe übrig je Raster, so wie die Regelung einschaltet: Überschuss plus Leistung
 * der Wärmepumpe; Entladen des Akkus zählt nicht als übrig (charge: Laden positiv). Fehlt ein
 * Wert der Wärmepumpe oder des Akkus, zählt er als 0, wie im Regler.
 */
export function availableSeries(surplus, wp, charge) {
  return surplus.map((v, i) => (v === null ? null : v + (wp?.[i] ?? 0) + Math.min(0, charge?.[i] ?? 0)));
}

/**
 * Woher der Strom der Wärmepumpe kam, in kWh, über die Raster i0 bis i1 einer Bilanz
 * (energyBalance). Vorsichtig gerechnet: Was das Haus gerade aus dem Netz bezog, zählt zuerst
 * bei der Wärmepumpe, danach Strom aus dem Akku; erst der Rest gilt als Solarstrom. Raster ohne
 * Netzwert bleiben außen vor. modes (optional, je Raster) trennt die Zeit, in der angehoben war.
 * Liefert { wp, pv, bat, grid, raised: { wp, pv, bat, grid, min } }, null, wo nichts bekannt ist.
 */
export function heatPumpSupply(bal, stepMs, i0 = 0, i1 = bal.wp.length, modes = null) {
  const factor = stepMs / 3.6e9;
  const zero = () => ({ wp: null, pv: null, bat: null, grid: null });
  const all = zero();
  const raised = { ...zero(), min: modes ? 0 : null };
  const add = (sum, key, v) => { sum[key] = (sum[key] ?? 0) + v * factor; };
  for (let b = Math.max(0, i0); b < Math.min(bal.wp.length, i1); b++) {
    const up = Boolean(modes && RAISED.includes(modes[b]));
    if (up) raised.min += stepMs / 60000;
    const wp = bal.wp[b];
    if (!isNum(wp) || !isNum(bal.imp[b])) continue;
    const grid = Math.min(wp, bal.imp[b]);
    const bat = Math.min(wp - grid, bal.dis[b] ?? 0);
    const parts = { wp, grid, bat, pv: wp - grid - bat };
    for (const [key, v] of Object.entries(parts)) {
      add(all, key, v);
      if (up) add(raised, key, v);
    }
  }
  return { ...all, raised };
}

/** Herkunft als Text: „3,1 kWh vom Dach, 0,4 aus dem Akku, 1,2 aus dem Netz“. */
export function supplyText(sup, withBattery = true) {
  if (!isNum(sup?.wp)) return "";
  const parts = [`${nf1.format(sup.pv)} kWh vom Dach`];
  if (withBattery) parts.push(`${nf1.format(sup.bat)} aus dem Akku`);
  parts.push(`${nf1.format(sup.grid)} aus dem Netz`);
  return parts.join(", ");
}

/**
 * Strombilanz je Raster aus den Leistungs-Sensoren (alles in Watt).
 * raw: { grid, pv, battery, house, wp, wallbox, consumers: [..] } als gleich lange Reihen, null = unbekannt.
 * Liefert Bezug/Einspeisung, Laden/Entladen, Verbrauch und woher der Verbrauch gedeckt wurde.
 * Ohne eigenen Verbrauchs-Sensor gilt: Verbrauch = PV + Bezug - Einspeisung + Entladen - Laden.
 * Aus Zählern (counterPower) können impE, expE, pvE, chgE und disE kommen; wo sie einen Wert haben,
 * gelten sie statt der Leistung.
 */
export function energyBalance(raw, signs = {}) {
  const lists = [raw.grid, raw.pv, raw.battery, raw.house, raw.wp, raw.wallbox, raw.impE, raw.expE, raw.pvE,
    raw.chgE, raw.disE, ...(raw.consumers || [])];
  const n = Math.max(0, ...lists.filter(Boolean).map((a) => a.length));
  const gs = signs.gridSign === "export_positive" ? -1 : 1;
  const bs = signs.batterySign === "charge_positive" ? -1 : 1;
  const at = (arr, b) => (arr && isNum(arr[b]) ? arr[b] : null);
  const pos = (v) => (v === null ? null : Math.max(0, v));
  const keys = ["imp", "exp", "pv", "dis", "chg", "cons", "fromPv", "fromBat", "fromGrid", "wp", "wallbox", "small", "rest"];
  const out = Object.fromEntries(keys.map((k) => [k, new Array(n).fill(null)]));
  out.consumers = (raw.consumers || []).map(() => new Array(n).fill(null));
  for (let b = 0; b < n; b++) {
    const g = at(raw.grid, b);
    const bt = at(raw.battery, b);
    const imp = pos(at(raw.impE, b)) ?? pos(g === null ? null : gs * g);
    const exp = pos(at(raw.expE, b)) ?? pos(g === null ? null : -gs * g);
    const pv = pos(at(raw.pvE, b)) ?? pos(at(raw.pv, b));
    const dis = pos(at(raw.disE, b)) ?? pos(bt === null ? null : bs * bt);
    const chg = pos(at(raw.chgE, b)) ?? pos(bt === null ? null : -bs * bt);
    let cons = pos(at(raw.house, b));
    if (cons === null && (imp !== null || pv !== null || dis !== null)) {
      cons = Math.max(0, (pv ?? 0) + (imp ?? 0) - (exp ?? 0) + (dis ?? 0) - (chg ?? 0));
    }
    const wp = pos(at(raw.wp, b));
    const wallbox = pos(at(raw.wallbox, b));
    let small = null;
    (raw.consumers || []).forEach((arr, i) => {
      const v = pos(at(arr, b));
      out.consumers[i][b] = v;
      if (v !== null) small = (small ?? 0) + v;
    });
    out.imp[b] = imp;
    out.exp[b] = exp;
    out.pv[b] = pv;
    out.dis[b] = dis;
    out.chg[b] = chg;
    out.cons[b] = cons;
    out.wp[b] = wp;
    out.wallbox[b] = wallbox;
    out.small[b] = small;
    if (cons !== null) {
      const fromBat = Math.min(dis ?? 0, cons);
      const fromGrid = Math.min(imp ?? 0, cons - fromBat);
      out.fromBat[b] = fromBat;
      out.fromGrid[b] = fromGrid;
      out.fromPv[b] = Math.max(0, cons - fromBat - fromGrid);
      out.rest[b] = Math.max(0, cons - (wp ?? 0) - (wallbox ?? 0) - (small ?? 0));
    }
  }
  return out;
}

/**
 * Energie in kWh über die Raster i0 bis i1, dazu Eigenverbrauch und Autarkie.
 * Eigenverbrauch = Anteil des Solarstroms, der nicht eingespeist wurde.
 * Autarkie = Anteil des Verbrauchs, der nicht aus dem Netz kam.
 */
export function energyTotals(bal, stepMs, i0 = 0, i1 = bal.cons.length) {
  const factor = stepMs / 3.6e9;
  const sum = (arr) => {
    let total = 0;
    let known = false;
    for (let b = Math.max(0, i0); b < Math.min(arr.length, i1); b++) {
      if (!isNum(arr[b])) continue;
      total += arr[b];
      known = true;
    }
    return known ? total * factor : null;
  };
  const t = {};
  for (const key of ["imp", "exp", "pv", "dis", "chg", "cons", "fromPv", "fromBat", "fromGrid", "wp", "wallbox", "small", "rest"]) {
    t[key] = sum(bal[key]);
  }
  t.consumers = bal.consumers.map(sum);
  t.selfUse = t.pv > 0 && t.exp !== null ? clamp01((t.pv - t.exp) / t.pv) : null;
  t.autarky = t.cons > 0 && t.imp !== null ? clamp01(1 - t.imp / t.cons) : null;
  return t;
}

/** Für einen Tag: je Stunde, woher der Verbrauch kam (kWh), dazu die PV-Erzeugung. */
export function hourlyMix(bal, t0, stepMs, dayStart) {
  const hours = Array.from({ length: 24 }, () => ({ fromPv: 0, fromBat: 0, fromGrid: 0, pv: 0, known: false }));
  const factor = stepMs / 3.6e9;
  for (let b = 0; b < bal.cons.length; b++) {
    const t = t0 + b * stepMs;
    if (t < dayStart || t >= dayStart + 86400e3 || bal.cons[b] === null) continue;
    const h = hours[Math.min(23, Math.floor((t - dayStart) / 3600e3))];
    h.known = true;
    h.fromPv += bal.fromPv[b] * factor;
    h.fromBat += bal.fromBat[b] * factor;
    h.fromGrid += bal.fromGrid[b] * factor;
    h.pv += (bal.pv[b] ?? 0) * factor;
  }
  return hours;
}

/**
 * Auffälligkeiten beim Strom aus der Bilanz eines Zeitraums (gedacht für 7 Tage).
 * Jede Aussage nennt ihre Zahlen. tone: "warn" = fällt auf, "good" = läuft gut, "info" = zur Einordnung.
 * names: { consumers: [..], wallbox: "Wallbox" }
 */
export function powerFindings(bal, soc, names, stepMs, t0) {
  const out = [];
  const n = bal.cons.length;
  const total = energyTotals(bal, stepMs);
  const factor = stepMs / 3.6e9;
  const kwh = (v) => `${nf1.format(v)} kWh`;
  if (!(total.cons > 0)) return out;

  if (total.autarky !== null) {
    out.push(total.autarky >= 0.6
      ? { tone: "good", area: "Strom", title: "Das Haus versorgt sich überwiegend selbst",
          text: `${fmtPct(total.autarky)} des Verbrauchs kamen vom Dach oder aus der Batterie. Aus dem Netz kamen ${kwh(total.imp)} von ${kwh(total.cons)}.` }
      : { tone: "info", area: "Strom", title: `Autarkie ${fmtPct(total.autarky)}`,
          text: `Von ${kwh(total.cons)} Verbrauch kamen ${kwh(total.imp)} aus dem Netz.` });
  }
  if (total.selfUse !== null && total.pv >= 1) {
    if (total.selfUse >= 0.8) {
      out.push({ tone: "good", area: "Strom", title: "Fast aller Solarstrom bleibt im Haus",
        text: `Von ${kwh(total.pv)} vom Dach wurden ${fmtPct(total.selfUse)} selbst genutzt oder gespeichert.` });
    } else if (total.selfUse < 0.5) {
      out.push({ tone: "warn", area: "Strom", title: "Viel Solarstrom geht ins Netz",
        text: `Von ${kwh(total.pv)} vom Dach wurden ${kwh(total.exp)} eingespeist. Selbst genutzt wurden ${fmtPct(total.selfUse)}.` });
    }
  }

  // Batterie: Einspeisung trotz Platz, Netzbezug trotz Ladung
  if (soc && total.exp !== null && total.imp !== null) {
    let exportLow = 0;
    let importHigh = 0;
    for (let b = 0; b < n; b++) {
      if (!isNum(soc[b])) continue;
      if (soc[b] < 95) exportLow += (bal.exp[b] ?? 0) * factor;
      if (soc[b] > 20) importHigh += (bal.imp[b] ?? 0) * factor;
    }
    if (exportLow >= 1 && exportLow >= 0.2 * total.exp) {
      out.push({ tone: "warn", area: "Strom", title: "Eingespeist, obwohl die Batterie nicht voll war",
        text: `${kwh(exportLow)} gingen ins Netz, während der Ladestand unter 95 % lag. Das passiert, wenn mehr Überschuss da ist, als die Batterie aufnehmen kann, oder wenn ihre Regelung nachhinkt.` });
    }
    if (importHigh >= 1 && importHigh >= 0.2 * total.imp) {
      out.push({ tone: "warn", area: "Strom", title: "Netzbezug, obwohl die Batterie geladen war",
        text: `${kwh(importHigh)} kamen aus dem Netz, während der Ladestand über 20 % lag. Das passiert, wenn große Verbraucher mehr ziehen, als die Batterie abgeben kann.` });
    }
  }

  // Grundlast: Verbrauch nachts ohne Wärmepumpe und Wallbox
  const night = [];
  for (let b = 0; b < n; b++) {
    const hour = new Date(t0 + b * stepMs).getHours();
    if (hour < 1 || hour >= 5 || bal.cons[b] === null) continue;
    night.push(Math.max(0, bal.cons[b] - (bal.wp[b] ?? 0) - (bal.wallbox[b] ?? 0)));
  }
  if (night.length >= 12) {
    night.sort((a, b) => a - b);
    const base = night[Math.floor(night.length / 2)];
    out.push({ tone: "info", area: "Strom", title: `Grundlast nachts ${nf0.format(base)} W`,
      text: `Zwischen 1 und 5 Uhr braucht das Haus ohne Wärmepumpe und Wallbox im Mittel ${nf0.format(base)} W. Über den Tag sind das ${kwh((base * 24) / 1000)}.` });
  }

  // Wärmepumpe: woher ihr Strom kam, vorsichtig gerechnet (siehe heatPumpSupply)
  const sup = heatPumpSupply(bal, stepMs);
  if (total.wp >= 1 && sup.wp > 0) {
    const share = clamp01(sup.pv / sup.wp);
    out.push({ tone: share >= 0.5 ? "good" : "info", area: "Strom",
      title: share >= 0.5 ? "Die Wärmepumpe läuft überwiegend mit Solarstrom" : `Wärmepumpe: ${fmtPct(share)} Solarstrom`,
      text: `Die Wärmepumpe brauchte ${kwh(sup.wp)}, das sind ${fmtPct(total.wp / total.cons)} des Verbrauchs: ${supplyText(sup, bal.dis.some(isNum))}. Was das Haus zugleich aus Netz oder Akku bezog, zählt zuerst bei der Wärmepumpe.` });
  }

  // Einzelne Verbraucher, die überwiegend mit Netzstrom laufen, obwohl Solarstrom eingespeist wurde
  const single = [
    ...(names?.consumers || []).map((name, i) => ({ name, arr: bal.consumers[i], e: total.consumers[i] })),
    ...(total.wallbox !== null ? [{ name: names?.wallbox || "Wallbox", arr: bal.wallbox, e: total.wallbox }] : []),
  ];
  const flagged = [];
  for (const c of single) {
    if (!(c.e >= 1) || !(total.exp > 0)) continue;
    let fromGrid = 0;
    for (let b = 0; b < n; b++) fromGrid += Math.min(c.arr[b] ?? 0, bal.imp[b] ?? 0) * factor;
    const share = clamp01(fromGrid / c.e);
    if (share >= 0.6 && total.exp >= 0.5 * c.e) flagged.push({ ...c, share });
  }
  flagged.sort((a, b) => b.e * b.share - a.e * a.share);
  for (const c of flagged.slice(0, 3)) {
    out.push({ tone: "warn", area: "Strom", title: `${c.name} läuft meist mit Netzstrom`,
      text: `${kwh(c.e)}, davon bis zu ${fmtPct(c.share)} aus dem Netz. Im selben Zeitraum wurden ${kwh(total.exp)} eingespeist.` });
  }
  return out;
}

/**
 * Auffälligkeiten bei der Wärme aus den Summen eines Zeitraums.
 * agg: { days, starts, cycles, meanRunMin, elKwh, heatKwh, heaterMin, draws, drawMin, boostMin, dryRun }
 * Dazu, wenn bekannt: raised (Herkunft des Stroms beim Anheben, siehe heatPumpSupply) und battery
 * (ein Akku ist hinterlegt).
 */
export function heatFindings(agg) {
  const out = [];
  const kwh = (v) => `${nf1.format(v)} kWh`;
  if (agg.dryRun) {
    out.push({ tone: "warn", area: "Wärme", title: "Die Regelung läuft im Probebetrieb",
      text: "Entscheidungen werden nur protokolliert. An die Wärmepumpe wird nichts gesendet, bis in den Einstellungen ein Eingriff gewählt ist." });
  }
  if (agg.cycles >= 5 && isNum(agg.meanRunMin) && agg.days > 0) {
    const perDay = nf0.format(agg.starts / agg.days);
    const text = `${perDay} Starts am Tag, ein Lauf dauert im Mittel ${fmtDur(agg.meanRunMin)}.`;
    if (agg.meanRunMin < 10) {
      out.push({ tone: "warn", area: "Wärme", title: "Die Wärmepumpe taktet",
        text: `${text} Kurze Läufe kosten Effizienz und belasten den Verdichter.` });
    } else if (agg.meanRunMin >= 30) {
      out.push({ tone: "good", area: "Wärme", title: "Die Wärmepumpe läuft in langen Zügen", text });
    } else {
      out.push({ tone: "info", area: "Wärme", title: `Verdichter: ${perDay} Starts am Tag`, text });
    }
  }
  // Leistungs- und Arbeitszahl rechnet die Integration der Wärmepumpe (etwa „Dimplex
  // Wärmepumpe“): Heizleistung und Wärmemengen sind dort bekannt, hier nur Rechenwerte.
  if (agg.heaterMin > 0) {
    out.push({ tone: "warn", area: "Wärme", title: `Der Heizstab lief ${fmtDur(agg.heaterMin)}`,
      text: "Ein Heizstab macht aus einer Kilowattstunde Strom nur eine Kilowattstunde Wärme. Läuft er regelmäßig, lohnt ein Blick auf Warmwasser-Sollwert und Bivalenzpunkt." });
  }
  if (agg.draws > 0) {
    out.push({ tone: "good", area: "Wärme", title: "Der Kamin-Speicher hat mitgeheizt",
      text: `${agg.draws}-mal, zusammen ${fmtDur(agg.drawMin)}. In dieser Zeit stand die Wärmepumpe.` });
  }
  if (agg.boostMin > 0 && agg.dryRun) {
    out.push({ tone: "info", area: "Wärme", title: "Im Probebetrieb hätte die Regelung angehoben",
      text: `Zusammen ${fmtDur(agg.boostMin)}. Gesendet wurde nichts.` });
  } else if (agg.boostMin > 0 && agg.raised?.wp >= 0.5) {
    // Beim Anheben soll die Wärmepumpe vom Dach laufen; kommt viel aus Netz oder Akku, ist die Schwelle zu niedrig
    const r = agg.raised;
    const share = clamp01(r.pv / r.wp);
    out.push({ tone: share >= 0.7 ? "good" : share < 0.4 ? "warn" : "info", area: "Wärme",
      title: `Beim Anheben ${fmtPct(share)} Solarstrom`,
      text: `Die Heizung war ${fmtDur(agg.boostMin)} angehoben. Die Wärmepumpe brauchte dabei ${kwh(r.wp)}: ${supplyText(r, agg.battery !== false)}.`
        + (share < 0.4 ? " Kommt beim Anheben viel aus Netz oder Akku, ist die Schwelle zum Anheben zu niedrig." : "") });
  } else if (agg.boostMin > 0) {
    out.push({ tone: "good", area: "Wärme", title: "PV-Überschuss floss in die Heizung",
      text: `Die Heizung war ${fmtDur(agg.boostMin)} angehoben.` });
  }
  return out;
}

/* ------------------------------------------------------------------ Vorrang */

const LOAD_KIND = { heat_pump: "führt die Regelung im Bereich Wärme", wallbox: "regelt sich selbst", switch: "wird geschaltet", notify: "nur Benachrichtigung" };
export const LOAD_DEFAULTS = { kind: "switch", name: "", power_w: 1000, switch_entity: "", power_entity: "", before_battery: false,
  limit_entity: "", limit_below: "", on_min: 5, off_min: 5, hold_min: 10 };

/** „1.200 W Überschuss“ oder „300 W Bezug“ aus einem Netzwert mit Bezug als Plus. */
export function gridWords(w) {
  return `${fmtW(Math.abs(w))} ${w < 0 ? "Überschuss" : "Bezug"}`;
}

/** Was der go-e gerade bekommt, als Satz. */
export function wallboxText(entry, wallbox) {
  if (!wallbox.topic) return "Kein go-e-Charger erkannt. Er wird im Schritt Strom hinterlegt; der Platz in der Liste zählt trotzdem.";
  if (!entry.active) return "Abgeschaltet: Der go-e bekommt keine Werte vom Energy Hub.";
  if (wallbox.error) return wallbox.error;
  if (!wallbox.sent) return "Die ersten Werte werden gleich gesendet.";
  return `Der go-e rechnet mit ${gridWords(wallbox.sent.pGrid)}.${entry.draw_w >= 100 ? ` Er lädt mit ${fmtW(entry.draw_w)}.` : ""}`;
}

/** Was der Schieberegler bewirkt. */
export function offsetText(w) {
  if (!w) return "Das Auto bekommt genau den Überschuss.";
  return w > 0
    ? `Das Auto lädt mit ${fmtW(w)} mehr als dem Überschuss; sie kommen aus Akku oder Netz.`
    : `${fmtW(-w)} vom Überschuss bleiben für Akku oder Einspeisung.`;
}

/** Zeilen der Prioritätenliste mit Platz, Untertitel, Status und möglichen Bewegungen. */
export function priorityRows(priority) {
  const entries = (priority?.entries || []).filter((e) => e.shown !== false);
  return entries.map((e, i) => {
    const sub = [LOAD_KIND[e.kind]];
    if (e.kind === "switch" || e.kind === "notify") sub.unshift(`bis ${fmtW(e.power_w)}`);
    if (e.before_battery && e.kind !== "heat_pump") sub.push("vor dem Akku");
    return {
      id: e.id, kind: e.kind, name: e.name, rank: i + 1, active: Boolean(e.active), on: Boolean(e.on),
      sub: sub.join(", "), text: e.kind === "wallbox" ? wallboxText(e, priority.wallbox) : e.text || "Wird beim nächsten Durchgang geprüft.",
      up: i > 0, down: i < entries.length - 1, editable: e.kind === "switch" || e.kind === "notify",
      toggle: e.kind !== "wallbox" || Boolean(priority.wallbox.topic),
    };
  });
}

/** Entitäten für eine Auswahl: nach Art gefiltert, nach Namen sortiert; die gewählte bleibt immer drin. */
export function entityOptions(states, type, current) {
  const fits = {
    switch: (id) => /^(switch|input_boolean|light|fan)\./.test(id),
    power: (id, a) => id.startsWith("sensor.") && ["W", "kW"].includes(a.unit_of_measurement),
    limit: (id, a) => /^(sensor|input_number|number)\./.test(id) && Boolean(a.unit_of_measurement) && !["W", "kW", "Wh", "kWh"].includes(a.unit_of_measurement),
  }[type];
  const out = Object.entries(states || {})
    .filter(([id, st]) => fits(id, st.attributes || {}))
    .map(([id, st]) => ({ id, name: st.attributes?.friendly_name || id }));
  if (current && !out.some((o) => o.id === current)) out.push({ id: current, name: current });
  return out.sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/* ------------------------------------------------------------ Morgenbriefing */

/** Uhrzeiten eines Zeitfensters: „11–14 Uhr“. Mitternacht am Ende ist 24. */
export function windowText(from, to) {
  if (!from || !to) return "";
  return `${new Date(from).getHours()}–${new Date(to).getHours() || 24} Uhr`;
}

/** Führt ein Tipp auf die Benachrichtigung hierher (?briefing=1)? */
export const wantsBriefing = (search) => new URLSearchParams(search || "").get("briefing") === "1";

/** Balken „Tagesverlauf“: Höhen in Prozent, Grundverbrauch als Linie; ab 13 Stunden nur jede zweite beschriftet. */
export function briefingHours(hours) {
  const top = Math.max(0.01, ...(hours || []).map((x) => Math.max(x.pv_kwh, x.base_kwh)));
  const every = (hours || []).length > 12 ? 2 : 1;
  return (hours || []).map((x, i) => ({
    label: i % every === 0 ? String(x.hour) : "", best: x.best,
    height: (x.pv_kwh / top) * 100, base: (x.base_kwh / top) * 100,
    title: `${x.hour}–${x.hour + 1} Uhr: ${nf1.format(x.pv_kwh)} kWh Sonne, ${nf1.format(x.base_kwh)} kWh Grundverbrauch`,
  }));
}

const WASHER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><rect x="3" y="1.5" width="18" height="21" rx="4"/><circle cx="12" cy="14" r="5"/></svg>';
const washer = () => { const i = h("i", { class: "washer" }); i.innerHTML = WASHER; return i; };

const RATING_TEXT = { mehrere: "reicht für mehrere Geräte", eine: "reicht für ein großes Gerät", wenig: "zu wenig übrig" };

/** Zeilen der Tagesvorschau: Name, kWh, Balken (Anteil am sonnigsten Tag), Zeitfenster und Einstufung. */
export function briefingDays(days) {
  const max = Math.max(1, ...(days || []).map((d) => d.pv_kwh));
  return (days || []).map((d) => ({
    name: d.name, short: d.name === "Heute" ? d.name : d.short, value: nf1.format(d.pv_kwh), kwh: fmtKwh(d.pv_kwh), share: Math.max(0, d.pv_kwh / max), rating: d.rating,
    when: windowText(d.from, d.to), text: RATING_TEXT[d.rating] ?? "",
  }));
}

/* ------------------------------------------------------------- Photovoltaik */
/* ------------------------------------------------------------------ Reiter */

export const TABS = [["overview", "Übersicht"], ["power", "Strom"], ["priority", "Vorrang"], ["heat", "Wärme"]];

const NAV_ICON = {
  overview: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  power: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>',
  priority: '<path d="M10 6h10M10 12h7M10 18h4M5 4.5v15M2.8 7 5 4.5 7.2 7"/>',
  heat: '<path d="M12 3c.5 3-3 5-3 9a3 3 0 0 0 6 0c0-1.5-.7-2.5-1.2-3.4M12 21c3.9 0 6.5-2.7 6.5-6.5 0-4.6-3.6-7-6.5-11.5"/>',
};

/** Linien-Icon eines Reiters (24×24, Strichstärke wie in Solar, Portier und Dimplex). */
export function navIcon(id) {
  return `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICON[id] ?? ""}</svg>`;
}

/** Bereich aus der Adresse (?tab=strom oder ?tab=power), sonst null. Der frühere Bereich PV führt zu null. */
export function tabFromQuery(search) {
  const raw = new URLSearchParams(search || "").get("tab");
  if (!raw) return null;
  const alias = { uebersicht: "overview", "übersicht": "overview", strom: "power", waerme: "heat", "wärme": "heat", vorrang: "priority" };
  const key = alias[raw.toLowerCase()] ?? raw.toLowerCase();
  return TABS.some(([k]) => k === key) ? key : null;
}

/* ------------------------------------------------------------------ Stile */

/** Bausteine von Home Assistant (Menüknopf, Dialoge) auf die Tokens. */
const HA_BRIDGE = `
:host {
  --primary-color: var(--ds-gold); --text-primary-color: var(--ds-on-gold);
  --primary-background-color: var(--ds-bg); --secondary-background-color: var(--ds-surface-2);
  --card-background-color: var(--ds-surface); --primary-text-color: var(--ds-text);
  --secondary-text-color: var(--ds-text-2); --divider-color: var(--ds-line);
}
`;

const STYLE = `
${TOKENS}
${HA_BRIDGE}
:host {
  --ink: var(--ds-text); --ink-2: var(--ds-text-2); --ink-3: var(--ds-text-3);
  --plane: var(--ds-bg); --surface: var(--ds-surface); --surface-2: var(--ds-surface-2);
  --rule: var(--ds-line); --accent: var(--ds-gold); --radius: var(--ds-radius-l);
  /* PV in Gold, Netz grau, Batterie grün, Wärme warm, Rücklauf kühl */
  --c-pv: var(--ds-gold); --c-flow: #e58a5a; --c-return: var(--ds-info); --c-dhw: var(--ds-ok); --c-store: #a99be8; --c-warn: var(--ds-error);
  --p1: #8bb8dc; --p2: #e9a95a; --p3: #7cc59a; --p4: #edc96e; --p5: #e58fb0; --p6: #b5d36a; --p7: #a99be8;
  display: flex; flex-direction: column; min-height: 100vh;
  background: var(--plane); color: var(--ink);
  font-family: var(--ha-font-family-body, Roboto, system-ui, sans-serif);
  font-size: 15px; line-height: 1.45; -webkit-font-smoothing: antialiased;
}
:host([hell]) { --c-flow: #c2552a; --c-store: #6250d6; --p1: #2f6f9f; --p2: #b86a12; --p3: #2f8a57; --p4: #a07a12; --p5: #b3477a; --p6: #5d7f12; --p7: #6250d6; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
button, input, select { font: inherit; color: inherit; -webkit-tap-highlight-color: transparent; }
:focus-visible { outline: 2px solid var(--ds-gold); outline-offset: 2px; }
a { color: var(--ds-gold-text); }

/* Home Assistant rückt das Panel um die Statusleiste des Handys ein (--oben). Der Kopf reicht bis unter sie,
   sonst schöbe er sich beim Scrollen samt Tagesauswahl hinter Uhr und Notch. */
.bar { --oben: var(--safe-area-inset-top, 0px); position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 4px;
  min-height: calc(var(--header-height, 56px) + var(--oben)); margin-top: calc(-1 * var(--oben)); padding: var(--oben) 12px 0;
  background: var(--ds-glass); -webkit-backdrop-filter: var(--ds-blur); backdrop-filter: var(--ds-blur); color: var(--ink); }
.bar h1 { flex: 1; margin: 0 0 0 8px; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; }
.bar .settings { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: var(--ink-2); }
.bar .settings:hover { background: var(--surface-2); }

/* Gezeigter Tag im Kopf: Pfeile, Tag, „Heute“ */
.daypick { display: flex; align-items: center; gap: 2px; padding: 3px; border-radius: var(--ds-pill); background: var(--surface-2); }
.day-step { display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--ink); cursor: pointer; }
.day-step svg { fill: currentColor; }
.day-step:disabled { opacity: 0.3; cursor: default; }
.day-label { display: grid; min-width: 6.5em; text-align: center; line-height: 1.15; }
.day-label b { font-size: 14px; font-weight: 600; white-space: nowrap; }
.day-label small { color: var(--ink-2); font-size: 11px; white-space: nowrap; }
.day-today { min-height: 30px; padding: 0 12px; border: 0; border-radius: var(--ds-pill); background: var(--ds-gold-soft); color: var(--ds-gold-text); cursor: pointer; font-size: 13px; font-weight: 600; }
.day-today:disabled { display: none; }

.nav { position: sticky; bottom: 12px; z-index: 5; display: flex; gap: 4px; width: calc(100% - 24px); max-width: 560px; margin: 0 auto 12px; padding: 6px;
  border: 1px solid var(--ds-line); border-radius: var(--ds-pill); background: var(--ds-glass);
  -webkit-backdrop-filter: var(--ds-blur); backdrop-filter: var(--ds-blur); box-shadow: var(--ds-shadow); }
.nav button { flex: 1 1 0; min-width: 0; min-height: 48px; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 0 8px;
  border: 0; border-radius: var(--ds-pill); background: none; color: var(--ink-2); cursor: pointer; font-size: 14px; font-weight: 600; white-space: nowrap;
  transition: background .25s var(--ds-ease), color .2s, flex-grow .25s var(--ds-ease); }
.nav button svg { flex: none; }
.nav button span { overflow: hidden; text-overflow: ellipsis; }
.nav button:not([aria-selected="true"]) span { display: none; }
.nav button[aria-selected="true"] { flex-grow: 4.6; background: var(--ds-gold); color: var(--ds-on-gold); }

main { flex: 1; width: 100%; max-width: 1140px; margin: 0 auto; padding: 16px 24px 24px; }
section { background: var(--surface); border-radius: var(--radius); padding: 20px 22px; }
section + section { margin-top: 16px; }
h2 { margin: 0 0 14px; font-size: 17px; font-weight: 600; letter-spacing: -0.005em; }
h3 { margin: 0 0 8px; font-size: 14px; font-weight: 600; }
.headline { margin: 2px 0 8px; font-size: 30px; line-height: 1.16; font-weight: 600; letter-spacing: -0.02em; text-wrap: balance; }
.headline em { font-style: normal; color: var(--ds-gold-text); }
.reason { margin: 0; color: var(--ink-2); font-size: 16px; max-width: 46em; }
.note { margin: 12px 0 0; padding: 12px 14px; border-radius: var(--ds-radius-s); background: color-mix(in srgb, var(--ds-info) 13%, transparent); font-size: 14px; max-width: 46em; }
.note.error { background: color-mix(in srgb, var(--ds-error) 13%, transparent); }
.note a { color: inherit; font-weight: 600; }

.seg { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 3px; border-radius: var(--ds-pill); background: var(--surface-2); }
.seg button { min-height: 32px; padding: 0 12px; border: 0; border-radius: var(--ds-pill); background: none; color: var(--ink-2); cursor: pointer; font-size: 13px; font-weight: 600;
  transition: background .25s var(--ds-ease), color .2s; }
.seg button[aria-pressed="true"] { background: var(--ds-gold); color: var(--ds-on-gold); }
.plain, .solid { min-height: 36px; padding: 0 14px; border-radius: var(--ds-pill); cursor: pointer; font-size: 13px; font-weight: 600;
  transition: background .2s var(--ds-ease), transform .2s var(--ds-ease); }
.plain { border: 1px solid var(--rule); background: var(--surface-2); }
.plain[aria-pressed="true"] { background: var(--ds-gold-soft); color: var(--ds-gold-text); border-color: transparent; }
.solid { border: 0; background: var(--ds-gold); color: var(--ds-on-gold); }
.plain:active:not(:disabled), .solid:active:not(:disabled) { transform: scale(.97); }
.plain:disabled, .solid:disabled { opacity: 0.45; cursor: default; }
.head-info { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; }
.head-info h2 { margin: 0; }
button.info { flex: none; width: 24px; height: 24px; padding: 0; border: 1px solid var(--rule); border-radius: 50%; background: var(--surface-2); cursor: pointer; font-size: 12px; font-style: italic; font-family: Georgia, serif; position: relative; }
button.info::after { content: ""; position: absolute; inset: -9px; }
button.info[aria-expanded="true"] { background: var(--ds-gold); border-color: var(--ds-gold); color: var(--ds-on-gold); }
.foot { margin: 14px 0 0; color: var(--ink-2); font-size: 13px; max-width: 90ch; }
.foot.info-text { margin: 0 0 14px; }

.facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: var(--ds-gap); margin: 0; }
.facts > div { min-width: 0; padding: 14px 16px; border-radius: var(--ds-radius-m); background: var(--surface-2); }
.facts dt { color: var(--ink-2); font-size: 13px; }
.facts dd { margin: 2px 0 0; font-size: 22px; font-weight: 600; letter-spacing: -0.015em; }
.facts small { display: block; color: var(--ink-2); font-size: 12px; font-weight: 400; letter-spacing: 0; }

.sheet-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 10px; }
.sheet-head h2 { margin: 0; flex: 1; }
.plot-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 18px; margin: 14px 0 2px; font-size: 13px; color: var(--ink-2); }
.plot-title b { color: var(--ink); font-weight: 600; font-size: 14px; }
.key { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.key i { width: 14px; height: 0; border-top: 2px solid currentColor; }
.key span { color: var(--ink); }
.s-ink { color: var(--ink); stroke: var(--ink); }
.s-outdoor { color: var(--ink-2); stroke: var(--ink-2); }
.s-pv { color: var(--c-pv); stroke: var(--c-pv); }
.s-return { color: var(--c-return); stroke: var(--c-return); }
.s-store { color: var(--c-store); stroke: var(--c-store); }
.s-faint { color: color-mix(in srgb, var(--ink) 30%, transparent); stroke: color-mix(in srgb, var(--ink) 17%, transparent); }
.s-p1 { color: var(--p1); stroke: var(--p1); } .s-p2 { color: var(--p2); stroke: var(--p2); }
.s-p3 { color: var(--p3); stroke: var(--p3); } .s-p4 { color: var(--p4); stroke: var(--p4); }
.s-p5 { color: var(--p5); stroke: var(--p5); } .s-p6 { color: var(--p6); stroke: var(--p6); }
.s-p7 { color: var(--p7); stroke: var(--p7); }
.k-pv { background: var(--c-pv); } .k-warn { background: var(--c-warn); }
.plots { position: relative; touch-action: pan-y; }
.plots.loading svg { opacity: 0.45; }
.plots svg { display: block; width: 100%; overflow: visible; }
.plots .grid { stroke: var(--rule); stroke-width: 1; }
.plots .axis { stroke: color-mix(in srgb, var(--ink) 35%, transparent); stroke-width: 1; }
.plots .tick { fill: var(--ink-3); font-size: 11px; font-variant-numeric: tabular-nums; }
.plots .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.plots .line.thin { stroke-width: 1.5; }
.plots .line.dash { stroke-dasharray: 5 4; }
.key i.dash, .tip .line.dash i { border-top-style: dashed; }
.plots .fillarea { fill: currentColor; stroke: none; opacity: 0.16; }
.cross { position: absolute; top: 0; bottom: 22px; width: 1px; background: var(--ink); opacity: 0.5; pointer-events: none; display: none; }
.tip { position: absolute; top: 4px; z-index: 2; min-width: 190px; padding: 10px 12px; border: 1px solid var(--rule); border-radius: var(--ds-radius-s); background: var(--ds-surface-3); box-shadow: var(--ds-shadow); font-size: 13px; pointer-events: none; display: none; }
.tip .when { color: var(--ink-2); margin-bottom: 6px; }
.tip .line { display: flex; align-items: center; gap: 8px; }
.tip .line i { width: 12px; border-top: 2px solid currentColor; }
.tip .line b { margin-left: auto; padding-left: 14px; color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.tip .line span { color: var(--ink-2); }
.empty { padding: 20px 0; color: var(--ink-2); }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
th, td { padding: 8px 10px 8px 0; text-align: right; border-top: 1px solid var(--rule); white-space: nowrap; }
th { color: var(--ink-2); font-weight: 400; border-top: 0; }
th:first-child, td:first-child { text-align: left; }

.find { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 28px; }
.find h3 { margin: 0 0 6px; color: var(--ink-2); font-weight: 600; }
.fitem { padding: 12px 0; border-top: 1px solid var(--rule); }
.fitem b { font-weight: 600; }
.fitem p { margin: 3px 0 0; font-size: 14px; max-width: 46ch; color: var(--ink-2); }
.fitem .none { margin: 0; }
.find > div:first-child .fitem b { color: var(--ds-warn); }

/* ---- Lage ---- */
.lage { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 40px; align-items: start; }
.reason + .reason { margin-top: 8px; }

.controls { margin-top: 26px; display: grid; gap: 14px; }
.row { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 8px 10px; }
.row > .label { color: var(--ink-2); font-size: 14px; }
.row > .ctl { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.for { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.switch { position: relative; width: 44px; height: 24px; padding: 0; border: 0; border-radius: 12px; background: color-mix(in srgb, var(--ink) 28%, transparent); cursor: pointer; transition: background 0.15s; }
.switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--ds-text); transition: transform 0.15s; }
.switch[aria-checked="true"] { background: var(--ds-gold); }
.switch[aria-checked="true"]::after { transform: translateX(20px); }
.switch-text { font-size: 14px; }
.seg.modes .short { display: none; }
@media (max-width: 520px) {
  .seg.modes .long { display: none; }
  .seg.modes .short { display: inline; }
}
select { min-height: 34px; padding: 0 10px; border: 1px solid var(--rule); border-radius: var(--ds-pill); background: var(--surface-2); font-size: 13px; }

/* ---- Anlagenbild ---- */
${SZENE_CSS}
@media (prefers-reduced-motion: reduce) {
  .switch, .switch::after { transition: none; }
}

/* ---- Verlauf, zusätzlich zu den gemeinsamen Diagrammen ---- */
.s-flow { color: var(--c-flow); stroke: var(--c-flow); }
.s-dhw { color: var(--c-dhw); stroke: var(--c-dhw); }
.plots .line.dot { stroke-dasharray: 0.5 3.5; stroke-linecap: round; stroke-width: 2.5; }
.key i.dot, .tip .line.dot i { border-top-style: dotted; border-top-width: 3px; }
.plots .area { fill: var(--c-pv); opacity: 0.12; stroke: none; }
.plots .ref { stroke: var(--ink-2); stroke-width: 1; stroke-dasharray: 4 4; }
.plots path.ref { fill: none; }
.plots .ref-label { fill: var(--ink-2); font-size: 11px; paint-order: stroke; stroke: var(--surface); stroke-width: 4px; stroke-linejoin: round; }
.plots .block { fill: var(--ink); opacity: 0.72; }
.plots .block.strong { opacity: 1; }
.plots .lane { stroke: var(--rule); stroke-width: 1; }
.tablewrap { margin-top: 12px; max-height: 360px; overflow: auto; }
.tablewrap th { position: sticky; top: 0; background: var(--surface); }
th:last-child, td:last-child { text-align: left; }
.opt.stack .sub { flex-basis: 100%; font-size: 14px; }
.bar .export { min-height: 34px; }
.solar-link { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
.solar-link p { margin: 0; color: var(--ink-2); font-size: 14px; max-width: 46em; }
.solar-link a.solid { display: inline-flex; align-items: center; text-decoration: none; }
/* ---- Strom und Übersicht ---- */
.s-grid { color: var(--ink-2); stroke: var(--ink-2); }
.s-bat { color: var(--c-dhw); stroke: var(--c-dhw); }
.k-bat { background: var(--c-dhw); }
.k-wp { background: var(--c-flow); }
.k-wb { background: var(--c-return); }
.k-small { background: color-mix(in srgb, var(--ink) 62%, transparent); }
.k-rest { background: color-mix(in srgb, var(--ink) 30%, transparent); }
.k-grid { background: transparent; box-shadow: inset 0 0 0 1.5px var(--ink-2); }
.bal-row { display: grid; grid-template-columns: 50px minmax(0, 1fr); align-items: center; gap: 10px; margin-top: 10px; }
.bal-row > span { color: var(--ink-2); font-size: 13px; }
.bal-bar { display: flex; gap: 2px; height: 30px; min-width: 6px; }
.bal-bar i { display: block; min-width: 3px; border-radius: 6px; }
.bal-key { display: flex; flex-wrap: wrap; gap: 4px 20px; margin: 8px 0 0 60px; font-size: 14px; }
.bal-key div { display: flex; align-items: center; gap: 7px; }
.bal-key i, .key i.sw { width: 11px; height: 11px; border: 0; border-radius: 3px; flex: none; }
.bal-key dt { color: var(--ink-2); }
.bal-key dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
.plots .col-pv { fill: var(--c-pv); }
.plots .col-bat { fill: var(--c-dhw); }
.plots .col-grid { fill: none; stroke: var(--ink-2); stroke-width: 1.5; }
.rank { max-width: 860px; }
.rank-row { display: grid; grid-template-columns: minmax(110px, 200px) minmax(0, 1fr) 84px 48px; align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid var(--rule); }
.rank-bar { height: 14px; }
.rank-bar i { display: block; height: 100%; min-width: 3px; border-radius: var(--ds-pill); }
.rank-row b { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
.rank-row small { color: var(--ink-2); text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 900px) {
  .rank-row { grid-template-columns: minmax(0, 1fr) auto 44px; }
  .rank-bar { grid-column: 1 / -1; order: 3; }
  .bal-key { margin-left: 0; }
}

/* ---- Logbuch und Regeln ---- */
.lower { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 4fr); gap: 16px; align-items: start; background: none; padding: 0; }
.lower > div { background: var(--surface); border-radius: var(--radius); padding: 20px 22px; }
.day { margin: 22px 0 4px; color: var(--ink-2); font-size: 13px; }
.day:first-child { margin-top: 0; }
.entry { display: grid; grid-template-columns: 52px 18px minmax(0, 1fr); gap: 0 10px; padding: 12px 0; border-top: 1px solid var(--rule); }
.entry time { color: var(--ink-2); font-variant-numeric: tabular-nums; }
.entry svg { margin-top: 4px; fill: var(--ink); }
.entry.k-error svg { fill: var(--c-warn); }
.entry.k-alert svg { fill: var(--ds-gold); }
.entry .what { font-weight: 600; }
.entry p { margin: 2px 0 0; max-width: 62ch; }
.entry .meta { color: var(--ink-2); font-size: 13px; margin-top: 4px; }
.more { margin-top: 14px; }
.rules p { margin: 0 0 12px; max-width: 44ch; }
.rules a { color: var(--ds-gold-text); }
.rules .foot { color: var(--ink-2); font-size: 13px; margin-top: 20px; }

/* während ein anderer Tag lädt, stehen die alten Tageswerte blass da */
.by-day { transition: opacity 0.2s; }
:host([day-busy]) .by-day { opacity: 0.45; }

/* ---- Vorrang ---- */
.prio { list-style: none; margin: 0; padding: 0; }
.prio li { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto auto; align-items: center; gap: 6px 14px; padding: 14px 0; border-top: 1px solid var(--rule); }
.prio li:first-child { border-top: 0; }
.prio .rank-no { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: var(--surface-2); font-weight: 600; font-variant-numeric: tabular-nums; }
.prio li.on .rank-no { background: var(--ds-gold); color: var(--ds-on-gold); }
.prio li.off .what { color: var(--ink-2); }
.prio .what b { font-weight: 600; font-size: 16px; }
.prio .what small { display: block; color: var(--ink-2); font-size: 13px; }
.prio .what p { margin: 4px 0 0; font-size: 14px; }
.prio .acts { display: flex; gap: 4px; }
.prio .acts button { display: grid; place-items: center; min-width: 40px; height: 40px; padding: 0 8px; border: 0; border-radius: var(--ds-pill); background: var(--surface-2); color: var(--ink); cursor: pointer; font-size: 13px; font-weight: 600; }
.prio .acts button:disabled { opacity: 0.3; cursor: default; }
.wb { display: grid; gap: 18px; max-width: 640px; }
.wb .line { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 16px; align-items: center; }
.wb .line p { margin: 0; }
.wb .line small, .wb .hint { color: var(--ink-2); font-size: 13px; }
.wb .hint { margin: 6px 0 0; }
.wb input[type="range"] { width: 100%; height: 32px; margin: 0; accent-color: var(--ds-gold); }
.form { display: grid; gap: 14px; margin-bottom: 16px; }
dialog .form label { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; padding: 0; font-size: 14px; font-weight: 600; }
dialog .form label.check { grid-template-columns: 22px minmax(0, 1fr); align-items: start; gap: 10px; }
dialog .form label small { color: var(--ink-2); font-size: 13px; font-weight: 400; }
.form input:not([type="checkbox"]), .form select { width: 100%; min-width: 0; min-height: 42px; padding: 0 12px; border: 1px solid var(--rule); border-radius: var(--ds-radius-s); background: var(--surface-2); font-size: 16px; font-weight: 400; }
.form input[type="checkbox"] { width: 20px; height: 20px; margin: 0; accent-color: var(--ds-gold); }
.form .three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: end; }
.form details summary { cursor: pointer; font-size: 14px; font-weight: 600; padding: 6px 0; }
.form details > div { display: grid; gap: 14px; padding-top: 8px; }
@media (max-width: 600px) {
  .prio li { grid-template-columns: 34px minmax(0, 1fr) auto; }
  .prio .acts { grid-column: 2 / -1; }
}

/* ---- Morgenbriefing ---- */
.brief-sec { scroll-margin-top: calc(var(--header-height, 56px) + var(--safe-area-inset-top, 0px) + 12px); }
.brief { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px 40px; }
.brief > details { grid-column: 1 / -1; }
.brief span, .brief small { color: var(--ink-2); font-size: 13px; font-weight: 500; }
.brief ol { list-style: none; display: flex; margin: 0; padding: 0; }
.brief li { flex: 1; min-width: 0; text-align: center; }
.brief li span { display: block; min-height: 18px; margin-top: 5px; font-size: 12px; }
.brief .b-chart:only-of-type { grid-column: 1 / -1; }
.brief h3 { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 10px; }
.washer svg { display: block; width: 100%; }
.b-top { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.b-sun { margin: 0; font-size: 46px; line-height: 1.1; font-weight: 700; letter-spacing: -0.03em; white-space: nowrap; }
.b-sun small { font-size: 19px; font-weight: 600; letter-spacing: 0; }
.b-wash { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: var(--ds-radius-m); background: var(--surface-2); }
.b-wash .washer { flex: none; width: 21px; }
.b-wash p { margin: 0; font-size: 13px; line-height: 1.3; font-weight: 500; }
.b-wash b { display: block; font-size: 16px; font-weight: 700; white-space: nowrap; }
.b-wash.good { background: var(--ds-gold); color: var(--ds-on-gold); }
.b-legend::before { content: ""; display: inline-block; width: 20px; margin-right: 6px; vertical-align: middle; border-top: 2px dashed var(--ink); }
.b-hours div { position: relative; display: flex; align-items: flex-end; height: 100px; padding: 6px 12% 0; }
.b-hours i { flex: 1; min-height: 2px; border-radius: 4px 4px 0 0; background: var(--c-pv); opacity: 0.5; }
.b-hours.good .best i { opacity: 1; }
.b-hours .best div { background: var(--ds-gold-soft); }
.b-hours li.best span { color: var(--ink); font-weight: 700; }
.b-hours li:not(.best) + .best div { border-top-left-radius: 8px; }
.b-hours li.best:not(:has(+ .best)) div { border-top-right-radius: 8px; }
.b-hours u { position: absolute; left: 0; right: 0; border-top: 2px dashed var(--ink); }
.b-days div { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 112px; }
.b-days .washer { width: 15px; margin-bottom: 2px; color: var(--ds-gold-text); }
.b-days b { font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }
.b-days div > i:last-child { width: 26px; min-height: 2px; margin-top: 4px; border-radius: 4px 4px 0 0; background: var(--c-pv); }
.b-days .wenig div > i:last-child { background: var(--ink-3); opacity: 0.7; }
.b-days li:first-child span { color: var(--ink); font-weight: 700; }
.b-tiles { grid-column: 1 / -1; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 10px; }
.b-tiles > div { min-width: 0; padding: 12px 13px; border-radius: 14px; background: var(--surface-2); }
.b-tiles span { display: block; font-size: 12px; }
.b-tiles b { display: block; margin: 1px 0 2px; font-size: clamp(17px, 5vw, 20px); font-weight: 700; white-space: nowrap; }
.b-share { height: 8px; margin: 6px 0; border-radius: var(--ds-pill); background: var(--ds-surface-3); }
.b-share i { display: block; height: 100%; min-width: 8px; border-radius: inherit; background: var(--c-pv); }
.brief summary { padding: 12px 0 0; border-top: 1px solid var(--rule); color: var(--ink-2); font-size: 14px; font-weight: 600; cursor: pointer; }
.brief dl { margin: 8px 0 0; }
.brief dl > div { padding: 8px 0; }
.brief dt { color: var(--ink-2); font-size: 13px; }
.brief dd { margin: 2px 0 0; max-width: 62ch; }
@media (max-width: 700px) { .brief { grid-template-columns: minmax(0, 1fr); } }

/* ---- Export ---- */
dialog { width: min(460px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow: auto; padding: 22px 24px 20px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--surface); color: var(--ink); box-shadow: var(--ds-shadow); }
dialog::backdrop { background: rgba(0, 0, 0, 0.45); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); }
dialog h2 { margin-bottom: 8px; font-size: 19px; }
dialog p { margin: 0 0 14px; color: var(--ink-2); font-size: 14px; }
dialog fieldset { margin: 0 0 16px; padding: 0; border: 0; display: grid; gap: 4px; }
dialog legend { padding: 0; margin-bottom: 6px; font-size: 14px; font-weight: 600; }
dialog label { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 10px; align-items: start; padding: 7px 0; cursor: pointer; }
dialog input[type="radio"] { width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--ds-gold); }
.opt { display: flex; flex-wrap: wrap; gap: 0 10px; }
.opt .sub { color: var(--ink-2); }
.dlg-status { min-height: 1.45em; color: var(--ink); }
.dlg-status.error { color: var(--c-warn); }
.dlg-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }


@media (max-width: 900px) {
  .find { grid-template-columns: minmax(0, 1fr); gap: 18px; }
  .lage, .lower { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .row { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  main { padding: 12px 12px 20px; }
  section, .lower > div { padding: 16px 14px; }
  .lower { padding: 0; }
  .bar { padding: calc(4px + var(--oben)) 8px 6px; }
  .bar h1 { font-size: 18px; }
  .headline { font-size: 23px; }
  .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .facts > div { padding: 12px 14px; }
  .facts dd { font-size: 19px; }
  .day-label { min-width: 5.5em; }
}
@media (prefers-reduced-motion: reduce) { .by-day, .nav button { transition: none; } }
`;


/* ------------------------------------------------------------------ Panel */

class EnergyHubPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._snap = null;
    this._range = RANGES[0];
    this._chart = null;
    this._logShown = 40;
    this._lastLogRev = -1;
    this._duration = 120;
    this._day = null; // gezeigter Tag als Mitternacht, null für heute
    this._firstDay = null; // erster Tag mit Daten, null solange unbekannt
  }

  set hass(hass) {
    this._hass = hass;
    // Standard ist dunkel; hell nur, wenn Home Assistant ausdrücklich hell zeigt
    this.toggleAttribute("hell", hass?.themes?.darkMode === false);
    if (!this._built) this._build();
    if (this._menu) this._menu.hass = hass;
    this._subscribe();
    this._queueRender();
  }

  set narrow(value) {
    this._narrow = value;
    if (this._menu) this._menu.narrow = value;
  }

  connectedCallback() {
    this._clock = setInterval(() => this._queueRender(), 30000);
    this._refresh = setInterval(() => {
      // ein früherer Tag ändert sich nicht mehr; nachgeladen wird nur heute
      if (this._day === null) {
        this._loadHistory();
        this._loadDraws();
        this._loadEnergy();
      }
      if (this._tab === "overview" && Date.now() - (this._analysisAt || 0) > 30 * 60000) this._loadAnalysis();
    }, 5 * 60000);
    // Ist das Panel schon offen, meldet Home Assistant die neue Adresse nur über das Fenster
    this._onLocation ??= () => this._openBriefing();
    for (const type of ["location-changed", "popstate"]) window.addEventListener(type, this._onLocation);
    this._openBriefing();
    if (this._hass) this._subscribe();
  }

  disconnectedCallback() {
    for (const type of ["location-changed", "popstate"]) window.removeEventListener(type, this._onLocation);
    clearInterval(this._clock);
    clearInterval(this._refresh);
    this._resize?.disconnect();
    this._resize2?.disconnect();
    this._resize3?.disconnect();
    if (this._unsub) this._unsub.then((unsub) => unsub()).catch(() => {});
    this._unsub = null;
  }

  /* ------------------------------------------------------- Verbindung */

  _subscribe() {
    if (this._unsub || !this._hass?.connection || !this.isConnected) return;
    this._unsub = this._hass.connection.subscribeMessage(
      (event) => {
        const first = !this._snap;
        this._snap = { ...event, log: event.log ?? this._snap?.log ?? [] };
        this._queueRender();
        if (first) {
          this._loadHistory();
          this._loadDraws();
          this._loadEnergy();
          if (this._tab === "overview") this._loadAnalysis();
        }
      },
      { type: `${DOMAIN}/subscribe` }
    );
    this._unsub.catch((err) => {
      this._unsub = null;
      this._fail(`Die Verbindung zur Integration ist fehlgeschlagen: ${err?.message || err}`);
    });
  }

  async _call(type, data = {}) {
    try {
      await this._hass.callWS({ type: `${DOMAIN}/${type}`, ...data });
    } catch (err) {
      this._fail(`Das hat nicht geklappt: ${err?.message || err}`);
    }
  }

  _fail(text) {
    this.$.error.textContent = text;
    this.$.error.hidden = false;
  }

  _navigate(event) {
    event.preventDefault();
    history.pushState(null, "", event.currentTarget.getAttribute("href"));
    window.dispatchEvent(new CustomEvent("location-changed", { bubbles: true, composed: true }));
  }

  /* ------------------------------------------------------------ Aufbau */

  _build() {
    this._built = true;
    const root = this.shadowRoot;
    const settingsHref = `/config/integrations/integration/${DOMAIN}`;
    const nav = (e) => this._navigate(e);
    this.$ = {};
    const $ = this.$;

    this._menu = document.createElement("ha-menu-button");

    $.headline = h("p", { class: "headline", role: "status" }, "Die Regelung wird geladen.");
    $.reason = h("p", { class: "reason" });
    $.dry = h(
      "p",
      { class: "note", hidden: true },
      "Probebetrieb: Die Regelung protokolliert nur, was sie tun würde. An die Wärmepumpe wird nichts gesendet. ",
      h("a", { href: settingsHref, onclick: nav }, "Eingriff einstellen")
    );
    $.nopv = h(
      "p",
      { class: "note", hidden: true },
      "Es ist noch kein Sensor für den PV-Überschuss hinterlegt. Ohne ihn bleibt die Heizung im Normalbetrieb. ",
      h("a", { href: settingsHref, onclick: nav }, "Sensor hinterlegen")
    );
    $.nohp = h("p", { class: "note", hidden: true });
    $.nohpLink = h("a", { href: settingsHref, onclick: nav }, "Wärmepumpe hinterlegen");
    $.silent = h("p", { class: "note error", hidden: true },
      "Die Wärmepumpe meldet gerade keine Werte: Alle ihre Sensoren sind nicht verfügbar. Prüfe die Verbindung zur Wärmepumpe, etwa die Modbus-Karte oder den RS485-Umsetzer.");
    $.error = h("p", { class: "note error", hidden: true });

    $.auto = h("button", {
      class: "switch", role: "switch", "aria-checked": "false", "aria-label": "Automatik",
      onclick: () => this._call("set_automation", { enabled: !this._snap?.state.automation }),
    });
    $.autoText = h("span", { class: "switch-text" });

    $.modes = {};
    const seg = h("div", { class: "seg modes", role: "group", "aria-label": "Von Hand" });
    for (const mode of ["normal", "boost", "strong", "setback"]) {
      $.modes[mode] = h("button", {
        "aria-pressed": "false",
        "aria-label": MODE_NAME[mode],
        onclick: () => this._call("set_override", { mode, minutes: this._duration }),
      }, h("span", { class: "long" }, MODE_NAME[mode]), h("span", { class: "short" }, MODE_SHORT[mode]));
      seg.append($.modes[mode]);
    }
    $.duration = h("select", {
      "aria-label": "Dauer des Handbetriebs",
      onchange: (e) => { this._duration = e.target.value === "" ? null : Number(e.target.value); },
    }, DURATIONS.map((d) => h("option", { value: d.minutes ?? "", selected: d.minutes === 120 }, d.label)));
    $.endOverride = h("button", { class: "plain", hidden: true, onclick: () => this._call("clear_override") }, "Handbetrieb beenden");

    this._scene = buildScene();
    $.facts = h("dl", { class: "facts" });

    $.ranges = h("div", { class: "seg", role: "group", "aria-label": "Zeitraum" },
      RANGES.map((r) => h("button", {
        "aria-pressed": String(r === this._range),
        onclick: (e) => {
          this._range = r;
          for (const b of $.ranges.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
          this._loadHistory();
        },
      }, r.label)));
    $.tableBtn = h("button", { class: "plain", "aria-expanded": "false", onclick: () => this._toggleTable() }, "Werte als Tabelle");
    $.plots = h("div", { class: "plots" });
    $.table = h("div", { class: "tablewrap", hidden: true });

    $.log = h("div", {});
    $.more = h("button", { class: "plain more", hidden: true, onclick: () => { this._logShown += 40; this._renderLog(true); } }, "Ältere Einträge zeigen");
    $.rules = h("div", { class: "rules" });

    $.exportBtn = h("button", { class: "plain export", onclick: () => this._openExport() }, "Export");
    // Reiterleiste: schwebende Glasleiste unten, der gewählte Reiter als goldene Pille mit Namen
    $.tabs = {};
    const order = TABS;
    for (const [key, label] of order) {
      const btn = h("button", { role: "tab", "aria-selected": "false", "aria-label": label, onclick: () => this._showTab(key) });
      btn.innerHTML = `${navIcon(key)}<span>${label}</span>`;
      $.tabs[key] = btn;
    }
    const tablist = h("nav", {
      class: "nav", role: "tablist", "aria-label": "Bereiche",
      onkeydown: (e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        const keys = order.map(([key]) => key);
        const next = keys[(keys.indexOf(this._tab) + step + keys.length) % keys.length];
        this._showTab(next);
        $.tabs[next].focus();
      },
    }, Object.values($.tabs));
    $.panes = {
      overview: this._buildOverview(settingsHref, nav),
      power: this._buildPower(settingsHref, nav),
      priority: this._buildPriority(settingsHref, nav),
    };

    // Gezeigter Tag im Kopf: Tag davor, Tag danach, zurück zu heute
    const chevron = (d) => s("svg", { viewBox: "0 0 24 24", width: 22, height: 22, "aria-hidden": "true" }, s("path", { d }));
    $.dayPrev = h("button", { class: "day-step", "aria-label": "Tag davor", title: "Tag davor", onclick: () => this._stepDay(-1) },
      chevron("M15.41 16.58 10.83 12l4.58-4.59L14 6l-6 6 6 6z"));
    $.dayNext = h("button", { class: "day-step", "aria-label": "Tag danach", title: "Tag danach", onclick: () => this._stepDay(1) },
      chevron("M8.59 16.58 13.17 12 8.59 7.41 10 6l6 6-6 6z"));
    $.dayLabel = h("b", {});
    $.dayRel = h("small", {});
    $.dayToday = h("button", { class: "day-today", onclick: () => this._setDay(null) }, "Heute");
    $.dayBar = h("div", { class: "daypick", role: "group", "aria-label": "Gezeigter Tag" },
      $.dayPrev, h("div", { class: "day-label", "aria-live": "polite" }, $.dayLabel, $.dayRel), $.dayNext, $.dayToday);
    const gear = h("a", { class: "settings", href: settingsHref, onclick: nav, title: "Einstellungen", "aria-label": "Einstellungen" });
    gear.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M5 7h9M18 7h1M5 17h1M10 17h9"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>';

    root.append(
      h("style", {}, STYLE),
      h("header", { class: "bar" }, this._menu, h("h1", {}, "Energie"), $.dayBar, $.exportBtn, gear),
      $.panes.overview, $.panes.power, $.panes.priority,
      ($.panes.heat = h("main", { hidden: true },
        h("section", { class: "lage" },
          h("div", {},
            $.headline, $.reason, $.nohp, $.silent, $.dry, $.nopv, $.error,
            h("div", { class: "controls" },
              h("div", { class: "row" }, h("span", { class: "label" }, "Automatik"), h("div", { class: "ctl" }, $.auto, $.autoText)),
              h("div", { class: "row" }, h("span", { class: "label" }, "Von Hand"),
                h("div", { class: "ctl" }, seg,
                  h("span", { class: "for" }, h("span", { class: "switch-text" }, "für"), $.duration),
                  $.endOverride)))),
          this._scene.el),
        h("section", {}, $.facts),
        h("section", { class: "sheet by-day" },
          h("div", { class: "sheet-head" }, h("h2", {}, "Verlauf"), $.ranges, $.tableBtn),
          $.plots, $.table),
        h("section", { class: "lower" },
          h("div", {}, h("h2", {}, "Logbuch"), $.log, $.more),
          h("div", {}, h("h2", {}, "So wird geregelt"), $.rules)))),
      tablist,
    );

    root.append(this._buildExportDialog(settingsHref, nav), ($.loadDialog = h("dialog", { "aria-labelledby": "load-title" })));

    this._resize = new ResizeObserver(() => this._drawPlots());
    this._resize.observe($.plots);
    this._resize2 = new ResizeObserver(() => {
      this._drawPower();
      this._drawHours();
    });
    this._resize2.observe($.pPlots);
    this._resize2.observe($.oHours);
    // Bereich aus der Adresse, sonst der zuletzt gezeigte; der frühere Bereich PV ist jetzt Solar
    let tab = tabFromQuery(location.search);
    if (!tab) {
      try {
        tab = localStorage.getItem("energy-hub-tab");
      } catch (_err) {
        tab = null;
      }
    }
    this._renderDay();
    this._showTab($.panes[tab] ? tab : "overview");
    this._resize3 = new ResizeObserver(() => this._seekBriefing());
    this._resize3.observe($.panes.overview);
    for (const type of ["pointerdown", "wheel"]) root.addEventListener(type, () => { this._briefUntil = 0; }, { passive: true });
    this._openBriefing();
  }

  /* ---------------------------------------------------------- Zustände */

  _state(key) {
    const id = this._snap?.entities?.[key];
    return id ? this._hass?.states?.[id] : undefined;
  }

  _value(key, kind) {
    const st = this._state(key);
    if (!st) return null;
    let value = Number(st.state);
    if (!Number.isFinite(value) || st.state === "") return null;
    const unit = String(st.attributes?.unit_of_measurement || "").toLowerCase();
    if (kind === "power") value *= { kw: 1000, mw: 1e6 }[unit] || 1;
    if (kind === "energy") value *= { wh: 0.001, mwh: 1000 }[unit] || 1;
    return value;
  }

  _queueRender() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      this._render();
    });
  }

  _render() {
    const snap = this._snap;
    if (!snap || !this._built) return;
    const $ = this.$;
    const st = snap.state;
    const cfg = snap.entities;

    const hasHp = this._hasHeatPump();
    $.headline.textContent = hasHp ? this._heatHeadline(st) : "Noch keine Wärmepumpe hinterlegt.";
    if (hasHp) {
      $.reason.textContent = st.override ? "" : st.reason;
    } else {
      $.reason.textContent = hasSurplus(snap) && !st.override ? `Die Regelung stünde gerade auf ${MODE_NAME[st.mode]}. ${st.reason}` : "";
    }
    $.nohp.hidden = hasHp;
    if (!hasHp) {
      $.nohp.replaceChildren(
        "Für die Wärmepumpe sind noch keine Sensoren hinterlegt. ",
        hasSurplus(snap) ? "Die Regelung läuft trotzdem mit und schreibt ins Logbuch, wann sie angehoben oder abgesenkt hätte. " : "",
        $.nohpLink);
    }
    $.silent.hidden = !hasHp || !this._heatPumpSilent();
    this._scene.el.hidden = !hasHp;
    $.dry.hidden = !st.dry_run || !hasHp;
    $.nopv.hidden = hasSurplus(snap);
    if (st.last_error) {
      this._fail(`Die Wärmepumpe hat die letzte Vorgabe nicht angenommen: ${st.last_error}`);
    } else if ($.error.textContent.startsWith("Die Wärmepumpe hat")) {
      $.error.hidden = true;
    }

    // Bedienung
    $.auto.setAttribute("aria-checked", String(st.automation));
    $.autoText.textContent = st.automation ? "Die Regeln entscheiden" : "Ausgeschaltet, es wird nichts verstellt";
    for (const [mode, btn] of Object.entries($.modes)) {
      btn.setAttribute("aria-pressed", String(st.override?.mode === mode));
    }
    $.modes.strong.hidden = !snap.settings.strong_enabled && st.override?.mode !== "strong";
    $.endOverride.hidden = !st.override;

    // Anlagenbild mit Kamin und Speicher
    if (hasHp) renderScene(this._scene, snap, this._hass);

    this._renderFacts();
    this._renderRules();
    this._renderLog(false);
    this._renderLive();
    this._renderPriority();
    this._renderBriefing();
    this._renderDay();
  }

  /** Briefing für heute und die nächsten Tage; an einem früheren Tag ausgeblendet. */
  _renderBriefing() {
    const $ = this.$;
    const b = this._snap.briefing;
    $.oBriefSec.hidden = !b || this._day !== null;
    const key = JSON.stringify(b ?? null);
    if (!b || key === this._briefKey) return;
    this._briefKey = key;
    if (b.error) {
      $.oBrief.replaceChildren(h("p", { class: "empty" }, b.error));
      return;
    }
    const { chart } = b;
    const days = briefingDays(b.days);
    const hours = briefingHours(chart.hours);
    const good = b.days[0].rating !== "wenig";
    const rows = [["Ziel für heute", `${b.goal}. ${b.goal_text}`], ["Wäsche", b.wash], ["So kommst du heute rum", b.outlook],
      ["Stromverbrauch", [b.yesterday, b.trend].filter(Boolean).join(" ")]].filter(([, text]) => text);
    const open = Boolean($.oBrief.querySelector("details")?.open);
    $.oBrief.replaceChildren(h("div", { class: "brief" },
      h("div", { class: "b-top" },
        h("div", {}, h("span", {}, "Sonne heute"),
          h("p", { class: "b-sun" }, days[0].value, h("small", {}, " kWh")), h("span", {}, chart.next)),
        h("div", { class: `b-wash${chart.wash.good ? " good" : ""}` }, washer(),
          h("p", {}, chart.wash.title, h("b", {}, chart.wash.text)))),
      hours.length > 0 && h("div", { class: "b-chart" },
        h("h3", {}, "Tagesverlauf", h("small", { class: "b-legend" }, "Grundverbrauch")),
        h("ol", { class: `b-hours${good ? " good" : ""}`, "aria-label": "Sonne heute je Stunde" }, hours.map((x) =>
          h("li", { class: x.best ? "best" : null, title: x.title, "aria-label": x.title },
            h("div", {}, h("i", { style: `height:${x.height.toFixed(1)}%` }), h("u", { style: `bottom:${x.base.toFixed(1)}%` })),
            h("span", {}, x.label))))),
      h("div", { class: "b-chart" },
        h("h3", {}, "Nächste Tage", h("small", {}, "kWh am Tag")),
        h("ol", { class: "b-days", "aria-label": "Sonne der nächsten Tage" }, days.map((d) => {
          const title = `${d.name}: ${d.kwh}, ${d.when ? `${d.when} ${d.text}` : "kaum Sonne"}`;
          return h("li", { class: d.rating, title, "aria-label": title },
            h("div", {}, d.rating !== "wenig" && washer(), h("b", {}, d.value), h("i", { style: `height:${(d.share * 70).toFixed(1)}px` })),
            h("span", {}, d.short));
        }))),
      chart.tiles.length > 0 && h("div", { class: "b-tiles" }, chart.tiles.map((x) => h("div", {},
        h("span", {}, x.label), h("b", {}, x.value),
        x.share !== null && h("div", { class: "b-share" }, h("i", { style: `width:${(x.share * 100).toFixed(1)}%` })),
        x.notes.map((note) => h("span", {}, note))))),
      h("details", { open }, h("summary", {}, "Ausführlicher Text"),
        h("dl", {}, rows.map(([name, text]) => h("div", {}, h("dt", {}, name), h("dd", {}, text)))))));
  }

  /** Nach einem Tipp auf die Benachrichtigung: Übersicht von heute, das Briefing oben im Bild. */
  _openBriefing() {
    if (!this._built || !wantsBriefing(location.search)) return;
    // Merkmal entfernen, sonst spränge jeder spätere Wechsel wieder hierher
    const url = new URL(location.href);
    url.searchParams.delete("briefing");
    history.replaceState(history.state, "", url);
    this._setDay(null);
    this._showTab("overview");
    // Was darüber steht, lädt noch nach: kurz nachführen, bis jemand selbst scrollt
    this._briefUntil = Date.now() + 5000;
    this._seekBriefing();
  }

  _seekBriefing() {
    const sec = this.$?.oBriefSec;
    if (Date.now() < (this._briefUntil || 0) && this._tab === "overview" && sec && !sec.hidden) sec.scrollIntoView({ block: "start" });
  }

  /** Kamin und Speicher aus den aktuellen Zuständen: Temperaturen, brennt, bereit, liefert. */
  _liveAux() {
    return liveAux(this._snap, this._hass);
  }

  _renderFacts() {
    const { state: st, entities: cfg, settings: set } = this._snap;
    const items = [];
    if (hasSurplus(this._snap)) {
      const on = st.on || null;
      const raised = RAISED.includes(st.mode);
      const above = minutesSince(st.above_since);
      const below = minutesSince(st.below_since);
      const strongFor = minutesSince(st.strong_since);
      const balance = usesBalance(set, cfg);
      const mean = Number(set.smoothing_min) > 0 ? `Mittel ${nf0.format(set.smoothing_min)} min` : "";
      const off = Number(set.boost_off_w);
      const limit = fmtW(on ? on.threshold_w : set.boost_on_w);
      const belowHint = below === null || !raised ? ""
        : balance || off >= 0 ? `seit ${below} min unter ${fmtW(off)}`
        : `seit ${below} min über ${fmtW(-off)} Netzbezug`;
      const aboveHint = above !== null && !raised ? `seit ${above} min über ${limit}` : "";
      const strongHint = st.mode !== "boost" || !set.strong_enabled ? ""
        : strongFor !== null ? `seit ${strongFor} min über ${fmtW(set.strong_on_w)}`
        : `stark anheben ab ${fmtW(set.strong_on_w)}`;
      if (on?.available) {
        items.push(["PV-Überschuss", fmtW(shownSurplus(st.inputs.surplus_w)), [mean, strongHint].filter(Boolean).join(", ")]);
        const avHint = raised ? "" : aboveHint || `Anheben ab ${limit}${on.learned ? ", gelernt" : ""}`;
        items.push(["Für die Wärmepumpe übrig", fmtW(shownSurplus(on.value_w)),
          [avHint, on.battery_fills ? "mit Ladeleistung, der Akku wird ohnehin voll" : ""].filter(Boolean).join(", ")]);
      } else {
        const hint = [mean, aboveHint || strongHint || (balance ? "" : belowHint)].filter(Boolean).join(", ");
        items.push(["PV-Überschuss", fmtW(shownSurplus(st.inputs.surplus_w)), hint]);
      }
      if (balance) {
        const bat = this._value("ent_battery_power", "power");
        const what = belowHint || (raised ? `Anheben endet unter ${fmtW(set.boost_off_w)}`
          : isNum(st.inputs.balance_w) && st.inputs.balance_w < 0 ? "so viel liefern gerade Akku und Netz"
          : "entscheidet, wann das Anheben endet");
        items.push(["Überschuss ohne Akku", fmtW(st.inputs.balance_w),
          [mean, bat === null ? "Akku meldet keinen Wert und zählt als 0 W" : what].filter(Boolean).join(", ")]);
      }
    }
    const reload = st.dhw_reload;
    if (reload) {
      const at = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
      items.push(["Warmwasser nachladen",
        reload.active_since ? `läuft seit ${at(reload.active_since)}`
          : reload.done_today && reload.last ? `heute ${at(reload.last)}` : "wartet",
        reload.active_since || reload.done_today ? "" : reload.wait || ""]);
    }
    if (cfg.ent_forecast_today) items.push(["Prognose Rest heute", fmtKwh(st.inputs.forecast_kwh)]);
    if (cfg.ent_forecast_tomorrow) items.push(["Prognose morgen", fmtKwh(st.inputs.forecast_tomorrow_kwh)]);
    const el = heatPumpPower(this._value("ent_power_el", "power"), cfg.ent_compressor ? this._state("ent_compressor")?.state : undefined);
    if (cfg.ent_power_el) items.push(["Strom Wärmepumpe", fmtKw(el)]);
    const sup = this._wpSupply?.day === this._day ? this._wpSupply : null;
    if (sup && isNum(sup.wp) && sup.wp > 0) {
      const battery = Boolean(cfg.ent_battery_power);
      items.push([`Wärmepumpe ${this._dayWord()}`, `${nf1.format(sup.wp)} kWh`, supplyText(sup, battery)]);
      const r = sup.raised;
      if (isNum(r.wp) && r.wp > 0) {
        items.push([`Beim Anheben ${this._dayWord()}`, `${nf1.format(r.wp)} kWh`,
          `${fmtPct(clamp01(r.pv / r.wp))} vom Dach, ${fmtDur(r.min)} angehoben${st.dry_run ? " (nur im Probebetrieb)" : ""}`]);
      }
    }
    const live = this._liveAux();
    if (cfg.ent_storage) {
      const hint = live.drawing ? "liefert gerade Wärme"
        : live.ready === null ? ""
        : `${live.ready ? "bereit" : "noch nicht bereit"}, ab ${fmtC(live.readyAt)}${live.relative ? ` (Rücklaufsoll + ${nf0.format(set.storage_ready_delta_k)} K)` : ""}`;
      items.push(["Speicher", fmtC(live.storeTemp), hint]);
    }
    if (cfg.ent_fireplace) {
      items.push(["Kamin", fmtC(live.fireTemp), live.fireStatus || (live.fireOn === null ? "" : live.fireOn ? "brennt" : "aus")]);
    }
    if (cfg.ent_lock && this._draws) {
      const d = this._draws;
      const dur = d.todayMs >= 3600e3
        ? `${Math.floor(d.todayMs / 3600e3)} h ${Math.round((d.todayMs % 3600e3) / 60e3)} min`
        : `${Math.round(d.todayMs / 60e3)} min`;
      items.push([`Wärme aus dem Speicher ${this._dayWord()}`, `${d.today}-mal`, d.week !== null ? `${dur}, in 7 Tagen ${d.week}-mal` : dur]);
    }
    this.$.facts.replaceChildren(
      ...items.map(([label, value, hint]) =>
        h("div", {}, h("dt", {}, label), h("dd", {}, value, hint ? h("small", {}, hint) : null)))
    );
    this.$.facts.parentElement.hidden = items.length === 0;
  }

  _renderRules() {
    const set = this._snap.settings;
    const settingsHref = `/config/integrations/integration/${DOMAIN}`;
    const mean = Number(set.smoothing_min) > 0
      ? ` Gerechnet wird mit dem Mittel der letzten ${nf0.format(set.smoothing_min)} min.`
      : "";
    const st = this._snap.state;
    const cfg = this._snap.entities;
    const learned = st.learned || {};
    const available = Boolean(cfg.ent_power_el) || usesBalance(set, cfg);
    const threshold = st.on ? st.on.threshold_w : Number(set.boost_on_w);
    let on = available
      ? `Angehoben wird, wenn für die Wärmepumpe ${nf0.format(set.boost_on_min)} min lang mehr als ${fmtW(threshold)} übrig sind.`
      : `Angehoben wird, wenn der PV-Überschuss ${nf0.format(set.boost_on_min)} min lang über ${fmtW(threshold)} liegt.`;
    if (st.on?.learned) {
      on += ` So viel zieht sie im Lauf, gelernt aus ${fmtDur(learned.run_min)} Laufzeit.`;
    } else if (set.boost_on_learned && cfg.ent_power_el) {
      on += ` Sobald Energy Hub aus 30 min Laufzeit gelernt hat, wie viel die Wärmepumpe zieht, gilt dieser Wert (bisher ${fmtDur(learned.run_min || 0)}).`;
    }
    if (available) {
      on += cfg.ent_power_el
        ? " Übrig ist der Überschuss plus das, was die Wärmepumpe gerade selbst zieht."
        : " Übrig ist der Überschuss.";
      if (usesBalance(set, cfg)) on += " Der Akku lädt zuerst, Strom aus ihm zählt nicht.";
    }
    if ((this._snap.surplus_parts || []).length > 1) {
      const names = this._snap.surplus_parts.slice(1).map((x) => this._hass?.states?.[x.id]?.attributes?.friendly_name || x.id);
      on += ` Im Überschuss herausgerechnet, die Wärmepumpe hat also Vorrang: ${names.join(", ")}.`;
    }
    const parts = [
      `${on}${mean}`,
      usesBalance(set, this._snap.entities)
        ? `Das Anheben endet, wenn der Überschuss ohne Akku ${nf0.format(set.boost_off_min)} min lang unter ${fmtW(set.boost_off_w)} liegt. Das ist der Überschuss plus die Ladeleistung des Akkus: Das Anheben läuft, solange die PV die Wärmepumpe trägt, und endet, wenn der Akku sie stützen müsste.`
        : Number(set.boost_off_w) < 0
          ? `Das Anheben endet, wenn ${nf0.format(set.boost_off_min)} min lang mehr als ${fmtW(-Number(set.boost_off_w))} aus dem Netz kommen.`
          : `Das Anheben endet, wenn er ${nf0.format(set.boost_off_min)} min lang unter ${fmtW(set.boost_off_w)} liegt.`,
    ];
    if (usesBalance(set, cfg) && cfg.ent_battery_soc) {
      parts.push(isNum(learned.battery_kwh)
        ? `Der Akku fasst rund ${fmtKwh(learned.battery_kwh)}, gelernt aus Ladung und Ladestand. Reicht die Prognose für den Rest des Tages für das Doppelte dessen, was ihm zum Vollladen fehlt, zählt auch seine Ladeleistung als übrig.`
        : "Sobald Energy Hub die Kapazität des Akkus aus Ladung und Ladestand gelernt hat, zählt auch seine Ladeleistung als übrig, wenn er laut Prognose ohnehin voll wird.");
    }
    if (st.dhw_reload) {
      parts.push(`Warmwasser wird einmal am Tag nachgeladen: nach Mittag, wenn für die Wärmepumpe 10 min lang nur noch zwischen ${fmtW(threshold)} und ${fmtW(threshold * 1.5)} übrig sind, der Akku voll ist und das Warmwasser mindestens 4 K unter dem Soll liegt. Dann senkt Energy Hub die Warmwasser-Hysterese auf ${nf1.format(set.dhw_reload_hyst_k)} K und stellt sie danach zurück, spätestens nach 90 min.`);
    }
    if (set.strong_enabled) {
      parts.push(`Stark angehoben wird, wenn beim Anheben ${nf0.format(set.boost_on_min)} min lang noch mehr als ${fmtW(set.strong_on_w)} übrig sind. Trägt die PV das nicht mehr, geht es zurück auf einfaches Anheben, solange es dafür reicht.`);
    }
    if (set.setback_enabled) {
      const overnight = String(set.setback_start).slice(0, 5) > String(set.setback_end).slice(0, 5);
      const conds = [overnight
        ? `für den kommenden Tag mindestens ${fmtKwh(set.setback_min_forecast_kwh)} vorhergesagt sind (vor Mitternacht zählt die Prognose für morgen, danach die für den Rest des Tages)`
        : `für den Rest des Tages mindestens ${fmtKwh(set.setback_min_forecast_kwh)} vorhergesagt sind`];
      if (isNum(set.setback_min_outdoor_c)) conds.push(`es draußen mindestens ${fmtC(set.setback_min_outdoor_c)} hat`);
      if (isNum(set.setback_min_dhw_c)) conds.push(`das Warmwasser mindestens ${fmtC(set.setback_min_dhw_c)} hat`);
      const list = conds.length > 1 ? `${conds.slice(0, -1).join(", ")} und ${conds.at(-1)}` : conds[0];
      parts.push(`Abgesenkt wird zwischen ${hhmm(set.setback_start)} und ${hhmm(set.setback_end)} Uhr, wenn ${list}.`);
    } else {
      parts.push("Abgesenkt wird nicht.");
    }
    if (this._snap.entities.ent_storage && set.storage_blocks_boost) {
      parts.push(this._snap.entities.ent_return_target
        ? `Der Speicher gilt als bereit, wenn er mindestens ${nf0.format(set.storage_ready_delta_k)} K über der Rücklauf-Solltemperatur liegt. So rechnet auch der Regler der Wärmepumpe. Solange er bereit ist, wird nicht angehoben.`
        : `Solange der Speicher mindestens ${fmtC(Number(set.storage_ready_c))} hat, wird nicht angehoben. Dann kann der Kamin die Heizung versorgen.`);
    }
    parts.push(`Jeder Zustand wird mindestens ${nf0.format(set.min_hold_min)} min gehalten. Handbetrieb wirkt sofort.`);
    parts.push({
      dry_run: "Eingriff: keiner, die Regelung läuft im Probebetrieb.",
      smart_grid: "Eingriff: Smart-Grid-Zustand der Wärmepumpe.",
      parallel_shift: `Eingriff: Parallelverschiebung der Heizkurve, +${nf0.format(set.shift_boost_k)} K beim Anheben${set.strong_enabled ? `, +${nf0.format(set.shift_strong_k)} K beim starken Anheben` : ""} und −${nf0.format(set.shift_setback_k)} K beim Absenken.`,
    }[set.actuator]);
    const key = parts.join("|");
    if (key === this._rulesKey) return;
    this._rulesKey = key;
    this.$.rules.replaceChildren(
      ...parts.map((p) => h("p", {}, p)),
      h("p", {}, h("a", { href: settingsHref, onclick: (e) => this._navigate(e) }, "Regeln ändern")),
      h("p", { class: "foot" }, `Energy Hub ${this._snap.version}`)
    );
  }

  /* ------------------------------------------------------------ Logbuch */

  _entryTitle(e) {
    return entryTitle(e);
  }

  _entryGlyph(e) {
    const d = e.kind === "error" ? "M7 1 L13 13 H1 Z M6.2 5.5 h1.6 v3.6 h-1.6 Z M6.2 10 h1.6 v1.6 h-1.6 Z"
      : e.kind === "switch" && e.to === "strong" ? "M7 0.5 L12.5 6.5 H1.5 Z M7 6.5 L12.5 12.5 H1.5 Z"
      : e.kind === "switch" && e.to === "boost" ? "M7 2 L12.5 11 H1.5 Z"
      : e.kind === "switch" && e.to === "setback" ? "M7 12 L1.5 3 H12.5 Z"
      : e.kind === "switch" ? "M2 6 H12 V8 H2 Z"
      : e.kind === "dhw_start" || e.kind === "dhw_end" ? "M7 1 C5.5 3.5 2.5 6.5 2.5 9 A4.5 4.5 0 0 0 11.5 9 C11.5 6.5 8.5 3.5 7 1 Z"
      : e.kind === "alert" ? "M7 1 A6 6 0 1 0 7.01 1 Z M6.2 3.5 h1.6 v4.6 h-1.6 Z M6.2 9.4 h1.6 v1.6 h-1.6 Z"
      : e.kind === "load_on" ? "M7 1 A6 6 0 1 0 7.01 1 Z"
      : e.kind === "load_off" ? "M7 1 A6 6 0 1 0 7.01 1 Z M7 3 A4 4 0 1 0 7.01 3 Z"
      : e.kind === "load_ready" ? "M7 0.8 L8.8 4.9 L13.2 5.3 L9.9 8.2 L10.9 12.6 L7 10.3 L3.1 12.6 L4.1 8.2 L0.8 5.3 L5.2 4.9 Z"
      : e.kind === "alert_end" ? "M5.6 9.2 L2.8 6.4 L1.6 7.6 L5.6 11.6 L12.4 4.8 L11.2 3.6 Z"
      : "M7 4.5 a2.5 2.5 0 1 0 0.01 0 Z";
    return s("svg", { width: 14, height: 14, viewBox: "0 0 14 14", "aria-hidden": "true" },
      s("path", { d, "fill-rule": "evenodd" }));
  }

  _entryMeta(e) {
    const v = e.values || {};
    const bits = [];
    if (isNum(v.surplus_w)) bits.push(`Überschuss ${fmtW(shownSurplus(v.surplus_w))}`);
    if (isNum(v.available_w)) bits.push(`für die Wärmepumpe übrig ${fmtW(shownSurplus(v.available_w))}`);
    if (isNum(v.balance_w)) bits.push(`ohne Akku ${fmtW(v.balance_w)}`);
    if (isNum(v.forecast_kwh) && isNum(v.forecast_tomorrow_kwh)) {
      bits.push(`Prognose heute ${fmtKwh(v.forecast_kwh)}, morgen ${fmtKwh(v.forecast_tomorrow_kwh)}`);
    } else if (isNum(v.forecast_kwh)) bits.push(`Prognose ${fmtKwh(v.forecast_kwh)}`);
    if (isNum(v.outdoor_c)) bits.push(`außen ${fmtC(v.outdoor_c)}`);
    if (isNum(v.dhw_c)) bits.push(`Warmwasser ${fmtC(v.dhw_c)}`);
    if (isNum(v.storage_c)) bits.push(`Speicher ${fmtC(v.storage_c)}`);
    let result = "";
    if (e.result === "sent") result = `Gesendet: ${e.detail || "Vorgabe gesetzt"}`;
    else if (e.result === "simulated") result = "Nur protokolliert (Probebetrieb)";
    else if (e.result === "failed") result = `Fehlgeschlagen: ${e.detail || "unbekannter Grund"}`;
    return [bits.join(", "), result].filter(Boolean);
  }

  _renderLog(force) {
    const snap = this._snap;
    if (!force && snap.log_rev === this._lastLogRev) return;
    this._lastLogRev = snap.log_rev;
    const log = snap.log || [];
    const $ = this.$;
    if (!log.length) {
      $.log.replaceChildren(h("p", { class: "empty" },
        "Noch keine Einträge. Sobald die Regelung etwas ändert, steht es hier mit Uhrzeit und Begründung."));
      $.more.hidden = true;
      return;
    }
    const nodes = [];
    let lastDay = "";
    for (const e of log.slice(0, this._logShown)) {
      const when = new Date(e.ts);
      const day = tfDay.format(when);
      if (day !== lastDay) {
        nodes.push(h("div", { class: "day" }, day));
        lastDay = day;
      }
      nodes.push(h("div", { class: `entry k-${e.kind}` },
        h("time", { datetime: e.ts }, tfTime.format(when)),
        this._entryGlyph(e),
        h("div", {},
          h("div", { class: "what" }, this._entryTitle(e)),
          h("p", {}, e.text),
          this._entryMeta(e).map((line) => h("p", { class: "meta" }, line)))));
    }
    $.log.replaceChildren(...nodes);
    $.more.hidden = log.length <= this._logShown;
  }

  /* -------------------------------------------------------------- Tage */

  /** „heute“, „gestern“ oder „am 17. November“ für den gezeigten Tag. */
  _dayWord(short = false) {
    const now = Date.now();
    return dayWord(this._day ?? now, now, short);
  }

  /** Gezeigter Tag im Kopf und die Überschriften, die ihn nennen. */
  _renderDay() {
    const $ = this.$;
    if (!$?.dayBar) return;
    if ($.oBriefSec) $.oBriefSec.hidden = !this._snap?.briefing || this._day !== null;
    const now = Date.now();
    const key = `${this._day}|${midnightOf(now)}|${this._firstDay}`;
    if (key === this._dayKey) return;
    this._dayKey = key;
    const nav = dayNav(this._day, this._firstDay, now);
    const short = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "numeric" })
      .format(new Date(this._day ?? now));
    $.dayLabel.textContent = nav.today ? "Heute" : nav.rel === "Gestern" ? "Gestern" : short;
    $.dayRel.textContent = nav.today ? short : nav.rel;
    $.dayLabel.parentElement.title = nav.label;
    $.dayPrev.disabled = !nav.prev;
    $.dayNext.disabled = !nav.next;
    $.dayToday.disabled = nav.today;
    const w = this._dayWord();
    $.oBalHead.textContent = `Strom ${w}: woher er kam, wohin er ging`;
    $.oHoursHead.textContent = `${cap(w)}, Stunde für Stunde`;
    $.pRankHead.textContent = `Verbraucher ${w}`;
  }

  /** Zeigt einen anderen Tag, null ist heute. Live-Werte bleiben live; Tageswerte und Verläufe folgen dem Tag. */
  _setDay(day) {
    const next = day === null || day >= midnightOf(Date.now()) ? null : midnightOf(day);
    if (next === this._day) return;
    this._day = next;
    this._enWeek = null;
    this._renderDay();
    // kurz warten, damit schnelles Weiterklicken nicht jeden Tag einzeln lädt
    this.toggleAttribute("day-busy", true);
    clearTimeout(this._dayTimer);
    this._dayTimer = setTimeout(() => {
      this._dayTimer = null;
      this._loadDay();
    }, 250);
    if (next !== null) this._loadFirstDay();
  }

  _stepDay(k) {
    this._setDay(shiftDay(this._day ?? Date.now(), k));
  }

  /** Lädt, was vom gezeigten Tag abhängt. */
  _loadDay() {
    const jobs = [this._loadEnergy(), this._loadHistory(), this._loadDraws()];
    if (this._pRange === 168) jobs.push(this._loadEnergyWeek());
    return this._track(Promise.allSettled(jobs));
  }

  /** Hält die Tageswerte blass, bis alle Ladevorgänge für den Tag fertig sind. */
  async _track(promise) {
    this._busy = (this._busy || 0) + 1;
    this.toggleAttribute("day-busy", true);
    try {
      await promise;
    } finally {
      this._busy -= 1;
      if (!this._busy && !this._dayTimer) this.removeAttribute("day-busy");
    }
  }

  /**
   * Erster Tag mit Daten, damit „Tag davor“ dort endet. Gefragt wird die Langzeitstatistik einiger Sensoren,
   * erst je Monat, dann je Tag im ersten Monat; einmal, beim ersten Schritt zurück.
   * Ohne Statistik gelten die zehn Tage, die der Recorder von sich aus aufhebt.
   */
  async _loadFirstDay() {
    if (this._firstAsked || !this._snap || !this._hass?.callWS) return;
    this._firstAsked = true;
    const cfg = this._snap.entities;
    const ids = [...new Set(FIRST_DAY_KEYS.map((key) => cfg[key]).filter(Boolean))].slice(0, 4);
    const earliest = async (t0, t1, period) => {
      try {
        const stats = await this._hass.callWS({
          type: "recorder/statistics_during_period", start_time: new Date(t0).toISOString(),
          end_time: new Date(t1).toISOString(), statistic_ids: ids, period, types: ["mean"],
        }) || {};
        return Math.min(...ids.map((id) => (stats[id]?.length ? new Date(stats[id][0].start).getTime() : Infinity)));
      } catch (_err) {
        return Infinity;
      }
    };
    const now = Date.now();
    let first = Infinity;
    if (ids.length) {
      const month = await earliest(new Date(2000, 0, 1).getTime(), now, "month");
      if (month < Infinity) {
        // die Monatszeile beginnt am Ersten, auch wenn die Daten erst später im Monat einsetzen
        const day = await earliest(month - 2 * 86400e3, Math.min(now, month + 35 * 86400e3), "day");
        first = day < Infinity ? day : month;
      }
    }
    this._firstDay = first < Infinity ? midnightOf(first) : shiftDay(now, -10);
    this._renderDay();
  }

  /* ---------------------------------------------------------- Bereiche */

  _showTab(name) {
    const $ = this.$;
    name = $.panes[name] ? name : "overview";
    this._tab = name;
    try {
      localStorage.setItem("energy-hub-tab", name);
    } catch (_err) {
      // ohne Speicher merkt sich das Panel den Bereich nur bis zum Neuladen
    }
    for (const [key, pane] of Object.entries($.panes)) pane.hidden = key !== name;
    for (const [key, btn] of Object.entries($.tabs)) {
      btn.setAttribute("aria-selected", String(key === name));
      btn.tabIndex = key === name ? 0 : -1;
    }
    // Adresse mitführen, damit ein Lesezeichen oder die Gesamtübersicht direkt hierher springt
    const url = new URL(location.href);
    if (url.searchParams.get("tab") !== name) {
      url.searchParams.set("tab", name);
      history.replaceState(history.state, "", url);
    }
    $.exportBtn.hidden = name !== "heat";
    if (name === "heat") this._drawPlots();
    if (name === "power") this._drawPower();
    if (name === "overview") {
      this._drawHours();
      if (!this._analysisAt && this._snap) this._loadAnalysis();
    }
  }

  _buildOverview(settingsHref, nav) {
    const $ = this.$;
    $.oHeadline = h("p", { class: "headline", role: "status" }, "Die Übersicht wird geladen.");
    $.oSub = h("p", { class: "reason" });
    $.oNow = h("p", { class: "reason" });
    $.oNote = h("p", { class: "note", hidden: true },
      "Für Strom und Übersicht sind noch keine Sensoren hinterlegt. Gebraucht werden Netzanschluss und PV-Anlage, dazu nach Wunsch Batterie, Wallbox und einzelne Verbraucher. ",
      h("a", { href: settingsHref, onclick: nav }, "Strom-Sensoren hinterlegen"));
    $.oBalance = h("div", { class: "bal" });
    $.oFacts = h("dl", { class: "facts" });
    $.oHours = h("div", { class: "plots" });
    $.oFind = h("div", {});
    $.oBrief = h("div", {});
    $.oBriefSec = h("section", { class: "brief-sec", hidden: true }, h("h2", {}, "Morgenbriefing"), $.oBrief);
    $.oBalHead = h("h2", {}, "Strom heute: woher er kam, wohin er ging");
    $.oHoursHead = h("h2", {}, "Heute, Stunde für Stunde");
    return h("main", { hidden: true },
      h("section", { class: "lage" },
        h("div", {}, $.oHeadline, $.oNow, $.oSub, $.oNote),
        ($.oBalWrap = h("div", { class: "by-day" }, $.oBalHead, $.oBalance))),
      $.oBriefSec,
      ($.oFactsSec = h("section", { class: "by-day" }, $.oFacts)),
      ($.oHoursSec = h("section", { class: "sheet by-day" },
        h("div", { class: "sheet-head" }, $.oHoursHead), $.oHours)),
      h("section", {}, h("h2", {}, "Die letzten 7 Tage"), $.oFind));
  }

  /* ---------------------------------------------------------- Vorrang */

  _buildPriority(settingsHref, nav) {
    const $ = this.$;
    $.vError = h("p", { class: "note error", role: "alert", hidden: true });
    $.vList = h("ol", { class: "prio" });
    $.vAdd = h("button", { class: "solid more", onclick: () => this._openLoad(null) }, "Eintrag hinzufügen");
    $.wbText = h("small", {});
    const toggle = (label, onclick) => h("button", { class: "switch", role: "switch", "aria-checked": "false", "aria-label": label, onclick });
    $.wbActive = toggle("Wallbox nach Überschuss", () => this._priorityCall("priority_active", { entry_id: "wallbox", active: !this._wallboxEntry().active }));
    $.wbBattery = toggle("Wallbox dem Akku vorziehen", () => this._priorityCall("wallbox", { before_battery: !this._wallboxEntry().before_battery }));
    $.wbValue = h("output", {});
    $.wbHint = h("p", { class: "hint" });
    $.wbRange = h("input", {
      type: "range", step: 50, "aria-label": "Anpassung Ladeleistung in Watt",
      oninput: () => this._showOffset(Number($.wbRange.value)),
      onchange: () => this._priorityCall("wallbox", { offset_w: Number($.wbRange.value) }),
    });
    return h("main", { hidden: true },
      h("section", {},
        h("h2", {}, "Wer bekommt den Überschuss zuerst?"),
        h("p", { class: "reason" }, "Von oben nach unten. Reicht der Strom nicht mehr für alle, geht der unterste Eintrag zuerst aus."),
        $.vError, $.vList, $.vAdd),
      ($.wbSec = h("section", {}, h("h2", {}, "Wallbox"),
        h("div", { class: "wb" },
          h("div", { class: "line" }, h("div", {}, h("p", {}, "Nach Überschuss laden"), $.wbText), $.wbActive),
          h("div", { class: "line" }, h("div", {}, h("p", {}, "Dem Akku vorziehen"),
            h("small", {}, "An: Was der Akku gerade lädt, darf auch das Auto nehmen. Aus: Der Akku lädt zuerst.")), $.wbBattery),
          h("div", {}, h("div", { class: "line" }, h("p", {}, "Anpassung Ladeleistung"), $.wbValue), $.wbRange, $.wbHint)))),
      h("section", { class: "solar-link" },
        h("p", {}, "Netzanschluss, Akku und Wallbox werden im Schritt Strom hinterlegt, das Handy für Benachrichtigungen im Schritt Benachrichtigung."),
        h("a", { class: "solid", href: settingsHref, onclick: nav }, "Einstellungen")));
  }

  _wallboxEntry() {
    return this._snap?.priority?.entries.find((e) => e.kind === "wallbox") || {};
  }

  /** Befehl an die Liste; liefert die Fehlermeldung oder null. */
  async _priorityCall(type, data) {
    const note = this.$.vError;
    note.hidden = true;
    try {
      await this._hass.callWS({ type: `${DOMAIN}/${type}`, ...data });
      return null;
    } catch (err) {
      note.textContent = err?.message || String(err);
      note.hidden = false;
      return note.textContent;
    }
  }

  _showOffset(w) {
    this.$.wbValue.textContent = `${w > 0 ? "+" : ""}${fmtW(w)}`;
    this.$.wbHint.textContent = offsetText(w);
  }

  _renderPriority() {
    const $ = this.$;
    const priority = this._snap.priority;
    if (!priority) return;
    const admin = this._hass?.user?.is_admin !== false;
    const rows = priorityRows(priority);
    const key = JSON.stringify([rows, admin]);
    if (key !== this._priorityKey) {
      this._priorityKey = key;
      const focus = this.shadowRoot.activeElement?.dataset?.act;
      const act = (row, name, props, ...children) => h("button", { "data-act": `${row.id}:${name}`, ...props }, ...children);
      $.vList.replaceChildren(...rows.map((r) => h("li", { class: `${r.on ? "on" : ""}${r.active ? "" : " off"}` },
        h("span", { class: "rank-no", "aria-label": `Platz ${r.rank}` }, r.rank),
        h("div", { class: "what" }, h("b", {}, r.name), h("small", {}, r.sub), h("p", {}, r.text)),
        r.toggle ? act(r, "active", {
          class: "switch", role: "switch", "aria-checked": String(r.active), "aria-label": `${r.name} nutzen`,
          onclick: () => this._priorityCall("priority_active", { entry_id: r.id, active: !r.active }),
        }) : h("span", {}),
        admin ? h("div", { class: "acts" },
          act(r, "up", { "aria-label": `${r.name} nach oben`, disabled: !r.up, onclick: () => this._moveLoad(r.id, -1) }, "↑"),
          act(r, "down", { "aria-label": `${r.name} nach unten`, disabled: !r.down, onclick: () => this._moveLoad(r.id, 1) }, "↓"),
          r.editable ? act(r, "edit", { "aria-label": `${r.name} bearbeiten`, onclick: () => this._openLoad(r.id) }, "Bearbeiten") : null) : null)));
      if (focus) $.vList.querySelector(`[data-act="${CSS.escape(focus)}"]`)?.focus();
    }
    $.vAdd.hidden = !admin;
    const wallbox = priority.wallbox;
    const entry = this._wallboxEntry();
    $.wbSec.hidden = !wallbox.topic;
    $.wbText.textContent = wallboxText(entry, wallbox);
    $.wbActive.setAttribute("aria-checked", String(Boolean(entry.active)));
    $.wbBattery.setAttribute("aria-checked", String(Boolean(entry.before_battery)));
    if (this.shadowRoot.activeElement !== $.wbRange || this._offsetShown !== wallbox.offset_w) {
      this._offsetShown = wallbox.offset_w;
      $.wbRange.min = -wallbox.offset_limit_w;
      $.wbRange.max = wallbox.offset_limit_w;
      $.wbRange.value = wallbox.offset_w;
      this._showOffset(wallbox.offset_w);
    }
  }

  /** Verschiebt um einen sichtbaren Platz; ist die Wallbox ausgeblendet, wird sie übersprungen. */
  async _moveLoad(id, step) {
    const entries = this._snap.priority.entries;
    let at = entries.findIndex((e) => e.id === id);
    do {
      if (await this._priorityCall("priority_move", { entry_id: id, step })) return;
      at += step;
    } while (entries[at]?.shown === false);
  }

  /** Formular für einen Eintrag; ohne id ein neuer, der hinten angefügt wird. */
  _openLoad(id) {
    const old = id ? this._snap.priority.entries.find((e) => e.id === id) : null;
    const v = { ...LOAD_DEFAULTS, ...Object.fromEntries(Object.entries(old || {}).filter(([, x]) => x !== null)) };
    const dialog = this.$.loadDialog;
    const states = this._hass?.states;
    const f = {};
    const input = (key, props = {}) => (f[key] = h("input", { value: v[key], ...props }));
    const number = (key, min, max, step = 1) => input(key, { type: "number", inputmode: "decimal", min, max, step });
    const pick = (key, type, none) => {
      f[key] = h("select", {}, h("option", { value: "" }, none),
        entityOptions(states, type, v[key]).map((o) => h("option", { value: o.id, selected: o.id === v[key] }, o.name)));
      return f[key];
    };
    const field = (label, control, hint) => h("label", {}, label, control, hint ? h("small", {}, hint) : null);
    f.kind = h("select", { onchange: () => show() },
      h("option", { value: "switch", selected: v.kind === "switch" }, "Gerät schalten"),
      h("option", { value: "notify", selected: v.kind === "notify" }, "Nur benachrichtigen"));
    f.before_battery = h("input", { type: "checkbox", checked: v.before_battery });
    const switchField = field("Schalter", pick("switch_entity", "switch", "Bitte wählen"),
      "Nach dem Speichern schaltet Energy Hub diese Entität selbst ein und aus.");
    const notifyHint = h("small", {}, "Reicht der Überschuss, kommt einmal am Tag eine Benachrichtigung.");
    const hold = field("Mindestens an/aus (min)", number("hold_min", 0, 240));
    const show = () => {
      const sw = f.kind.value === "switch";
      switchField.hidden = hold.hidden = !sw;
      notifyHint.hidden = sw;
    };
    const status = h("p", { class: "dlg-status error", role: "alert" });
    const send = async (type, data) => {
      const error = await this._priorityCall(type, data);
      status.textContent = error || "";
      this.$.vError.hidden = true;
      if (!error) dialog.close();
    };
    const save = () => {
      const entry = { ...(old ? { id: old.id, active: old.active } : {}) };
      for (const [key, el] of Object.entries(f)) {
        entry[key] = el.type === "checkbox" ? el.checked : el.type === "number" ? (el.value === "" ? null : Number(el.value)) : el.value || null;
      }
      return send("priority_save", { entry });
    };
    let sure = false;
    dialog.replaceChildren(
      h("h2", { id: "load-title" }, old ? `${old.name} bearbeiten` : "Eintrag hinzufügen"),
      h("div", { class: "form" },
        field("Name", input("name", { type: "text", maxlength: 40, placeholder: "etwa Badheizung" })),
        h("label", {}, "Was soll passieren?", f.kind, notifyHint),
        switchField,
        field("Leistung, höchstens (W)", number("power_w", 50, 25000), "So viel muss übrig sein. Unter 80 % davon geht das Gerät wieder aus."),
        field("Leistungs-Sensor (freiwillig)", pick("power_entity", "power", "Keiner"), "Damit rechnet Energy Hub genauer. Ohne ihn zählt die Leistung von oben, solange das Gerät an ist."),
        h("details", { open: Boolean(old && (v.limit_entity || v.before_battery)) }, h("summary", {}, "Bedingung und Zeiten"), h("div", {},
          field("Nur einschalten, solange", pick("limit_entity", "limit", "Keine Bedingung"), "Etwa die Temperatur im Bad."),
          field("… unter diesem Wert liegt", number("limit_below", null, null, "any")),
          h("label", { class: "check" }, f.before_battery, h("span", {}, "Vor dem Akku", h("br", {}), h("small", {}, "Was der Akku lädt, zählt dann auch als übrig."))),
          h("div", { class: "three" }, field("Ein nach (min)", number("on_min", 0, 120)), field("Aus nach (min)", number("off_min", 0, 120)), hold)))),
      status,
      h("div", { class: "dlg-actions" },
        old ? h("button", { class: "plain", onclick: (e) => {
          if (sure) return send("priority_delete", { entry_id: old.id });
          sure = true;
          e.currentTarget.textContent = "Wirklich löschen";
          return null;
        } }, "Löschen") : null,
        h("button", { class: "plain", onclick: () => dialog.close() }, "Abbrechen"),
        h("button", { class: "solid", onclick: save }, "Speichern")));
    show();
    dialog.showModal();
  }

  _buildPower(settingsHref, nav) {
    const $ = this.$;
    this._pRange = 24;
    $.pHeadline = h("p", { class: "headline", role: "status" }, "Die Stromdaten werden geladen.");
    $.pSub = h("p", { class: "reason" });
    $.pNote = h("p", { class: "note", hidden: true },
      "Für den Bereich Strom sind noch keine Sensoren hinterlegt. ",
      h("a", { href: settingsHref, onclick: nav }, "Strom-Sensoren hinterlegen"));
    $.pMissing = h("p", { class: "note", hidden: true });
    $.pMissingLink = h("a", { href: settingsHref, onclick: nav }, "Zähler hinterlegen");
    $.pBalance = h("div", { class: "bal" });
    $.pFacts = h("dl", { class: "facts" });
    $.pRanges = h("div", { class: "seg", role: "group", "aria-label": "Zeitraum" },
      [[24, "24 Stunden"], [48, "48 Stunden"], [168, "7 Tage"]].map(([hours, label]) => h("button", {
        "aria-pressed": String(hours === this._pRange),
        onclick: (e) => {
          this._pRange = hours;
          for (const b of $.pRanges.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
          if (hours === 168 && !this._enWeek) this._loadEnergyWeek();
          else this._drawPower();
        },
      }, label)));
    $.pPlots = h("div", { class: "plots" });
    $.pRank = h("div", { class: "rank" });
    $.pRankHead = h("h2", {}, "Verbraucher heute");
    return h("main", { hidden: true },
      h("section", { class: "lage" },
        h("div", {}, $.pHeadline, $.pSub, $.pNote, $.pMissing),
        ($.pBalWrap = h("div", {}, h("h2", {}, "Strom jetzt: woher er kommt, wohin er geht"), $.pBalance))),
      ($.pFactsSec = h("section", { class: "by-day" }, $.pFacts)),
      ($.pSheet = h("section", { class: "sheet by-day" },
        h("div", { class: "sheet-head" }, h("h2", {}, "Verlauf"), $.pRanges), $.pPlots)),
      ($.pRankSec = h("section", { class: "by-day" }, $.pRankHead, $.pRank)),
      h("section", { class: "solar-link" },
        h("p", {}, "Paneele, Wechselrichter und die Auswertung der PV-Anlage zeigt die Integration Solar."),
        h("a", { class: "solid", href: "/solar", onclick: nav }, "Solar öffnen")));
  }

  /* ------------------------------------------------------------- Strom */

  _hasPower() {
    const cfg = this._snap?.entities;
    return Boolean(cfg && (cfg.ent_grid_power || cfg.ent_pv_power || cfg.ent_house_power
      || cfg.ent_grid_import_energy || cfg.ent_grid_export_energy));
  }

  /** Erster hinterlegter Zähler je Größe, siehe ENERGY_COUNTERS. */
  _counterIds() {
    const cfg = this._snap?.entities || {};
    const out = {};
    for (const [key, keys] of Object.entries(ENERGY_COUNTERS)) {
      const id = keys.map((k) => cfg[k]).find(Boolean);
      if (id) out[key] = id;
    }
    return out;
  }

  _energyFactor(id) {
    const unit = String(this._hass?.states?.[id]?.attributes?.unit_of_measurement || "").toLowerCase();
    return { wh: 0.001, mwh: 1000 }[unit] || 1;
  }

  /** Zähler als mittlere Leistung je Raster; null, wenn die Statistik nichts liefert. */
  async _counterGrids(counters, t0, t1, step, n, period) {
    const ids = [...new Set(Object.values(counters))];
    if (!ids.length) return {};
    const stats = await this._statRows(ids, t0, t1, period, "change");
    const out = {};
    for (const [key, id] of Object.entries(counters)) {
      out[key] = stats[id].length ? counterPower(stats[id], t0, step, n, this._energyFactor(id)) : null;
    }
    return out;
  }

  /**
   * Statistik als Zeilen [[Beginn, Wert, Dauer]] je Sensor; type ist "mean" oder "change".
   * Home Assistant löscht die 5-Minuten-Werte zusammen mit dem Verlauf (von sich aus nach zehn Tagen),
   * die Stundenwerte bleiben. Fehlen 5-Minuten-Werte am Anfang des Fensters, springen davor ganze Stunden ein.
   */
  async _statRows(ids, t0, t1, period, type) {
    const fetch = async (list, p) => {
      try {
        return await this._hass.callWS({
          type: "recorder/statistics_during_period", start_time: new Date(t0).toISOString(),
          end_time: new Date(t1).toISOString(), statistic_ids: list, period: p, types: [type],
        }) || {};
      } catch (_err) {
        return {};
      }
    };
    const rows = (list, dur) => (list || []).filter((r) => isNum(r[type])).map((r) => [new Date(r.start).getTime(), r[type], dur]);
    const fine = await fetch(ids, period);
    const out = {};
    for (const id of ids) out[id] = rows(fine[id], period === "5minute" ? 300e3 : 3600e3);
    if (period !== "5minute") return out;
    const firstAt = (id) => out[id][0]?.[0] ?? Infinity;
    const late = ids.filter((id) => firstAt(id) > t0 + 3600e3);
    if (!late.length) return out;
    const coarse = await fetch(late, "hour");
    for (const id of late) {
      const until = Math.min(firstAt(id), t1);
      out[id] = [...rows(coarse[id], 3600e3).filter(([t]) => t + 3600e3 <= until), ...out[id]];
    }
    return out;
  }

  _powerFactor(id) {
    const unit = String(this._hass?.states?.[id]?.attributes?.unit_of_measurement || "").toLowerCase();
    return { kw: 1000, mw: 1e6 }[unit] || 1;
  }

  _name(id) {
    const name = this._hass?.states?.[id]?.attributes?.friendly_name || id.split(".").pop().replaceAll("_", " ");
    return name.replace(/\s+(Leistung|Power|Wirkleistung|power)$/i, "");
  }

  _hasHeatPump() {
    const cfg = this._snap?.entities || {};
    return HEATPUMP_KEYS.some((key) => cfg[key]);
  }

  /** Wärmepumpe hinterlegt, aber keiner ihrer Sensoren hat einen Wert (etwa ohne Modbus-Verbindung). */
  _heatPumpSilent() {
    const cfg = this._snap?.entities || {};
    const ids = HEATPUMP_KEYS.map((key) => cfg[key]).filter(Boolean);
    return ids.length > 0 && ids.every((id) => {
      const st = this._hass?.states?.[id];
      return !st || isGap(st.state);
    });
  }

  _heatHeadline(st) {
    const since = fmtClock(st.since);
    if (st.override) {
      const until = st.override.until ? `bis ${fmtClock(st.override.until)}` : "bis du ihn beendest";
      return `Handbetrieb: ${MODE_NAME[st.override.mode]}, ${until}.`;
    }
    if (!st.automation) return "Die Automatik ist aus. Die Heizung läuft normal.";
    if (st.mode === "boost") return `Die Heizung ist seit ${since} angehoben.`;
    if (st.mode === "strong") return `Die Heizung ist seit ${since} stark angehoben.`;
    if (st.mode === "setback") return `Die Heizung ist seit ${since} abgesenkt.`;
    return "Die Heizung läuft im Normalbetrieb.";
  }

  /** Strombilanz aus den aktuellen Zuständen (Watt). */
  _liveBalance() {
    const cfg = this._snap.entities;
    const set = this._snap.settings;
    const consumers = this._snap.consumers || [];
    const one = (id) => {
      if (!id) return null;
      const st = this._hass?.states?.[id];
      const v = st && !isGap(st.state) ? Number(st.state) : NaN;
      return [Number.isFinite(v) ? v * this._powerFactor(id) : null];
    };
    const bal = energyBalance({
      grid: one(cfg.ent_grid_power), pv: one(cfg.ent_pv_power), battery: one(cfg.ent_battery_power),
      house: one(cfg.ent_house_power), wp: one(cfg.ent_power_el), wallbox: one(cfg.ent_wallbox_power),
      consumers: consumers.map((id) => one(id) || [null]),
    }, { gridSign: set.grid_sign, batterySign: set.battery_sign });
    const live = {};
    for (const [key, arr] of Object.entries(bal)) if (key !== "consumers") live[key] = arr[0] ?? null;
    const socState = cfg.ent_battery_soc ? this._hass?.states?.[cfg.ent_battery_soc] : null;
    live.soc = socState && !isGap(socState.state) && Number.isFinite(Number(socState.state)) ? Number(socState.state) : null;
    return live;
  }

  /** Zwei Balken auf gleicher Skala: woher der Strom kommt und wohin er geht. */
  _renderBalance(host, v, fmt) {
    const sources = [["k-pv", "Dach", v.pv], ["k-bat", "Batterie", v.dis], ["k-grid", "Netz", v.imp]];
    const sinks = [
      ["k-wp", "Wärmepumpe", v.wp], ["k-wb", "Wallbox", v.wallbox], ["k-small", "Weitere Verbraucher", v.small],
      ["k-rest", "Übriges Haus", v.rest], ["k-bat", "Batterie laden", v.chg], ["k-grid", "Einspeisung", v.exp],
    ];
    const total = (list) => list.reduce((sum, [, , value]) => sum + (isNum(value) ? value : 0), 0);
    const max = Math.max(total(sources), total(sinks));
    if (!(max > 0)) {
      host.replaceChildren(h("p", { class: "empty" }, "Noch keine Werte."));
      return;
    }
    const row = (label, list) => {
      const shown = list.filter(([, , value]) => isNum(value) && value / max >= 0.004);
      return [
        h("div", { class: "bal-row" },
          h("span", {}, label),
          h("div", { class: "bal-bar", style: `width:${((total(list) / max) * 100).toFixed(2)}%`, role: "img",
            "aria-label": `${label}: ${shown.map(([, name, value]) => `${name} ${fmt(value)}`).join(", ")}` },
            shown.map(([cls, , value]) => h("i", { class: cls, style: `flex:${value} 1 0` })))),
        h("dl", { class: "bal-key" }, shown.map(([cls, name, value]) =>
          h("div", {}, h("i", { class: cls }), h("dt", {}, name), h("dd", {}, fmt(value))))),
      ];
    };
    host.replaceChildren(...row("Woher", sources), ...row("Wohin", sinks));
  }

  _renderLive() {
    const snap = this._snap;
    const $ = this.$;
    const has = this._hasPower();
    $.pNote.hidden = has;
    $.oNote.hidden = has;
    // Sensoren ohne Aufzeichnung: Tageswerte fehlen, solange kein Zähler einspringt
    const en = this._en;
    const missing = (en?.missing || []).filter((id) => !(id === snap.entities.ent_grid_power && en.counters.imp && en.counters.exp));
    $.pMissing.hidden = !has || !missing.length;
    if (missing.length) {
      $.pMissing.replaceChildren(
        `Für ${missing.map((id) => `„${this._name(id)}“`).join(", ")} gibt es gerade einen Wert, aber keinen Verlauf in Home Assistant. `
          + "Vermutlich ist der Sensor vom Recorder ausgeschlossen. Dann fehlen Tageswerte und Verlauf; Zähler in kWh springen für die Tageswerte ein. ",
        $.pMissingLink);
    }
    for (const el of [$.oBalWrap, $.oFactsSec, $.oHoursSec, $.pBalWrap, $.pFactsSec, $.pSheet, $.pRankSec]) el.hidden = !has;
    const hasHp = this._hasHeatPump();
    const heat = hasHp ? this._heatHeadline(snap.state) : null;
    const aux = this._liveAux();
    const heatBits = heat ? [heat] : [];
    if (aux.fireOn) heatBits.push("Der Kamin brennt.");
    if (aux.drawing) heatBits.push("Der Speicher liefert Wärme.");
    else if (aux.ready) heatBits.push("Der Speicher ist bereit.");

    if (!has) {
      $.pHeadline.textContent = "Noch keine Stromdaten.";
      $.pSub.textContent = "";
      $.oHeadline.textContent = heat || "Noch keine Daten für die Übersicht.";
      $.oNow.textContent = "";
      $.oSub.textContent = heatBits.slice(heat ? 1 : 0).join(" ");
      return;
    }
    const v = this._liveBalance();
    $.pHeadline.textContent = isNum(v.cons) ? `Das Haus verbraucht gerade ${fmtKw(v.cons)}.` : "Der Verbrauch ist gerade nicht bekannt.";
    const bits = [];
    if (v.pv > 30) bits.push(`Das Dach liefert ${fmtKw(v.pv)}.`);
    else if (v.pv !== null) bits.push("Das Dach liefert nichts.");
    if (v.dis > 30) bits.push(`Die Batterie gibt ${fmtKw(v.dis)} ab.`);
    if (v.chg > 30) bits.push(`Die Batterie lädt mit ${fmtKw(v.chg)}.`);
    if (v.imp > 30) bits.push(`Aus dem Netz kommen ${fmtKw(v.imp)}.`);
    if (v.exp > 30) bits.push(`Ins Netz gehen ${fmtKw(v.exp)}.`);
    if (isNum(v.soc)) bits.push(`Ladestand ${nf0.format(v.soc)} %.`);
    $.pSub.textContent = bits.join(" ");
    if (this._tab === "power") this._renderBalance($.pBalance, v, fmtKw);

    // Kennwerte des gezeigten Tages; der Satz darunter bleibt live
    const today = this._today;
    const past = Boolean(this._en) && this._en.day !== null;
    const w = cap(dayWord(this._en?.day ?? Date.now(), Date.now()));
    $.oHeadline.textContent = today && today.autarky !== null
      ? `${w} hat sich das Haus zu ${fmtPct(today.autarky)} selbst mit Strom versorgt.`
      : today && past ? `${w} gibt es keine Stromdaten.` : "Die Stromdaten werden geladen.";
    $.oNow.textContent = [$.pHeadline.textContent, ...bits].join(" ");
    $.oSub.textContent = heatBits.join(" ");
  }

  /** Kennwerte des gezeigten Tages, gemeinsam für Übersicht und Strom. */
  _renderToday() {
    const $ = this.$;
    const t = this._today;
    if (!t) return;
    const kwh = (v) => (isNum(v) ? `${nf1.format(v)} kWh` : "–");
    const cfg = this._snap.entities;
    const live = this._liveBalance();
    const past = this._en.day !== null;
    const w = dayWord(this._en.day ?? Date.now(), Date.now());
    const counters = this._en?.counters || {};
    const missing = new Set(this._en?.missing || []);
    // Unter dem Wert: woher er kommt, oder warum er fehlt
    const source = (key, id) => (counters[key] ? "laut Zähler"
      : id && missing.has(id) ? "keine Aufzeichnung im Verlauf" : "");
    const items = [[`Verbrauch ${w}`, kwh(t.cons)]];
    if (cfg.ent_pv_power || counters.pv) {
      items.push(["Vom Dach", kwh(t.pv), t.selfUse !== null ? `${fmtPct(t.selfUse)} selbst genutzt` : source("pv", cfg.ent_pv_power)]);
    }
    if (t.autarky !== null) items.push(["Autarkie", fmtPct(t.autarky), "Anteil ohne Netz"]);
    if (cfg.ent_grid_power || counters.imp || counters.exp) {
      items.push(["Netzbezug", kwh(t.imp), source("imp", cfg.ent_grid_power)]);
      items.push(["Einspeisung", kwh(t.exp), source("exp", cfg.ent_grid_power)]);
    }
    if (past && (cfg.ent_battery_power || cfg.ent_battery_soc)) {
      items.push(["Batterie entladen", kwh(t.dis), t.chg !== null ? `${kwh(t.chg)} geladen` : ""]);
    } else if (cfg.ent_battery_power || cfg.ent_battery_soc) {
      // heute: Ladestand jetzt, darunter die Energie des Tages
      const hint = t.chg !== null ? `heute ${kwh(t.chg)} geladen, ${kwh(t.dis)} entladen` : "";
      items.push(["Batterie", isNum(live.soc) ? `${nf0.format(live.soc)} %` : kwh(t.dis), hint]);
    }
    if (cfg.ent_power_el) items.push(["Wärmepumpe", kwh(t.wp), t.cons > 0 && isNum(t.wp) ? `${fmtPct(t.wp / t.cons)} des Verbrauchs` : ""]);
    if (cfg.ent_wallbox_power) items.push(["Wallbox", kwh(t.wallbox)]);
    const nodes = () => items.map(([label, value, hint]) =>
      h("div", {}, h("dt", {}, label), h("dd", {}, value, hint ? h("small", {}, hint) : null)));
    $.oFacts.replaceChildren(...nodes());
    $.pFacts.replaceChildren(...nodes());
    this._renderBalance($.oBalance, t, kwh);

    // Rangliste der Verbraucher
    const rows = [];
    if (isNum(t.wp)) rows.push(["Wärmepumpe", t.wp, "k-wp"]);
    if (isNum(t.wallbox)) rows.push(["Wallbox", t.wallbox, "k-wb"]);
    (this._en?.names || []).forEach((name, i) => {
      if (isNum(t.consumers[i])) rows.push([name, t.consumers[i], "k-small"]);
    });
    rows.sort((a, b) => b[1] - a[1]);
    if (isNum(t.rest)) rows.push(["Übriges Haus", t.rest, "k-rest"]);
    const max = Math.max(...rows.map((r) => r[1]), 0.001);
    $.pRank.replaceChildren(...(rows.length ? rows.map(([name, value, cls]) => h("div", { class: "rank-row" },
      h("span", {}, name),
      h("div", { class: "rank-bar" }, h("i", { class: cls, style: `width:${Math.max(0.5, (value / max) * 100).toFixed(1)}%` })),
      h("b", {}, kwh(value)),
      h("small", {}, t.cons > 0 ? fmtPct(value / t.cons) : "")))
      : [h("p", { class: "empty" }, `Noch keine Verbraucher hinterlegt oder ${past ? `${w} keine` : "heute noch keine"} Werte.`)]));
    this._renderLive();
  }

  /* ---------------------------------------------------- Daten für Strom */

  /** Zahlenreihen aus der Statistik von Home Assistant, ersatzweise aus dem Verlauf. */
  async _grids(ids, t0, t1, step, n, period) {
    const out = {};
    if (!ids.length) return out;
    const stats = await this._statRows(ids, t0, t1, period, "mean");
    for (const id of ids) {
      out[id] = stats[id].length
        ? rowsToGrid(stats[id], t0, step, n)
        : stepSeries(await this._history(id, t0, t1), t0, step, n, Math.min(t1, Date.now()));
    }
    return out;
  }

  /** Strom für ein Fenster, das mit dem gezeigten Tag endet (day: null für heute, also bis jetzt). */
  async _energySet(hours, step, period, day = this._day) {
    const snap = this._snap;
    const cfg = snap.entities;
    const consumers = snap.consumers || [];
    const { t0, t1, n } = dayWindow(day, hours, step, Date.now());
    const src = {
      grid: cfg.ent_grid_power, pv: cfg.ent_pv_power, battery: cfg.ent_battery_power, soc: cfg.ent_battery_soc,
      house: cfg.ent_house_power, wp: cfg.ent_power_el, wallbox: cfg.ent_wallbox_power,
    };
    const ids = [...new Set([...Object.values(src), ...consumers].filter(Boolean))];
    const grids = await this._grids(ids, t0, t1, step, n, period);
    const pick = (id, power = true) => (id && grids[id]
      ? grids[id].map((v) => (v === null ? null : v * (power ? this._powerFactor(id) : 1))) : null);
    const raw = {
      grid: pick(src.grid), pv: pick(src.pv), battery: pick(src.battery), house: pick(src.house),
      wp: pick(src.wp), wallbox: pick(src.wallbox),
      consumers: consumers.map((id) => pick(id) || new Array(n).fill(null)),
    };
    const signs = { gridSign: snap.settings.grid_sign, batterySign: snap.settings.battery_sign };
    // bal: nur aus der Leistung, für Verläufe und Auswertung im 5-Minuten-Raster.
    // balE: mit Zählern, für Tageswerte und Stunden; je Raster gröber, in der Summe genauer.
    const bal = energyBalance(raw, signs);
    const counterIds = this._counterIds();
    const cg = await this._counterGrids(counterIds, t0, t1, step, n, period);
    const used = Object.fromEntries(Object.entries(cg).filter(([, arr]) => arr && arr.some(isNum)).map(([key]) => [key, counterIds[key]]));
    const balE = Object.keys(used).length
      ? energyBalance({ ...raw, impE: cg.imp, expE: cg.exp, pvE: cg.pv, chgE: cg.chg, disE: cg.dis }, signs)
      : bal;
    // Leistungs-Sensoren mit aktuellem Wert, aber ohne Aufzeichnung (etwa vom Recorder ausgeschlossen);
    // an früheren Tagen gab es manche Sensoren noch nicht, dort sagt eine Lücke nichts
    const missing = day !== null ? [] : [...new Set(Object.values(src).filter(Boolean))]
      .filter((id) => grids[id] && !grids[id].some((v) => v !== null) && this._num(id) !== null);
    return { t0, t1, n, step, day, bal, balE, counters: used, missing, soc: pick(src.soc, false), names: consumers.map((id) => this._name(id)) };
  }

  /**
   * Woher der Strom der Wärmepumpe am gezeigten Tag kam (ab Raster i0), mit dem Anteil beim
   * Anheben aus dem Verlauf des Regelzustands. Ohne Leistung der Wärmepumpe null.
   */
  async _wpSupplyFor(en, i0) {
    const snap = this._snap;
    if (!snap.entities.ent_power_el) return null;
    const id = snap.state.state_entity_id;
    let modes = null;
    if (id) {
      try {
        const rows = await this._history(id, en.t0, en.t1);
        if (rows.length) modes = stepText(rows, en.t0, en.step, en.n, Math.min(en.t1, Date.now()));
      } catch (_err) {
        modes = null; // ohne Verlauf des Regelzustands nur die Summe des Tages
      }
    }
    return heatPumpSupply(en.bal, en.step, i0, en.n, modes);
  }

  /** 48 Stunden bis zum Ende des gezeigten Tages; daraus die Kennwerte des Tages und seine Stunden. */
  async _loadEnergy() {
    if (!this._snap || !this._hass?.callWS || !this._hasPower()) {
      if (this._snap) this._renderLive();
      return;
    }
    const day = this._day;
    try {
      const en = await this._energySet(48, 300e3, "5minute", day);
      if (day !== this._day) return; // inzwischen ein anderer Tag gewählt
      const start = day ?? midnightOf(Date.now());
      const i0 = Math.max(0, Math.round((start - en.t0) / en.step));
      this._en = en;
      this._today = energyTotals(en.balE, en.step, i0, en.n); // Kennwerte des gezeigten Tages
      this._hours = hourlyMix(en.balE, en.t0, en.step, start);
      this._renderToday();
      const supply = await this._wpSupplyFor(en, i0);
      if (day !== this._day) return;
      this._wpSupply = supply && { ...supply, day };
      this._queueRender();
      this._drawHours();
      this._drawPower();
    } catch (err) {
      this.$.pSub.textContent = `Die Stromdaten konnten nicht geladen werden: ${err?.message || err}`;
    }
  }

  async _loadEnergyWeek() {
    const day = this._day;
    this.$.pPlots.classList.add("loading");
    let week = null;
    try {
      week = await this._energySet(168, 3600e3, "hour", day);
    } catch (_err) {
      week = null;
    }
    this.$.pPlots.classList.remove("loading");
    if (day !== this._day) return;
    this._enWeek = week;
    this._drawPower();
  }

  /** Auswertung der letzten 7 Tage für die Übersicht. */
  async _loadAnalysis() {
    const snap = this._snap;
    if (!snap || !this._hass?.callWS) return;
    this._analysisAt = Date.now();
    const findings = [];
    let week = null;
    try {
      if (this._hasPower()) {
        week = await this._energySet(168, 300e3, "5minute", null); // immer die letzten 7 Tage
        findings.push(...powerFindings(week.bal, week.soc, { consumers: week.names, wallbox: "Wallbox" }, week.step, week.t0));
      }
    } catch (_err) {
      // Strom-Auswertung entfällt, die Wärme-Auswertung läuft trotzdem
    }
    try {
      if (this._hasHeatPump()) findings.push(...heatFindings(await this._heatWeek(week)));
    } catch (_err) {
      // ohne Verlauf der Wärmepumpe gibt es keine Wärme-Auswertung
    }
    this._findings = findings;
    this._renderFindings();
  }

  /**
   * Summen der Wärmepumpe über 7 Tage, berechnet wie im Effizienz-Export. Mit der Strombilanz
   * derselben Tage (week) dazu, woher der Strom beim Anheben kam.
   */
  async _heatWeek(week = null) {
    const snap = this._snap;
    const cfg = snap.entities;
    const now = Date.now();
    const t0 = Math.floor(now / 3600e3) * 3600e3 + 3600e3 - 168 * 3600e3;
    const data = {};
    const textual = { comp: cfg.ent_compressor, heater: cfg.ent_heater, lock: cfg.ent_lock, mode: snap.state.state_entity_id };
    for (const [key, id] of Object.entries(textual)) {
      if (id) data[key] = await this._history(id, t0, now);
    }
    const numeric = { pEl: cfg.ent_power_el, pHeat: cfg.ent_power_heat };
    const ids = Object.values(numeric).filter(Boolean);
    const n = Math.round((Math.ceil(now / 300e3) * 300e3 - t0) / 300e3);
    const grids = await this._grids(ids, t0, t0 + n * 300e3, 300e3, n, "5minute");
    for (const [key, id] of Object.entries(numeric)) {
      if (id && grids[id]) data[key] = grids[id].map((v, b) => [t0 + b * 300e3, v === null ? "unknown" : v]);
    }
    const a = analyseEfficiency(data, { pEl: this._powerFactor(numeric.pEl), pHeat: this._powerFactor(numeric.pHeat) },
      t0, now, 3600e3, { regen: matcher(snap.settings.lock_regen_value) });
    const col = (name) => HOUR_HEADER.indexOf(name);
    const sum = (name) => a.hourRows.reduce((total, row) => total + (isNum(row[col(name)]) ? row[col(name)] : 0), 0);
    const known = (name) => a.hourRows.some((row) => isNum(row[col(name)]));
    const whole = a.cycleRows.filter((row) => !row[CYCLE_HEADER.indexOf("hinweis")]);
    const runs = whole.map((row) => row[CYCLE_HEADER.indexOf("dauer_min")]);
    const hoursKnown = a.hourRows.filter((row) => isNum(row[col("verdichter_min")])).length;
    return {
      days: hoursKnown / 24,
      starts: sum("verdichter_starts"),
      cycles: whole.length,
      meanRunMin: runs.length ? runs.reduce((x, y) => x + y, 0) / runs.length : null,
      elKwh: sum("strom_aus_leistung_kwh"),
      heatKwh: sum("waerme_aus_leistung_kwh"),
      heaterMin: known("heizstab_min") ? sum("heizstab_min") : null,
      draws: a.drawRows.length,
      drawMin: a.drawRows.reduce((total, row) => total + row[DRAW_HEADER.indexOf("dauer_min")], 0),
      boostMin: sum("angehoben_min"),
      dryRun: snap.state.dry_run,
      raised: week && data.mode
        ? heatPumpSupply(week.bal, week.step, 0, week.n, stepText(data.mode, week.t0, week.step, week.n, Math.min(week.t1, now))).raised
        : null,
      battery: Boolean(cfg.ent_battery_power),
    };
  }

  _renderFindings() {
    const list = this._findings;
    this.$.oFind.replaceChildren(...(list
      ? this._findingsNodes(list, "Grundlage: die letzten 7 Tage, berechnet aus den Leistungs-Sensoren und dem Verlauf von Home Assistant. „Bis zu“ heißt: zeitgleich gemessen, nicht einzeln zugeordnet. Die Schwellen der Bewertungen stehen in der Anleitung.")
      : [h("p", { class: "empty" }, "Die Auswertung wird geladen.")]));
  }

  /** Aussagen in drei Spalten: fällt auf, läuft gut, zur Einordnung. */
  _findingsNodes(list, foot) {
    if (!list.length) {
      return [h("p", { class: "empty" },
        "Für eine Auswertung liegen noch zu wenige Daten vor. Sie füllt sich, sobald die Sensoren ein paar Tage aufgezeichnet haben.")];
    }
    const groups = [["warn", "Fällt auf"], ["good", "Läuft gut"], ["info", "Zur Einordnung"]];
    return [
      h("div", { class: "find" }, groups.map(([tone, title]) => {
        const items = list.filter((f) => f.tone === tone);
        return h("div", {},
          h("h3", {}, title),
          items.length
            ? items.map((f) => h("div", { class: "fitem" }, h("b", {}, f.title), h("p", {}, f.text)))
            : h("div", { class: "fitem" }, h("p", { class: "none" }, tone === "warn" ? "Nichts Auffälliges." : "Noch nichts.")));
      })),
      h("p", { class: "foot" }, foot),
    ];
  }

  /* -------------------------------------------------- Zeichnen für Strom */

  /** Heute, Stunde für Stunde: woher der Verbrauch kam, dazu die PV-Erzeugung als Linie. */
  _drawHours() {
    const host = this.$?.oHours;
    const hours = this._hours;
    if (!host || !hours) return;
    const W = Math.floor(host.clientWidth);
    if (W < 120) return;
    if (!hours.some((x) => x.known)) {
      host.replaceChildren(h("p", { class: "empty" }, this._en?.day !== null
        ? "Für diesen Tag liegen keine Stromdaten vor." : "Für heute liegen noch keine Stromdaten vor."));
      return;
    }
    const narrow = W < 520;
    const M = { l: narrow ? 34 : 44, r: 8 };
    const H = 220;
    const top = 10;
    const ih = H - top - 24;
    const iw = W - M.l - M.r;
    const slot = iw / 24;
    const max = Math.max(0.2, ...hours.map((x) => Math.max(x.fromPv + x.fromBat + x.fromGrid, x.pv)));
    const hi = niceTicks(0, max * 1.05, 3).at(-1) >= max ? niceTicks(0, max * 1.05, 3).at(-1) : max * 1.1;
    const y = (v) => top + ih - (v / hi) * ih;
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    for (const tick of niceTicks(0, hi, 3)) {
      svg.append(
        s("line", { x1: M.l, x2: W - M.r, y1: y(tick), y2: y(tick), class: tick === 0 ? "axis" : "grid" }),
        s("text", { x: M.l - 8, y: y(tick) + 4, class: "tick", "text-anchor": "end" }, nf1.format(tick)));
    }
    const gap = Math.min(4, slot * 0.18);
    let line = "";
    hours.forEach((x, i) => {
      const x0 = M.l + i * slot + gap / 2;
      const w = slot - gap;
      if (x.known) {
        let base = 0;
        for (const [key, cls] of [["fromPv", "col-pv"], ["fromBat", "col-bat"], ["fromGrid", "col-grid"]]) {
          const v = x[key];
          if (v > hi * 0.004) {
            const inset = cls === "col-grid" ? 0.75 : 0;
            svg.append(s("rect", {
              x: x0 + inset, y: y(base + v) + inset, width: Math.max(1, w - 2 * inset),
              height: Math.max(1, y(base) - y(base + v) - 1.5 - 2 * inset), rx: 2, class: cls,
            }));
          }
          base += v;
        }
        line += `${line ? "L" : "M"}${(x0 - gap / 2).toFixed(1)} ${y(x.pv).toFixed(1)}H${(x0 + w + gap / 2).toFixed(1)}`;
      }
      if (i % (narrow ? 6 : 3) === 0) {
        svg.append(s("text", { x: M.l + i * slot + slot / 2, y: H - 6, class: "tick", "text-anchor": "middle" }, `${i} Uhr`));
      }
    });
    if (line) svg.append(s("path", { d: line, class: "line thin s-ink" }));
    const tip = h("div", { class: "tip" });
    const key = (cls, name) => h("span", { class: "key" }, h("i", { class: `sw ${cls}` }), h("span", {}, name));
    host.replaceChildren(
      h("div", { class: "plot-title" }, h("b", {}, "Verbrauch in kWh je Stunde, nach Herkunft"),
        key("k-pv", "Dach"), key("k-bat", "Batterie"), key("k-grid", "Netz"),
        h("span", { class: "key s-ink" }, h("i", {}), h("span", {}, "Erzeugung vom Dach"))),
      svg, tip);
    const kwh = (v) => `${nf1.format(v)} kWh`;
    const show = (i) => {
      const x = hours[i];
      if (!x?.known) return false;
      tip.replaceChildren(
        h("div", { class: "when" }, `${i} bis ${i + 1} Uhr`),
        ...[["Verbrauch", x.fromPv + x.fromBat + x.fromGrid], ["vom Dach", x.fromPv], ["aus der Batterie", x.fromBat],
          ["aus dem Netz", x.fromGrid], ["Erzeugung vom Dach", x.pv]]
          .map(([name, value]) => h("div", { class: "line" }, h("span", {}, name), h("b", {}, kwh(value)))));
      tip.style.display = "block";
      const cx = M.l + (i + 0.5) * slot;
      tip.style.left = `${cx + 14 + tip.offsetWidth > W ? Math.max(0, cx - 14 - tip.offsetWidth) : cx + 14}px`;
      return true;
    };
    bindReadout(host, {
      g: { n: 24, t0: 0, step: 1 },
      at: (px) => (px < M.l || px >= W - M.r ? null : Math.min(23, Math.floor((px - M.l) / slot))),
      x: (i) => M.l + (i + 0.5) * slot,
      show,
      tip, hide: () => { tip.style.display = "none"; },
    });
  }

  _drawPower() {
    const host = this.$?.pPlots;
    const full = this._pRange === 168 ? this._enWeek : this._en;
    if (!host || !full) return;
    const from = this._pRange === 24 ? dayFrom(full) : 0;
    const keep = full.n - from;
    const cut = (arr) => (arr ? arr.slice(from) : null);
    const bal = full.bal;
    const g = { t0: full.t0 + from * full.step, t1: full.t1, n: keep, step: full.step };
    const signed = (up, down) => up.map((v, b) => (v === null && down[b] === null ? null : (v ?? 0) - (down[b] ?? 0)));
    const d = {
      pv: cut(bal.pv), cons: cut(bal.cons), grid: cut(signed(bal.imp, bal.exp)), bat: cut(signed(bal.dis, bal.chg)),
      soc: cut(full.soc), wp: cut(bal.wp), wallbox: cut(bal.wallbox), small: cut(bal.small),
    };
    const any = (arr) => Boolean(arr && arr.some((v) => v !== null));
    const last = (arr) => arr.findLast((v) => v !== null) ?? null;
    const plots = [];
    if (any(d.pv) || any(d.cons)) {
      plots.push({
        title: "Erzeugung und Verbrauch in Watt", height: 170, zero: true,
        series: [
          any(d.pv) && { vals: d.pv, cls: "s-pv", kind: "area", name: "Dach", value: fmtW(last(d.pv)) },
          any(d.cons) && { vals: d.cons, cls: "s-ink", kind: "line", name: "Verbrauch", value: fmtW(last(d.cons)) },
        ].filter(Boolean),
      });
    }
    if (any(d.grid)) {
      plots.push({ title: "Netz in Watt", note: "Nach oben: Bezug. Nach unten: Einspeisung.", height: 120, zero: true,
        series: [{ vals: d.grid, cls: "s-grid", kind: "area" }] });
    }
    if (any(d.bat)) {
      plots.push({ title: "Batterie in Watt", note: "Nach oben: Entladen. Nach unten: Laden.", height: 110, zero: true,
        series: [{ vals: d.bat, cls: "s-bat", kind: "area" }] });
    }
    if (any(d.soc)) {
      plots.push({ title: "Ladestand in Prozent", height: 90, lo: 0, hi: 100,
        series: [{ vals: d.soc, cls: "s-bat", kind: "line", name: "Ladestand", value: `${nf0.format(last(d.soc))} %` }] });
    }
    if (any(d.wp) || any(d.wallbox) || any(d.small)) {
      plots.push({
        title: "Verbraucher in Watt", height: 150, zero: true,
        series: [
          any(d.small) && { vals: d.small, cls: "s-outdoor", kind: "line", thin: true, name: "Weitere Verbraucher", value: fmtW(last(d.small)) },
          any(d.wallbox) && { vals: d.wallbox, cls: "s-return", kind: "line", name: "Wallbox", value: fmtW(last(d.wallbox)) },
          any(d.wp) && { vals: d.wp, cls: "s-flow", kind: "line", name: "Wärmepumpe", value: fmtW(last(d.wp)) },
        ].filter(Boolean),
      });
    }
    if (!plots.length) {
      host.replaceChildren(h("p", { class: "empty" }, "Für diesen Zeitraum liegen noch keine Stromdaten vor."));
      return;
    }
    this._stack(host, g, plots, (i) => {
      const lines = [];
      if (any(d.pv)) lines.push(["s-pv", "Dach", fmtW(d.pv[i])]);
      if (any(d.cons)) lines.push(["s-ink", "Verbrauch", fmtW(d.cons[i])]);
      if (any(d.grid)) lines.push(["s-grid", d.grid[i] < 0 ? "Einspeisung" : "Netzbezug", fmtW(Math.abs(d.grid[i] ?? NaN))]);
      if (any(d.bat)) lines.push(["s-bat", d.bat[i] < 0 ? "Batterie lädt" : "Batterie gibt ab", fmtW(Math.abs(d.bat[i] ?? NaN))]);
      if (any(d.soc)) lines.push(["s-bat", "Ladestand", isNum(d.soc[i]) ? `${nf0.format(d.soc[i])} %` : "–"]);
      if (any(d.wp)) lines.push(["s-flow", "Wärmepumpe", fmtW(d.wp[i])]);
      if (any(d.wallbox)) lines.push(["s-return", "Wallbox", fmtW(d.wallbox[i])]);
      if (any(d.small)) lines.push(["s-outdoor", "Weitere Verbraucher", fmtW(d.small[i])]);
      return lines;
    });
  }

  /**
   * Mehrere Diagramme untereinander auf gemeinsamer Zeitachse, mit Fadenkreuz.
   * g: { t0, t1, n, step }; plots: [{ title, note, height, zero, lo, hi, series: [{ vals, cls, kind, thin, name, value }] }]
   * tipLines(i) liefert die Zeilen der Ablesung für Raster i.
   */
  _stack(host, g, plots, tipLines) {
    const W = Math.floor(host.clientWidth);
    if (W < 120) return;
    const narrow = W < 520;
    const M = { l: narrow ? 40 : 52, r: 12 };
    const iw = W - M.l - M.r;
    const x = (i) => M.l + ((i + 0.5) / g.n) * iw;
    const xt = (t) => M.l + ((t - g.t0) / (g.n * g.step)) * iw;
    const hours = (g.n * g.step) / 3600e3;
    const every = hours <= 24 ? (narrow ? 6 : 3) : hours <= 48 ? (narrow ? 12 : 6) : 24;
    const xticks = [];
    const d = new Date(g.t0);
    d.setMinutes(0, 0, 0);
    while (d.getTime() <= g.t0 + g.n * g.step) {
      if (d.getTime() >= g.t0 && d.getHours() % every === 0) xticks.push(d.getTime());
      d.setHours(d.getHours() + 1);
    }
    const nodes = [];
    plots.forEach((plot, index) => {
      const lastPlot = index === plots.length - 1;
      const all = plot.series.flatMap((sr) => sr.vals.filter((v) => v !== null));
      let lo = plot.lo ?? Math.min(...all, plot.zero ? 0 : Infinity);
      let hi = plot.hi ?? Math.max(...all, plot.zero ? 0 : -Infinity);
      if (!(hi > lo)) hi = lo + 1;
      if (plot.lo === undefined && plot.hi === undefined) {
        const pad = (hi - lo) * 0.06;
        hi += pad;
        if (lo < 0) lo -= pad;
      }
      const top = 8;
      const ih = plot.height - top - 4;
      const height = plot.height + (lastPlot ? 20 : 0);
      const y = (v) => top + ih - ((v - lo) / (hi - lo)) * ih;
      const svg = s("svg", { width: W, height, viewBox: `0 0 ${W} ${height}`, "aria-hidden": "true" });
      for (const t of xticks) svg.append(s("line", { x1: xt(t), x2: xt(t), y1: top, y2: top + ih, class: "grid" }));
      for (const tick of niceTicks(lo, hi, 3)) {
        svg.append(
          s("line", { x1: M.l, x2: W - M.r, y1: y(tick), y2: y(tick), class: tick === 0 ? "axis" : "grid" }),
          s("text", { x: M.l - 8, y: y(tick) + 4, class: "tick", "text-anchor": "end" }, nf0.format(tick + 0)));
      }
      for (const sr of plot.series) {
        let dstr = "";
        let pen = false;
        let area = "";
        let start = null;
        sr.vals.forEach((v, i) => {
          if (v === null) {
            if (pen && sr.kind === "area") area += `L${x(i - 1).toFixed(1)} ${y(0).toFixed(1)}L${x(start).toFixed(1)} ${y(0).toFixed(1)}Z`;
            pen = false;
            return;
          }
          if (!pen) start = i;
          const point = `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
          dstr += `${pen ? "L" : "M"}${point}`;
          if (sr.kind === "area") area += `${pen ? "L" : "M"}${point}`;
          pen = true;
        });
        if (pen && sr.kind === "area") area += `L${x(sr.vals.length - 1).toFixed(1)} ${y(0).toFixed(1)}L${x(start).toFixed(1)} ${y(0).toFixed(1)}Z`;
        if (area) svg.append(s("path", { d: area, class: `fillarea ${sr.cls}` }));
        svg.append(s("path", { d: dstr, class: `line ${sr.cls}${sr.thin ? " thin" : ""}${sr.dash ? " dash" : ""}` }));
      }
      if (lastPlot) {
        for (const t of xticks) {
          const date = new Date(t);
          const label = hours > 48 || date.getHours() === 0 ? tfShortDay.format(date) : tfTime.format(date);
          svg.append(s("text", { x: xt(t), y: height - 6, class: "tick", "text-anchor": "middle" }, label));
        }
      }
      nodes.push(h("div", { class: "plot-title" }, h("b", {}, plot.title),
        plot.series.filter((sr) => sr.name).map((sr) => h("span", { class: `key ${sr.cls}` }, h("i", {}),
          h("span", {}, `${sr.name} ${sr.value ?? ""}`))),
        plot.note ? h("span", {}, plot.note) : null), svg);
    });
    const cross = h("div", { class: "cross" });
    const tip = h("div", { class: "tip" });
    host.replaceChildren(...nodes, cross, tip);
    const show = (i) => {
      const when = new Date(g.t0 + (i + 0.5) * g.step);
      cross.style.display = "block";
      cross.style.left = `${x(i)}px`;
      tip.replaceChildren(
        h("div", { class: "when" }, `${tfShortDay.format(when)}, ${tfTime.format(when)} Uhr`),
        ...tipLines(i).map(([cls, name, value]) => h("div", { class: `line ${cls}` }, h("i", {}), h("span", {}, name), h("b", {}, value))));
      tip.style.display = "block";
      const tw = tip.offsetWidth;
      tip.style.left = `${x(i) + 14 + tw > W ? Math.max(0, x(i) - 14 - tw) : x(i) + 14}px`;
    };
    bindReadout(host, {
      g, x, show,
      at: (px) => (px < M.l || px > W - M.r ? null : Math.min(g.n - 1, Math.floor(((px - M.l) / iw) * g.n))),
      tip, hide: () => { cross.style.display = "none"; tip.style.display = "none"; },
    });
  }

  /* ------------------------------------------------------------- Export */

  _buildExportDialog(settingsHref, nav) {
    const $ = this.$;
    this._exportRange = EXPORT_RANGES[1];
    this._exportKind = "verlauf";
    $.expStatus = h("p", { class: "dlg-status", role: "status" });
    $.expMake = h("button", { class: "solid", onclick: () => this._runExport() }, "Export erstellen");
    $.expSave = h("button", { class: "solid", hidden: true, onclick: () => this._saveExport() }, "Herunterladen");
    $.expShare = h("button", { class: "plain", hidden: true, onclick: () => this._shareExport() }, "Teilen");
    $.expExtra = h("p", {});
    $.expDetails = [];
    const kinds = [
      ["verlauf", "Verlauf und Entscheidungen", "Messwerte im Zeitraster, Regelzustand, Logbuch"],
      ["effizienz", "Effizienz", "Stundenwerte, Verdichterläufe und Speicherentnahmen"],
    ];
    $.expIntro = h("p", {});
    $.expDialog = h("dialog", { "aria-labelledby": "exp-title" },
      h("h2", { id: "exp-title" }, "Daten exportieren"),
      $.expIntro,
      ($.expKindSet = h("fieldset", {},
        h("legend", {}, "Inhalt"),
        kinds.map(([kind, label, detail]) => h("label", {},
          h("input", {
            type: "radio", name: "exp-kind", checked: kind === this._exportKind,
            onchange: () => {
              this._exportKind = kind;
              for (const el of $.expDetails) el.hidden = kind !== "verlauf";
              this._resetExport();
            },
          }),
          h("span", { class: "opt stack" }, label, h("span", { class: "sub" }, detail)))))),
      ($.expRangeSet = h("fieldset", {},
        h("legend", {}, "Zeitraum"),
        EXPORT_RANGES.map((r) => {
          const detail = h("span", { class: "sub" }, r.detail);
          $.expDetails.push(detail);
          return h("label", {},
            h("input", {
              type: "radio", name: "exp-range", checked: r === this._exportRange,
              onchange: () => { this._exportRange = r; this._resetExport(); },
            }),
            h("span", { class: "opt" }, r.label, detail));
        }))),
      $.expExtra,
      $.expStatus,
      h("div", { class: "dlg-actions" },
        h("button", { class: "plain", onclick: () => $.expDialog.close() }, "Schließen"),
        $.expShare, $.expSave, $.expMake));
    $.expExtraLink = h("a", { href: settingsHref, onclick: (e) => { $.expDialog.close(); nav(e); } }, "Sensoren für den Export wählen");
    return $.expDialog;
  }

  _openExport() {
    if (!this._snap) return;
    const $ = this.$;
    const count = (this._snap.export_extra || []).length;
    $.expIntro.textContent = "Eine CSV-Datei zum Auswerten. Die Regeln und die Zuordnung der Sensoren stehen im Kopf der Datei. Den Export der PV-Anlage gibt es in Solar.";
    $.expExtra.replaceChildren(
      count
        ? `Im Verlauf werden zusätzlich ${count} weitere Sensoren exportiert. `
        : "Zähler, Heizstab und weitere Sensoren lassen sich in den Einstellungen hinzufügen. ",
      $.expExtraLink);
    this._resetExport();
    this.$.expDialog.showModal();
  }

  _resetExport() {
    const $ = this.$;
    this._export = null;
    this._exportToken = (this._exportToken || 0) + 1;
    $.expStatus.textContent = "";
    $.expStatus.classList.remove("error");
    $.expMake.hidden = false;
    $.expMake.disabled = false;
    $.expSave.hidden = true;
    $.expShare.hidden = true;
  }

  /** Welche Spalten exportiert werden. Das Schema ist fest; nicht hinterlegte Spalten bleiben leer. */
  _exportPlan() {
    const snap = this._snap;
    const cfg = snap.entities;
    const unitOf = (id) => String(this._hass.states?.[id]?.attributes?.unit_of_measurement || "");
    const power = (id) => ({ kw: 1000, mw: 1e6 }[unitOf(id).toLowerCase()] || 1);
    const energy = (id) => ({ wh: 0.001, mwh: 1000 }[unitOf(id).toLowerCase()] || 1);
    const plan = [];
    const num = (name, id, factor = 1, unit = "") => plan.push({ name, id, type: "num", factor, unit });
    const parts = snap.surplus_parts || [];
    plan.push({ name: "pv_ueberschuss_w", id: parts.map((x) => x.id).join(" + ") || null, type: "num", factor: 1, unit: "W", surplus: true });
    num("pv_prognose_rest_heute_kwh", cfg.ent_forecast_today, energy(cfg.ent_forecast_today), "kWh");
    num("pv_prognose_morgen_kwh", cfg.ent_forecast_tomorrow, energy(cfg.ent_forecast_tomorrow), "kWh");
    num("aussen_c", cfg.ent_outdoor, 1, "°C");
    num("vorlauf_c", cfg.ent_flow, 1, "°C");
    num("ruecklauf_c", cfg.ent_return, 1, "°C");
    num("ruecklauf_soll_c", cfg.ent_return_target, 1, "°C");
    num("warmwasser_c", cfg.ent_dhw, 1, "°C");
    num("warmwasser_soll_c", cfg.ent_dhw_target, 1, "°C");
    num("strom_wp_w", cfg.ent_power_el, power(cfg.ent_power_el), "W");
    num("heizleistung_w", cfg.ent_power_heat, power(cfg.ent_power_heat), "W");
    plan.push({ name: "verdichter", id: cfg.ent_compressor, type: "binary", starts: true });
    plan.push({ name: "wp_status", id: cfg.ent_status, type: "text" });
    plan.push({ name: "regelzustand", id: snap.state.state_entity_id, type: "text" });
    plan.push({ name: "smart_grid", id: cfg.ent_smart_grid, type: "text" });
    num("parallelverschiebung_k", cfg.ent_shift, 1, "K");
    plan.push({ name: "heizstab", id: cfg.ent_heater, type: "binary" });
    plan.push({ name: "zweiter_waermeerzeuger", id: cfg.ent_second_heat, type: "binary" });
    num("strom_zaehler_kwh", cfg.ent_energy_el, energy(cfg.ent_energy_el), "kWh");
    num("waerme_heizen_zaehler_kwh", cfg.ent_energy_heat, energy(cfg.ent_energy_heat), "kWh");
    num("waerme_warmwasser_zaehler_kwh", cfg.ent_energy_dhw, energy(cfg.ent_energy_dhw), "kWh");
    num("stromverbrauch_wp_zaehler_kwh", cfg.ent_energy_env, energy(cfg.ent_energy_env), "kWh");
    num("speicher_c", cfg.ent_storage, 1, "°C");
    num("kamin_c", cfg.ent_fireplace, 1, "°C");
    plan.push({ name: "kamin_status", id: cfg.ent_fireplace_status, type: "text" });
    plan.push({ name: "sperre", id: cfg.ent_lock, type: "text" });

    const used = new Set(plan.map((col) => col.id).filter(Boolean));
    for (const id of snap.export_extra || []) {
      if (used.has(id)) continue;
      used.add(id);
      const st = this._hass.states?.[id];
      if (id.startsWith("binary_sensor.")) plan.push({ name: id, id, type: "binary" });
      else if (unitOf(id) || (st && !isGap(st.state) && Number.isFinite(Number(st.state)))) num(id, id, 1, unitOf(id));
      else plan.push({ name: id, id, type: "text" });
    }
    return plan;
  }

  async _history(id, t0, t1) {
    const hist = await this._hass.callWS({
      type: "history/history_during_period",
      start_time: new Date(t0).toISOString(), end_time: new Date(t1).toISOString(),
      entity_ids: [id], minimal_response: true, no_attributes: true, significant_changes_only: false,
    });
    return (hist?.[id] || []).map((r) => [((r.lu ?? r.lc) || 0) * 1000, r.s]);
  }

  /** Verlauf des PV-Überschusses in W, aus allen Teilen zusammengesetzt. */
  async _surplusHistory(t0, t1) {
    const parts = [];
    for (const { id, sign } of this._snap.surplus_parts || []) {
      parts.push({ rows: await this._history(id, t0, t1), factor: sign * this._powerFactor(id) });
    }
    return mergeSurplusRows(parts);
  }

  /** Faktor von der Einheit einer Leistung in W. */
  _powerFactor(id) {
    const unit = String(this._hass.states?.[id]?.attributes?.unit_of_measurement || "").toLowerCase();
    return { kw: 1000, mw: 1e6 }[unit] || 1;
  }

  async _runExport() {
    const $ = this.$;
    const range = this._exportRange;
    const kind = this._exportKind;
    const token = this._exportToken;
    const say = (text, error = false) => {
      if (token !== this._exportToken) return;
      $.expStatus.textContent = text;
      $.expStatus.classList.toggle("error", error);
    };
    $.expMake.disabled = true;
    const created = Date.now();
    let built;
    let summary;
    try {
      built = kind === "effizienz"
        ? await this._buildEfficiency(range, created, say, token)
        : await this._buildHistory(range, created, say, token);
    } catch (err) {
      say(`Der Export ist fehlgeschlagen: ${err?.message || err}`, true);
      $.expMake.disabled = false;
      return;
    }
    if (!built || token !== this._exportToken) return;
    if (!built.rows) {
      say("Für diesen Zeitraum ist noch nichts aufgezeichnet. Es gibt nichts zu exportieren.", true);
      $.expMake.disabled = false;
      return;
    }
    const stamp = isoLocal(created);
    const filename = `energy-hub_${kind}_${stamp.slice(0, 10)}_${stamp.slice(11, 16).replace(":", "")}_${range.hours}h.csv`;
    const bytes = new Blob([built.csv]).size;
    const size = bytes > 1e6 ? `${nf1.format(bytes / 1e6)} MB` : `${nf0.format(Math.max(1, bytes / 1000))} kB`;
    this._export = { csv: built.csv, filename };
    summary = kind === "effizienz"
      ? `Fertig: ${nf0.format(built.rows)} Stunden, ${nf0.format(built.cycles)} Verdichterläufe, ${nf0.format(built.draws)} Speicherentnahmen, ${size}.`
      : `Fertig: ${nf0.format(built.rows)} Zeilen, ${built.columns} Spalten, ${size}.`;
    say(built.note ? `${summary} ${built.note}` : summary);
    $.expMake.hidden = true;
    $.expSave.hidden = false;
    let canShare = false;
    try {
      canShare = Boolean(navigator.canShare?.({ files: [new File([""], filename, { type: "text/csv" })] }));
    } catch (_err) {
      canShare = false;
    }
    $.expShare.hidden = !canShare;
  }

  async _buildHistory(range, created, say, token) {
    const snap = this._snap;
    const step = range.step;
    const t1 = Math.ceil(created / step) * step;
    const t0 = t1 - range.hours * 3600e3;
    const n = Math.round((t1 - t0) / step);
    const plan = this._exportPlan();
    const total = plan.filter((col) => col.id).length;
    const columns = [];
    let done = 0;
    for (const col of plan) {
      let rows = [];
      if (col.id) {
        say(`Lade ${++done} von ${total}: ${col.name}`);
        rows = col.surplus ? await this._surplusHistory(t0, created) : await this._history(col.id, t0, created);
        if (token !== this._exportToken) return null;
      }
      if (col.type === "num") {
        const values = stepSeries(rows, t0, step, n, created).map((v) => (v === null ? null : v * col.factor));
        columns.push({ name: col.name, entity: col.id, unit: col.unit, values });
      } else if (col.type === "binary") {
        const { share, starts } = stepBinary(rows, t0, step, n, created);
        columns.push({ name: `${col.name}_anteil`, entity: col.id, values: share });
        if (col.starts) columns.push({ name: `${col.name}_starts`, entity: col.id, values: starts });
      } else {
        columns.push({ name: col.name, entity: col.id, values: stepText(rows, t0, step, n, created) });
      }
    }
    return buildExport({ version: snap.version, created, t0, step, n, columns, log: snap.log, settings: snap.settings });
  }

  async _buildEfficiency(range, created, say, token) {
    const snap = this._snap;
    const cfg = snap.entities;
    const step = 3600e3;
    const top = new Date(created);
    top.setMinutes(0, 0, 0);
    const t0 = top.getTime() + step - range.hours * 3600e3;
    const unitOf = (id) => String(this._hass.states?.[id]?.attributes?.unit_of_measurement || "").toLowerCase();
    const power = (id) => ({ kw: 1000, mw: 1e6 }[unitOf(id)] || 1);
    const energy = (id) => ({ wh: 0.001, mwh: 1000 }[unitOf(id)] || 1);
    const source = {
      comp: cfg.ent_compressor, status: cfg.ent_status, mode: snap.state.state_entity_id,
      outdoor: cfg.ent_outdoor, flow: cfg.ent_flow, ret: cfg.ent_return, retTarget: cfg.ent_return_target,
      dhw: cfg.ent_dhw, dhwTarget: cfg.ent_dhw_target, pEl: cfg.ent_power_el, pHeat: cfg.ent_power_heat,
      surplus: (snap.surplus_parts || []).map((x) => x.id).join(" + ") || null, heater: cfg.ent_heater, second: cfg.ent_second_heat,
      eEl: cfg.ent_energy_el, eHeat: cfg.ent_energy_heat, eDhw: cfg.ent_energy_dhw, eEnv: cfg.ent_energy_env,
      storage: cfg.ent_storage, fireplace: cfg.ent_fireplace, lock: cfg.ent_lock,
    };
    const factors = {
      pEl: power(source.pEl), pHeat: power(source.pHeat),
      surplus: 1,
      eEl: energy(source.eEl), eHeat: energy(source.eHeat), eDhw: energy(source.eDhw), eEnv: energy(source.eEnv),
    };
    const wanted = EFF_KEYS.filter((key) => source[key]);
    const data = {};
    let done = 0;
    for (const key of wanted) {
      say(`Lade ${++done} von ${wanted.length}: ${source[key]}`);
      data[key] = key === "surplus" ? await this._surplusHistory(t0, created) : await this._history(source[key], t0, created);
      if (token !== this._exportToken) return null;
    }
    say("Werte aus …");
    const analysis = analyseEfficiency(data, factors, t0, created, step, {
      regen: matcher(snap.settings.lock_regen_value),
      fireplaceOnC: source.fireplace ? Number(snap.settings.fireplace_on_c) : null,
      storageReadyC: source.storage ? Number(snap.settings.storage_ready_c) : null,
      storageReadyDeltaK: source.storage ? Number(snap.settings.storage_ready_delta_k) : null,
    });
    const built = buildEfficiencyExport({
      version: snap.version, created, t0, step, analysis, settings: snap.settings, entities: source,
    });
    const missing = [];
    if (!source.comp) missing.push("Verdichter");
    if (!source.pEl && !source.eEl) missing.push("Strom der Wärmepumpe");
    if (!source.pHeat && !source.eHeat) missing.push("Wärme");
    if (missing.length) built.note = `Nicht hinterlegt und deshalb leer: ${missing.join(", ")}.`;
    return built;
  }

  _saveExport() {
    if (!this._export) return;
    const { csv, filename } = this._export;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = h("a", { href: url, download: filename, hidden: true });
    this.shadowRoot.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    this.$.expStatus.textContent = `Gespeichert als ${filename}.`;
  }

  async _shareExport() {
    if (!this._export) return;
    const { csv, filename } = this._export;
    try {
      await navigator.share({ files: [new File([csv], filename, { type: "text/csv" })], title: "Energy Hub Export" });
    } catch (err) {
      if (err?.name === "AbortError") return;
      this.$.expStatus.textContent = `Teilen hat nicht geklappt (${err?.message || err}). Nimm „Herunterladen“.`;
      this.$.expStatus.classList.add("error");
    }
  }

  /* ------------------------------------------------------------ Verlauf */

  /**
   * Wie oft und wie lange am gezeigten Tag Wärme aus dem Speicher kam; heute dazu die letzten 7 Tage.
   * Ohne Verlauf (früherer Tag, schon gelöscht) bleibt die Zeile weg.
   */
  async _loadDraws() {
    const snap = this._snap;
    const id = snap?.entities?.ent_lock;
    if (!id || !this._hass?.callWS) return;
    const shown = this._day;
    const now = Date.now();
    const start = shown ?? midnightOf(now);
    const end = shown === null ? now : shiftDay(shown, 1);
    const t0 = shown === null ? now - 7 * 86400e3 : start;
    let draws = null;
    try {
      const rows = await this._history(id, t0, end);
      const active = matcher(snap.settings.lock_regen_value);
      const day = episodes(rows, active, start, end);
      draws = !rows.length ? null : {
        week: shown === null ? episodes(rows, active, t0, end).length : null,
        today: day.length,
        todayMs: day.reduce((sum, e) => sum + (e.end - e.start), 0),
      };
    } catch (_err) {
      draws = null;
    }
    if (shown !== this._day) return;
    this._draws = draws;
    this._queueRender();
  }

  async _loadHistory() {
    const snap = this._snap;
    if (!snap || !this._hass?.callWS) return;
    const range = this._range;
    const shown = this._day;
    const { t0, t1 } = dayWindow(shown, range.hours, 1, Date.now());
    const cfg = snap.entities;
    const numeric = [
      ...(snap.surplus_parts || []).map((x, i) => ({ key: `surplus${i}`, id: x.id, sign: x.sign })), ...SERIES.map((x) => ({ key: x.key, id: cfg[x.ent] })),
      { key: "charge", id: hasSurplus(snap) && usesBalance(snap.settings, cfg) ? cfg.ent_battery_power : null },
      { key: "wp", id: hasSurplus(snap) ? cfg.ent_power_el : null },
      { key: "storage", id: cfg.ent_storage }, { key: "fireplace", id: cfg.ent_fireplace },
      { key: "retTarget", id: cfg.ent_storage ? cfg.ent_return_target : null },
    ].filter((x) => x.id);
    const lockId = cfg.ent_lock;
    const modeId = snap.state.state_entity_id;
    this.$.plots.classList.add("loading");
    const token = (this._loadToken = (this._loadToken || 0) + 1);
    const start = new Date(t0).toISOString();
    const end = new Date(t1).toISOString();
    const raw = {};
    const fromStats = {};

    try {
      let pending = [...new Set(numeric.map((x) => x.id))];
      if ((range.hours > 48 || shown !== null) && pending.length) {
        // Lange Zeiträume und frühere Tage aus der Statistik: spart Datenverkehr, und die Stundenwerte
        // bleiben, wenn der Verlauf schon gelöscht ist.
        const stats = await this._statRows(pending, t0, t1, range.hours > 48 ? "hour" : "5minute", "mean");
        for (const id of pending) {
          if (stats[id].length) fromStats[id] = stats[id];
        }
        pending = pending.filter((id) => !fromStats[id]);
      }
      const ids = [...pending, ...(modeId ? [modeId] : []), ...(lockId ? [lockId] : [])];
      if (ids.length) {
        const hist = await this._hass.callWS({
          type: "history/history_during_period", start_time: start, end_time: end,
          entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false,
        });
        for (const id of ids) {
          raw[id] = (hist?.[id] || []).map((r) => [((r.lu ?? r.lc) || 0) * 1000, r.s]);
        }
      }
    } catch (err) {
      if (token === this._loadToken) {
        this.$.plots.classList.remove("loading");
        this.$.plots.replaceChildren(h("p", { class: "empty" },
          `Der Verlauf konnte nicht geladen werden: ${err?.message || err}`));
      }
      return;
    }
    if (token !== this._loadToken) return;

    const n = range.buckets;
    const step = (t1 - t0) / n;
    const now = Date.now();
    const chart = { t0, t1, n, step, series: {}, modes: new Array(n).fill(null) };
    for (const { key, id, sign } of numeric) {
      const st = this._hass.states?.[id];
      const unit = String(st?.attributes?.unit_of_measurement || "").toLowerCase();
      let factor = 1;
      if (sign) factor = sign * this._powerFactor(id); // Teil des PV-Überschusses
      if (key === "charge") { // Ladeleistung positiv, Entladen negativ
        factor = { kw: 1000, mw: 1e6 }[unit] || 1;
        if (snap.settings.battery_sign !== "charge_positive") factor = -factor;
      }
      if (key === "wp") factor = { kw: 1000, mw: 1e6 }[unit] || 1;
      chart.series[key] = historyGrid(fromStats[id], raw[id], t0, step, n, Math.min(t1, now), factor);
    }
    if (hasSurplus(snap)) {
      const keys = snap.surplus_parts.map((_x, i) => `surplus${i}`);
      chart.series.surplus = surplusSeries(keys.map((key) => chart.series[key]));
      for (const key of keys) delete chart.series[key];
    }
    if (chart.series.surplus && chart.series.charge) {
      chart.series.balance = balanceSeries(chart.series.surplus, chart.series.charge);
      chart.noBattery = chart.series.charge.map((v) => v === null);
    }
    if (chart.series.surplus && (chart.series.wp || chart.series.charge)) {
      chart.series.available = availableSeries(chart.series.surplus, chart.series.wp, chart.series.charge);
    }
    delete chart.series.charge;
    delete chart.series.wp;
    if (modeId) {
      let i = 0;
      let current = null;
      const rows = raw[modeId] || [];
      for (let b = 0; b < n; b++) {
        const edge = t0 + (b + 1) * step;
        while (i < rows.length && rows[i][0] <= edge) current = rows[i++][1];
        chart.modes[b] = current in MODE_DONE ? current : null;
      }
    }
    if (lockId && raw[lockId]?.length) { // ohne Verlauf (früherer Tag, schon gelöscht) keine Zeile „liefert“
      const active = matcher(snap.settings.lock_regen_value);
      chart.draw = stepText(raw[lockId] || [], t0, step, n, t1).map((v) => (v === null ? null : active(v)));
      chart.drawCount = episodes(raw[lockId] || [], active, t0, t1).length;
    }
    const onC = Number(snap.settings.fireplace_on_c);
    if (chart.series.fireplace) chart.fire = chart.series.fireplace.map((v) => (v === null ? null : v >= onC));
    if (chart.series.storage) {
      const target = chart.series.retTarget;
      const delta = Number(snap.settings.storage_ready_delta_k);
      const fixedC = Number(snap.settings.storage_ready_c);
      chart.readyAt = chart.series.storage.map((_v, b) => (target && target[b] !== null ? target[b] + delta : fixedC));
      chart.readyRelative = Boolean(target && target.some((v) => v !== null));
      chart.ready = chart.series.storage.map((v, b) => (v === null ? null : v >= chart.readyAt[b]));
    }
    this._chart = chart;
    this.$.plots.classList.remove("loading");
    this._drawPlots();
    if (!this.$.table.hidden) this._drawTable();
  }

  _drawPlots() {
    const chart = this._chart;
    const host = this.$?.plots;
    if (!chart || !host) return;
    const W = Math.floor(host.clientWidth);
    if (W < 120) return;
    const narrow = W < 520;
    const M = { l: narrow ? 38 : 48, r: 12 };
    const iw = W - M.l - M.r;
    const x = (i) => M.l + ((i + 0.5) / chart.n) * iw;
    const xt = (t) => M.l + ((t - chart.t0) / (chart.t1 - chart.t0)) * iw;
    const snap = this._snap;
    const set = snap.settings;
    const nodes = [];

    // Senkrechte Hilfslinien und Beschriftung der Zeitachse
    const hours = (chart.t1 - chart.t0) / 3600e3;
    const every = hours <= 24 ? (narrow ? 6 : 3) : hours <= 48 ? (narrow ? 12 : 6) : 24;
    const xticks = [];
    const d = new Date(chart.t0);
    d.setMinutes(0, 0, 0);
    while (d.getTime() <= chart.t1) {
      if (d.getTime() >= chart.t0 && d.getHours() % every === 0) xticks.push(d.getTime());
      d.setHours(d.getHours() + 1);
    }
    const vgrid = (h0, h1) => xticks.map((t) => s("line", { x1: xt(t), x2: xt(t), y1: h0, y2: h1, class: "grid" }));

    const path = (vals, y) => {
      let dstr = "";
      let pen = false;
      vals.forEach((v, i) => {
        if (v === null) { pen = false; return; }
        dstr += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
        pen = true;
      });
      return dstr;
    };

    const plot = (height, lo, hi, count, draw) => {
      const top = 8;
      const ih = height - top - 4;
      const y = (v) => top + ih - ((v - lo) / (hi - lo)) * ih;
      const svg = s("svg", { width: W, height, viewBox: `0 0 ${W} ${height}`, "aria-hidden": "true" });
      svg.append(...vgrid(top, top + ih));
      for (const tick of niceTicks(lo, hi, count)) {
        svg.append(
          s("line", { x1: M.l, x2: W - M.r, y1: y(tick), y2: y(tick), class: tick === 0 ? "axis" : "grid" }),
          s("text", { x: M.l - 8, y: y(tick) + 4, class: "tick", "text-anchor": "end" }, nf0.format(tick + 0)));
      }
      draw(svg, y, top, ih);
      return svg;
    };

    // 1. PV-Überschuss, für die Wärmepumpe übrig (gepunktet) und ohne Akku (gestrichelt)
    const surplus = chart.series.surplus?.map(shownSurplus);
    if (surplus && surplus.some((v) => v !== null)) {
      const balance = chart.series.balance;
      const avail = chart.series.available?.map(shownSurplus);
      const onW = Number(snap.state.on ? snap.state.on.threshold_w : set.boost_on_w);
      const vals = [...surplus, ...(balance || []), ...(avail || [])].filter((v) => v !== null);
      // Die Ausschaltschwelle unter 0 gehört zur gestrichelten Linie; ohne sie bleibt die Achse ab 0
      const lo = Math.min(0, ...vals, balance ? Number(set.boost_off_w) * 1.25 : 0);
      const hi = Math.max(...vals, onW * 1.25, 500);
      nodes.push(h("div", { class: "plot-title" }, h("b", {}, "PV-Überschuss in Watt"),
        balance || avail ? [
          h("span", { class: "key s-pv" }, h("i", {}), h("span", {}, "Überschuss")),
          avail ? h("span", { class: "key s-pv" }, h("i", { class: "dot" }), h("span", {}, "für die Wärmepumpe übrig")) : null,
          balance ? h("span", { class: "key s-pv" }, h("i", { class: "dash" }), h("span", {}, "Überschuss ohne Akku")) : null,
        ] : null));
      nodes.push(plot(150, lo, hi, 4, (svg, y) => {
        const line = path(surplus, y);
        if (line) {
          const area = segments(surplus).map(([a, z]) => `M${x(a).toFixed(1)} ${y(0)}${surplus.slice(a, z + 1)
            .map((v, k) => `L${x(a + k).toFixed(1)} ${y(v).toFixed(1)}`).join("")}L${x(z).toFixed(1)} ${y(0)}Z`).join("");
          svg.append(
            s("path", { d: area, class: "area" }),
            s("path", { d: line, class: "line s-pv" }));
        }
        const aline = avail ? path(avail, y) : "";
        if (aline) svg.append(s("path", { d: aline, class: "line s-pv dot" }));
        const bline = balance ? path(balance, y) : "";
        if (bline) svg.append(s("path", { d: bline, class: "line s-pv thin dash" }));
        const endLabel = balance ? "Ende ohne Akku unter" : "Ende unter";
        const refs = [[onW, "Anheben ab"], [set.boost_off_w, endLabel]];
        if (set.strong_enabled) refs.push([set.strong_on_w, "Stark ab"]);
        // Liegen zwei Schwellen dicht beieinander, steht die zweite Beschriftung links
        const used = [];
        for (const [value, label] of refs) {
          if (!isNum(Number(value)) || value < lo || value > hi) continue;
          const yy = y(value);
          const left = used.some((u) => Math.abs(u - yy) < 14);
          used.push(yy);
          svg.append(
            s("line", { x1: M.l, x2: W - M.r, y1: yy, y2: yy, class: "ref" }),
            s("text", { x: left ? M.l + 4 : W - M.r, y: yy - 5, class: "ref-label", "text-anchor": left ? "start" : "end" },
              `${label} ${fmtW(Number(value))}`));
        }
      }));
    }

    // 2. Temperaturen
    const temps = SERIES.filter((x) => chart.series[x.key]?.some((v) => v !== null));
    if (temps.length) {
      const all = temps.flatMap((x) => chart.series[x.key].filter((v) => v !== null));
      const lo = Math.floor((Math.min(...all) - 2) / 5) * 5;
      const hi = Math.ceil((Math.max(...all) + 2) / 5) * 5;
      nodes.push(h("div", { class: "plot-title" }, h("b", {}, "Temperaturen in °C"),
        temps.map((x) => h("span", { class: `key ${x.cls}` }, h("i", {}),
          h("span", {}, `${x.name} ${fmtC(chart.series[x.key].at(-1))}`)))));
      nodes.push(plot(200, lo, hi, 3, (svg, y) => {
        // Außen zuerst, damit die Anlagentemperaturen darüber liegen
        for (const x of [...temps].reverse()) {
          svg.append(s("path", { d: path(chart.series[x.key], y), class: `line ${x.cls}${x.key === "outdoor" ? " thin" : ""}` }));
        }
      }));
    }

    // 3. Speicher: Temperatur und die Schwelle, ab der er als bereit gilt
    const store = chart.series.storage;
    if (store && store.some((v) => v !== null)) {
      const all = [...store.filter((v) => v !== null), ...chart.readyAt];
      const lo = Math.floor((Math.min(...all) - 2) / 5) * 5;
      const hi = Math.ceil((Math.max(...all) + 2) / 5) * 5;
      const label = chart.readyRelative
        ? `bereit ab Rücklaufsoll + ${nf0.format(set.storage_ready_delta_k)} K`
        : `bereit ab ${fmtC(Number(set.storage_ready_c))}`;
      nodes.push(h("div", { class: "plot-title" }, h("b", {}, "Speicher in °C"),
        h("span", { class: "key s-store" }, h("i", {}), h("span", {}, `Speicher ${fmtC(store.at(-1))}`)),
        h("span", {}, `Gestrichelt: ${label}, zuletzt ${fmtC(chart.readyAt.at(-1))}`)));
      nodes.push(plot(130, lo, hi, 3, (svg, y) => {
        svg.append(
          s("path", { d: path(chart.readyAt, y), class: "ref" }),
          s("path", { d: path(store, y), class: "line s-store" }));
      }));
    }

    // 4. Kamin und Speicher als Zustände: je Zeile ein Balken, solange der Zustand gilt
    const lanes = [
      ["Kamin", chart.fire], ["bereit", chart.ready], ["liefert", chart.draw],
    ].filter(([, arr]) => arr);
    if (lanes.length) {
      const laneH = 18;
      const height = lanes.length * laneH + 6;
      const svg = s("svg", { width: W, height, viewBox: `0 0 ${W} ${height}`, "aria-hidden": "true" });
      svg.append(...vgrid(2, height - 4));
      lanes.forEach(([label, arr], row) => {
        const top = 3 + row * laneH;
        svg.append(
          s("line", { x1: M.l, x2: W - M.r, y1: top + 12.5, y2: top + 12.5, class: "lane" }),
          s("text", { x: M.l - 8, y: top + 11, class: "tick", "text-anchor": "end" }, label));
        let i = 0;
        while (i < chart.n) {
          let e = i;
          while (e + 1 < chart.n && arr[e + 1] === arr[i]) e++;
          if (arr[i] === true) {
            const x0 = M.l + (i / chart.n) * iw;
            const x1 = M.l + ((e + 1) / chart.n) * iw;
            svg.append(s("rect", { x: x0, y: top, width: Math.max(1.5, x1 - x0), height: 12, class: "block" }));
          }
          i = e + 1;
        }
      });
      const count = isNum(chart.drawCount)
        ? ` Wärme aus dem Speicher geholt: ${chart.drawCount}-mal im gezeigten Zeitraum.` : "";
      nodes.push(h("div", { class: "plot-title" }, h("b", {}, "Kamin und Speicher"),
        h("span", {}, `Balken: Kamin brennt, Speicher ist bereit, Speicher liefert Wärme.${count}`)));
      nodes.push(svg);
    }

    // 5. Eingriffe: nach oben = angehoben, nach unten = abgesenkt
    const stripH = 74;
    const mid = 26;
    const strip = s("svg", { width: W, height: stripH, viewBox: `0 0 ${W} ${stripH}`, "aria-hidden": "true" });
    strip.append(...vgrid(4, 48));
    let b = 0;
    while (b < chart.n) {
      const mode = chart.modes[b];
      let e = b;
      while (e + 1 < chart.n && chart.modes[e + 1] === mode) e++;
      if (RAISED.includes(mode) || mode === "setback") {
        const x0 = M.l + (b / chart.n) * iw;
        const x1 = M.l + ((e + 1) / chart.n) * iw;
        // stark angehoben: höher und kräftiger als einfach angehoben
        const box = mode === "strong" ? { y: mid - 22, height: 21 } : mode === "boost" ? { y: mid - 18, height: 17 } : { y: mid + 1, height: 17 };
        strip.append(s("rect", { x: x0, ...box, width: Math.max(1.5, x1 - x0), class: mode === "strong" ? "block strong" : "block" }));
      }
      b = e + 1;
    }
    strip.append(
      s("line", { x1: M.l, x2: W - M.r, y1: mid, y2: mid, class: "axis" }),
      s("text", { x: M.l - 8, y: mid - 6, class: "tick", "text-anchor": "end" }, narrow ? "auf" : "hoch"),
      s("text", { x: M.l - 8, y: mid + 14, class: "tick", "text-anchor": "end" }, narrow ? "ab" : "runter"));
    for (const t of xticks) {
      const date = new Date(t);
      const label = hours > 48 ? tfShortDay.format(date) : date.getHours() === 0 ? tfShortDay.format(date) : tfTime.format(date);
      strip.append(s("text", { x: xt(t), y: stripH - 6, class: "tick", "text-anchor": "middle" }, label));
    }
    nodes.push(h("div", { class: "plot-title" }, h("b", {}, "Eingriffe"),
      h("span", {}, set.strong_enabled || chart.modes.includes("strong")
        ? "Balken nach oben: angehoben, höher und kräftiger: stark angehoben. Balken nach unten: abgesenkt."
        : "Balken nach oben: angehoben. Balken nach unten: abgesenkt.")));
    nodes.push(strip);

    if (nodes.length <= 2 && !chart.modes.some(Boolean)) {
      nodes.unshift(h("p", { class: "empty" },
        "Für diesen Zeitraum liegen noch keine aufgezeichneten Werte vor. Der Verlauf füllt sich, sobald die Sensoren Daten liefern."));
    }

    // Fadenkreuz mit Ablesung aller Reihen
    const cross = h("div", { class: "cross" });
    const tip = h("div", { class: "tip" });
    const host2 = this.$.plots;
    host2.replaceChildren(...nodes, cross, tip);
    const show = (i) => {
      cross.style.display = "block";
      cross.style.left = `${x(i)}px`;
      const when = new Date(chart.t0 + (i + 0.5) * chart.step);
      const lines = [];
      if (chart.series.surplus) lines.push(["s-pv", "PV-Überschuss", fmtW(shownSurplus(chart.series.surplus[i]))]);
      if (chart.series.available) lines.push(["s-pv dot", "für die Wärmepumpe übrig", fmtW(shownSurplus(chart.series.available[i]))]);
      if (chart.series.balance) {
        lines.push(["s-pv dash", chart.noBattery?.[i] ? "ohne Akku (Akku ohne Wert)" : "ohne Akku", fmtW(chart.series.balance[i])]);
      }
      for (const sr of SERIES) {
        if (chart.series[sr.key]) lines.push([sr.cls, sr.name, fmtC(chart.series[sr.key][i])]);
      }
      if (chart.series.storage) lines.push(["s-store", "Speicher", fmtC(chart.series.storage[i])]);
      const states = [];
      if (chart.series.fireplace) {
        states.push(["Kamin", `${fmtC(chart.series.fireplace[i])}${chart.fire?.[i] ? ", brennt" : ""}`]);
      }
      if (chart.draw || chart.ready) {
        states.push(["Speicher", chart.draw?.[i] ? "liefert Wärme" : chart.ready?.[i] ? "bereit" : chart.ready?.[i] === false ? "nicht bereit" : "–"]);
      }
      const mode = chart.modes[i];
      tip.replaceChildren(
        h("div", { class: "when" }, `${tfShortDay.format(when)}, ${tfTime.format(when)} Uhr`),
        ...lines.map(([cls, name, value]) => h("div", { class: `line ${cls}` }, h("i", {}), h("span", {}, name), h("b", {}, value))),
        ...states.map(([name, value]) => h("div", { class: "line" }, h("span", {}, name), h("b", {}, value))),
        h("div", { class: "line" }, h("span", {}, "Eingriff"), h("b", {}, mode ? MODE_DONE[mode] : "–")));
      tip.style.display = "block";
      const tw = tip.offsetWidth;
      tip.style.left = `${x(i) + 14 + tw > W ? Math.max(0, x(i) - 14 - tw) : x(i) + 14}px`;
    };
    bindReadout(host2, {
      g: chart, x, show,
      at: (px) => (px < M.l || px > W - M.r ? null : Math.min(chart.n - 1, Math.floor(((px - M.l) / iw) * chart.n))),
      tip, hide: () => { cross.style.display = "none"; tip.style.display = "none"; },
    });
  }

  _toggleTable() {
    const $ = this.$;
    $.table.hidden = !$.table.hidden;
    $.tableBtn.setAttribute("aria-expanded", String(!$.table.hidden));
    $.tableBtn.textContent = $.table.hidden ? "Werte als Tabelle" : "Tabelle ausblenden";
    if (!$.table.hidden) this._drawTable();
  }

  _drawTable() {
    const chart = this._chart;
    if (!chart) return;
    const per = Math.max(1, Math.round(3600e3 / chart.step));
    const cols = [];
    if (chart.series.surplus) cols.push(["PV-Überschuss", (i) => fmtW(shownSurplus(chart.series.surplus[i]))]);
    if (chart.series.available) cols.push(["für die Wärmepumpe übrig", (i) => fmtW(shownSurplus(chart.series.available[i]))]);
    if (chart.series.balance) cols.push(["ohne Akku", (i) => fmtW(chart.series.balance[i])]);
    for (const sr of SERIES) {
      if (chart.series[sr.key]) cols.push([sr.name, (i) => fmtC(chart.series[sr.key][i])]);
    }
    if (chart.series.storage) cols.push(["Speicher", (i) => fmtC(chart.series.storage[i])]);
    if (chart.series.fireplace) cols.push(["Kamin", (i) => fmtC(chart.series.fireplace[i])]);
    if (chart.draw) cols.push(["Speicher liefert", (i) => (chart.draw[i] ? "ja" : chart.draw[i] === false ? "nein" : "")]);
    const rows = [];
    for (let i = chart.n - 1; i >= 0; i -= per) {
      const when = new Date(chart.t0 + (i + 0.5) * chart.step);
      const mode = chart.modes[i];
      rows.push(h("tr", {},
        h("td", {}, `${tfShortDay.format(when)} ${tfTime.format(when)}`),
        cols.map(([, get]) => h("td", {}, get(i))),
        h("td", {}, mode && mode !== "normal" ? MODE_DONE[mode] : mode ? "–" : "")));
    }
    this.$.table.replaceChildren(h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Zeit"), cols.map(([name]) => h("th", {}, name)), h("th", {}, "Eingriff"))),
      h("tbody", {}, rows)));
  }
}

if (!customElements.get("energy-hub-panel")) {
  customElements.define("energy-hub-panel", EnergyHubPanel);
}
