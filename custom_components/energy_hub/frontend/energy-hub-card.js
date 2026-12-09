/*
 * Energy Hub – Anlagenschema der Wärme und die Karte fürs Dashboard.
 * Reines JavaScript ohne Build-Schritt und ohne externe Abhängigkeiten.
 *
 * Das Panel und die Karte „custom:energy-hub-heat-card“ zeichnen dasselbe Schema mit denselben
 * Werten. Ein Klick (oder Enter) auf einen Wert öffnet in Home Assistant den Verlauf und die
 * Informationen der Entität dahinter.
 *
 * Home Assistant lädt diese Datei auf jeder Seite (add_extra_js_url), das Panel holt sie mit
 * derselben Adresse nach. So gibt es das Modul nur einmal.
 */

const DOMAIN = "energy_hub";
const SVG_NS = "http://www.w3.org/2000/svg";
const CARD = "energy-hub-heat-card";
const PANEL_PATH = "/energy-hub";

// Sensoren der Wärmepumpe; ist keiner hinterlegt, gibt es kein Anlagenschema
export const HEATPUMP_KEYS = [
  "ent_flow", "ent_return", "ent_return_target", "ent_dhw", "ent_dhw_target", "ent_outdoor",
  "ent_status", "ent_compressor", "ent_power_el", "ent_power_heat",
];

const nf1 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const fmtC = (v) => (isNum(v) ? `${nf1.format(v)} °C` : "–");
const GAP_STATES = new Set(["", "unknown", "unavailable", "none", "None"]);
export const isGap = (raw) => raw === null || raw === undefined || GAP_STATES.has(String(raw));

