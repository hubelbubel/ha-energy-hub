/*
 * Energy Hub – Panel für die Seitenleiste von Home Assistant.
 * Reines JavaScript ohne Build-Schritt und ohne externe Abhängigkeiten.
 *
 * Bereiche:
 *   Übersicht – der Tag in einem Satz, Strombilanz, Verbrauch je Stunde nach Herkunft, Auswertung der Woche
 *   Strom     – Bilanz jetzt, Kennwerte von heute, Verlauf von Netz, Batterie und Verbrauchern, Rangliste
 *   PV        – Wechselrichter und Tigo-Optimierer: Paneele jetzt (anordenbar wie auf dem Dach), Verlauf je Paneel, Abgleich, Auswertung, Export
 *   Wärme     – Lage der Heizung mit Anlagenschema, Verlauf, Logbuch und Regeln, Export
 * Unten in allen Bereichen die Tagesleiste: Tageswerte und Verläufe folgen dem gezeigten Tag, Live-Werte bleiben live.
 */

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

// Sensoren der Wärmepumpe; ist keiner hinterlegt, zeigt das Panel den Bereich Wärme ohne Anlagenschema
const HEATPUMP_KEYS = [
  "ent_flow", "ent_return", "ent_return_target", "ent_dhw", "ent_dhw_target", "ent_outdoor",
  "ent_status", "ent_compressor", "ent_power_el", "ent_power_heat",
];
// Paneele, die im Verlauf gleichzeitig farbig hervorgehoben werden können (Farben --p1 bis --p7)
const PANEL_SLOTS = 7;
const PV_INVERTER_KEYS = [
  "ent_inv_status", "ent_mppt1_power", "ent_mppt1_voltage", "ent_mppt1_current", "ent_mppt2_power",
  "ent_mppt2_voltage", "ent_mppt2_current", "ent_grid_frequency", "ent_pv_energy_today", "ent_pv_energy_total",
  "ent_load_energy_today", "ent_load_energy_total", "ent_import_energy_today", "ent_import_energy_total",
  "ent_export_energy_today", "ent_export_energy_total",
];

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
// aus „am 17. November“ wird „17. November“, aus „heute“ wird „Heute“
const nameOf = (word) => (word.startsWith("am ") ? word.slice(3) : cap(word));
// Sensoren, deren Langzeitstatistik den ersten Tag mit Daten liefert; gefragt werden die ersten vier hinterlegten
const FIRST_DAY_KEYS = ["ent_grid_power", "ent_pv_power", "ent_outdoor", "ent_pv_surplus", "ent_house_power",
  "ent_mppt1_power", "ent_flow", "ent_power_el"];
const PV_METRICS = [
  { key: "power", label: "Leistung", unit: "Watt", fmt: (v) => fmtW(v) },
  { key: "voltage_in", label: "Spannung", unit: "Volt", fmt: (v) => (isNum(v) ? `${nf1.format(v)} V` : "–") },
  { key: "current", label: "Strom", unit: "Ampere", fmt: (v) => (isNum(v) ? `${new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)} A` : "–") },
  { key: "temperature", label: "Temperatur", unit: "°C", fmt: (v) => fmtC(v) },
];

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