/** Vergleicht einen Zustand mit den hinterlegten Werten, z. B. "Regenerativ, 14". */
export function matcher(values) {
  const wanted = new Set(String(values ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean));
  return (raw) => wanted.has(String(raw).trim().toLowerCase());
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

/** Farben von Panel und Karte, hell und dunkel (dunkel mit dem Attribut dark am Element). */
export const PALETTE_CSS = `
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
`;

/** Aussehen des Schemas; die Schriftgrößen für schmale Flächen setzen Panel und Karte selbst. */
export const SCHEMA_CSS = `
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
.schema text { fill: var(--ink); font-size: 13px; pointer-events: none; }
.schema .cap { fill: var(--ink-2); font-size: 12px; }
.schema .val { font-size: 17px; font-weight: 500; }
/* Flächen über den Werten: Klick öffnet Verlauf und Informationen der Entität */
.schema .hit { fill: transparent; stroke: none; cursor: pointer; outline: none; }
.schema .hit:hover { fill: color-mix(in srgb, var(--ink) 7%, transparent); }
.schema .hit:focus-visible { fill: color-mix(in srgb, var(--accent) 14%, transparent); stroke: var(--accent); stroke-width: 1.5; }
@keyframes flow { to { stroke-dashoffset: -24; } }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .schema.running .pulse:not(.aux-pulse), .schema .pulse.on, .schema.running .fan { animation: none; }
}
`;

/* Klickflächen: Schlüssel der Entität (der erste hinterlegte zählt), Lage im Schema, Name fürs Vorlesen */
const HITS = [
  { keys: ["ent_outdoor"], x: 16, y: 46, w: 120, h: 50, label: "Außentemperatur" },
  { keys: ["ent_compressor"], x: 16, y: 104, w: 120, h: 130, label: "Verdichter" },
  { keys: ["ent_compressor"], x: 10, y: 243, w: 200, h: 20, label: "Verdichter" },
  { keys: ["ent_status"], x: 10, y: 264, w: 200, h: 20, label: "Status der Wärmepumpe" },
  { keys: ["ent_dhw"], x: 250, y: 72, w: 102, h: 47, label: "Warmwasser" },
  { keys: ["ent_dhw_target"], x: 250, y: 120, w: 102, h: 22, label: "Warmwasser-Soll" },
  { keys: ["ent_flow"], x: 420, y: 100, w: 112, h: 44, label: "Vorlauf" },
  { keys: ["ent_return"], x: 420, y: 226, w: 112, h: 26, label: "Rücklauf" },
  { keys: ["ent_return_target", "ent_return"], x: 400, y: 253, w: 152, h: 20, label: "Rücklauf-Soll" },
  { keys: ["ent_fireplace"], x: 16, y: 332, w: 120, h: 46, label: "Kamin", aux: "fire" },
  { keys: ["ent_fireplace_status", "ent_fireplace"], x: 16, y: 380, w: 120, h: 40, label: "Kamin, Zustand", aux: "fire" },
  { keys: ["ent_storage"], x: 250, y: 320, w: 102, h: 66, label: "Speicher", aux: "store" },
  { keys: ["ent_lock", "ent_storage"], x: 250, y: 388, w: 102, h: 40, label: "Speicher, Zustand", aux: "store" },
];

/** Öffnet in Home Assistant Verlauf und Informationen einer Entität (Dialog „more-info“). */
export function openMoreInfo(node, entityId) {
  if (!entityId) return;
  node.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
}

/** Zustand und Zahlenwert einer hinterlegten Entität aus dem Abbild des Reglers. */
export function entityState(snap, hass, key) {
  const id = snap?.entities?.[key];
  return id ? hass?.states?.[id] : undefined;
}

export function entityValue(snap, hass, key) {
  const st = entityState(snap, hass, key);
  if (!st || st.state === "") return null;
  const value = Number(st.state);
  return Number.isFinite(value) ? value : null;
}

export function hasHeatPump(snap) {
  const cfg = snap?.entities || {};
  return HEATPUMP_KEYS.some((key) => cfg[key]);
}

/** Kamin und Speicher aus den aktuellen Zuständen: Temperaturen, brennt, bereit, liefert. */
export function liveAux(snap, hass) {
  const set = snap.settings;
  const storeTemp = entityValue(snap, hass, "ent_storage");
  const fireTemp = entityValue(snap, hass, "ent_fireplace");
  const lock = entityState(snap, hass, "ent_lock")?.state;
  const status = entityState(snap, hass, "ent_fireplace_status")?.state;
  // Bereit wie im Regler der Wärmepumpe: Rücklaufsoll plus Differenz, sonst die feste Ersatz-Schwelle
  const retTarget = entityValue(snap, hass, "ent_return_target");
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

/** Baut das Schema einmal auf; renderSchema füllt es mit Werten. */
export function buildSchema() {
  const $ = {};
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
  const svg = s("svg", { class: "schema", viewBox: "0 0 560 300", role: "group", "aria-label": "Anlagenschema der Wärmepumpe mit aktuellen Temperaturen" },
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

  // Klickflächen zuoberst, damit sie Text und Linien überdecken
  $.hits = HITS.map((spot) => {
    const rect = s("rect", { x: spot.x, y: spot.y, width: spot.w, height: spot.h, rx: 6, class: "hit hide", role: "button" });
    svg.append(rect);
    return { spot, rect };
  });
  const pick = (event) => {
    const target = event.target.closest?.(".hit");
    if (!target || !target.dataset.entity) return;
    event.stopPropagation();
    openMoreInfo(svg, target.dataset.entity);
  };
  svg.addEventListener("click", pick);
  svg.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    pick(event);
  });
  $.svg = svg;
  return $;
}

/** Trägt die aktuellen Werte ins Schema ein. snap: Abbild des Reglers (energy_hub/subscribe). */
export function renderSchema($, snap, hass) {
  const cfg = snap.entities || {};
  const state = (key) => entityState(snap, hass, key);
  const value = (key) => entityValue(snap, hass, key);
  const comp = state("ent_compressor")?.state;
  const running = comp === "on";
  $.svg.classList.toggle("running", running);
  $.sOutdoor.textContent = cfg.ent_outdoor ? fmtC(value("ent_outdoor")) : "";
  $.sCompressor.textContent = !cfg.ent_compressor ? "" : running ? "Verdichter läuft" : comp === "off" ? "Verdichter steht" : "Verdichter: kein Wert";
  const status = state("ent_status")?.state;
  $.sStatus.textContent = status && !["unknown", "unavailable"].includes(status) ? status : "";
  $.sDhw.textContent = cfg.ent_dhw ? fmtC(value("ent_dhw")) : "";
  const dhwT = value("ent_dhw_target");
  $.sDhwTarget.textContent = isNum(dhwT) ? `Soll ${fmtC(dhwT)}` : "";
  $.sFlow.textContent = cfg.ent_flow ? fmtC(value("ent_flow")) : "";
  $.sReturn.textContent = cfg.ent_return ? fmtC(value("ent_return")) : "";
  const retT = value("ent_return_target");
  $.sReturnTarget.textContent = isNum(retT) ? `Rücklauf, Soll ${fmtC(retT)}` : "Rücklauf";

  // Kamin und Speicher
  const hasFire = Boolean(cfg.ent_fireplace);
  const hasStore = Boolean(cfg.ent_storage);
  $.svg.setAttribute("viewBox", hasFire || hasStore ? "0 0 560 440" : "0 0 560 300");
  $.gFire.classList.toggle("hide", !hasFire);
  $.gStore.classList.toggle("hide", !hasStore);
  const live = liveAux(snap, hass);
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

  // Klickflächen nur über hinterlegten Entitäten
  const shown = { fire: hasFire, store: hasStore };
  for (const { spot, rect } of $.hits) {
    const key = spot.keys.find((k) => cfg[k]);
    const id = key && (spot.aux === undefined || shown[spot.aux]) ? cfg[key] : null;
    rect.classList.toggle("hide", !id);
    if (id) {
      rect.dataset.entity = id;
      rect.setAttribute("tabindex", "0");
      const name = hass?.states?.[id]?.attributes?.friendly_name || id;
      rect.setAttribute("aria-label", `${spot.label}: Verlauf von ${name}`);
    } else {
      delete rect.dataset.entity;
      rect.removeAttribute("tabindex");
    }
  }
}

/* ------------------------------------------------------------ Karte */

const CARD_STYLE = `
${PALETTE_CSS}
:host { display: block; }
ha-card, .card { height: 100%; overflow: hidden; }
.card { background: var(--ha-card-background, var(--card-background-color, #fff)); border-radius: var(--radius); color: var(--ink); }
/* Die Pulse in den Leitungen haben die Farbe des Hintergrunds */
.wrap { --plane: var(--ha-card-background, var(--card-background-color, #fff)); container-type: inline-size; padding: 12px 16px 16px; }
.head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 4px; }
.head h2 { margin: 0; font-size: 16px; font-weight: 500; color: var(--ink); }
.head a { color: var(--ink-2); font-size: 13px; text-decoration: none; }
.head a:hover { text-decoration: underline; }
.note { margin: 8px 0; color: var(--ink-2); font-size: 14px; }
.schema { margin: 0 auto; }
${SCHEMA_CSS}
@container (max-width: 520px) {
  .schema text { font-size: 17px; }
  .schema .cap { font-size: 16px; }
  .schema .val { font-size: 22px; }
}
`;

class EnergyHubHeatCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._snap = null;
    this._unsub = null;
  }

  static getStubConfig() {
    return {};
  }

  setConfig(config) {
    this._config = { ...(config || {}) };
    this._build();
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this.toggleAttribute("dark", Boolean(hass?.themes?.darkMode));
    this._subscribe();
    this._render();
  }

  getCardSize() {
    return 6;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  connectedCallback() {
    this._subscribe();
  }

  disconnectedCallback() {
    if (this._unsub) this._unsub.then((unsub) => unsub()).catch(() => {});
    this._unsub = null;
  }

  _build() {
    if (this._parts) {
      this._updateHead();
      return;
    }
    const doc = this.shadowRoot;
    const style = document.createElement("style");
    style.textContent = CARD_STYLE;
    // ha-card gibt es nur in Home Assistant; außerhalb (Vorschau, Tests) ein einfaches div
    const card = document.createElement(customElements.get("ha-card") ? "ha-card" : "div");
    card.className = "card";
    const wrap = document.createElement("div");
    wrap.className = "wrap";
    this._head = document.createElement("div");
    this._head.className = "head";
    this._title = document.createElement("h2");
    this._link = document.createElement("a");
    this._link.href = PANEL_PATH;
    this._link.textContent = "Energy Hub";
    this._link.addEventListener("click", (event) => {
      // im Dashboard ohne Neuladen der Seite wechseln
      event.preventDefault();
      history.pushState(null, "", PANEL_PATH);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
    });
    this._head.append(this._title, this._link);
    this._note = document.createElement("p");
    this._note.className = "note";
    this._parts = buildSchema();
    wrap.append(this._head, this._note, this._parts.svg);
    card.append(wrap);
    doc.append(style, card);
    this._updateHead();
  }

  _updateHead() {
    const title = this._config.title === undefined ? "Wärme" : String(this._config.title || "");
    this._title.textContent = title;
    this._link.hidden = this._config.show_link === false;
    this._head.hidden = !title && this._link.hidden;
  }

  _subscribe() {
    if (this._unsub || !this._hass?.connection || !this.isConnected) return;
    this._unsub = this._hass.connection.subscribeMessage(
      (event) => {
        this._snap = event;
        this._error = "";
        this._render();
      },
      { type: `${DOMAIN}/subscribe`, log: false }
    );
    this._unsub.catch((err) => {
      this._unsub = null;
      this._error = err?.code === "not_loaded" || err?.code === "unknown_command"
        ? "Energy Hub ist nicht geladen."
        : `Keine Verbindung zu Energy Hub: ${err?.message || err}`;
      this._render();
    });
  }

  _render() {
    if (!this._parts) return;
    const snap = this._snap;
    const svg = this._parts.svg;
    let note = this._error || "";
    if (!note && !snap) note = "Warte auf Energy Hub …";
    if (!note && !hasHeatPump(snap)) note = "In Energy Hub ist noch keine Wärmepumpe hinterlegt.";
    this._note.textContent = note;
    this._note.hidden = !note;
    svg.toggleAttribute("hidden", Boolean(note));
    svg.style.display = note ? "none" : "";
    if (!note) renderSchema(this._parts, snap, this._hass);
  }
}

if (typeof window !== "undefined" && typeof customElements !== "undefined" && !customElements.get(CARD)) {
  customElements.define(CARD, EnergyHubHeatCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: CARD,
    name: "Energy Hub: Wärme",
    description: "Anlagenschema der Wärmepumpe mit Kamin und Speicher, wie im Bereich Wärme von Energy Hub. Ein Klick auf einen Wert zeigt seinen Verlauf.",
    preview: true,
    documentationURL: "https://github.com/hubelbubel/ha-energy-hub#karte-fürs-dashboard",
  });
}