/** Gruppe von Umschaltern; genau einer ist gedrückt. items: [[Wert, Text]] */
function segmented(label, items, selected, onPick) {
  const group = h("div", { class: "seg", role: "group", "aria-label": label });
  for (const [value, text] of items) {
    group.append(h("button", {
      "aria-pressed": String(value === selected),
      onclick: (e) => {
        for (const b of group.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
        onPick(value);
      },
    }, text));
  }
  return group;
}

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

const GAP_STATES = new Set(["", "unknown", "unavailable", "none", "None"]);
const isGap = (raw) => raw === null || raw === undefined || GAP_STATES.has(String(raw));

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

/** Vergleicht einen Zustand mit den hinterlegten Werten, z. B. "Regenerativ, 14". */
export function matcher(values) {
  const wanted = new Set(String(values ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean));
  return (raw) => wanted.has(String(raw).trim().toLowerCase());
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

/* ------------------------------------------------------------- Photovoltaik */

/** Betriebszustände von ZCS Azzurro und Sofar (Register 0x0404). */
export const INVERTER_STATUS = {
  0: "Wartet", 1: "Prüft", 2: "Am Netz", 3: "Notstrom", 4: "Behebbarer Fehler",
  5: "Dauerhafter Fehler", 6: "Update", 7: "Selbstladung",
};

/** Status des Wechselrichters als Text; Codes 0 bis 7 werden übersetzt. fault = Fehlerzustand. */
export function inverterStatus(raw) {
  if (isGap(raw)) return null;
  const text = String(raw).trim();
  const code = /^\d+(\.0+)?$/.test(text) ? Number(text) : null;
  if (code !== null) {
    const name = INVERTER_STATUS[code];
    return { code, text: name ?? `Code ${code}`, fault: code === 4 || code === 5, ok: code === 2 };
  }
  return { code: null, text, fault: /fehler|fault|error|störung/i.test(text), ok: /netz|grid|normal/i.test(text) };
}

export function median(values) {
  const v = values.filter(isNum).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Tigo-Strings mit ihren Paneelen und dem MPPT, an dem sie hängen.
 * Zuordnung aus den Einstellungen (tigo_string_mppt1/2); ohne sie: ein einziger String
 * gehört zu MPPT 1, zwei Strings bei zwei MPPTs in ihrer Reihenfolge.
 */
export function pvStrings(layout, settings = {}, entities = {}) {
  const panels = layout?.panels || [];
  const names = [];
  for (const s of layout?.strings || []) if (!names.includes(s.name)) names.push(s.name);
  for (const p of panels) if (p.string && !names.includes(p.string)) names.push(p.string);
  const out = names.map((name) => ({ name, panels: panels.filter((p) => p.string === name).map((p) => p.label), mppt: null }));
  const loose = panels.filter((p) => !p.string).map((p) => p.label);
  if (loose.length) out.push({ name: null, panels: loose, mppt: null });
  const has = (k) => Boolean(entities[`ent_mppt${k}_power`] || (entities[`ent_mppt${k}_voltage`] && entities[`ent_mppt${k}_current`]));
  const wanted = [1, 2].map((k) => String(settings[`tigo_string_mppt${k}`] ?? "").trim().toLowerCase());
  if (wanted.some(Boolean)) {
    for (const s of out) {
      const k = wanted.indexOf(String(s.name ?? "").toLowerCase());
      if (s.name !== null && k >= 0) s.mppt = k + 1;
    }
  } else {
    const named = out.filter((s) => s.name !== null && s.panels.length);
    const all = out.filter((s) => s.panels.length);
    if (all.length === 1 && has(1)) all[0].mppt = 1;
    else if (named.length === 2 && all.length === 2 && has(1) && has(2)) [named[0].mppt, named[1].mppt] = [1, 2];
  }
  return out.filter((s) => s.panels.length);
}

/** So viele Kacheln stehen in einer Zeile, solange noch nichts angeordnet ist. */
export const PV_GRID_COLS = 8;

/**
 * Platz jedes Optimierers im Raster „Paneele jetzt“ als [Zeile, Spalte], beides ab 0.
 * groups: Labels je String. saved: gespeicherte Plätze {Label: [Zeile, Spalte]}.
 * Gespeicherte Plätze bleiben, Labels, die es nicht mehr gibt, fallen weg. Neue Optimierer und
 * solche auf einer schon belegten Zelle kommen unter die Anordnung, jeder String in eine neue Zeile.
 */
export function pvGridPlace(groups, saved = {}, cols = PV_GRID_COLS) {
  const pos = {};
  const taken = new Set();
  const valid = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => Number.isInteger(x) && x >= 0);
  for (const label of groups.flat()) {
    const p = saved && Object.hasOwn(saved, label) ? saved[label] : null;
    if (!valid(p) || taken.has(`${p[0]},${p[1]}`)) continue;
    pos[label] = [p[0], p[1]];
    taken.add(`${p[0]},${p[1]}`);
  }
  let row = Object.values(pos).reduce((max, p) => Math.max(max, p[0] + 1), 0);
  for (const labels of groups) {
    const rest = labels.filter((label) => !Object.hasOwn(pos, label));
    rest.forEach((label, i) => { pos[label] = [row + Math.floor(i / cols), i % cols]; });
    row += Math.ceil(rest.length / cols);
  }
  return pos;
}

/**
 * Setzt ein Paneel auf [Zeile, Spalte]; ist die Zelle belegt, tauschen die beiden die Plätze.
 * -1 ist erlaubt (der freie Rand beim Anordnen). Danach beginnt das Raster wieder bei 0, 0.
 */
export function pvGridMove(pos, label, row, col) {
  const out = Object.fromEntries(Object.entries(pos).map(([l, p]) => [l, [...p]]));
  if (!Object.hasOwn(out, label)) return out;
  const other = Object.keys(out).find((l) => l !== label && out[l][0] === row && out[l][1] === col);
  if (other) out[other] = [...out[label]];
  out[label] = [row, col];
  const cells = Object.values(out);
  const r0 = Math.min(...cells.map((p) => p[0]));
  const c0 = Math.min(...cells.map((p) => p[1]));
  for (const p of cells) {
    p[0] -= r0;
    p[1] -= c0;
  }
  return out;
}

/** Zeile oder Spalte eines CSS-Grids an der Stelle offset (px ab Rasteranfang); sizes: Spuren in px. */
export function gridTrackAt(sizes, gap, offset) {
  let edge = 0;
  for (let i = 0; i < sizes.length; i++) {
    edge += sizes[i];
    if (offset < edge + gap / 2) return i;
    edge += gap;
  }
  return sizes.length - 1;
}

/** Schwellen der PV-Auswertung. Setzungen dieses Projekts, siehe README. */
export const PV_LIMITS = {
  dayMinKwh: 0.15, // Tage, an denen das mittlere Paneel weniger liefert, zählen nicht
  weakRatio: 0.9, // dauerhaft schwächer: unter 90 % des Medians ...
  weakDayShare: 0.6, // ... an mindestens 60 % der Tage
  shadeRatio: 0.8, // zeitweise schwächer: in einzelnen Stunden unter 80 %
  shadeHourShare: 0.15, // nur Stunden mit mindestens 15 % der stärksten Stunde
  evenRatio: 0.95, // gleichmäßig: alle Paneele mindestens 95 %
  dropoutW: 1, // Paneel auf 0 W ...
  dropoutOthersW: 20, // ... während die anderen im String mindestens 20 W lieferten
  dropoutMinHours: 2,
  hotC: 75,
  matchDev: 0.06, // Optimierer und Wechselrichter stimmen überein bis 6 %
  lossDev: 0.12, // auffällig, wenn am Wechselrichter über 12 % weniger ankommt
  dayLitW: 20, // Zeitleiste: Licht, sobald die Anlage mehr als 20 W liefert
};

/**
 * Fenster der Zeitleiste unter „Paneele jetzt“: der helle Teil von heute, vor dem ersten Licht der von gestern.
 * total: Leistung der Anlage in W je Raster ab t0. Das Fenster beginnt und endet zu vollen Stunden.
 * Heute reicht es mindestens so weit wie gestern das Licht, damit die Achse über den Tag stehen bleibt.
 * Liefert { day: "today" | "yesterday", from, to, i0, last } oder null, wenn an beiden Tagen kein Licht war.
 * i0 ist das erste Raster im Fenster, last das letzte mit einem Wert.
 */
export function pvDayWindow(total, t0, step, now, minW = PV_LIMITS.dayLitW) {
  const n = total?.length ?? 0;
  const midnight = (ms) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const clock = (ms) => {
    const d = new Date(ms);
    return d.getHours() * 60 + d.getMinutes();
  };
  // erste und letzte Minute mit Licht zwischen from und to, als Uhrzeit (Minuten ab Mitternacht)
  const lit = (from, to) => {
    let a = -1;
    let b = -1;
    for (let i = Math.max(0, Math.ceil((from - t0) / step)); i < n && t0 + i * step < to; i++) {
      if (total[i] > minW) {
        if (a < 0) a = i;
        b = i;
      }
    }
    if (a < 0) return null;
    const end = clock(t0 + (b + 1) * step);
    return [clock(t0 + a * step), end === 0 ? 1440 : end]; // Licht bis Mitternacht endet um 24 Uhr
  };
  const today = midnight(now);
  const yesterday = midnight(today - 1);
  const lt = lit(today, now);
  const ly = lit(yesterday, today);
  if (!lt && !ly) return null;
  const base = lt ? today : yesterday;
  const [a, b] = lt && ly ? [Math.min(lt[0], ly[0]), Math.max(lt[1], ly[1])] : lt || ly;
  const from = new Date(base);
  from.setHours(Math.floor(a / 60), 0, 0, 0);
  const to = new Date(base);
  to.setHours(Math.ceil(b / 60), 0, 0, 0);
  const i0 = Math.max(0, Math.round((from.getTime() - t0) / step));
  const end = Math.min(n, Math.round((to.getTime() - t0) / step));
  let last = -1;
  for (let i = i0; i < end; i++) if (isNum(total[i])) last = i;
  if (last < 0) return null;
  return { day: lt ? "today" : "yesterday", from: from.getTime(), to: to.getTime(), i0, last };
}

/** Raster unter dem Finger; f ist die Stelle auf der Zeitleiste von 0 bis 1. Nie vor i0 und nie nach dem letzten Wert. */
export function pvDayIndex(win, t0, step, f) {
  const t = win.from + Math.min(1, Math.max(0, f)) * (win.to - win.from);
  return Math.min(win.last, Math.max(win.i0, Math.floor((t - t0) / step)));
}

/** Energie in kWh aus der Leistung in W, Raster i0 bis einschließlich i1. */
export function pvEnergy(vals, i0, i1, step) {
  let kwh = 0;
  for (let i = Math.max(0, i0); i <= i1 && i < vals.length; i++) if (isNum(vals[i])) kwh += (vals[i] * step) / 3.6e9;
  return kwh;
}

/**
 * Auswertung der Optimierer über einen Zeitraum, gedacht für Stundenwerte über 7 Tage.
 * input: { t0, step, n,
 *   panels: [{ label, string, power: [W], powerMin?: [W], tempMax?: [°C] }],
 *   strings: [{ name, mppt, panels: [label], inv?: [W] }], total?: [W] }
 * Liefert je Paneel, String und Tag die Energie und das Verhältnis zum Median im String.
 */
export function pvAnalysis({ t0, step, n, panels, strings = [], total = null }) {
  const factor = step / 3.6e9;
  const L = PV_LIMITS;
  const dayOf = (b) => {
    const d = new Date(t0 + b * step);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const days = [];
  const dayIdx = new Array(n);
  for (let b = 0; b < n; b++) {
    const d = dayOf(b);
    if (days.at(-1) !== d) days.push(d);
    dayIdx[b] = days.length - 1;
  }
  const byLabel = new Map(panels.map((p) => [p.label, p]));
  const sumDays = (arr) => {
    const out = new Array(days.length).fill(null);
    if (!arr) return out;
    for (let b = 0; b < n; b++) {
      if (!isNum(arr[b])) continue;
      out[dayIdx[b]] = (out[dayIdx[b]] ?? 0) + arr[b] * factor;
    }
    return out;
  };
  const groups = strings.length ? strings : [{ name: null, mppt: null, panels: panels.map((p) => p.label) }];
  const panelOut = [];
  const stringOut = [];
  for (const s of groups) {
    const members = s.panels.map((label) => byLabel.get(label)).filter(Boolean);
    const kwhDays = new Map(members.map((p) => [p.label, sumDays(p.power)]));
    const med = days.map((_d, i) => median(members.map((p) => kwhDays.get(p.label)[i])));
    const valid = med.map((m) => isNum(m) && m >= L.dayMinKwh);
    // Energie je Stunde des Tages, nur an gültigen Tagen
    const hourly = new Map(members.map((p) => {
      const e = new Array(24).fill(0);
      for (let b = 0; b < n; b++) {
        if (valid[dayIdx[b]] && isNum(p.power[b])) e[new Date(t0 + b * step).getHours()] += p.power[b] * factor;
      }
      return [p.label, e];
    }));
    const medHour = Array.from({ length: 24 }, (_x, hr) => median(members.map((p) => hourly.get(p.label)[hr])) ?? 0);
    const peakHour = Math.max(0, ...medHour);
    for (const p of members) {
      const kd = kwhDays.get(p.label);
      let own = 0;
      let ref = 0;
      let validDays = 0;
      let below = 0;
      const ratios = days.map((_d, i) => {
        if (!valid[i] || !isNum(kd[i])) return null;
        own += kd[i];
        ref += med[i];
        validDays += 1;
        const r = kd[i] / med[i];
        if (r < L.weakRatio) below += 1;
        return r;
      });
      // längster Abschnitt aufeinanderfolgender Stunden unter der Schwelle
      let run = null;
      let cur = null;
      for (let hr = 0; hr < 24; hr++) {
        const considered = peakHour > 0 && medHour[hr] >= L.shadeHourShare * peakHour;
        const r = considered ? hourly.get(p.label)[hr] / medHour[hr] : null;
        if (r !== null && r < L.shadeRatio) {
          cur = cur ? { ...cur, to: hr + 1, own: cur.own + hourly.get(p.label)[hr], ref: cur.ref + medHour[hr] }
            : { from: hr, to: hr + 1, own: hourly.get(p.label)[hr], ref: medHour[hr] };
          if (!run || cur.to - cur.from > run.to - run.from) run = cur;
        } else {
          cur = null;
        }
      }
      // Aussetzer: Paneel auf 0 W, während die anderen im String liefern
      let dropouts = 0;
      if (members.length >= 3) {
        for (let b = 0; b < n; b++) {
          const mine = (p.powerMin || p.power)[b];
          if (!isNum(mine) || mine > L.dropoutW) continue;
          const others = median(members.filter((q) => q !== p).map((q) => (q.powerMin || q.power)[b]));
          if (isNum(others) && others >= L.dropoutOthersW) dropouts += 1;
        }
      }
      const temps = (p.tempMax || []).filter(isNum);
      panelOut.push({
        label: p.label, string: s.name,
        kwh: kd.reduce((sum, v) => sum + (v ?? 0), 0),
        kwhDays: kd,
        ratioDays: ratios,
        ratio: ref > 0 ? own / ref : null,
        validDays, below,
        shade: run ? {
          from: run.from, to: run.to, ratio: run.ref > 0 ? run.own / run.ref : null,
          // Anteil am Median in den übrigen Stunden: liegt er hoch, erklärt der Schatten die Einbuße
          outside: (() => {
            let own2 = 0;
            let ref2 = 0;
            for (let hr = 0; hr < 24; hr++) {
              if (hr >= run.from && hr < run.to) continue;
              own2 += hourly.get(p.label)[hr];
              ref2 += medHour[hr];
            }
            return ref2 > 0 ? own2 / ref2 : null;
          })(),
        } : null,
        dropouts, dropoutMin: (dropouts * step) / 60000,
        tempMax: temps.length ? Math.max(...temps) : null,
      });
    }
    // Abgleich mit dem MPPT: nur Raster, in denen alle Optimierer des Strings und der MPPT einen Wert haben
    let tigo = 0;
    let inv = 0;
    let covered = 0;
    if (s.inv) {
      for (let b = 0; b < n; b++) {
        if (!isNum(s.inv[b]) || !members.length || members.some((p) => !isNum(p.power[b]))) continue;
        tigo += members.reduce((sum, p) => sum + p.power[b], 0) * factor;
        inv += Math.max(0, s.inv[b]) * factor;
        covered += 1;
      }
    }
    stringOut.push({
      name: s.name, mppt: s.mppt ?? null, panels: members.length,
      medDays: med, validDays: valid.filter(Boolean).length,
      tigoKwh: covered ? tigo : null, invKwh: covered ? inv : null,
      dev: covered && inv >= 1 ? tigo / inv - 1 : null,
    });
  }
  const tigoDays = days.map((_d, i) => {
    const vals = panelOut.map((p) => p.kwhDays[i]).filter(isNum);
    return vals.length ? vals.reduce((x, y) => x + y, 0) : null;
  });
  return { t0, step, n, days, panels: panelOut, strings: stringOut, tigoDays, invDays: total ? sumDays(total) : null };
}

const hourSpan = (from, to) => `zwischen ${from} und ${to} Uhr`;

/**
 * Auffälligkeiten bei der PV aus pvAnalysis. faults: { count, minutes } aus dem Status des Wechselrichters.
 * Jede Aussage nennt ihre Zahlen; tone wie bei powerFindings.
 */
export function pvFindings(a, faults = null) {
  const out = [];
  if (!a) return out;
  const L = PV_LIMITS;
  const kwh = (v) => `${nf1.format(v)} kWh`;
  const where = (p) => (p.string ? ` im String ${p.string}` : "");
  if (faults && faults.count > 0) {
    out.push({ tone: "warn", area: "PV", title: "Der Wechselrichter meldete einen Fehler",
      text: `${faults.count}-mal, zusammen ${fmtDur(faults.minutes)}. Den genauen Fehlercode zeigt das Display oder die App des Wechselrichters.` });
  }
  const total = a.invDays?.some(isNum) ? a.invDays : a.tigoDays;
  if (total.some(isNum)) {
    const sum = total.reduce((x, y) => x + (y ?? 0), 0);
    let best = 0;
    total.forEach((v, i) => { if ((v ?? -1) > (total[best] ?? -1)) best = i; });
    if (sum >= 0.5) {
      out.push({ tone: "info", area: "PV", title: `PV-Ertrag ${kwh(sum)} in ${a.days.length} Tagen`,
        text: `Bester Tag: ${tfShortDay.format(new Date(a.days[best]))} mit ${kwh(total[best])}. ${a.invDays?.some(isNum) ? "Gemessen am Wechselrichter." : "Summe der Optimierer."}` });
    }
  }
  for (const s of a.strings) {
    if (s.dev === null) continue;
    const label = s.name ? `String ${s.name}` : "Optimierer";
    const at = s.mppt ? `am MPPT ${s.mppt}` : "am Wechselrichter";
    const numbers = `${label}: ${kwh(s.tigoKwh)} laut Tigo, ${kwh(s.invKwh)} ${at}.`;
    if (Math.abs(s.dev) <= L.matchDev) {
      out.push({ tone: "good", area: "PV", title: "Optimierer und Wechselrichter stimmen überein",
        text: `${numbers} Das sind ${fmtPct(Math.abs(s.dev))} Unterschied, so viel kosten Optimierer und Kabel.` });
    } else if (s.dev > L.lossDev) {
      out.push({ tone: "warn", area: "PV", title: `Am Wechselrichter kommt ${fmtPct(1 - 1 / (1 + s.dev))} weniger an`,
        text: `${numbers} Üblich sind wenige Prozent. Prüfe, ob alle Optimierer im richtigen String eingetragen sind und ob die Kabel in Ordnung sind.` });
    } else if (s.dev < -L.matchDev) {
      out.push({ tone: "info", area: "PV", title: "Der Wechselrichter misst mehr als die Optimierer",
        text: `${numbers} Das passt, wenn Module ohne Optimierer im String hängen oder einzelne Optimierer kein Label haben.` });
    } else {
      out.push({ tone: "info", area: "PV", title: `Optimierer messen ${fmtPct(s.dev)} mehr als der Wechselrichter`,
        text: `${numbers} Verluste in Optimierern und Kabeln erklären einen Teil davon.` });
    }
  }
  // Fällt ein Paneel nur zu bestimmten Stunden ab und liegt sonst im Rahmen, ist es Schatten, nicht dauerhaft schwächer
  const shadeOnly = (p) => p.shade && isNum(p.shade.outside) && p.shade.outside >= L.weakRatio;
  const weak = a.panels
    .filter((p) => p.validDays >= 3 && isNum(p.ratio) && p.ratio < L.weakRatio && p.below >= L.weakDayShare * p.validDays && !shadeOnly(p))
    .sort((x, y) => x.ratio - y.ratio);
  for (const p of weak.slice(0, 3)) {
    out.push({ tone: "warn", area: "PV", title: `Paneel ${p.label} liefert dauerhaft weniger`,
      text: `Im Mittel ${fmtPct(p.ratio)} des Medians${where(p)}, an ${p.below} von ${p.validDays} Tagen unter ${fmtPct(L.weakRatio)}. Mögliche Ursachen: Verschattung, Verschmutzung, ein Defekt am Modul oder am Optimierer.` });
  }
  const weakSet = new Set(weak.map((p) => p.label));
  const shaded = a.panels
    .filter((p) => p.shade && p.validDays >= 3 && !weakSet.has(p.label) && isNum(p.shade.ratio))
    .sort((x, y) => x.shade.ratio - y.shade.ratio);
  for (const p of shaded.slice(0, 3)) {
    out.push({ tone: "warn", area: "PV", title: `Paneel ${p.label} fällt ${hourSpan(p.shade.from, p.shade.to)} ab`,
      text: `In diesen Stunden ${fmtPct(p.shade.ratio)} des Medians${where(p)}, in den übrigen ${fmtPct(p.shade.outside)}, über den Tag ${fmtPct(p.ratio)}. Das sieht nach Schatten zu dieser Tageszeit aus, etwa von einem Baum, Kamin oder Nachbarhaus.` });
  }
  const dropped = a.panels.filter((p) => p.dropouts >= L.dropoutMinHours * (3.6e6 / a.step)).sort((x, y) => y.dropouts - x.dropouts);
  for (const p of dropped.slice(0, 3)) {
    const when = a.step >= 3600e3 ? `In ${p.dropouts} Stunden fiel er zeitweise` : `Zusammen ${fmtDur(p.dropoutMin)} lang fiel er`;
    out.push({ tone: "warn", area: "PV", title: `Optimierer ${p.label} meldet sich zeitweise nicht`,
      text: `${when} auf 0 W, während die anderen${where(p)} Strom lieferten. Das deutet auf eine abreißende Funkverbindung zum TAP oder einen Optimierer, der abschaltet.` });
  }
  for (const p of a.panels.filter((x) => isNum(x.tempMax) && x.tempMax >= L.hotC).sort((x, y) => y.tempMax - x.tempMax).slice(0, 2)) {
    out.push({ tone: "warn", area: "PV", title: `Optimierer ${p.label} wurde ${nf0.format(p.tempMax)} °C heiß`,
      text: "Optimierer sitzen hinter dem Modul. Ist es dort deutlich wärmer als bei den anderen, lohnt ein Blick auf Hinterlüftung und Montage." });
  }
  const rated = a.panels.filter((p) => p.validDays >= 3 && isNum(p.ratio));
  if (rated.length >= 2 && !weak.length && !shaded.length && rated.every((p) => p.ratio >= L.evenRatio)) {
    const low = rated.reduce((x, y) => (y.ratio < x.ratio ? y : x));
    out.push({ tone: "good", area: "PV", title: "Alle Paneele liefern gleichmäßig",
      text: `Das schwächste, ${low.label}, erreicht ${fmtPct(low.ratio)} des Medians seines Strings.` });
  }
  return out;
}

/* ------------------------------------------------------------- PV-Export */

export const PV_EXPORT_RANGES = [
  { hours: 24, step: 300e3, period: "5minute", label: "24 Stunden", detail: "ein Wert je 5 Minuten" },
  { hours: 168, step: 300e3, period: "5minute", label: "7 Tage", detail: "ein Wert je 5 Minuten" },
  { hours: 720, step: 3600e3, period: "hour", label: "30 Tage", detail: "ein Wert je Stunde" },
];

export const PV_PANEL_METRICS = [
  ["power", "leistung_w"], ["voltage_in", "spannung_ein_v"], ["voltage_out", "spannung_aus_v"],
  ["current", "strom_a"], ["temperature", "temperatur_c"], ["pwm", "pwm"],
];

/**
 * CSV mit vier Tabellen, jede beginnt mit "# tabelle: name":
 *   anlage        – Wechselrichter, MPPT und Summe der Optimierer je Raster
 *   paneele       – eine Zeile je Raster und Paneel; Nachtzeilen ohne Werte entfallen
 *   tage_paneele  – Ertrag je Tag und Paneel, Anteil am Median im String, Spitze, Temperatur, Aussetzer
 *   tage_anlage   – Tageswerte des Wechselrichters und der Optimierer
 * system: [{ name, entity, unit, values }]; panels: [{ label, string, values: { power: [...], ... } }]
 * analysis: pvAnalysis über dasselbe Raster; counters: { pv, load, imp, exp } je Tag (Startzeit -> kWh)
 */
export function buildPvExport({ version, created, t0, step, n, system, panels, analysis, counters = {}, faultsByDay = {}, settings, entities }) {
  const line = (cells) => cells.map(csvCell).join(",");
  const filled = (b) => system.some((col) => col.values[b] !== null && col.values[b] !== undefined)
    || panels.some((p) => Object.values(p.values).some((arr) => isNum(arr?.[b])));
  let first = 0;
  let last = n - 1;
  while (first < n && !filled(first)) first++;
  while (last >= first && !filled(last)) last--;
  const rows = Math.max(0, last - first + 1);

  const sysRows = [];
  for (let b = first; b <= last; b++) sysRows.push(line([isoLocal(t0 + b * step), ...system.map((col) => col.values[b])]));
  const panelRows = [];
  for (let b = first; b <= last; b++) {
    for (const p of panels) {
      const vals = PV_PANEL_METRICS.map(([key]) => p.values[key]?.[b] ?? null);
      const [power, , , , temp] = vals;
      if (vals.every((v) => v === null) || (!(power > 0) && temp === null)) continue;
      panelRows.push(line([isoLocal(t0 + b * step), p.label, p.string ?? "", ...vals]));
    }
  }
  const dayRows = [];
  const sysDayRows = [];
  const date = (ms) => isoLocal(ms).slice(0, 10);
  if (analysis) {
    analysis.days.forEach((day, i) => {
      for (const p of analysis.panels) {
        const values = panels.find((x) => x.label === p.label)?.values || {};
        let peak = null;
        let hot = null;
        for (let b = 0; b < n; b++) {
          const d = new Date(t0 + b * step);
          d.setHours(0, 0, 0, 0);
          if (d.getTime() !== day) continue;
          if (isNum(values.power?.[b])) peak = Math.max(peak ?? -Infinity, values.power[b]);
          if (isNum(values.temperature?.[b])) hot = Math.max(hot ?? -Infinity, values.temperature[b]);
        }
        if (p.kwhDays[i] === null && peak === null) continue;
        dayRows.push(line([date(day), p.label, p.string ?? "", p.kwhDays[i], p.ratioDays[i], peak, hot]));
      }
      // Der erste Tag liegt meist nur zum Teil im Zeitraum; die Zähler würden den ganzen Tag zählen
      const partial = day < t0;
      const count = (key) => (partial ? null : counters[key]?.[day] ?? null);
      const tigo = analysis.tigoDays[i];
      const inv = count("pv") ?? analysis.invDays?.[i] ?? null;
      sysDayRows.push(line([date(day), inv, tigo, isNum(tigo) && inv > 0 ? tigo / inv - 1 : null,
        count("load"), count("imp"), count("exp"), faultsByDay[day] ?? null]));
    });
  }
  const meta = [
    "Energy Hub Export Photovoltaik",
    `version: ${version}`,
    `erstellt: ${isoLocal(created)}`,
    `von: ${rows ? isoLocal(t0 + first * step) : ""}`,
    `bis: ${rows ? isoLocal(Math.min(created, t0 + (last + 1) * step)) : ""}`,
    `raster_sekunden: ${step / 1000}`,
    "quelle: Langzeitstatistik von Home Assistant (Mittelwert je Raster); Status aus dem Verlauf",
    "zeit: Beginn des Rasters in Ortszeit; zahlen mit Dezimalpunkt; leer = kein Wert",
    "tabellen: anlage, paneele, tage_paneele, tage_anlage; jede beginnt mit '# tabelle: name'",
    "anlage.tigo_*: Summe der Eingangsleistung der Optimierer; wr_*: Messwerte des Wechselrichters",
    "paneele: Zeilen ohne Leistung und ohne Temperatur (Nacht) entfallen; pwm ist der Rohwert 0 bis 255",
    "tage_paneele.anteil_am_median: Ertrag geteilt durch den Median der Paneele im selben String; leer an Tagen unter "
      + `${String(PV_LIMITS.dayMinKwh).replace(".", ",")} kWh je Paneel`,
    "tage_anlage.wr_erzeugung_kwh: Zähler des Wechselrichters, sonst aus der Leistung aufsummiert; abweichung = tigo / wr - 1",
    "tage_anlage: liegt der erste Tag nur zum Teil im Zeitraum, ist er aus der Leistung aufsummiert und die übrigen Zähler bleiben leer",
    ...Object.entries(settings || {}).map(([k, v]) => `einstellung.${k}: ${v ?? ""}`),
    ...system.map((col) => `spalte.anlage.${col.name}: ${col.entity || "nicht hinterlegt"}${col.unit ? ` [${col.unit}]` : ""}`),
    ...panels.map((p) => `paneel.${p.label}: string ${p.string ?? "–"}; ${Object.values(p.entities || {}).join(", ")}`),
    ...Object.entries(entities || {}).map(([k, v]) => `quelle.${k}: ${v || "nicht hinterlegt"}`),
  ];
  const out = [
    ...meta.map((m) => `# ${String(m).replace(/[\r\n]+/g, " ")}`),
    "# tabelle: anlage", line(["zeit", ...system.map((col) => col.name)]), ...sysRows,
    "# tabelle: paneele", line(["zeit", "paneel", "string", ...PV_PANEL_METRICS.map(([, name]) => name)]), ...panelRows,
    "# tabelle: tage_paneele",
    line(["datum", "paneel", "string", "ertrag_kwh", "anteil_am_median", "spitze_w", "temperatur_max_c"]), ...dayRows,
    "# tabelle: tage_anlage",
    line(["datum", "wr_erzeugung_kwh", "tigo_kwh", "abweichung", "wr_hausverbrauch_kwh", "wr_netzbezug_kwh", "wr_einspeisung_kwh", "wr_fehler_min"]),
    ...sysDayRows,
  ];
  return { csv: `﻿${out.join("\r\n")}\r\n`, rows, panelRows: panelRows.length, days: sysDayRows.length };
}

/* ------------------------------------------------------------------ Stile */

const STYLE = `
:host {
  --ink: var(--primary-text-color, #1c1c1c);
  --ink-2: var(--secondary-text-color, #6b6b6b);
  --plane: var(--primary-background-color, #f6f6f4);
  --surface: var(--card-background-color, #ffffff);
  --rule: var(--divider-color, rgba(0, 0, 0, 0.12));
  --accent: var(--primary-color, #03a9f4);
  --radius: var(--ha-card-border-radius, 12px);
  --c-flow: #eb6834;
  --c-return: #2a78d6;
  --c-dhw: #1baf7a;
  --c-pv: #eda100;
  --c-store: #6250d6;
  --c-warn: #d03b3b;
  --p1: #2a78d6; --p2: #eb6834; --p3: #1baf7a; --p4: #eda100; --p5: #e87ba4; --p6: #008300; --p7: #6250d6;
  /* Spalte, damit die Tagesleiste auch auf kurzen Seiten unten steht */
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background: var(--plane);
  color: var(--ink);
  font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif));
  font-size: 15px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
:host([dark]) {
  --c-flow: #d95926;
  --c-return: #3987e5;
  --c-dhw: #199e70;
  --c-pv: #c98500;
  --c-store: #9085e9;
  --c-warn: #e66767;
  --p1: #3987e5; --p2: #d95926; --p3: #199e70; --p4: #c98500; --p5: #d55181; --p6: #0ca30c; --p7: #9085e9;
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
button, select { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.bar {
  position: sticky; top: 0; z-index: 5;
  display: flex; align-items: center; gap: 4px;
  height: var(--header-height, 56px); padding: 0 12px;
  background: var(--app-header-background-color, var(--surface));
  color: var(--app-header-text-color, var(--ink));
  border-bottom: 1px solid var(--rule);
}
.bar h1 { flex: 1; margin: 0 0 0 8px; font-size: 20px; font-weight: 400; }
.bar a, .bar button { color: inherit; font-size: 14px; text-decoration: none; padding: 8px; border: 0; border-radius: 6px; background: transparent; cursor: pointer; }
.bar a:hover, .bar button:hover { background: color-mix(in srgb, currentColor 10%, transparent); }

main { width: 100%; max-width: 1240px; flex: 1 0 auto; margin: 0 auto; padding: 28px 24px 64px; }
section + section { margin-top: 36px; }
h2 { margin: 0 0 14px; font-size: 16px; font-weight: 500; }

/* ---- Lage ---- */
.lage { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 40px; align-items: start; }
.headline { margin: 4px 0 12px; font-size: 32px; line-height: 1.18; font-weight: 400; letter-spacing: -0.012em; max-width: 18em; text-wrap: balance; }
.reason { margin: 0; color: var(--ink-2); font-size: 16px; max-width: 34em; }
.reason + .reason { margin-top: 8px; }
.note { margin: 14px 0 0; padding: 10px 12px; border-left: 3px solid var(--c-pv); background: color-mix(in srgb, var(--c-pv) 9%, transparent); font-size: 14px; max-width: 38em; }
.note.error { border-left-color: var(--c-warn); background: color-mix(in srgb, var(--c-warn) 9%, transparent); }
.note[hidden] { display: none; }
.note a { color: inherit; }

.controls { margin-top: 26px; display: grid; gap: 14px; }
.row { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 8px 10px; }
.row > .label { color: var(--ink-2); font-size: 14px; }
.row > .ctl { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.for { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.switch { position: relative; width: 44px; height: 24px; padding: 0; border: 0; border-radius: 12px; background: color-mix(in srgb, var(--ink) 28%, transparent); cursor: pointer; transition: background 0.15s; }
.switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--surface); transition: transform 0.15s; }
.switch[aria-checked="true"] { background: var(--accent); }
.switch[aria-checked="true"]::after { transform: translateX(20px); }
.switch-text { font-size: 14px; }
.seg { display: inline-flex; border: 1px solid var(--rule); border-radius: 8px; overflow: hidden; }
.seg button { padding: 7px 14px; border: 0; background: transparent; cursor: pointer; font-size: 14px; }
.seg button + button { border-left: 1px solid var(--rule); }
.seg button:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.seg button[aria-pressed="true"] { background: var(--ink); color: var(--plane); }
.seg button[hidden] { display: none; }
.seg.modes .short { display: none; }
@media (max-width: 520px) {
  .seg.modes .long { display: none; }
  .seg.modes .short { display: inline; }
}
select { padding: 7px 8px; border: 1px solid var(--rule); border-radius: 8px; background: var(--surface); font-size: 14px; }
.plain { padding: 7px 12px; border: 1px solid var(--rule); border-radius: 8px; background: transparent; cursor: pointer; font-size: 14px; }
.plain:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.plain[hidden] { display: none; }
.head-info { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; }
.head-info h2 { margin: 0; }
button.info { flex: none; width: 26px; height: 26px; padding: 0; border: 1px solid var(--rule); border-radius: 50%;
  background: transparent; color: var(--ink-2); font: italic 600 14px/1 Georgia, "Times New Roman", serif; cursor: pointer;
  position: relative; }
button.info::after { content: ""; position: absolute; inset: -9px; } /* größere Fläche für den Finger */
button.info:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
button.info[aria-expanded="true"] { background: var(--ink); border-color: var(--ink); color: var(--surface); }
.foot.info-text { margin: 0 0 14px; }

/* ---- Anlagenschema ---- */
.schema { width: 100%; max-width: 620px; height: auto; display: block; overflow: visible; }
.schema .box { fill: none; stroke: var(--ink-2); stroke-width: 1.5; }
.schema .tank { fill: color-mix(in srgb, var(--c-dhw) 12%, transparent); stroke: var(--c-dhw); stroke-width: 1.5; }
.schema .fan { fill: none; stroke: var(--ink-2); stroke-width: 1.5; transform-origin: 76px 169px; }
.schema .pipe { fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.schema .pipe.flow { stroke: var(--c-flow); }
.schema .pipe.return { stroke: var(--c-return); }
.schema .pulse { fill: none; stroke: var(--plane); stroke-width: 3; stroke-linecap: butt; stroke-dasharray: 2 22; opacity: 0; }
.schema.running .pulse:not(.aux-pulse), .schema .pulse.on { opacity: 0.75; animation: flow 1.6s linear infinite; }
.schema.running .fan { animation: spin 2.4s linear infinite; }
.schema .pipe.aux { stroke: var(--ink-2); stroke-width: 1.5; }
.schema .pipe.aux.hot { stroke: var(--c-flow); stroke-width: 3; }
.schema .store { fill: none; stroke: var(--c-store); stroke-width: 1.5; }
.schema .store.ready { fill: color-mix(in srgb, var(--c-store) 14%, transparent); }
.schema .hide { display: none; }
.schema text { fill: var(--ink); font-size: 13px; }
.schema .cap { fill: var(--ink-2); font-size: 12px; }
.schema .val { font-size: 17px; font-weight: 500; }
@keyframes flow { to { stroke-dashoffset: -24; } }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .schema.running .pulse:not(.aux-pulse), .schema .pulse.on, .schema.running .fan { animation: none; }
  .switch, .switch::after { transition: none; }
}

/* ---- Kennwerte ---- */
.facts { display: flex; flex-wrap: wrap; gap: 18px 44px; margin: 0; padding: 18px 0; border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule); }
.facts div { min-width: 120px; }
.facts dt { color: var(--ink-2); font-size: 13px; }
.facts dd { margin: 2px 0 0; font-size: 24px; font-weight: 500; letter-spacing: -0.01em; }
.facts small { display: block; color: var(--ink-2); font-size: 12px; font-weight: 400; letter-spacing: 0; }

/* ---- Verlauf ---- */
.sheet { background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius); padding: 18px 20px 14px; }
.sheet-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 8px; }
.sheet-head h2 { margin: 0; flex: 1; }
.plot-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 18px; margin: 14px 0 2px; font-size: 13px; color: var(--ink-2); }
.plot-title b { color: var(--ink); font-weight: 500; font-size: 14px; }
.key { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.key i { width: 14px; height: 0; border-top: 2px solid currentColor; }
.key span { color: var(--ink); }
.s-flow { color: var(--c-flow); stroke: var(--c-flow); }
.s-return { color: var(--c-return); stroke: var(--c-return); }
.s-dhw { color: var(--c-dhw); stroke: var(--c-dhw); }
.s-outdoor { color: var(--ink-2); stroke: var(--ink-2); }
.s-pv { color: var(--c-pv); stroke: var(--c-pv); }
.s-store { color: var(--c-store); stroke: var(--c-store); }
.plots { position: relative; }
.plots.loading svg { opacity: 0.45; }
.plots svg { display: block; width: 100%; overflow: visible; }
.plots .grid { stroke: var(--rule); stroke-width: 1; }
.plots .axis { stroke: color-mix(in srgb, var(--ink) 35%, transparent); stroke-width: 1; }
.plots .tick { fill: var(--ink-2); font-size: 11px; font-variant-numeric: tabular-nums; }
.plots .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.plots .line.thin { stroke-width: 1.5; }
.plots .line.dash { stroke-dasharray: 5 4; }
.plots .line.dot { stroke-dasharray: 0.5 3.5; stroke-linecap: round; stroke-width: 2.5; }
.key i.dash, .tip .line.dash i { border-top-style: dashed; }
.key i.dot, .tip .line.dot i { border-top-style: dotted; border-top-width: 3px; }
.plots .area { fill: var(--c-pv); opacity: 0.12; stroke: none; }
.plots .ref { stroke: var(--ink-2); stroke-width: 1; stroke-dasharray: 4 4; }
.plots path.ref { fill: none; }
.plots .ref-label { fill: var(--ink-2); font-size: 11px; paint-order: stroke; stroke: var(--surface); stroke-width: 4px; stroke-linejoin: round; }
.plots .block { fill: var(--ink); opacity: 0.72; }
.plots .block.strong { opacity: 1; }
.plots .lane { stroke: var(--rule); stroke-width: 1; }
.cross { position: absolute; top: 0; bottom: 22px; width: 1px; background: var(--ink); opacity: 0.5; pointer-events: none; display: none; }
.tip { position: absolute; top: 4px; z-index: 2; min-width: 190px; padding: 10px 12px; border: 1px solid var(--rule); border-radius: 8px; background: var(--surface); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14); font-size: 13px; pointer-events: none; display: none; }
.tip .when { color: var(--ink-2); margin-bottom: 6px; }
.tip .line { display: flex; align-items: center; gap: 8px; }
.tip .line i { width: 12px; border-top: 2px solid currentColor; }
.tip .line b { margin-left: auto; padding-left: 14px; color: var(--ink); font-weight: 500; font-variant-numeric: tabular-nums; }
.tip .line span { color: var(--ink-2); }
.empty { padding: 28px 0; color: var(--ink-2); }
.tablewrap { margin-top: 12px; max-height: 360px; overflow: auto; border-top: 1px solid var(--rule); }
.tablewrap[hidden] { display: none; }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
th, td { padding: 6px 10px 6px 0; text-align: right; border-bottom: 1px solid var(--rule); white-space: nowrap; }
th { position: sticky; top: 0; background: var(--surface); color: var(--ink-2); font-weight: 400; }
th:first-child, td:first-child, th:last-child, td:last-child { text-align: left; }

/* ---- Export ---- */
dialog { width: min(460px, calc(100vw - 32px)); padding: 22px 24px 20px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--surface); color: var(--ink); }
dialog::backdrop { background: rgba(0, 0, 0, 0.5); }
dialog h2 { margin-bottom: 8px; font-size: 20px; font-weight: 400; }
dialog p { margin: 0 0 14px; color: var(--ink-2); font-size: 14px; }
dialog a { color: inherit; }
dialog fieldset { margin: 0 0 16px; padding: 0; border: 0; display: grid; gap: 4px; }
dialog legend { padding: 0; margin-bottom: 6px; font-size: 14px; }
dialog label { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 10px; align-items: start; padding: 7px 0; cursor: pointer; }
dialog input[type="radio"] { width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--ink); }
.opt { display: flex; flex-wrap: wrap; gap: 0 10px; }
.opt .sub { color: var(--ink-2); }
.opt.stack .sub { flex-basis: 100%; font-size: 14px; }
.dlg-status { min-height: 1.45em; color: var(--ink); }
.dlg-status.error { color: var(--c-warn); }
.dlg-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }
.solid { padding: 8px 14px; border: 1px solid var(--ink); border-radius: 8px; background: var(--ink); color: var(--surface); cursor: pointer; font-size: 14px; }
.solid:disabled { opacity: 0.5; cursor: default; }
.solid[hidden] { display: none; }

/* ---- Bereiche ---- */
.bar { height: auto; flex-wrap: wrap; }
.bar h1 { line-height: var(--header-height, 56px); }
.bar button[hidden] { display: none; }
.bar .tabs { flex-basis: 100%; display: flex; gap: 4px; margin: -6px 0 0 4px; }
.bar .tabs button { padding: 8px 12px 9px; border-radius: 0; border-bottom: 2px solid transparent; font-size: 15px; opacity: 0.65; }
.bar .tabs button:hover { background: transparent; opacity: 1; }
.bar .tabs button[aria-selected="true"] { border-bottom-color: currentColor; opacity: 1; }
main[hidden] { display: none; }

/* ---- Tagesleiste ---- */
.daynav {
  position: sticky; bottom: 0; z-index: 5;
  padding: 6px 0 calc(6px + env(safe-area-inset-bottom, 0px));
  background: var(--app-header-background-color, var(--surface));
  color: var(--app-header-text-color, var(--ink));
  border-top: 1px solid var(--rule);
}
.daynav-in { display: flex; align-items: center; gap: 8px; max-width: 1240px; margin: 0 auto; padding: 0 24px; }
.daynav-in::before { content: ""; flex: 1 1 0; }
.daynav-end { flex: 1 1 0; display: flex; justify-content: flex-end; }
.daynav-mid { display: flex; align-items: center; gap: 4px; min-width: 0; }
.daynav-day { display: grid; width: 16em; min-width: 0; text-align: center; line-height: 1.25; }
.daynav-day b { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.daynav-day small { font-size: 12px; opacity: 0.72; }
.day-step { display: grid; place-items: center; flex: none; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: inherit; cursor: pointer; }
.day-step svg { fill: currentColor; }
.day-step:hover:not(:disabled) { background: color-mix(in srgb, currentColor 10%, transparent); }
.daynav .plain { color: inherit; border-color: color-mix(in srgb, currentColor 35%, transparent); }
.daynav .plain:hover:not(:disabled) { background: color-mix(in srgb, currentColor 10%, transparent); }
.day-step:disabled, .daynav .plain:disabled { opacity: 0.32; cursor: default; }
/* während ein anderer Tag lädt, stehen die alten Tageswerte blass da */
.by-day { transition: opacity 0.2s; }
:host([day-busy]) .by-day { opacity: 0.45; }
@media (max-width: 900px) { .daynav-in { padding: 0 8px 0 4px; } }
@media (max-width: 520px) {
  .daynav-in::before { display: none; }
  .daynav-mid { flex: 1 1 auto; }
  .daynav-day { flex: 1 1 auto; width: auto; }
  .daynav-end { flex: none; }
}
@media (prefers-reduced-motion: reduce) { .by-day { transition: none; } }

/* ---- Strom und Übersicht ---- */
.s-ink { color: var(--ink); stroke: var(--ink); }
.s-grid { color: var(--ink-2); stroke: var(--ink-2); }
.s-bat { color: var(--c-dhw); stroke: var(--c-dhw); }
.plots .fillarea { fill: currentColor; stroke: none; opacity: 0.16; }
.k-pv { background: var(--c-pv); }
.k-bat { background: var(--c-dhw); }
.k-wp { background: var(--c-flow); }
.k-wb { background: var(--c-return); }
.k-small { background: color-mix(in srgb, var(--ink) 62%, transparent); }
.k-rest { background: color-mix(in srgb, var(--ink) 30%, transparent); }
.k-grid { background: transparent; box-shadow: inset 0 0 0 1.5px var(--ink-2); }
.bal-row { display: grid; grid-template-columns: 50px minmax(0, 1fr); align-items: center; gap: 10px; margin-top: 10px; }
.bal-row > span { color: var(--ink-2); font-size: 13px; }
.bal-bar { display: flex; gap: 2px; height: 30px; min-width: 6px; }
.bal-bar i { display: block; min-width: 3px; border-radius: 4px; }
.bal-key { display: flex; flex-wrap: wrap; gap: 4px 20px; margin: 8px 0 0 60px; font-size: 14px; }
.bal-key div { display: flex; align-items: center; gap: 7px; }
.bal-key i, .key i.sw { width: 11px; height: 11px; border: 0; border-radius: 3px; flex: none; }
.bal-key dt { color: var(--ink-2); }
.bal-key dd { margin: 0; font-weight: 500; font-variant-numeric: tabular-nums; }
.plots .col-pv { fill: var(--c-pv); }
.plots .col-bat { fill: var(--c-dhw); }
.plots .col-grid { fill: none; stroke: var(--ink-2); stroke-width: 1.5; }
.rank { max-width: 860px; }
.rank-row { display: grid; grid-template-columns: minmax(110px, 200px) minmax(0, 1fr) 84px 48px; align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid var(--rule); }
.rank-bar { height: 14px; }
.rank-bar i { display: block; height: 100%; min-width: 3px; border-radius: 4px; }
.rank-row b { font-weight: 500; text-align: right; font-variant-numeric: tabular-nums; }
.rank-row small { color: var(--ink-2); text-align: right; font-variant-numeric: tabular-nums; }
.find { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 40px; }
.find h3 { margin: 0 0 6px; font-size: 14px; font-weight: 400; color: var(--ink-2); }
.fitem { padding: 12px 0; border-top: 1px solid var(--rule); }
.fitem b { font-weight: 500; }
.fitem p { margin: 3px 0 0; font-size: 14px; max-width: 46ch; }
.fitem .none { margin: 0; color: var(--ink-2); }
.foot { margin: 18px 0 0; color: var(--ink-2); font-size: 13px; max-width: 90ch; }
@media (max-width: 900px) {
  .find { grid-template-columns: minmax(0, 1fr); gap: 22px; }
  .rank-row { grid-template-columns: minmax(0, 1fr) auto 44px; }
  .rank-bar { grid-column: 1 / -1; order: 3; }
  .bal-key { margin-left: 0; }
}

/* ---- PV ---- */
.plots .line.dash { stroke-dasharray: 5 4; }
.s-faint { color: color-mix(in srgb, var(--ink) 30%, transparent); stroke: color-mix(in srgb, var(--ink) 17%, transparent); }
.s-p1 { color: var(--p1); stroke: var(--p1); } .s-p2 { color: var(--p2); stroke: var(--p2); }
.s-p3 { color: var(--p3); stroke: var(--p3); } .s-p4 { color: var(--p4); stroke: var(--p4); }
.s-p5 { color: var(--p5); stroke: var(--p5); } .s-p6 { color: var(--p6); stroke: var(--p6); }
.s-p7 { color: var(--p7); stroke: var(--p7); }
.k-p1 { background: var(--p1); } .k-p2 { background: var(--p2); } .k-p3 { background: var(--p3); }
.k-p4 { background: var(--p4); } .k-p5 { background: var(--p5); } .k-p6 { background: var(--p6); }
.k-p7 { background: var(--p7); } .k-warn { background: var(--c-warn); }
.tiles { display: grid; gap: 16px; }
.tile-group h3 { margin: 0 0 6px; font-size: 13px; font-weight: 400; color: var(--ink-2); }
.tile-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 6px; }
.tile {
  --sel: transparent;
  position: relative; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start;
  aspect-ratio: 4 / 5; padding: 6px 7px; overflow: hidden; cursor: pointer; text-align: left;
  border: 1px solid var(--rule); border-radius: 6px; background: var(--surface);
}
.tile .fill { position: absolute; left: 0; right: 0; bottom: 0; height: 0; background: color-mix(in srgb, var(--c-pv) 30%, transparent); transition: height 0.4s; }
.tile span, .tile b { position: relative; }
.tile span { font-size: 12px; color: var(--ink-2); }
.tile b { font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
.tile.low { border-color: var(--c-warn); }
.tile.off { border: 1px dashed var(--c-warn); }
.tile[aria-pressed="true"] { border-color: var(--sel); box-shadow: inset 0 0 0 2px var(--sel); }
.tile:hover { border-color: var(--ink-2); }
.tile-grid {
  display: grid; gap: 6px; justify-content: start;
  grid-template-columns: repeat(var(--cols), minmax(0, 76px)); grid-template-rows: repeat(var(--rows), auto);
}
.tile-grid .tile { container-type: inline-size; padding: 5px 6px; }
.tile-grid .cell { aspect-ratio: 4 / 5; border-radius: 6px; visibility: hidden; pointer-events: none; }
.tile-grid.arranging .cell { visibility: visible; border: 1px dashed var(--rule); }
.tile-grid.arranging .tile { cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
.tile-grid .tile.dragging { z-index: 3; cursor: grabbing; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18); }
.tile-grid .drop { z-index: 2; border: 2px solid var(--accent); border-radius: 6px; pointer-events: none; }
.tile.striped::before, .tile-key i { background: hsl(calc(200 + var(--si, 0) * 100) 55% 50%); }
.tile.striped::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; }
.tile-key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 10px 0 0; color: var(--ink-2); font-size: 13px; }
.tile-key span { display: inline-flex; align-items: center; gap: 6px; }
.tile-key i { width: 14px; height: 3px; }
.arrange-note { margin: 0 0 10px; color: var(--ink-2); font-size: 13px; max-width: 40em; }
.tiles.past .tile .fill { transition: none; }
.daybar { margin-top: 14px; border-radius: 6px; cursor: ew-resize; touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.day-read { display: flex; align-items: baseline; gap: 8px; min-height: 20px; color: var(--ink-2); font-size: 13px; }
.day-read b { color: var(--ink); font-weight: 500; font-variant-numeric: tabular-nums; }
.day-read small { margin-left: auto; font-size: 12px; text-align: right; }
.day-plot { height: 70px; }
.day-plot svg { display: block; overflow: visible; }
.day-plot .area { fill: var(--c-pv); opacity: 0.24; }
.day-plot .line { fill: none; stroke: var(--c-pv); stroke-width: 1.5; stroke-linejoin: round; }
.day-plot .grid { stroke: var(--rule); stroke-width: 1; }
.day-plot .axis { stroke: color-mix(in srgb, var(--ink) 35%, transparent); stroke-width: 1; }
.day-plot .tick { fill: var(--ink-2); font-size: 11px; font-variant-numeric: tabular-nums; }
.day-plot .now { fill: var(--c-pv); }
.day-plot .cursor line { stroke: var(--ink); stroke-width: 1.5; }
.day-plot .cursor circle { fill: var(--surface); stroke: var(--ink); stroke-width: 2; }
.tile .u { font-size: inherit; }
@container (max-width: 46px) {
  .tile span, .tile b { font-size: 10px; }
}
@container (max-width: 30px) {
  .tile .u { display: none; }
}
@media (max-width: 520px) {
  .tile-grid { gap: 4px; }
  .tile-grid .tile { padding: 3px 4px; }
}
.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; margin: 6px 0 4px; }
.pick small { color: var(--ink-2); font-size: 13px; }
.chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.chip-head { margin: 0 2px 0 6px; color: var(--ink-2); font-size: 13px; }
.chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--rule); border-radius: 999px; background: transparent; cursor: pointer; font-size: 13px; font-variant-numeric: tabular-nums; }
.chip:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.chip[aria-pressed="true"] { border-color: var(--ink); }
.chip i { width: 10px; height: 10px; border-radius: 3px; background: color-mix(in srgb, var(--ink) 18%, transparent); }
.chips .plain { padding: 4px 10px; font-size: 13px; }
.cmp { max-width: 1040px; overflow-x: auto; }
.cmp table { min-width: 720px; }
.rank-head { margin: 16px 0 2px; color: var(--ink-2); font-size: 13px; }
.prank { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(var(--rows, 1), auto); grid-auto-flow: column; gap: 0 40px; max-width: 1040px; }
.prow { display: grid; grid-template-columns: 44px minmax(0, 1fr) 76px 50px; align-items: center; gap: 10px; padding: 6px 0; border-top: 1px solid var(--rule); }
.prow b { font-weight: 500; text-align: right; font-variant-numeric: tabular-nums; }
.prow small { color: var(--ink-2); text-align: right; font-variant-numeric: tabular-nums; }
.prow.weak small { color: var(--ink); }
@media (max-width: 900px) { .prank { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; grid-auto-flow: row; } }

/* ---- Logbuch und Regeln ---- */
.lower { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 4fr); gap: 48px; align-items: start; }
.day { margin: 22px 0 4px; color: var(--ink-2); font-size: 13px; }
.day:first-child { margin-top: 0; }
.entry { display: grid; grid-template-columns: 52px 18px minmax(0, 1fr); gap: 0 10px; padding: 12px 0; border-top: 1px solid var(--rule); }
.entry time { color: var(--ink-2); font-variant-numeric: tabular-nums; }
.entry svg { margin-top: 4px; fill: var(--ink); }
.entry.k-error svg { fill: var(--c-warn); }
.entry.k-alert svg { fill: var(--c-pv); }
.entry .what { font-weight: 500; }
.entry p { margin: 2px 0 0; max-width: 62ch; }
.entry .meta { color: var(--ink-2); font-size: 13px; margin-top: 4px; }
.more { margin-top: 14px; }
.rules p { margin: 0 0 12px; max-width: 44ch; }
.rules a { color: var(--ink); }
.rules .foot { color: var(--ink-2); font-size: 13px; margin-top: 20px; }

@media (max-width: 900px) {
  main { padding: 20px 16px 48px; }
  .lage, .lower { grid-template-columns: minmax(0, 1fr); gap: 28px; }
  .headline { font-size: 26px; }
  .row { grid-template-columns: minmax(0, 1fr); }
  .facts { gap: 14px 28px; }
  .facts dd { font-size: 21px; }
  .sheet { padding: 14px 12px 10px; }
}
@media (max-width: 520px) {
  .schema text { font-size: 17px; }
  .schema .cap { font-size: 16px; }
  .schema .val { font-size: 22px; }
}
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
    this.toggleAttribute("dark", Boolean(hass?.themes?.darkMode));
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
        if (this._tab === "pv") this._loadPv();
      }
      if (this._tab === "overview" && Date.now() - (this._analysisAt || 0) > 30 * 60000) this._loadAnalysis();
    }, 5 * 60000);
    if (this._hass) this._subscribe();
  }

  disconnectedCallback() {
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
          if (this._tab === "pv") this._loadPv();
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

    $.schema = this._buildSchema();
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

    $.exportBtn = h("button", { onclick: () => this._openExport() }, "Export");
    $.tabs = {};
    const order = [["overview", "Übersicht"], ["power", "Strom"], ["pv", "PV"], ["heat", "Wärme"]];
    for (const [key, label] of order) {
      $.tabs[key] = h("button", { role: "tab", "aria-selected": "false", onclick: () => this._showTab(key) }, label);
    }
    const tablist = h("nav", {
      class: "tabs", role: "tablist", "aria-label": "Bereiche",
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
      pv: this._buildPv(settingsHref, nav),
    };

    // Tagesleiste unten: welcher Tag gezeigt wird, Tag davor, Tag danach, zurück zu heute
    const chevron = (d) => s("svg", { viewBox: "0 0 24 24", width: 24, height: 24, "aria-hidden": "true" }, s("path", { d }));
    $.dayPrev = h("button", { class: "day-step", "aria-label": "Tag davor", title: "Tag davor", onclick: () => this._stepDay(-1) },
      chevron("M15.41 16.58 10.83 12l4.58-4.59L14 6l-6 6 6 6z"));
    $.dayNext = h("button", { class: "day-step", "aria-label": "Tag danach", title: "Tag danach", onclick: () => this._stepDay(1) },
      chevron("M8.59 16.58 13.17 12 8.59 7.41 10 6l6 6-6 6z"));
    $.dayLabel = h("b", {});
    $.dayRel = h("small", {});
    $.dayToday = h("button", { class: "plain", onclick: () => this._setDay(null) }, "Heute");
    $.dayBar = h("footer", { class: "daynav", role: "group", "aria-label": "Gezeigter Tag" },
      h("div", { class: "daynav-in" },
        h("div", { class: "daynav-mid" },
          $.dayPrev, h("div", { class: "daynav-day", "aria-live": "polite" }, $.dayLabel, $.dayRel), $.dayNext),
        h("div", { class: "daynav-end" }, $.dayToday)));

    root.append(
      h("style", {}, STYLE),
      h("header", { class: "bar" }, this._menu, h("h1", {}, "Energie"),
        $.exportBtn, h("a", { href: settingsHref, onclick: nav }, "Einstellungen"), tablist),
      $.panes.overview, $.panes.power, $.panes.pv,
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
          $.schema),
        h("section", {}, $.facts),
        h("section", { class: "sheet by-day" },
          h("div", { class: "sheet-head" }, h("h2", {}, "Verlauf"), $.ranges, $.tableBtn),
          $.plots, $.table),
        h("section", { class: "lower" },
          h("div", {}, h("h2", {}, "Logbuch"), $.log, $.more),
          h("div", {}, h("h2", {}, "So wird geregelt"), $.rules)))),
      $.dayBar
    );

    root.append(this._buildExportDialog(settingsHref, nav));

    this._resize = new ResizeObserver(() => this._drawPlots());
    this._resize.observe($.plots);
    this._resize2 = new ResizeObserver(() => {
      this._drawPower();
      this._drawHours();
    });
    this._resize2.observe($.pPlots);
    this._resize2.observe($.oHours);
    this._resize3 = new ResizeObserver(() => {
      this._drawPv();
      this._drawPvDay();
    });
    this._resize3.observe($.vPlots);
    this._resize3.observe($.vDay);
    let tab = "overview";
    try {
      tab = localStorage.getItem("energy-hub-tab") || tab;
    } catch (_err) {
      tab = "overview";
    }
    this._renderDay();
    this._showTab($.panes[tab] ? tab : "overview");
  }

  _buildSchema() {
    const $ = this.$;
    const t = (x, y, cls, anchor = "middle") => s("text", { x, y, class: cls, "text-anchor": anchor });
    $.sOutdoor = t(76, 88, "val");
    $.sCompressor = t(16, 258, "cap", "start");
    $.sStatus = t(16, 278, "cap", "start");
    $.sDhw = t(301, 112, "val");
    $.sDhwTarget = t(301, 134, "cap");
    $.sFlow = t(476, 138, "val");
    $.sReturn = t(476, 246, "val");
    $.sReturnTarget = t(476, 266, "cap");
    const flowPath = "M136 152 H236 M366 152 H416 V168 H536 V184 H416";
    const svg = s("svg", { class: "schema", viewBox: "0 0 560 300", role: "img", "aria-label": "Anlagenschema der Wärmepumpe mit aktuellen Temperaturen" },
      // Außengerät
      s("text", { x: 76, y: 64, class: "cap", "text-anchor": "middle" }, "Außen"),
      $.sOutdoor,
      s("rect", { x: 16, y: 104, width: 120, height: 130, rx: 8, class: "box" }),
      s("g", { class: "fan" },
        s("circle", { cx: 76, cy: 169, r: 38 }),
        s("path", { d: "M76 169 L76 135 M76 169 L105.4 186 M76 169 L46.6 186" }),
        s("circle", { cx: 76, cy: 169, r: 5 })),
      $.sCompressor, $.sStatus,
      // Inneneinheit mit Warmwasserspeicher
      s("rect", { x: 236, y: 36, width: 130, height: 228, rx: 8, class: "box" }),
      s("rect", { x: 250, y: 50, width: 102, height: 100, rx: 20, class: "tank" }),
      s("text", { x: 301, y: 88, class: "cap", "text-anchor": "middle" }, "Warmwasser"),
      $.sDhw, $.sDhwTarget,
      s("text", { x: 301, y: 250, class: "cap", "text-anchor": "middle" }, "Inneneinheit"),
      // Leitungen: Vorlauf oben, Rücklauf unten, Heizkreis rechts
      s("path", { d: flowPath, class: "pipe flow" }),
      s("path", { d: "M416 184 V200 H536 V216 H366 M236 192 H136", class: "pipe return" }),
      s("path", { d: flowPath, class: "pulse" }),
      s("text", { x: 476, y: 114, class: "cap", "text-anchor": "middle" }, "Vorlauf"),
      $.sFlow, $.sReturn, $.sReturnTarget,
      s("text", { x: 476, y: 292, class: "cap", "text-anchor": "middle" }, "Heizkreis")
    );
    // Zweite Reihe: Kamin lädt den Speicher, der Speicher versorgt den Heizkreis
    $.sFire = t(76, 372, "val");
    $.sFireState = t(76, 394, "cap");
    $.sFirePipe = s("path", { d: "M136 376 H250", class: "pipe aux" });
    $.gFire = s("g", { class: "hide" },
      s("text", { x: 76, y: 322, class: "cap", "text-anchor": "middle" }, "Kamin"),
      s("rect", { x: 16, y: 332, width: 120, height: 88, rx: 8, class: "box" }),
      $.sFire, $.sFireState, $.sFirePipe);
    $.sStore = t(301, 378, "val");
    $.sStoreState = t(301, 400, "cap");
    $.sStoreBox = s("rect", { x: 250, y: 320, width: 102, height: 108, rx: 20, class: "store" });
    $.sStorePipe = s("path", { d: "M352 376 H476 V304", class: "pipe aux" });
    $.sStorePulse = s("path", { d: "M352 376 H476 V304", class: "pulse aux-pulse" });
    $.gStore = s("g", { class: "hide" },
      $.sStoreBox,
      s("text", { x: 301, y: 352, class: "cap", "text-anchor": "middle" }, "Speicher"),
      $.sStore, $.sStoreState, $.sStorePipe, $.sStorePulse);
    svg.append($.gFire, $.gStore);
    return svg;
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
      $.reason.textContent = cfg.ent_pv_surplus && !st.override ? `Die Regelung stünde gerade auf ${MODE_NAME[st.mode]}. ${st.reason}` : "";
    }
    $.nohp.hidden = hasHp;
    if (!hasHp) {
      $.nohp.replaceChildren(
        "Für die Wärmepumpe sind noch keine Sensoren hinterlegt. ",
        cfg.ent_pv_surplus ? "Die Regelung läuft trotzdem mit und schreibt ins Logbuch, wann sie angehoben oder abgesenkt hätte. " : "",
        $.nohpLink);
    }
    $.silent.hidden = !hasHp || !this._heatPumpSilent();
    $.schema.toggleAttribute("hidden", !hasHp); // SVG kennt die Eigenschaft hidden nicht
    $.dry.hidden = !st.dry_run || !hasHp;
    $.nopv.hidden = Boolean(cfg.ent_pv_surplus);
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

    // Anlagenschema
    const comp = this._state("ent_compressor")?.state;
    const running = comp === "on";
    $.schema.classList.toggle("running", running);
    $.sOutdoor.textContent = cfg.ent_outdoor ? fmtC(this._value("ent_outdoor")) : "";
    $.sCompressor.textContent = !cfg.ent_compressor ? "" : running ? "Verdichter läuft" : comp === "off" ? "Verdichter steht" : "Verdichter: kein Wert";
    const status = this._state("ent_status")?.state;
    $.sStatus.textContent = status && !["unknown", "unavailable"].includes(status) ? status : "";
    $.sDhw.textContent = cfg.ent_dhw ? fmtC(this._value("ent_dhw")) : "";
    const dhwT = this._value("ent_dhw_target");
    $.sDhwTarget.textContent = isNum(dhwT) ? `Soll ${fmtC(dhwT)}` : "";
    $.sFlow.textContent = cfg.ent_flow ? fmtC(this._value("ent_flow")) : "";
    $.sReturn.textContent = cfg.ent_return ? fmtC(this._value("ent_return")) : "";
    const retT = this._value("ent_return_target");
    $.sReturnTarget.textContent = isNum(retT) ? `Rücklauf, Soll ${fmtC(retT)}` : "Rücklauf";

    // Kamin und Speicher
    const hasFire = Boolean(cfg.ent_fireplace);
    const hasStore = Boolean(cfg.ent_storage);
    $.schema.setAttribute("viewBox", hasFire || hasStore ? "0 0 560 440" : "0 0 560 300");
    $.gFire.classList.toggle("hide", !hasFire);
    $.gStore.classList.toggle("hide", !hasStore);
    const live = this._liveAux();
    if (hasFire) {
      $.sFire.textContent = fmtC(live.fireTemp);
      $.sFireState.textContent = live.fireStatus || (live.fireOn === null ? "" : live.fireOn ? "brennt" : "aus");
      $.sFirePipe.classList.toggle("hot", Boolean(live.fireOn) && hasStore);
      $.sFirePipe.classList.toggle("hide", !hasStore);
    }
    if (hasStore) {
      $.sStore.textContent = fmtC(live.storeTemp);
      $.sStoreState.textContent = live.drawing ? "liefert" : live.ready === null ? "" : live.ready ? "bereit" : "nicht bereit";
      $.sStoreBox.classList.toggle("ready", Boolean(live.ready));
      $.sStorePipe.classList.toggle("hot", Boolean(live.drawing));
      $.sStorePulse.classList.toggle("on", Boolean(live.drawing));
    }

    this._renderFacts();
    this._renderRules();
    this._renderLog(false);
    this._renderLive();
    this._renderDay();
    if (this._tab === "pv") this._renderPv();
  }

  /** Kamin und Speicher aus den aktuellen Zuständen: Temperaturen, brennt, bereit, liefert. */
  _liveAux() {
    const set = this._snap.settings;
    const storeTemp = this._value("ent_storage");
    const fireTemp = this._value("ent_fireplace");
    const lock = this._state("ent_lock")?.state;
    const status = this._state("ent_fireplace_status")?.state;
    // Bereit wie im Regler der Wärmepumpe: Rücklaufsoll plus Differenz, sonst die feste Ersatz-Schwelle
    const retTarget = this._value("ent_return_target");
    const readyAt = isNum(retTarget) ? retTarget + Number(set.storage_ready_delta_k) : Number(set.storage_ready_c);
    return {
      storeTemp,
      readyAt,
      relative: isNum(retTarget),
      ready: isNum(storeTemp) ? storeTemp >= readyAt : null,
      fireTemp,
      fireOn: isNum(fireTemp) ? fireTemp >= Number(set.fireplace_on_c) : null,
      fireStatus: status && !isGap(status) ? status : "",
      drawing: lock === undefined || isGap(lock) ? null : matcher(set.lock_regen_value)(lock),
    };
  }

  _renderFacts() {
    const { state: st, entities: cfg, settings: set } = this._snap;
    const items = [];
    if (cfg.ent_pv_surplus) {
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
        items.push(["Überschuss ohne Akku", fmtW(st.inputs.balance_w),
          belowHint || (raised ? `Anheben endet unter ${fmtW(set.boost_off_w)}` : "entscheidet, wann das Anheben endet")]);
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

  /** Tagesleiste und die Überschriften, die den gezeigten Tag nennen. */
  _renderDay() {
    const $ = this.$;
    if (!$?.dayBar) return;
    const now = Date.now();
    const key = `${this._day}|${midnightOf(now)}|${this._firstDay}`;
    if (key === this._dayKey) return;
    this._dayKey = key;
    const nav = dayNav(this._day, this._firstDay, now);
    $.dayLabel.textContent = nav.label;
    $.dayRel.textContent = nav.rel;
    $.dayPrev.disabled = !nav.prev;
    $.dayNext.disabled = !nav.next;
    $.dayToday.disabled = nav.today;
    const w = this._dayWord();
    $.oBalHead.textContent = `Strom ${w}: woher er kam, wohin er ging`;
    $.oHoursHead.textContent = `${cap(w)}, Stunde für Stunde`;
    $.pRankHead.textContent = `Verbraucher ${w}`;
    $.vRankHead.textContent = `Paneele ${w}`;
  }

  /** Zeigt einen anderen Tag, null ist heute. Live-Werte bleiben live; Tageswerte und Verläufe folgen dem Tag. */
  _setDay(day) {
    const next = day === null || day >= midnightOf(Date.now()) ? null : midnightOf(day);
    if (next === this._day) return;
    this._day = next;
    this._enWeek = null;
    this._pvWeek = null;
    this._pvScrubEnd();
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

  /** Lädt, was vom gezeigten Tag abhängt. PV nur im Bereich PV; sonst beim Öffnen des Bereichs. */
  _loadDay() {
    const jobs = [this._loadEnergy(), this._loadHistory(), this._loadDraws()];
    if (this._pRange === 168) jobs.push(this._loadEnergyWeek());
    if (this._tab === "pv") jobs.push(this._loadPv());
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
    $.exportBtn.hidden = name !== "heat" && name !== "pv";
    if (name === "heat") this._drawPlots();
    if (name === "power") this._drawPower();
    if (name === "pv") {
      this._renderPv();
      this._drawPv();
      this._drawPvDay();
      this._renderPvFindings();
      // neu laden, wenn ein anderer Tag gezeigt wird oder heute älter als fünf Minuten ist
      const set = this._pv48;
      const stale = !set || set.day !== this._day || (this._day === null && Date.now() - set.at > 5 * 60000);
      if (this._snap && stale) this._track(this._loadPv());
    }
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
    $.oBalHead = h("h2", {}, "Strom heute: woher er kam, wohin er ging");
    $.oHoursHead = h("h2", {}, "Heute, Stunde für Stunde");
    return h("main", { hidden: true },
      h("section", { class: "lage" },
        h("div", {}, $.oHeadline, $.oNow, $.oSub, $.oNote),
        ($.oBalWrap = h("div", { class: "by-day" }, $.oBalHead, $.oBalance))),
      ($.oFactsSec = h("section", { class: "by-day" }, $.oFacts)),
      ($.oHoursSec = h("section", { class: "sheet by-day" },
        h("div", { class: "sheet-head" }, $.oHoursHead), $.oHours)),
      h("section", {}, h("h2", {}, "Die letzten 7 Tage"), $.oFind));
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
      ($.pRankSec = h("section", { class: "by-day" }, $.pRankHead, $.pRank)));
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
      if (this._tab === "pv") this._renderPv();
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
      findings.push(...(Date.now() - (this._pvFindAt || 0) < 30 * 60000 && this._pvFind ? this._pvFind : await this._pvAnalysisLoad()));
      if (this._tab === "pv") this._renderPvFindings();
    } catch (_err) {
      // ohne Daten von Wechselrichter und Optimierern gibt es keine PV-Auswertung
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
    host.onpointermove = (ev) => {
      const px = ev.clientX - host.getBoundingClientRect().left;
      const i = Math.floor((px - M.l) / slot);
      const x = hours[i];
      if (!x || !x.known) { tip.style.display = "none"; return; }
      tip.replaceChildren(
        h("div", { class: "when" }, `${i} bis ${i + 1} Uhr`),
        ...[["Verbrauch", x.fromPv + x.fromBat + x.fromGrid], ["vom Dach", x.fromPv], ["aus der Batterie", x.fromBat],
          ["aus dem Netz", x.fromGrid], ["Erzeugung vom Dach", x.pv]]
          .map(([name, value]) => h("div", { class: "line" }, h("span", {}, name), h("b", {}, kwh(value)))));
      tip.style.display = "block";
      const cx = M.l + (i + 0.5) * slot;
      tip.style.left = `${cx + 14 + tip.offsetWidth > W ? Math.max(0, cx - 14 - tip.offsetWidth) : cx + 14}px`;
    };
    host.onpointerdown = host.onpointermove;
    host.onpointerleave = () => { tip.style.display = "none"; };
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
    const leave = () => { cross.style.display = "none"; tip.style.display = "none"; };
    const move = (ev) => {
      const px = ev.clientX - host.getBoundingClientRect().left;
      if (px < M.l || px > W - M.r) { leave(); return; }
      const i = Math.min(g.n - 1, Math.max(0, Math.floor(((px - M.l) / iw) * g.n)));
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
    host.onpointermove = move;
    host.onpointerdown = move;
    host.onpointerleave = leave;
  }

  /* ---------------------------------------------------------------- PV */

  _buildPv(settingsHref, nav) {
    const $ = this.$;
    this._pvRange = 24;
    this._pvView = "system";
    this._pvMetric = "power";
    this._pvSel = new Map(); // Label -> Farbplatz 1 bis PANEL_SLOTS; die Farbe bleibt beim Paneel
    this._pvGrid = {}; // gespeicherte Plätze im Raster {Label: [Zeile, Spalte]}; leer: nach String gruppiert
    this._pvArrange = false;
    $.vHeadline = h("p", { class: "headline", role: "status" }, "Die PV-Daten werden geladen.");
    $.vSub = h("p", { class: "reason" });
    $.vFault = h("p", { class: "note error", hidden: true });
    $.vNote = h("p", { class: "note", hidden: true },
      "Für den Bereich PV ist noch nichts hinterlegt. Gebraucht wird mindestens die Leistung der PV-Anlage, besser die Sensoren des Wechselrichters, dazu nach Wunsch die Integration tigo_rs485 für die Optimierer. ",
      h("a", { href: settingsHref, onclick: nav }, "Wechselrichter hinterlegen"));
    $.vTiles = h("div", { class: "tiles" });
    $.vArrangeBtn = h("button", { class: "plain", hidden: true, "aria-pressed": "false",
      onclick: () => this._pvSetArrange(!this._pvArrange) }, "Anordnen");
    $.vResetBtn = h("button", { class: "plain", hidden: true, onclick: () => this._pvResetGrid() }, "Zurücksetzen");
    $.vArrangeNote = h("p", { class: "arrange-note", hidden: true },
      "Ziehe jede Kachel an ihren Platz auf dem Dach. Auf einem belegten Feld tauschen zwei Kacheln. "
      + "Mit der Tastatur: Kachel wählen, dann Pfeiltasten. Gespeichert wird sofort.");
    // Zeitleiste unter den Kacheln: Wischen zeigt die Paneele zu jeder Uhrzeit, Loslassen wieder jetzt
    this._pvScrubAt = null; // Beginn des gezeigten 5-Minuten-Rasters, null: jetzt
    $.vTilesHead = h("h2", {}, "Paneele jetzt");
    $.vDayWhen = h("span", {});
    $.vDayValue = h("b", {});
    $.vDayHint = h("small", {}, "darüberfahren zeigt frühere Werte");
    $.vDayPlot = h("div", { class: "day-plot" });
    $.vDay = h("div", {
      class: "daybar by-day", role: "slider", tabindex: "0", hidden: true, "aria-label": "Leistung der Anlage über den Tag",
      onpointerdown: (e) => this._pvDayPointer(e), onpointermove: (e) => this._pvDayPointer(e),
      onpointerup: (e) => this._pvDayRelease(e), onpointercancel: (e) => this._pvDayRelease(e),
      onpointerleave: (e) => this._pvDayRelease(e), onkeydown: (e) => this._pvDayKey(e),
      onblur: () => this._pvScrubEnd(),
    }, h("div", { class: "day-read" }, $.vDayWhen, $.vDayValue, $.vDayHint), $.vDayPlot);
    $.vFacts = h("dl", { class: "facts" });
    $.vViews = segmented("Ansicht", [["system", "Anlage"], ["panels", "Paneele"]], this._pvView, (view) => {
      this._pvView = view;
      this._pvShowPick();
      this._pvLoadMetric().then(() => this._drawPv());
    });
    $.vRanges = segmented("Zeitraum", [[24, "24 Stunden"], [48, "48 Stunden"], [168, "7 Tage"]], this._pvRange, (hours) => {
      this._pvRange = hours;
      if (hours === 168 && !this._pvWeek) this._pvLoadWeek();
      else this._pvLoadMetric().then(() => this._drawPv());
    });
    $.vMetrics = segmented("Messgröße", PV_METRICS.map((m) => [m.key, m.label]), this._pvMetric, (metric) => {
      this._pvMetric = metric;
      this._pvLoadMetric().then(() => this._drawPv());
    });
    $.vChips = h("div", { class: "chips", role: "group", "aria-label": "Paneele im Verlauf" });
    $.vPickNote = h("small", {});
    $.vPick = h("div", { class: "pick", hidden: true }, $.vMetrics, $.vChips, $.vPickNote);
    $.vPlots = h("div", { class: "plots" });
    $.vCompare = h("div", { class: "cmp" });
    $.vCmpNote = h("p", { class: "foot info-text", id: "pv-cmp-info", hidden: true },
      "Die Optimierer messen die Leistung am Modul, der Wechselrichter am Eingang des MPPT. Ein paar Prozent Unterschied sind Verluste in Optimierern und Kabeln und die Messgenauigkeit. Die Spannung der Optimierer ist die Summe ihrer Ausgangsspannungen und sollte nahe an der des MPPT liegen. Die Tageswerte sind aus der Leistung aufsummiert.");
    $.vCmpInfo = h("button", {
      class: "info", "aria-label": "Erklärung zu Wechselrichter und Optimierern", title: "Erklärung",
      "aria-expanded": "false", "aria-controls": "pv-cmp-info",
      onclick: () => {
        const open = $.vCmpNote.hidden;
        $.vCmpNote.hidden = !open;
        $.vCmpInfo.setAttribute("aria-expanded", String(open));
      },
    }, "i");
    $.vRank = h("div", { class: "rank" });
    $.vFind = h("div", {});
    $.vRankHead = h("h2", {}, "Paneele heute");
    return h("main", { hidden: true },
      h("section", { class: "lage" },
        h("div", {}, $.vHeadline, $.vSub, $.vFault, $.vNote),
        ($.vTilesWrap = h("div", { hidden: true },
          h("div", { class: "sheet-head" }, $.vTilesHead, $.vResetBtn, $.vArrangeBtn),
          $.vArrangeNote, $.vTiles, $.vDay))),
      ($.vFactsSec = h("section", { class: "by-day" }, $.vFacts)),
      ($.vSheet = h("section", { class: "sheet by-day" },
        h("div", { class: "sheet-head" }, h("h2", {}, "Verlauf"), $.vViews, $.vRanges), $.vPick, $.vPlots)),
      ($.vCmpSec = h("section", { class: "by-day", hidden: true },
        h("div", { class: "head-info" }, h("h2", {}, "Wechselrichter und Optimierer"), $.vCmpInfo),
        $.vCmpNote, $.vCompare)),
      ($.vRankSec = h("section", { class: "by-day", hidden: true }, $.vRankHead, $.vRank)),
      ($.vFindSec = h("section", {}, h("h2", {}, "Die letzten 7 Tage"), $.vFind)));
  }

  _num(id, kind) {
    if (!id) return null;
    const st = this._hass?.states?.[id];
    if (!st || isGap(st.state)) return null;
    let value = Number(st.state);
    if (!Number.isFinite(value)) return null;
    const unit = String(st.attributes?.unit_of_measurement || "").toLowerCase();
    if (kind === "power") value *= { kw: 1000, mw: 1e6 }[unit] || 1;
    if (kind === "energy") value *= { wh: 0.001, mwh: 1000 }[unit] || 1;
    return value;
  }

  _pvHasInverter() {
    const cfg = this._snap?.entities || {};
    return PV_INVERTER_KEYS.some((key) => cfg[key]);
  }

  _pvConfigured() {
    return this._pvHasInverter() || Boolean(this._snap?.entities?.ent_pv_power) || Boolean(this._pvLayout?.panels?.length);
  }

  _pvStrings() {
    return pvStrings(this._pvLayout, this._snap?.settings, this._snap?.entities);
  }

  async _pvEnsureLayout(force = false) {
    if (this._pvLayout && !force) return this._pvLayout;
    try {
      this._pvLayout = await this._hass.callWS({ type: `${DOMAIN}/pv_layout` });
    } catch (_err) {
      this._pvLayout = { found: false, panels: [], strings: [], installation: {} };
    }
    this._pvGrid = this._pvLayout.grid || {};
    const known = new Set(this._pvLayout.panels.map((p) => p.label));
    for (const label of [...this._pvSel.keys()]) if (!known.has(label)) this._pvSel.delete(label);
    this._buildTiles();
    this._buildChips();
    return this._pvLayout;
  }

  /** Aktuelle Werte von Wechselrichter und Optimierern. */
  _pvLive() {
    const cfg = this._snap.entities;
    const mppt = [1, 2].map((k) => {
      const v = this._num(cfg[`ent_mppt${k}_voltage`]);
      const i = this._num(cfg[`ent_mppt${k}_current`]);
      let p = this._num(cfg[`ent_mppt${k}_power`], "power");
      if (p === null && isNum(v) && isNum(i)) p = v * i;
      const configured = Boolean(cfg[`ent_mppt${k}_power`] || cfg[`ent_mppt${k}_voltage`] || cfg[`ent_mppt${k}_current`]);
      return { k, configured, p, v, i };
    });
    const panels = (this._pvLayout?.panels || []).map((p) => ({
      label: p.label, string: p.string,
      power: this._num(p.entities.power, "power"),
      vin: this._num(p.entities.voltage_in),
      vout: this._num(p.entities.voltage_out),
      current: this._num(p.entities.current),
      temp: this._num(p.entities.temperature),
      today: this._num(p.entities.energy_today, "energy"),
    }));
    const sum = (list) => (list.some(isNum) ? list.reduce((a, b) => a + (isNum(b) ? b : 0), 0) : null);
    let total = this._num(cfg.ent_pv_power, "power");
    if (total === null) total = sum(mppt.filter((m) => m.configured).map((m) => m.p));
    const tigo = sum(panels.map((p) => p.power));
    if (total === null) total = tigo;
    const strings = this._pvStrings().map((s) => {
      const members = panels.filter((p) => s.panels.includes(p.label));
      return {
        ...s, members,
        median: median(members.map((p) => p.power)),
        power: sum(members.map((p) => p.power)),
        vout: sum(members.map((p) => p.vout)),
        today: sum(members.map((p) => p.today)),
      };
    });
    const instToday = this._num(this._pvLayout?.installation?.energy_today, "energy");
    return {
      total, tigo, mppt, panels, strings,
      tigoToday: instToday ?? sum(panels.map((p) => p.today)),
      status: inverterStatus(this._state("ent_inv_status")?.state),
      freq: this._num(cfg.ent_grid_frequency),
      pvToday: this._num(cfg.ent_pv_energy_today, "energy"),
      loadToday: this._num(cfg.ent_load_energy_today, "energy"),
      impToday: this._num(cfg.ent_import_energy_today, "energy"),
      expToday: this._num(cfg.ent_export_energy_today, "energy"),
    };
  }

  /** Kacheln „Paneele jetzt“, einmal je Layout gebaut und danach nur aktualisiert. */
  _buildTiles() {
    this._tiles = new Map();
    for (const s of this._pvStrings()) {
      for (const label of s.panels) {
        const fill = h("i", { class: "fill" });
        const value = h("b", {}, "–");
        const btn = h("button", {
          class: "tile", "aria-pressed": "false",
          onclick: () => { if (!this._pvArrange) this._togglePanel(label, true); },
          onpointerdown: (e) => this._pvDragStart(e, label),
          onkeydown: (e) => this._pvKey(e, label),
        }, fill, h("span", {}, label), value);
        this._tiles.set(label, { btn, fill, value });
      }
    }
    this._layoutTiles();
  }

  /** Ohne Anordnung nach String gruppiert, sonst im Raster wie auf dem Dach. Beim Anordnen mit freiem Rand. */
  _layoutTiles() {
    const $ = this.$;
    if (!this._tiles) return;
    const groups = this._pvStrings();
    const arrange = this._pvArrange;
    const saved = Object.keys(this._pvGrid).length > 0;
    $.vArrangeBtn.hidden = !this._hass?.user?.is_admin;
    $.vArrangeBtn.textContent = arrange ? "Fertig" : "Anordnen";
    $.vArrangeBtn.setAttribute("aria-pressed", String(arrange));
    $.vResetBtn.hidden = !(arrange && saved);
    $.vArrangeNote.hidden = !arrange;
    if (arrange) this._pvScrubEnd();
    $.vDay.hidden = arrange || !this._pvDay;
    $.vDay.style.maxWidth = "";
    const focused = this.shadowRoot.activeElement;
    const name = (s) => (s.name ? `String ${s.name}` : "Ohne String");
    for (const { btn } of this._tiles.values()) {
      btn.style.gridArea = "";
      btn.classList.toggle("striped", (arrange || saved) && groups.length > 1);
    }
    if (!arrange && !saved) {
      $.vTiles.replaceChildren(...groups.map((s) => h("div", { class: "tile-group" },
        groups.length > 1 || s.name ? h("h3", {}, name(s)) : null,
        h("div", { class: "tile-row" }, s.panels.map((label) => this._tiles.get(label).btn)))));
    } else {
      const pos = (this._pvPos = pvGridPlace(groups.map((s) => s.panels), this._pvGrid));
      const m = arrange ? 1 : 0;
      const cells = Object.values(pos);
      const rows = Math.max(0, ...cells.map((p) => p[0] + 1)) + 2 * m;
      const cols = Math.max(0, ...cells.map((p) => p[1] + 1)) + 2 * m;
      const used = new Set(cells.map((p) => `${p[0] + m},${p[1] + m}`));
      const grid = h("div", { class: arrange ? "tile-grid arranging" : "tile-grid", style: `--rows: ${rows}; --cols: ${cols}` });
      // leere Zellen halten Lücken auf dem Dach offen und zeigen beim Anordnen, wohin eine Kachel kann
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!used.has(`${r},${c}`)) grid.append(h("i", { class: "cell", style: `grid-area: ${r + 1} / ${c + 1}` }));
        }
      }
      groups.forEach((s, i) => {
        for (const label of s.panels) {
          const { btn } = this._tiles.get(label);
          btn.style.gridArea = `${pos[label][0] + m + 1} / ${pos[label][1] + m + 1}`;
          btn.style.setProperty("--si", i);
          grid.append(btn);
        }
      });
      const key = groups.length > 1
        ? h("p", { class: "tile-key" }, groups.map((s, i) => h("span", {}, h("i", { style: `--si: ${i}` }), name(s))))
        : null;
      $.vTiles.replaceChildren(...[grid, key].filter(Boolean));
      // die Zeitleiste so breit wie das Raster (Spalten höchstens 76 px, Abstand 6 px)
      if (!arrange) $.vDay.style.maxWidth = `${cols * 76 + (cols - 1) * 6}px`;
    }
    if (focused && this.shadowRoot.activeElement !== focused && $.vTiles.contains(focused)) focused.focus();
  }

  _pvSetArrange(on) {
    this._pvArrange = on;
    this._layoutTiles();
  }

  _pvResetGrid() {
    this._pvGrid = {};
    this._call("set_pv_grid", { grid: {} });
    this._pvSetArrange(false);
  }

  /** Setzt ein Paneel auf eine Zelle (ab 0, -1 ist der freie Rand) und speichert die Anordnung. */
  _pvMoveTo(label, row, col) {
    const [r, c] = this._pvPos[label];
    if ((r === row && c === col) || row > 99 || col > 99) return;
    this._pvGrid = pvGridMove(this._pvPos, label, row, col);
    this._layoutTiles();
    this._call("set_pv_grid", { grid: this._pvGrid });
  }

  _pvKey(e, label) {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (!this._pvArrange || !step) return;
    e.preventDefault();
    const [r, c] = this._pvPos[label];
    this._pvMoveTo(label, r + step[0], c + step[1]);
  }

  /** Ziehen mit Maus, Finger oder Stift; die Kachel rastet beim Loslassen in der Zelle unter dem Zeiger ein. */
  _pvDragStart(e, label) {
    if (!this._pvArrange || e.button > 0) return;
    const { btn } = this._tiles.get(label);
    const grid = btn.parentElement;
    const css = getComputedStyle(grid);
    const rows = css.gridTemplateRows.split(" ").map(parseFloat);
    const cols = css.gridTemplateColumns.split(" ").map(parseFloat);
    const gapY = parseFloat(css.rowGap) || 0;
    const gapX = parseFloat(css.columnGap) || 0;
    const box = grid.getBoundingClientRect();
    const x0 = e.clientX;
    const y0 = e.clientY;
    let cell = this._pvPos[label];
    const drop = h("i", { class: "drop" });
    const show = () => { drop.style.gridArea = `${cell[0] + 2} / ${cell[1] + 2}`; };
    show();
    grid.append(drop);
    btn.classList.add("dragging");
    btn.setPointerCapture?.(e.pointerId);
    const move = (ev) => {
      btn.style.transform = `translate(${ev.clientX - x0}px, ${ev.clientY - y0}px)`;
      cell = [gridTrackAt(rows, gapY, ev.clientY - box.top) - 1, gridTrackAt(cols, gapX, ev.clientX - box.left) - 1];
      show();
    };
    const end = (ev) => {
      for (const [type, fn] of listeners) btn.removeEventListener(type, fn);
      btn.classList.remove("dragging");
      btn.style.transform = "";
      drop.remove();
      if (ev.type === "pointerup") this._pvMoveTo(label, cell[0], cell[1]);
    };
    const listeners = [["pointermove", move], ["pointerup", end], ["pointercancel", end]];
    for (const [type, fn] of listeners) btn.addEventListener(type, fn);
  }

  _buildChips() {
    const $ = this.$;
    this._chips = new Map();
    const groups = this._pvStrings();
    const nodes = [];
    for (const s of groups) {
      if (groups.length > 1) nodes.push(h("span", { class: "chip-head" }, s.name ? `String ${s.name}` : "Ohne String"));
      for (const label of s.panels) {
        const sw = h("i", {});
        const btn = h("button", { class: "chip", "aria-pressed": "false", onclick: () => this._togglePanel(label) }, sw, label);
        this._chips.set(label, { btn, sw });
        nodes.push(btn);
      }
    }
    nodes.push(h("button", { class: "plain", onclick: () => { this._pvSel.clear(); this._pvSelChanged(); } }, "Keins hervorheben"));
    $.vChips.replaceChildren(...nodes);
    this._pvSelChanged(false);
  }

  _togglePanel(label, fromTile = false) {
    if (this._pvSel.has(label)) {
      this._pvSel.delete(label);
    } else {
      const used = new Set(this._pvSel.values());
      const slot = Array.from({ length: PANEL_SLOTS }, (_x, i) => i + 1).find((i) => !used.has(i));
      if (!slot) {
        this.$.vPickNote.textContent = `Höchstens ${PANEL_SLOTS} Paneele gleichzeitig. Wähle zuerst eines ab.`;
        return;
      }
      this._pvSel.set(label, slot);
    }
    if (fromTile && this._pvView !== "panels") {
      this._pvView = "panels";
      for (const b of this.$.vViews.children) b.setAttribute("aria-pressed", String(b.textContent === "Paneele"));
      this._pvShowPick();
    }
    this._pvSelChanged();
  }

  _pvSelChanged(draw = true) {
    for (const [label, ref] of this._chips || []) {
      const slot = this._pvSel.get(label);
      ref.btn.setAttribute("aria-pressed", String(Boolean(slot)));
      ref.sw.style.background = slot ? `var(--p${slot})` : "";
    }
    for (const [label, ref] of this._tiles || []) {
      const slot = this._pvSel.get(label);
      ref.btn.setAttribute("aria-pressed", String(Boolean(slot)));
      ref.btn.style.setProperty("--sel", slot ? `var(--p${slot})` : "transparent");
    }
    this.$.vPickNote.textContent = this._pvSel.size ? "" : "Wähle Paneele, um sie hervorzuheben. Grau: alle übrigen.";
    if (draw) this._pvLoadMetric().then(() => this._drawPv());
  }

  _pvShowPick() {
    this.$.vPick.hidden = this._pvView !== "panels" || !this._pvLayout?.panels?.length;
  }

  _renderPv() {
    const $ = this.$;
    if (!this._snap || !$.vHeadline) return;
    const configured = this._pvConfigured();
    const hasTigo = Boolean(this._pvLayout?.panels?.length);
    $.vNote.hidden = configured || !this._pvLayout;
    for (const el of [$.vFactsSec, $.vSheet, $.vFindSec]) el.hidden = !configured;
    $.vTilesWrap.hidden = !hasTigo;
    $.vRankSec.hidden = !hasTigo;
    $.vCmpSec.hidden = !(hasTigo && this._pvHasInverter());
    $.vViews.hidden = !hasTigo;
    this._pvShowPick();
    if (!configured) {
      $.vHeadline.textContent = this._pvLayout ? "Noch keine PV-Daten." : "Die PV-Daten werden geladen.";
      $.vSub.textContent = "";
      $.vFault.hidden = true;
      return;
    }
    const v = this._pvLive();
    $.vHeadline.textContent = isNum(v.total) && v.total > 30 ? `Das Dach liefert gerade ${fmtKw(v.total)}.` : "Das Dach liefert gerade nichts.";
    const bits = [];
    // Kopf: jetzt und heute. this._pvToday gehört zum gezeigten Tag, für heute taugt er nur, solange der heute ist.
    const pvDay = this._pvToday;
    const past = Boolean(this._pv48) && this._pv48.day !== null;
    const today = v.pvToday ?? (past ? null : pvDay?.inv) ?? v.tigoToday;
    if (isNum(today)) bits.push(`Heute ${fmtKwh(today)} erzeugt.`);
    if (hasTigo) {
      const awake = v.panels.filter((p) => p.power > 0).length;
      const anyLight = v.strings.some((s) => s.median >= PV_LIMITS.dropoutOthersW);
      if (!awake) bits.push("Die Optimierer melden sich, sobald wieder Licht auf die Module fällt.");
      else if (awake === v.panels.length) bits.push(`Alle ${v.panels.length} Optimierer melden sich.`);
      else if (anyLight) bits.push(`${awake} von ${v.panels.length} Optimierern melden sich.`);
      const notes = [];
      for (const s of v.strings) {
        if (!(s.median >= 50)) continue;
        for (const p of s.members) {
          if (!isNum(p.power) || p.power <= PV_LIMITS.dropoutW) notes.push([0, `${p.label} liefert gerade nichts.`]);
          else if (p.power < 0.8 * s.median) notes.push([p.power / s.median, `${p.label} liefert gerade ${fmtPct(1 - p.power / s.median)} weniger als der Median im String.`]);
        }
      }
      notes.sort((a, b) => a[0] - b[0]);
      bits.push(...notes.slice(0, 2).map((n) => n[1]));
    }
    // „Wartet“ ist nachts normal; erwähnt wird ein anderer Zustand nur, solange Licht da ist
    if (v.status && !v.status.ok && !v.status.fault && (v.total > 30 || ![0, 1].includes(v.status.code))) {
      bits.push(`Wechselrichter: ${v.status.text}.`);
    }
    $.vSub.textContent = bits.join(" ");
    $.vFault.hidden = !v.status?.fault;
    if (v.status?.fault) {
      $.vFault.textContent = `Der Wechselrichter meldet einen Fehler: ${v.status.text}${v.status.code !== null ? ` (Code ${v.status.code})` : ""}.`;
    }

    // Kacheln; solange auf der Zeitleiste eine Uhrzeit gewählt ist, bleiben sie bei deren Werten
    this._pvTodayKwh = today;
    if (this._pvScrubAt === null) {
      this._pvPaintTiles(v.strings);
      this._pvDayIdle();
    }

    // Kennwerte: Erzeugung bis Hausverbrauch für den gezeigten Tag, MPPT, Wechselrichter und Optimierer jetzt
    const w = dayWord(this._pv48?.day ?? Date.now(), Date.now());
    const items = [];
    const made = past ? pvDay?.inv ?? pvDay?.tigo : today;
    const madeTigo = past ? pvDay?.tigo : v.tigoToday;
    if (isNum(made)) {
      const hint = this._pvHasInverter() && hasTigo && isNum(madeTigo) ? `Optimierer: ${fmtKwh(madeTigo)}` : "";
      items.push([`Erzeugung ${w}`, fmtKwh(made), hint]);
    }
    const peak = pvDay?.peak;
    if (peak) items.push([`Spitze ${w}`, fmtKw(peak.w), `um ${tfTime.format(new Date(peak.t))} Uhr`]);
    if (past) {
      // die Tageszähler des Wechselrichters zeigen nur heute; für frühere Tage gilt die Strombilanz desselben Tages
      const t = this._en?.day === this._pv48.day ? this._today : null;
      if (t && t.selfUse !== null) items.push(["Eigenverbrauch", fmtPct(t.selfUse), `${fmtKwh(t.exp)} eingespeist`]);
      if (isNum(t?.cons)) items.push([`Hausverbrauch ${w}`, fmtKwh(t.cons), isNum(t.imp) ? `${fmtKwh(t.imp)} aus dem Netz` : ""]);
    } else {
      if (isNum(v.pvToday) && isNum(v.expToday) && v.pvToday > 0) {
        items.push(["Eigenverbrauch", fmtPct(clamp01((v.pvToday - v.expToday) / v.pvToday)), `${fmtKwh(v.expToday)} eingespeist`]);
      }
      if (isNum(v.loadToday)) items.push(["Hausverbrauch heute", fmtKwh(v.loadToday), isNum(v.impToday) ? `${fmtKwh(v.impToday)} aus dem Netz` : ""]);
    }
    for (const m of v.mppt.filter((x) => x.configured)) {
      const value = [isNum(m.v) && `${nf0.format(m.v)} V`, isNum(m.i) && `${nf1.format(m.i)} A`].filter(Boolean).join(" · ") || fmtW(m.p);
      items.push([`MPPT ${m.k}`, value, isNum(m.p) && value !== fmtW(m.p) ? fmtW(m.p) : ""]);
    }
    if (v.status) items.push(["Wechselrichter", v.status.text, isNum(v.freq) ? `Netz ${nf1.format(v.freq)} Hz` : ""]);
    else if (isNum(v.freq)) items.push(["Netzfrequenz", `${nf1.format(v.freq)} Hz`]);
    if (hasTigo) {
      const temps = v.panels.map((p) => p.temp).filter(isNum);
      items.push(["Optimierer", `${v.panels.filter((p) => p.power > 0).length} von ${v.panels.length}`,
        temps.length ? `melden sich, bis ${fmtC(Math.max(...temps))}` : "melden sich"]);
    }
    $.vFacts.replaceChildren(...items.map(([label, value, hint]) =>
      h("div", {}, h("dt", {}, label), h("dd", {}, value, hint ? h("small", {}, hint) : null))));

    if (hasTigo && this._pvHasInverter()) this._renderPvCompare(v);
    if (hasTigo) this._renderPvRank(v);
  }

  /**
   * Kacheln aus Werten je String: [{ members: [{ label, power, vin?, current?, temp?, today? }], median }].
   * at: Uhrzeit als Text, wenn die Werte von der Zeitleiste stammen; null für jetzt.
   */
  _pvPaintTiles(strings, at = null) {
    const max = Math.max(1, ...strings.flatMap((s) => s.members.map((p) => (isNum(p.power) ? p.power : 0))));
    for (const s of strings) {
      for (const p of s.members) {
        const ref = this._tiles?.get(p.label);
        if (!ref) continue;
        // Einheit extra, damit sie auf sehr schmalen Kacheln wegfallen kann
        ref.value.replaceChildren(...(isNum(p.power) ? [nf0.format(p.power), h("small", { class: "u" }, " W")] : ["–"]));
        ref.fill.style.height = `${((isNum(p.power) ? p.power : 0) / max) * 100}%`;
        const lit = s.median >= 50;
        ref.btn.classList.toggle("off", lit && !(p.power > PV_LIMITS.dropoutW));
        ref.btn.classList.toggle("low", lit && p.power > PV_LIMITS.dropoutW && p.power < 0.8 * s.median);
        const details = at ? `um ${at}` : [isNum(p.vin) && `${nf1.format(p.vin)} V`, isNum(p.current) && `${nf1.format(p.current)} A`,
          isNum(p.temp) && fmtC(p.temp), isNum(p.today) && `heute ${fmtKwh(p.today)}`].filter(Boolean).join(", ");
        ref.btn.title = at ? `${p.label} ${details}: ${fmtW(p.power)}` : `${p.label}${details ? `: ${details}` : ""}`;
        ref.btn.setAttribute("aria-label", `Paneel ${p.label}, ${fmtW(p.power)}${details ? `, ${details}` : ""}`);
      }
    }
  }

  /** Zeitleiste unter den Kacheln: Leistung der Anlage über den hellen Teil des Tages. */
  _drawPvDay() {
    const $ = this.$;
    if (!$?.vDay || this._tab !== "pv") return;
    const set = this._pv48;
    const total = set ? set.inv.total || this._pvTigoSum(set, null) : null;
    // ein früherer Tag zeigt nur sich selbst; das Ausweichen auf den Tag davor gilt nur heute vor dem ersten Licht
    const past = Boolean(set) && set.day !== null;
    let win = total ? pvDayWindow(total, set.t0, set.step, past ? set.t1 - 1 : Date.now()) : null;
    if (win && past && win.day !== "today") win = null;
    this._pvDay = win ? { ...win, set, total } : null;
    $.vDay.hidden = !win || this._pvArrange;
    if (!win) {
      this._pvScrubEnd();
      return;
    }
    const W = Math.floor($.vDayPlot.clientWidth);
    if (W < 120) return;
    const H = 52; // Unterkante der Fläche
    const top = 6;
    const height = H + 18;
    const span = win.to - win.from;
    const xt = (t) => ((t - win.from) / span) * W;
    const x = (i) => xt(set.t0 + (i + 0.5) * set.step);
    const hi = Math.max(1, ...total.slice(win.i0, win.last + 1).filter(isNum)) * 1.06;
    const y = (v) => top + (H - top) * (1 - Math.max(0, v) / hi);
    const svg = s("svg", { width: W, height, viewBox: `0 0 ${W} ${height}`, "aria-hidden": "true" });
    // volle Stunden, beschriftet so dicht, wie die Breite erlaubt
    const every = [1, 2, 3, 4, 6].find((k) => (W / (span / 3600e3)) * k >= 44) ?? 6;
    for (let t = win.from; t <= win.to; t += 3600e3) {
      const d = new Date(t);
      if (d.getHours() % every) continue;
      svg.append(s("line", { x1: xt(t), x2: xt(t), y1: top, y2: H, class: "grid" }),
        s("text", { x: Math.min(W - 15, Math.max(15, xt(t))), y: height - 4, class: "tick", "text-anchor": "middle" }, tfTime.format(d)));
    }
    let line = "";
    let area = "";
    let run = null; // erstes Raster des laufenden Stücks; Lücken trennen die Fläche
    const close = (i) => { area += `L${x(i).toFixed(1)} ${H}L${x(run).toFixed(1)} ${H}Z`; };
    for (let i = win.i0; i <= win.last; i++) {
      if (!isNum(total[i])) {
        if (run !== null) close(i - 1);
        run = null;
        continue;
      }
      const p = `${run === null ? "M" : "L"}${x(i).toFixed(1)} ${y(total[i]).toFixed(1)}`;
      line += p;
      area += p;
      if (run === null) run = i;
    }
    if (run !== null) close(win.last);
    const dot = s("circle", { r: 4 });
    const cursor = s("g", { class: "cursor", visibility: "hidden" }, s("line", { x1: 0, x2: 0, y1: 0, y2: H }), dot);
    svg.append(s("path", { d: area, class: "area" }), s("path", { d: line, class: "line" }),
      s("line", { x1: 0, x2: W, y1: H, y2: H, class: "axis" }));
    // heute, solange der Tag läuft: Punkt am letzten Wert
    if (!past && win.day === "today" && Date.now() < win.to) {
      svg.append(s("circle", { cx: x(win.last).toFixed(1), cy: y(total[win.last]).toFixed(1), r: 3, class: "now" }));
    }
    svg.append(cursor);
    $.vDayPlot.replaceChildren(svg);
    this._pvDayDraw = { x, y, cursor, dot };
    $.vDay.setAttribute("aria-valuemin", "0");
    $.vDay.setAttribute("aria-valuemax", String(win.last - win.i0));
    if (this._pvScrubAt !== null) this._pvScrubTo(Math.round((this._pvScrubAt - set.t0) / set.step));
    else this._pvDayIdle();
  }

  /** Beschriftung der Zeitleiste, solange die Kacheln jetzt zeigen. */
  _pvDayIdle() {
    const $ = this.$;
    const day = this._pvDay;
    if (!day || this._pvScrubAt !== null) return;
    const w = this._pvDayWord(day);
    const kwh = w === "heute" && isNum(this._pvTodayKwh) ? this._pvTodayKwh : pvEnergy(day.total, day.i0, day.last, day.set.step);
    $.vDayWhen.textContent = nameOf(w);
    $.vDayValue.textContent = fmtKwh(kwh);
    $.vDayHint.hidden = false;
    this._pvDayDraw?.cursor.setAttribute("visibility", "hidden");
    $.vDay.setAttribute("aria-valuenow", String(day.last - day.i0));
    $.vDay.setAttribute("aria-valuetext", `Paneele jetzt; ${w} ${fmtKwh(kwh)}`);
  }

  /** „heute“, „gestern“ oder „am 17. November“ für den Tag auf der Zeitleiste. */
  _pvDayWord(day) {
    const now = Date.now();
    return day.set.day !== null ? dayWord(day.set.day, now) : day.day === "today" ? "heute" : "gestern";
  }

  /** Zeigt auf den Kacheln die Werte zum Raster i der Zeitleiste. */
  _pvScrubTo(i) {
    const $ = this.$;
    const day = this._pvDay;
    if (!day) return;
    const { set, total } = day;
    const b = Math.min(day.last, Math.max(day.i0, i));
    this._pvScrubAt = set.t0 + b * set.step;
    const clock = `${tfTime.format(new Date(this._pvScrubAt))} Uhr`;
    const w = this._pvDayWord(day);
    const at = w === "heute" ? "" : `${w} `;
    const powers = set.panels.power;
    this._pvPaintTiles(this._pvStrings().map((s) => {
      const members = s.panels.map((label) => ({ label, power: powers?.get(label)?.[b] ?? null }));
      return { members, median: median(members.map((p) => p.power)) };
    }), clock);
    $.vTiles.classList.add("past");
    $.vTilesHead.textContent = `Paneele ${at}um ${clock}`;
    $.vDayWhen.textContent = `${nameOf(w)}, ${clock}`;
    $.vDayValue.textContent = fmtKw(total[b]);
    $.vDayHint.hidden = true;
    const draw = this._pvDayDraw;
    if (draw) {
      draw.cursor.setAttribute("visibility", "visible");
      draw.cursor.setAttribute("transform", `translate(${draw.x(b).toFixed(1)} 0)`);
      draw.dot.setAttribute("cy", draw.y(isNum(total[b]) ? total[b] : 0).toFixed(1));
    }
    $.vDay.setAttribute("aria-valuenow", String(b - day.i0));
    $.vDay.setAttribute("aria-valuetext", `${at}${clock}, Anlage ${fmtKw(total[b])}`);
  }

  /** Zurück auf jetzt. */
  _pvScrubEnd() {
    const $ = this.$;
    if (this._pvScrubAt === null || !$) return;
    this._pvScrubAt = null;
    $.vTiles.classList.remove("past");
    $.vTilesHead.textContent = "Paneele jetzt";
    this._renderPv();
    this._pvDayIdle();
  }

  /** Maus: Darüberfahren zeigt frühere Werte. Finger und Stift: nach dem Aufsetzen, bis zum Loslassen. */
  _pvDayPointer(e) {
    const day = this._pvDay;
    if (!day) return;
    if (e.type === "pointerdown") {
      if (e.button > 0) return;
      this._pvDayDrag = e.pointerId;
      this.$.vDay.setPointerCapture?.(e.pointerId);
    } else if (e.pointerType !== "mouse" && this._pvDayDrag !== e.pointerId) {
      return;
    }
    const box = this.$.vDayPlot.getBoundingClientRect();
    if (!box.width) return;
    this._pvScrubTo(pvDayIndex(day, day.set.t0, day.set.step, (e.clientX - box.left) / box.width));
  }

  _pvDayRelease(e) {
    const dragging = this._pvDayDrag === e.pointerId;
    if (e.type === "pointerleave" && dragging) return; // noch gefangen, das Ende kommt mit pointerup
    if (dragging) this._pvDayDrag = null;
    // mit der Maus zurück auf jetzt erst beim Verlassen der Zeitleiste
    if (e.pointerType === "mouse" && e.type === "pointerup") return;
    this._pvScrubEnd();
  }

  /** Tastatur: Pfeile je 5 Minuten, Bild auf/ab je Stunde, Pos1/Ende, Escape zurück auf jetzt. */
  _pvDayKey(e) {
    const day = this._pvDay;
    if (!day) return;
    if (e.key === "Escape") {
      this._pvScrubEnd();
      return;
    }
    const i = this._pvScrubAt === null ? day.last : Math.round((this._pvScrubAt - day.set.t0) / day.set.step);
    const hour = Math.round(3600e3 / day.set.step);
    const to = { ArrowLeft: i - 1, ArrowDown: i - 1, ArrowRight: i + 1, ArrowUp: i + 1,
      PageDown: i - hour, PageUp: i + hour, Home: day.i0, End: day.last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    this._pvScrubTo(to);
  }

  /** Je String: Optimierer und MPPT nebeneinander, jetzt und am gezeigten Tag. */
  _renderPvCompare(v) {
    const t = this._pvToday;
    const day = nameOf(dayWord(this._pv48?.day ?? Date.now(), Date.now(), true));
    const rows = v.strings.map((s) => {
      const m = s.mppt ? v.mppt[s.mppt - 1] : null;
      const inv = m ? m.p : v.strings.length === 1 ? v.total : null;
      const dev = isNum(s.power) && inv > 50 ? s.power / inv - 1 : null;
      const tToday = t?.strings?.[s.name ?? ""];
      return h("tr", {},
        h("td", {}, s.name ? `String ${s.name}` : "Ohne String"),
        h("td", {}, m ? `MPPT ${m.k}` : v.strings.length === 1 ? "gesamt" : "–"),
        h("td", {}, fmtW(s.power)), h("td", {}, fmtW(inv)),
        h("td", {}, isNum(dev) ? `${dev >= 0 ? "+" : "−"}${fmtPct(Math.abs(dev))}` : "–"),
        h("td", {}, isNum(s.vout) && s.power > 0 ? `${nf0.format(s.vout)} V` : "–"),
        h("td", {}, m && isNum(m.v) ? `${nf0.format(m.v)} V` : "–"),
        h("td", {}, tToday ? fmtKwh(tToday.tigo) : "–"), h("td", {}, tToday ? fmtKwh(tToday.inv) : "–"));
    });
    this.$.vCompare.replaceChildren(
      h("table", {},
        h("thead", {}, h("tr", {}, ["String", "Eingang", "Optimierer", "Wechselrichter", "Unterschied",
          "Spannung Optimierer", "Spannung MPPT", `${day} Optimierer`, `${day} Wechselrichter`].map((x) => h("th", {}, x)))),
        h("tbody", {}, rows)));
  }

  /** Ertrag je Paneel am gezeigten Tag, mit Anteil am Median im String. */
  _renderPvRank(v) {
    const nodes = [];
    const fromGrid = this._pvToday?.panels || {};
    const past = Boolean(this._pv48) && this._pv48.day !== null; // die Tageszähler der Optimierer zeigen nur heute
    const kwh2 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    for (const s of v.strings) {
      const values = s.members.map((p) => ({ label: p.label, kwh: (past ? null : p.today) ?? fromGrid[p.label] ?? null }));
      const med = median(values.map((x) => x.kwh));
      const max = Math.max(0.001, ...values.map((x) => x.kwh ?? 0));
      if (v.strings.length > 1) nodes.push(h("p", { class: "rank-head" }, s.name ? `String ${s.name}` : "Ohne String"));
      nodes.push(h("div", { class: "prank", style: `--rows:${Math.ceil(values.length / 2)}` }, values.map((x) => {
        const ratio = med > 0 && isNum(x.kwh) ? x.kwh / med : null;
        const weak = med >= 0.05 && isNum(ratio) && ratio < PV_LIMITS.weakRatio;
        return h("div", { class: `prow${weak ? " weak" : ""}` },
          h("span", {}, x.label),
          h("div", { class: "rank-bar" }, h("i", { class: weak ? "k-warn" : "k-pv", style: `width:${Math.max(0.5, ((x.kwh ?? 0) / max) * 100).toFixed(1)}%` })),
          h("b", {}, isNum(x.kwh) ? `${kwh2.format(x.kwh)} kWh` : "–"),
          h("small", {}, isNum(ratio) ? `${fmtPct(ratio)}${weak ? " ↓" : ""}` : ""));
      })));
    }
    this.$.vRank.replaceChildren(...nodes,
      h("p", { class: "foot" }, "Prozent: Anteil am Median der Paneele im selben String. Ein Pfeil markiert Paneele unter 90 %."));
  }

  /* ------------------------------------------------------- Daten für PV */

  /** 48 Stunden bis zum Ende des gezeigten Tages, bei „7 Tage“ dazu die Woche. */
  async _loadPv(force = false) {
    if (!this._snap || !this._hass?.callWS) return;
    await this._pvEnsureLayout(force);
    if (!this._pvConfigured()) {
      this._renderPv();
      return;
    }
    const day = this._day;
    const metrics = this._pvView === "panels" ? [this._pvMetric] : [];
    try {
      const set = await this._pvSet(48, 300e3, "5minute", metrics, day);
      const week = this._pvRange === 168 ? await this._pvSet(168, 3600e3, "hour", metrics, day) : null;
      if (day !== this._day) return; // inzwischen ein anderer Tag gewählt
      this._pv48 = set;
      this._pvToday = this._pvDayFrom(set);
      this._pvWeek = week;
    } catch (err) {
      this.$.vSub.textContent = `Die PV-Daten konnten nicht geladen werden: ${err?.message || err}`;
    }
    this._renderPv();
    this._drawPv();
    this._drawPvDay();
    if (Date.now() - (this._pvFindAt || 0) > 30 * 60000) this._pvAnalysisLoad().then(() => this._renderPvFindings());
  }

  async _pvLoadWeek() {
    const day = this._day;
    this.$.vPlots.classList.add("loading");
    let week = null;
    try {
      week = await this._pvSet(168, 3600e3, "hour", this._pvView === "panels" ? [this._pvMetric] : [], day);
    } catch (_err) {
      week = null;
    }
    this.$.vPlots.classList.remove("loading");
    if (day !== this._day) return;
    this._pvWeek = week;
    this._drawPv();
  }

  /** Lädt die gewählte Messgröße der Paneele nach, wenn sie im Raster noch fehlt. */
  async _pvLoadMetric() {
    const set = this._pvRange === 168 ? this._pvWeek : this._pv48;
    if (!set || this._pvView !== "panels" || set.panels[this._pvMetric]) return;
    const metric = this._pvMetric;
    const panels = this._pvLayout?.panels || [];
    const ids = panels.map((p) => p.entities[metric]).filter(Boolean);
    this.$.vPlots.classList.add("loading");
    try {
      const grids = await this._grids(ids, set.t0, set.t1, set.step, set.n, set.period);
      set.panels[metric] = new Map(panels.map((p) => [p.label, grids[p.entities[metric]] || new Array(set.n).fill(null)]));
    } catch (err) {
      this.$.vPlots.replaceChildren(h("p", { class: "empty" }, `Die Werte der Paneele konnten nicht geladen werden: ${err?.message || err}`));
    } finally {
      this.$.vPlots.classList.remove("loading");
    }
  }

  /**
   * Raster für Wechselrichter und Optimierer bis zum Ende des Tages day (null: heute, bis jetzt).
   * metrics: weitere Messgrößen der Paneele außer der Leistung.
   */
  async _pvSet(hours, step, period, metrics = [], day = this._day) {
    const cfg = this._snap.entities;
    const { t0, t1, n } = dayWindow(day, hours, step, Date.now());
    const inv = { total: cfg.ent_pv_power };
    for (const k of [1, 2]) {
      inv[`p${k}`] = cfg[`ent_mppt${k}_power`];
      inv[`v${k}`] = cfg[`ent_mppt${k}_voltage`];
      inv[`i${k}`] = cfg[`ent_mppt${k}_current`];
    }
    const panels = this._pvLayout?.panels || [];
    const want = new Set(["power", ...metrics]);
    if (inv.v1 || inv.v2) want.add("voltage_out");
    const ids = [...new Set([...Object.values(inv), ...panels.flatMap((p) => [...want].map((m) => p.entities[m]))].filter(Boolean))];
    const grids = await this._grids(ids, t0, t1, step, n, period);
    const pick = (id, kind) => (id && grids[id]
      ? grids[id].map((v) => (v === null ? null : kind === "power" ? v * this._powerFactor(id) : v)) : null);
    const set = { t0, t1, n, step, period, day, at: Date.now(), inv: {}, panels: {} };
    for (const [key, id] of Object.entries(inv)) set.inv[key] = pick(id, key === "total" || key.startsWith("p") ? "power" : null);
    for (const k of [1, 2]) {
      const v = set.inv[`v${k}`];
      const i = set.inv[`i${k}`];
      if (!set.inv[`p${k}`] && v && i) set.inv[`p${k}`] = v.map((x, b) => (isNum(x) && isNum(i[b]) ? x * i[b] : null));
    }
    if (!set.inv.total && (set.inv.p1 || set.inv.p2)) {
      set.inv.total = new Array(n).fill(null).map((_x, b) => {
        const parts = [set.inv.p1?.[b], set.inv.p2?.[b]].filter(isNum);
        return parts.length ? parts.reduce((x, y) => x + y, 0) : null;
      });
    }
    for (const m of want) {
      set.panels[m] = new Map(panels.map((p) => [p.label, pick(p.entities[m], m === "power" ? "power" : null) || new Array(n).fill(null)]));
    }
    return set;
  }

  /** Der Tag des Rasters ab Mitternacht: Spitze, Energie je Paneel, je String und gesamt aus dem 5-Minuten-Raster. */
  _pvDayFrom(set) {
    const i0 = Math.max(0, Math.round(((set.day ?? midnightOf(Date.now())) - set.t0) / set.step));
    const factor = set.step / 3.6e9;
    const sum = (arr) => {
      if (!arr) return null;
      let total = 0;
      let known = false;
      for (let b = i0; b < set.n; b++) if (isNum(arr[b])) { total += arr[b] * factor; known = true; }
      return known ? total : null;
    };
    let peak = null;
    const source = set.inv.total || this._pvTigoSum(set, null);
    for (let b = i0; b < set.n; b++) {
      if (isNum(source?.[b]) && source[b] > 0 && (!peak || source[b] > peak.w)) peak = { w: source[b], t: set.t0 + (b + 0.5) * set.step };
    }
    const powers = set.panels.power || new Map();
    const panels = {};
    for (const [label, arr] of powers) panels[label] = sum(arr);
    const strings = {};
    for (const s of this._pvStrings()) {
      const inv = s.mppt ? set.inv[`p${s.mppt}`] : this._pvStrings().length === 1 ? set.inv.total : null;
      const tigo = s.panels.map((label) => panels[label]).filter(isNum);
      strings[s.name ?? ""] = { tigo: tigo.length ? tigo.reduce((x, y) => x + y, 0) : null, inv: sum(inv) };
    }
    const all = Object.values(panels).filter(isNum);
    return { peak, panels, strings, inv: sum(set.inv.total), tigo: all.length ? all.reduce((x, y) => x + y, 0) : null };
  }

  /** Summe der Optimierer je Raster, für einen String (Labels) oder alle (null). */
  _pvTigoSum(set, labels, metric = "power") {
    const map = set.panels[metric];
    if (!map || !map.size) return null;
    const arrays = [...map.entries()].filter(([label]) => !labels || labels.includes(label)).map(([, arr]) => arr);
    if (!arrays.length) return null;
    return new Array(set.n).fill(null).map((_x, b) => {
      const vals = arrays.map((arr) => arr[b]).filter(isNum);
      return vals.length ? vals.reduce((x, y) => x + y, 0) : null;
    });
  }

  _drawPv() {
    const host = this.$?.vPlots;
    const full = this._pvRange === 168 ? this._pvWeek : this._pv48;
    if (!host || !full || this._tab !== "pv") return;
    const from = this._pvRange === 24 ? dayFrom(full) : 0;
    const keep = full.n - from;
    const cut = (arr) => (arr ? arr.slice(from) : null);
    const g = { t0: full.t0 + from * full.step, t1: full.t1, n: keep, step: full.step };
    const any = (arr) => Boolean(arr && arr.some((v) => v !== null));
    const last = (arr) => arr?.findLast((v) => v !== null) ?? null;
    const hasTigo = Boolean(this._pvLayout?.panels?.length);
    if (this._pvView === "panels" && hasTigo) {
      this._drawPvPanels(host, full, g, cut);
      return;
    }
    const strings = this._pvStrings();
    const fmtV = (x) => `${nf0.format(x)} V`;
    const fmtA = (x) => `${nf1.format(x)} A`;
    const line = (vals, cls, name, fmt, extra = {}) => ({ vals, cls, kind: "line", name, fmt, value: fmt(last(vals)), ...extra });
    const plots = [];
    const total = cut(full.inv.total);
    const tigo = cut(this._pvTigoSum(full, null));
    if (any(total) || any(tigo)) {
      plots.push({ title: "Leistung in Watt", height: 170, zero: true, series: [
        any(total) && line(total, "s-pv", this._pvHasInverter() ? "Wechselrichter" : "PV-Anlage", fmtW, { kind: "area" }),
        any(tigo) && line(tigo, "s-ink", "Optimierer", fmtW, { thin: true }),
      ].filter(Boolean) });
    }
    const volt = [];
    const amp = [];
    for (const k of [1, 2]) {
      const cls = k === 1 ? "s-return" : "s-store";
      const v = cut(full.inv[`v${k}`]);
      const i = cut(full.inv[`i${k}`]);
      if (any(v)) volt.push(line(v, cls, `MPPT ${k}`, fmtV));
      if (any(i)) amp.push(line(i, cls, `MPPT ${k}`, fmtA));
      const s = strings.find((x) => x.mppt === k);
      const vout = s ? cut(this._pvTigoSum(full, s.panels, "voltage_out")) : null;
      if (any(v) && any(vout)) {
        volt.push(line(vout, "s-ink", `Optimierer${s.name ? ` String ${s.name}` : ""}`, fmtV, { thin: true, dash: true }));
      }
    }
    if (volt.length) plots.push({ title: "Spannung in Volt", note: "Optimierer: Summe der Ausgangsspannungen", height: 120, series: volt });
    if (amp.length) plots.push({ title: "Strom in Ampere", height: 100, zero: true, series: amp });
    if (!plots.length) {
      host.replaceChildren(h("p", { class: "empty" }, "Für diesen Zeitraum liegen noch keine PV-Daten vor."));
      return;
    }
    const tips = plots.flatMap((plot) => plot.series);
    this._stack(host, g, plots, (i) => {
      const lines = tips.map((sr) => [sr.cls, sr.name, isNum(sr.vals[i]) ? sr.fmt(sr.vals[i]) : "–"]);
      if (isNum(total?.[i]) && isNum(tigo?.[i]) && total[i] > 50) {
        lines.push(["s-outdoor", "Unterschied", `${tigo[i] >= total[i] ? "+" : "−"}${fmtPct(Math.abs(tigo[i] / total[i] - 1))}`]);
      }
      return lines;
    });
  }

  _drawPvPanels(host, full, g, cut) {
    const metric = PV_METRICS.find((m) => m.key === this._pvMetric) || PV_METRICS[0];
    const map = full.panels[metric.key];
    if (!map) {
      host.replaceChildren(h("p", { class: "empty" }, "Die Werte der Paneele werden geladen."));
      return;
    }
    const strings = this._pvStrings();
    const series = [];
    const rows = [...map.entries()].map(([label, arr]) => [label, cut(arr)]);
    const med = new Array(g.n).fill(null).map((_x, b) => median(rows.map(([, arr]) => arr[b])));
    for (const [label, arr] of rows) {
      if (!this._pvSel.has(label) && arr.some(isNum)) series.push({ vals: arr, cls: "s-faint", kind: "line", thin: true });
    }
    if (med.some(isNum)) series.push({ vals: med, cls: "s-outdoor", kind: "line", dash: true, name: strings.length > 1 ? "Median aller Paneele" : "Median", value: metric.fmt(med.findLast(isNum)) });
    const picked = [...this._pvSel.entries()].sort((a, b) => a[1] - b[1]);
    for (const [label, slot] of picked) {
      const arr = rows.find(([l]) => l === label)?.[1];
      if (arr) series.push({ vals: arr, cls: `s-p${slot}`, kind: "line", name: label, value: metric.fmt(arr.findLast(isNum)) });
    }
    if (!series.length) {
      host.replaceChildren(h("p", { class: "empty" }, "Für diesen Zeitraum liegen noch keine Werte der Paneele vor."));
      return;
    }
    this._stack(host, g, [{ title: `${metric.label} je Paneel in ${metric.unit}`, height: 260, zero: metric.key !== "temperature", series }], (i) => {
      const lines = [];
      if (picked.length) {
        for (const [label, slot] of picked) {
          const arr = rows.find(([l]) => l === label)?.[1];
          lines.push([`s-p${slot}`, label, isNum(arr?.[i]) ? metric.fmt(arr[i]) : "–"]);
        }
      } else {
        const known = rows.filter(([, arr]) => isNum(arr[i]));
        if (known.length) {
          const hi = known.reduce((a, b) => (b[1][i] > a[1][i] ? b : a));
          const lo = known.reduce((a, b) => (b[1][i] < a[1][i] ? b : a));
          lines.push(["s-ink", `höchster: ${hi[0]}`, metric.fmt(hi[1][i])], ["s-ink", `niedrigster: ${lo[0]}`, metric.fmt(lo[1][i])]);
        }
      }
      lines.push(["s-outdoor", "Median", isNum(med[i]) ? metric.fmt(med[i]) : "–"]);
      return lines;
    });
  }

  /** Auswertung der letzten 7 Tage aus Stundenwerten der Statistik; für PV und Übersicht. */
  async _pvAnalysisLoad() {
    if (!this._snap || !this._hass?.callWS) return [];
    this._pvFindAt = Date.now();
    await this._pvEnsureLayout();
    const cfg = this._snap.entities;
    const panels = this._pvLayout?.panels || [];
    if (!panels.length && !this._pvHasInverter() && !cfg.ent_pv_power) {
      this._pvFind = [];
      return this._pvFind;
    }
    // Sieben Kalendertage: heute und die sechs Tage davor
    const step = 3600e3;
    const now = Date.now();
    const first = new Date(now);
    first.setHours(0, 0, 0, 0);
    first.setDate(first.getDate() - 6);
    const t0 = first.getTime();
    const n = Math.ceil((now - t0) / step);
    const t1 = t0 + n * step;
    const strings = this._pvStrings();
    const invIds = { total: cfg.ent_pv_power, p1: cfg.ent_mppt1_power, p2: cfg.ent_mppt2_power,
      v1: cfg.ent_mppt1_voltage, i1: cfg.ent_mppt1_current, v2: cfg.ent_mppt2_voltage, i2: cfg.ent_mppt2_current };
    const ids = [...new Set([...Object.values(invIds),
      ...panels.flatMap((p) => [p.entities.power, p.entities.temperature])].filter(Boolean))];
    let stats = {};
    try {
      stats = await this._hass.callWS({
        type: "recorder/statistics_during_period", start_time: new Date(t0).toISOString(),
        end_time: new Date(t1).toISOString(), statistic_ids: ids, period: "hour", types: ["mean", "min", "max"],
      }) || {};
    } catch (_err) {
      stats = {};
    }
    const grid = (id, type, kind) => {
      if (!id || !stats[id]?.length) return null;
      const factor = kind === "power" ? this._powerFactor(id) : 1;
      return rowsToGrid(stats[id].filter((r) => isNum(r[type])).map((r) => [new Date(r.start).getTime(), r[type] * factor]), t0, step, n);
    };
    const inv = {};
    for (const [key, id] of Object.entries(invIds)) inv[key] = grid(id, "mean", key === "total" || key.startsWith("p") ? "power" : null);
    for (const k of [1, 2]) {
      if (!inv[`p${k}`] && inv[`v${k}`] && inv[`i${k}`]) inv[`p${k}`] = inv[`v${k}`].map((x, b) => (isNum(x) && isNum(inv[`i${k}`][b]) ? x * inv[`i${k}`][b] : null));
    }
    if (!inv.total && (inv.p1 || inv.p2)) {
      inv.total = new Array(n).fill(null).map((_x, b) => {
        const parts = [inv.p1?.[b], inv.p2?.[b]].filter(isNum);
        return parts.length ? parts.reduce((x, y) => x + y, 0) : null;
      });
    }
    const analysis = pvAnalysis({
      t0, step, n,
      panels: panels.map((p) => ({
        label: p.label, string: p.string,
        power: grid(p.entities.power, "mean", "power") || new Array(n).fill(null),
        powerMin: grid(p.entities.power, "min", "power"),
        tempMax: grid(p.entities.temperature, "max"),
      })),
      strings: strings.map((s) => ({ ...s, inv: s.mppt ? inv[`p${s.mppt}`] : strings.length === 1 ? inv.total : null })),
      total: inv.total,
    });
    let faults = null;
    if (cfg.ent_inv_status) {
      try {
        const eps = episodes(await this._history(cfg.ent_inv_status, t0, now), (raw) => inverterStatus(raw)?.fault, t0, now);
        faults = { count: eps.length, minutes: eps.reduce((sum, e) => sum + (e.end - e.start), 0) / 60000 };
      } catch (_err) {
        faults = null;
      }
    }
    this._pvFind = pvFindings(analysis, faults);
    return this._pvFind;
  }

  _renderPvFindings() {
    const list = this._pvFind;
    this.$.vFind.replaceChildren(...(list
      ? this._findingsNodes(list, "Grundlage: die letzten 7 Tage aus den Stundenwerten der Statistik von Home Assistant. Median: der mittlere Wert der Paneele im selben String. Die Schwellen stehen in der Anleitung.")
      : [h("p", { class: "empty" }, "Die Auswertung wird geladen.")]));
  }

  /* ---------------------------------------------------------- PV-Export */

  async _buildPvFile(range, created, say, token) {
    await this._pvEnsureLayout();
    const snap = this._snap;
    const cfg = snap.entities;
    const step = range.step;
    const t1 = Math.ceil(created / step) * step;
    const t0 = t1 - range.hours * 3600e3;
    const n = Math.round((t1 - t0) / step);
    const panels = this._pvLayout?.panels || [];
    const strings = this._pvStrings();
    const power = (id) => this._powerFactor(id);
    const sysPlan = [
      ["wr_pv_leistung_w", cfg.ent_pv_power, "W", "mean", power],
      ...[1, 2].flatMap((k) => [
        [`wr_mppt${k}_leistung_w`, cfg[`ent_mppt${k}_power`], "W", "mean", power],
        [`wr_mppt${k}_spannung_v`, cfg[`ent_mppt${k}_voltage`], "V", "mean"],
        [`wr_mppt${k}_strom_a`, cfg[`ent_mppt${k}_current`], "A", "mean"],
      ]),
      ["wr_netzfrequenz_hz", cfg.ent_grid_frequency, "Hz", "mean"],
      ["wr_erzeugung_heute_kwh", cfg.ent_pv_energy_today, "kWh", "state"],
      ["wr_hausverbrauch_heute_kwh", cfg.ent_load_energy_today, "kWh", "state"],
      ["wr_netzbezug_heute_kwh", cfg.ent_import_energy_today, "kWh", "state"],
      ["wr_einspeisung_heute_kwh", cfg.ent_export_energy_today, "kWh", "state"],
    ];
    const metricIds = panels.flatMap((p) => PV_PANEL_METRICS.map(([key]) => p.entities[key])).filter(Boolean);
    const meanIds = [...new Set([...sysPlan.filter((x) => x[3] === "mean").map((x) => x[1]), ...metricIds].filter(Boolean))];
    const stateIds = [...new Set(sysPlan.filter((x) => x[3] === "state").map((x) => x[1]).filter(Boolean))];
    say(`Lade Statistik für ${meanIds.length + stateIds.length} Sensoren …`);
    const statGrids = async (ids, type) => {
      if (!ids.length) return {};
      const stats = await this._hass.callWS({
        type: "recorder/statistics_during_period", start_time: new Date(t0).toISOString(),
        end_time: new Date(t1).toISOString(), statistic_ids: ids, period: range.period, types: [type],
      }) || {};
      const out = {};
      let done = 0;
      for (const id of ids) {
        const rows = (stats[id] || []).filter((r) => isNum(r[type])).map((r) => [new Date(r.start).getTime(), r[type]]);
        if (rows.length) {
          out[id] = rowsToGrid(rows, t0, step, n);
        } else {
          say(`Lade Verlauf ${++done}: ${id}`);
          out[id] = stepSeries(await this._history(id, t0, created), t0, step, n, created);
        }
        if (token !== this._exportToken) return null;
      }
      return out;
    };
    const means = await statGrids(meanIds, "mean");
    if (!means) return null;
    const states = await statGrids(stateIds, "state");
    if (!states) return null;
    const value = (id, kind, factorFn) => {
      const arr = (kind === "state" ? states : means)[id];
      if (!id || !arr) return new Array(n).fill(null);
      const f = factorFn ? factorFn(id) : 1;
      return arr.map((v) => (v === null ? null : v * f));
    };
    const system = sysPlan.map(([name, id, unit, kind, factorFn]) => ({ name, entity: id, unit, values: value(id, kind, factorFn) }));
    for (const k of [1, 2]) {
      const p = system.find((c) => c.name === `wr_mppt${k}_leistung_w`);
      const v = system.find((c) => c.name === `wr_mppt${k}_spannung_v`).values;
      const i = system.find((c) => c.name === `wr_mppt${k}_strom_a`).values;
      if (!p.entity && v.some(isNum) && i.some(isNum)) {
        p.values = v.map((x, b) => (isNum(x) && isNum(i[b]) ? x * i[b] : null));
        p.entity = "Spannung × Strom";
      }
    }
    let statusText = new Array(n).fill(null);
    const faultsByDay = {};
    if (cfg.ent_inv_status) {
      say("Lade Status des Wechselrichters …");
      const rows = await this._history(cfg.ent_inv_status, t0, created);
      if (token !== this._exportToken) return null;
      statusText = stepText(rows, t0, step, n, created).map((raw) => inverterStatus(raw)?.text ?? null);
      for (const e of episodes(rows, (raw) => inverterStatus(raw)?.fault, t0, created)) {
        for (let t = e.start; t < e.end;) {
          const d = new Date(t);
          d.setHours(24, 0, 0, 0);
          const end = Math.min(e.end, d.getTime());
          d.setDate(d.getDate() - 1);
          faultsByDay[d.getTime()] = (faultsByDay[d.getTime()] ?? 0) + Math.round((end - t) / 60000);
          t = end;
        }
      }
    }
    system.push({ name: "wr_status", entity: cfg.ent_inv_status, values: statusText });
    const panelValues = panels.map((p) => ({
      label: p.label, string: p.string, entities: p.entities,
      values: Object.fromEntries(PV_PANEL_METRICS.map(([key]) => [key, value(p.entities[key], "mean", key === "power" ? power : null)])),
    }));
    const sumOf = (list) => new Array(n).fill(null).map((_x, b) => {
      const vals = list.map((p) => p.values.power[b]).filter(isNum);
      return vals.length ? vals.reduce((x, y) => x + y, 0) : null;
    });
    if (panels.length) {
      system.push({ name: "tigo_summe_w", entity: "Summe der Optimierer", unit: "W", values: sumOf(panelValues) });
      if (strings.length > 1) {
        for (const s of strings) {
          system.push({ name: `tigo_string_${s.name ?? "ohne"}_w`, entity: `Summe String ${s.name ?? "ohne"}`, unit: "W",
            values: sumOf(panelValues.filter((p) => s.panels.includes(p.label))) });
        }
      }
    }
    const col = (name) => system.find((c) => c.name === name)?.values;
    const total = col("wr_pv_leistung_w").some(isNum) ? col("wr_pv_leistung_w")
      : new Array(n).fill(null).map((_x, b) => {
        const parts = [col("wr_mppt1_leistung_w")[b], col("wr_mppt2_leistung_w")[b]].filter(isNum);
        return parts.length ? parts.reduce((x, y) => x + y, 0) : null;
      });
    say("Werte aus …");
    const analysis = pvAnalysis({
      t0, step, n,
      panels: panelValues.map((p) => ({ label: p.label, string: p.string, power: p.values.power, tempMax: p.values.temperature })),
      strings: strings.map((s) => ({ ...s, inv: s.mppt ? col(`wr_mppt${s.mppt}_leistung_w`) : strings.length === 1 ? total : null })),
      total: total.some(isNum) ? total : null,
    });
    // Tageswerte der Zähler: Zunahme je Tag aus der Langzeitstatistik
    const counters = {};
    const counterIds = {
      pv: cfg.ent_pv_energy_total || cfg.ent_pv_energy_today,
      load: cfg.ent_load_energy_total || cfg.ent_load_energy_today,
      imp: cfg.ent_import_energy_total || cfg.ent_import_energy_today,
      exp: cfg.ent_export_energy_total || cfg.ent_export_energy_today,
    };
    const dayIds = [...new Set(Object.values(counterIds).filter(Boolean))];
    if (dayIds.length) {
      try {
        const stats = await this._hass.callWS({
          type: "recorder/statistics_during_period", start_time: new Date(analysis.days[0] ?? t0).toISOString(),
          end_time: new Date(t1).toISOString(), statistic_ids: dayIds, period: "day", types: ["change"],
        }) || {};
        for (const [key, id] of Object.entries(counterIds)) {
          if (!id || !stats[id]) continue;
          const unit = String(this._hass.states?.[id]?.attributes?.unit_of_measurement || "").toLowerCase();
          const f = { wh: 0.001, mwh: 1000 }[unit] || 1;
          counters[key] = Object.fromEntries(stats[id].filter((r) => isNum(r.change)).map((r) => {
            const d = new Date(r.start);
            d.setHours(0, 0, 0, 0);
            return [d.getTime(), r.change * f];
          }));
        }
      } catch (_err) {
        // ohne Tageswerte der Zähler bleibt nur die aufsummierte Leistung
      }
    }
    const built = buildPvExport({
      version: snap.version, created, t0, step, n, system, panels: panelValues, analysis, counters, faultsByDay,
      settings: { tigo_string_mppt1: snap.settings.tigo_string_mppt1, tigo_string_mppt2: snap.settings.tigo_string_mppt2,
        zuordnung: strings.map((s) => `${s.name ?? "ohne"}=${s.mppt ? `MPPT ${s.mppt}` : "keiner"}`).join(" ") },
      entities: Object.fromEntries(PV_INVERTER_KEYS.map((key) => [key, cfg[key]])),
    });
    if (!panels.length) built.note = "Es wurden keine Tigo-Optimierer gefunden, die Tabellen der Paneele bleiben leer.";
    else if (!this._pvHasInverter()) built.note = "Für den Wechselrichter ist nichts hinterlegt, seine Spalten bleiben leer.";
    return built;
  }

  /* ------------------------------------------------------------- Export */

  _buildExportDialog(settingsHref, nav) {
    const $ = this.$;
    this._exportRange = EXPORT_RANGES[1];
    this._pvExportRange = PV_EXPORT_RANGES[1];
    this._exportKind = "verlauf";
    this._exportScope = "heat";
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
      ($.expPvRangeSet = h("fieldset", { hidden: true },
        h("legend", {}, "Zeitraum"),
        PV_EXPORT_RANGES.map((r) => h("label", {},
          h("input", {
            type: "radio", name: "exp-pv-range", checked: r === this._pvExportRange,
            onchange: () => { this._pvExportRange = r; this._resetExport(); },
          }),
          h("span", { class: "opt" }, r.label, h("span", { class: "sub" }, r.detail)))))),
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
    const pv = this._tab === "pv";
    this._exportScope = pv ? "pv" : "heat";
    $.expKindSet.hidden = pv;
    $.expRangeSet.hidden = pv;
    $.expPvRangeSet.hidden = !pv;
    if (pv) {
      const panels = this._pvLayout?.panels?.length || 0;
      $.expIntro.textContent = "Eine CSV-Datei mit vier Tabellen: Wechselrichter und Summe der Optimierer im Zeitraster, jedes Paneel im Zeitraster, Tageswerte je Paneel und Tageswerte der Anlage. Die Zuordnung der Sensoren steht im Kopf der Datei.";
      $.expExtra.replaceChildren(panels
        ? `Enthalten sind ${panels} Optimierer mit Leistung, Spannung am Ein- und Ausgang, Strom, Temperatur und PWM.`
        : "Es wurden keine Tigo-Optimierer gefunden; exportiert wird nur der Wechselrichter.");
    } else {
      const count = (this._snap.export_extra || []).length;
      $.expIntro.textContent = "Eine CSV-Datei zum Auswerten. Die Regeln und die Zuordnung der Sensoren stehen im Kopf der Datei.";
      $.expExtra.replaceChildren(
        count
          ? `Im Verlauf werden zusätzlich ${count} weitere Sensoren exportiert. `
          : "Zähler, Heizstab und weitere Sensoren lassen sich in den Einstellungen hinzufügen. ",
        $.expExtraLink);
    }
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
    const surplusFactor = power(cfg.ent_pv_surplus) * (snap.settings.surplus_sign === "export_negative" ? -1 : 1);
    num("pv_ueberschuss_w", cfg.ent_pv_surplus, surplusFactor, "W");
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

  async _runExport() {
    const $ = this.$;
    const pv = this._exportScope === "pv";
    const range = pv ? this._pvExportRange : this._exportRange;
    const kind = pv ? "pv" : this._exportKind;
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
      built = kind === "pv"
        ? await this._buildPvFile(range, created, say, token)
        : kind === "effizienz"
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
    summary = kind === "pv"
      ? `Fertig: ${nf0.format(built.rows)} Zeitpunkte, ${nf0.format(built.panelRows)} Zeilen für die Paneele, ${nf0.format(built.days)} Tage, ${size}.`
      : kind === "effizienz"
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
        rows = await this._history(col.id, t0, created);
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
      surplus: cfg.ent_pv_surplus, heater: cfg.ent_heater, second: cfg.ent_second_heat,
      eEl: cfg.ent_energy_el, eHeat: cfg.ent_energy_heat, eDhw: cfg.ent_energy_dhw, eEnv: cfg.ent_energy_env,
      storage: cfg.ent_storage, fireplace: cfg.ent_fireplace, lock: cfg.ent_lock,
    };
    const factors = {
      pEl: power(source.pEl), pHeat: power(source.pHeat),
      surplus: power(source.surplus) * (snap.settings.surplus_sign === "export_negative" ? -1 : 1),
      eEl: energy(source.eEl), eHeat: energy(source.eHeat), eDhw: energy(source.eDhw), eEnv: energy(source.eEnv),
    };
    const wanted = EFF_KEYS.filter((key) => source[key]);
    const data = {};
    let done = 0;
    for (const key of wanted) {
      say(`Lade ${++done} von ${wanted.length}: ${source[key]}`);
      data[key] = await this._history(source[key], t0, created);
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
      { key: "surplus", id: cfg.ent_pv_surplus }, ...SERIES.map((x) => ({ key: x.key, id: cfg[x.ent] })),
      { key: "charge", id: cfg.ent_pv_surplus && usesBalance(snap.settings, cfg) ? cfg.ent_battery_power : null },
      { key: "wp", id: cfg.ent_pv_surplus ? cfg.ent_power_el : null },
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

    try {
      let pending = numeric.map((x) => x.id);
      if ((range.hours > 48 || shown !== null) && pending.length) {
        // Lange Zeiträume und frühere Tage aus der Statistik: spart Datenverkehr, und die Stundenwerte
        // bleiben, wenn der Verlauf schon gelöscht ist. Jeder Wert gilt in der Mitte seines Zeitraums.
        const stats = await this._statRows(pending, t0, t1, range.hours > 48 ? "hour" : "5minute", "mean");
        for (const id of pending) {
          if (stats[id].length) raw[id] = stats[id].map(([t, v, dur]) => [t + dur / 2, v]);
        }
        pending = pending.filter((id) => !raw[id]);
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
    const chart = { t0, t1, n, step, series: {}, modes: new Array(n).fill(null) };
    for (const { key, id } of numeric) {
      const st = this._hass.states?.[id];
      const unit = String(st?.attributes?.unit_of_measurement || "").toLowerCase();
      let factor = 1;
      if (key === "surplus") {
        factor = { kw: 1000, mw: 1e6 }[unit] || 1;
        if (snap.settings.surplus_sign === "export_negative") factor = -factor;
      }
      if (key === "charge") { // Ladeleistung positiv, Entladen negativ
        factor = { kw: 1000, mw: 1e6 }[unit] || 1;
        if (snap.settings.battery_sign !== "charge_positive") factor = -factor;
      }
      if (key === "wp") factor = { kw: 1000, mw: 1e6 }[unit] || 1;
      chart.series[key] = this._bucket(raw[id] || [], t0, step, n, factor);
    }
    if (chart.series.surplus && chart.series.charge) {
      chart.series.balance = balanceSeries(chart.series.surplus, chart.series.charge);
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

  /** Mittelwert je Zeitabschnitt; ohne neue Messung gilt der letzte Wert weiter. */
  _bucket(rows, t0, step, n, factor) {
    const sum = new Array(n).fill(0);
    const cnt = new Array(n).fill(0);
    let before = null;
    for (const [t, sv] of rows) {
      const v = Number(sv);
      if (sv === "" || sv === null || !Number.isFinite(v)) continue;
      const b = Math.floor((t - t0) / step);
      if (b < 0) { before = v * factor; continue; }
      if (b >= n) continue;
      sum[b] += v * factor;
      cnt[b] += 1;
    }
    const out = new Array(n).fill(null);
    let last = before;
    for (let b = 0; b < n; b++) {
      if (cnt[b]) last = sum[b] / cnt[b];
      out[b] = last;
    }
    return out;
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
          balance ? h("span", { class: "key s-pv" }, h("i", { class: "dash" }), h("span", {}, "ohne Akku")) : null,
        ] : null));
      nodes.push(plot(150, lo, hi, 4, (svg, y) => {
        const line = path(surplus, y);
        const first = surplus.findIndex((v) => v !== null);
        if (line) {
          svg.append(
            s("path", { d: `${line}L${x(chart.n - 1).toFixed(1)} ${y(0)}L${x(first).toFixed(1)} ${y(0)}Z`, class: "area" }),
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
    const move = (ev) => {
      const rect = host2.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      if (px < M.l || px > W - M.r) { leave(); return; }
      const i = Math.min(chart.n - 1, Math.max(0, Math.floor(((px - M.l) / iw) * chart.n)));
      cross.style.display = "block";
      cross.style.left = `${x(i)}px`;
      const when = new Date(chart.t0 + (i + 0.5) * chart.step);
      const lines = [];
      if (chart.series.surplus) lines.push(["s-pv", "PV-Überschuss", fmtW(shownSurplus(chart.series.surplus[i]))]);
      if (chart.series.available) lines.push(["s-pv dot", "für die Wärmepumpe übrig", fmtW(shownSurplus(chart.series.available[i]))]);
      if (chart.series.balance) lines.push(["s-pv dash", "ohne Akku", fmtW(chart.series.balance[i])]);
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
    const leave = () => { cross.style.display = "none"; tip.style.display = "none"; };
    host2.onpointermove = move;
    host2.onpointerdown = move;
    host2.onpointerleave = leave;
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
