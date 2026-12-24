/*
 * Energy Hub – Anlagenbild der Wärme und die Karte fürs Dashboard.
 * Reines JavaScript ohne Build-Schritt und ohne externe Abhängigkeiten.
 *
 * Das Panel und die Karte „custom:energy-hub-heat-card“ zeigen dasselbe Bild mit denselben Werten.
 * Gezeichnet wird es wie im Panel der Integration „Dimplex Wärmepumpe“: Der Abschnitt „gemeinsam“
 * unten kommt aus ha-integration-vorlage (gemeinsam/anlage.js) und wird nur dort geändert. Ein Klick
 * (oder Enter) auf einen Wert öffnet Verlauf und Informationen der Entität dahinter.
 *
 * Home Assistant lädt diese Datei auf jeder Seite (add_extra_js_url), das Panel holt sie mit
 * derselben Adresse nach. So gibt es das Modul nur einmal.
 */

const DOMAIN = "energy_hub";
const CARD = "energy-hub-heat-card";
const PANEL_PATH = "/energy-hub";

// Sensoren der Wärmepumpe; ist keiner hinterlegt, gibt es kein Anlagenbild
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

/* >>> gemeinsam: anlage.js e1308101fb23 */
/*
 * Anlagenbild der Wärmepumpe und die Farben von „Anthrazit & Gold“: eine Quelle für alle Panels und
 * Karten. Gepflegt wird nur gemeinsam/anlage.js in ha-integration-vorlage; `python dev/gemeinsam.py`
 * schreibt den Text in die Integrationen (als Abschnitt, weil jede einzeln installiert wird).
 */

/** Tokens für dunkel (Normalfall) und hell. */
export const TOKENS = `
:host {
  --ds-bg: #151412; --ds-surface: #1f1e1b; --ds-surface-2: #2a2925; --ds-surface-3: #353430;
  --ds-line: rgba(255, 248, 235, 0.08); --ds-glass: rgba(42, 41, 37, 0.72);
  --ds-text: #f5f2eb; --ds-text-2: #bdb7ab; --ds-text-3: #8d887e;
  --ds-gold: #edc96e; --ds-gold-soft: rgba(237, 201, 110, 0.16); --ds-gold-text: #edc96e; --ds-on-gold: #1d1b16;
  --ds-ok: #7cc59a; --ds-warn: #e9a95a; --ds-error: #e8735f; --ds-info: #8bb8dc;
  --ds-radius-l: 24px; --ds-radius-m: 16px; --ds-radius-s: 12px; --ds-pill: 999px; --ds-gap: 12px;
  --ds-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); --ds-blur: blur(18px) saturate(140%);
  --ds-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  --ds-img-shadow: rgba(0, 0, 0, 0.55); --ds-img-floor: rgba(237, 201, 110, 0.1);
}
:host([hell]) {
  --ds-bg: #f3efe6; --ds-surface: #fffdf8; --ds-surface-2: #ece6da; --ds-surface-3: #e0d9cb;
  --ds-line: rgba(40, 34, 20, 0.1); --ds-glass: rgba(255, 253, 248, 0.78);
  --ds-text: #1f1d19; --ds-text-2: #5c574d; --ds-text-3: #7a7468;
  --ds-gold: #e2b54d; --ds-gold-soft: rgba(201, 150, 40, 0.16); --ds-gold-text: #8a6410; --ds-on-gold: #1f1d19;
  --ds-ok: #2f8a57; --ds-warn: #b86a12; --ds-error: #c2412d; --ds-info: #2f6f9f;
  --ds-shadow: 0 6px 20px rgba(60, 45, 15, 0.12);
  --ds-img-shadow: rgba(60, 45, 15, 0.28); --ds-img-floor: rgba(201, 150, 40, 0.12);
}
`;

/** Ab dieser Abgastemperatur gilt der Kamin als an (kalt liegt sie bei Raumtemperatur). */
export const KAMIN_AN_AB = 50;

/**
 * Zustände der Kaminsteuerung Spartherm S-Thermatik NEO (Text-Sensor „Status“ aus esphome-thermatik):
 * deutscher Name und Größe des Feuers im Bild (aus, glut, klein, mittel, gross).
 */
export const KAMIN_STATUS = {
  standby: ["Bereit", "aus"],
  ignition: ["Anzünden", "klein"],
  rising: ["Anheizen", "gross"],
  falling: ["Abbrand", "mittel"],
  glowing: ["Glut", "glut"],
  "chamber flush": ["Brennraum spülen", "mittel"],
  "no ignition": ["Nicht gezündet", "aus"],
  overheated: ["Überhitzt", "gross"],
  "reducing glow": ["Glut geht aus", "glut"],
};

/** Feuergröße allein aus der Abgastemperatur: [ab °C, Größe], aufsteigend. */
export const KAMIN_ABGAS_STUFEN = [[KAMIN_AN_AB, "glut"], [100, "klein"], [160, "mittel"], [250, "gross"]];

/**
 * Feuer im Kamin: { stufe, text }. Die Stufe kommt aus dem Status der Kaminsteuerung, sonst aus
 * der Abgastemperatur (`KAMIN_ABGAS_STUFEN`), ohne beides aus der „Sperre Regenerativ“ des WPM
 * (dann „mittel“). `text` ist der deutsche Status oder null.
 */
export function kaminFeuer({ status, abgas, regen, mitStatus, mitFuehler } = {}) {
  const bekannt = mitStatus && typeof status === "string" ? KAMIN_STATUS[status.trim().toLowerCase()] : undefined;
  if (bekannt) return { stufe: bekannt[1], text: bekannt[0] };
  if (mitFuehler) {
    let stufe = "aus";
    if (typeof abgas === "number" && Number.isFinite(abgas)) for (const [ab, s] of KAMIN_ABGAS_STUFEN) if (abgas >= ab) stufe = s;
    return { stufe, text: null };
  }
  if (mitStatus) return { stufe: "aus", text: null }; // Steuerung nicht erreichbar
  return { stufe: regen ? "mittel" : "aus", text: null };
}

/**
 * Plastisches Bild der Wärmepumpe: ein Außengerät (Luft/Wasser) wie ein kleines Modell.
 *
 * Gezeichnet, nicht fotografiert: weiche Verläufe, Licht von oben links, ein Schatten am Boden
 * (Stil wie die Gerätebilder in MOVA Cockpit). Das Bild zeigt den Zustand: Lüfter dreht im Lauf,
 * Reif am Gitter beim Abtauen, rote Leuchte bei Störung, blass ohne Daten.
 */

/** Bildarten. */
export const BILD_ARTEN = ["laeuft", "steht", "abtauen", "stoerung", "blass"];

/** Bildart aus den aktuellen Werten. */
export function bildArt(v = {}) {
  if (v.fault && v.fault !== "none") return "stoerung";
  if (v.status === "defrost") return "abtauen";
  if (v.compressor_1 === true || v.compressor_2 === true) return "laeuft";
  if (v.status === null || v.status === undefined) return "blass";
  return "steht";
}

/** SVG-Text des Außengeräts; `p` macht die Verlaufs-IDs eindeutig. */
export function waermepumpeBild(art = "steht", p = "wp") {
  const stop = (o, c, a = 1) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`;
  const lin = (id, x2, y2, stops) => `<linearGradient id="${p}-${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops}</linearGradient>`;
  const rad = (id, stops, r = 0.5) => `<radialGradient id="${p}-${id}" cx=".5" cy=".5" r="${r}">${stops}</radialGradient>`;
  const tok = (id, name, fallback) => `<radialGradient id="${p}-${id}" cx=".5" cy=".5" r=".5">
    <stop offset="0" style="stop-color:var(${name},${fallback})"/><stop offset="1" style="stop-color:var(${name},${fallback})" stop-opacity="0"/></radialGradient>`;
  const cx = 80;
  const cy = 88;
  const lamelle = [];
  for (let y = 48; y <= 126; y += 8) {
    lamelle.push(`<rect x="140" y="${y}" width="38" height="3.2" rx="1.6" fill="url(#${p}-lamelle)"/>`);
  }
  const fluegel = [0, 120, 240]
    .map((w) => `<path transform="rotate(${w} ${cx} ${cy})" d="M${cx} ${cy}c4-10 16-22 28-24c3 8-4 22-24 27z" fill="url(#${p}-fluegel)"/>`)
    .join("");
  const ringe = [14, 22, 30, 37]
    .map((r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#2c2b28" stroke-width="1.4" opacity=".75"/>`)
    .join("");
  const leuchte = { laeuft: "var(--ds-gold,#edc96e)", stoerung: "var(--ds-error,#e8735f)", abtauen: "var(--ds-info,#8bb8dc)" }[art] ?? "#8d887e";
  const waerme = art === "laeuft"
    ? `<g fill="none" stroke-linecap="round" style="stroke:var(--ds-gold,#edc96e)" stroke-width="2.4" opacity=".75">
        <path d="M212 50c-5 7 5 12 0 19s5 12 0 19"/><path d="M224 58c-5 7 5 12 0 19s5 12 0 19" opacity=".6"/></g>`
    : "";
  const reif = art === "abtauen"
    ? `<circle cx="${cx}" cy="${cy}" r="40" fill="none" stroke="#e9f3fa" stroke-width="5" opacity=".85" stroke-dasharray="3 4"/>
       <circle cx="${cx}" cy="${cy}" r="38" fill="#cfe4f2" opacity=".28"/>
       <g fill="#a9cbe3"><path d="M60 149q2 6 0 9q-2-3 0-9z"/><path d="M96 149q2 7 0 11q-2-4 0-11z"/><path d="M128 149q2 5 0 8q-2-3 0-8z"/></g>`
    : "";
  const glanz = art === "stoerung"
    ? `<circle cx="176" cy="135" r="9" style="fill:var(--ds-error,#e8735f)" opacity=".25"/>`
    : "";
  return `<svg class="wp ${art}" viewBox="0 0 240 176" role="img" aria-hidden="true">
  <defs>
    ${lin("front", 1, 1, stop(0, "#fbfaf6") + stop(0.55, "#e9e5dc") + stop(1, "#d3cdc1"))}
    ${lin("oben", 0, 1, stop(0, "#ffffff") + stop(1, "#efebe3"))}
    ${lin("seite", 1, 0, stop(0, "#c6c0b4") + stop(1, "#a7a195"))}
    ${lin("lamelle", 0, 1, stop(0, "#b9b3a7") + stop(1, "#efebe3"))}
    ${lin("fuss", 0, 1, stop(0, "#4a4843") + stop(1, "#2a2926"))}
    ${lin("fluegel", 1, 1, stop(0, "#8a877f") + stop(1, "#4b4944"))}
    ${rad("mulde", stop(0, "#2a2926") + stop(0.8, "#1c1b19") + stop(1, "#55524c"))}
    ${rad("nabe", stop(0, "#d9d5cc") + stop(1, "#7d7a72"))}
    ${lin("glanz", 1, 1, stop(0, "#ffffff", 0.55) + stop(0.5, "#ffffff", 0))}
    ${tok("schatten", "--ds-img-shadow", "rgba(0,0,0,.5)")}
    ${tok("boden", "--ds-img-floor", "rgba(237,201,110,.1)")}
  </defs>
  <ellipse cx="114" cy="156" rx="112" ry="16" fill="url(#${p}-boden)"/>
  <ellipse cx="112" cy="151" rx="96" ry="8" fill="url(#${p}-schatten)"/>
  <rect x="34" y="138" width="16" height="13" rx="2" fill="url(#${p}-fuss)"/>
  <rect x="162" y="138" width="16" height="13" rx="2" fill="url(#${p}-fuss)"/>
  <path d="M190 34l14-12v108l-14 12z" fill="url(#${p}-seite)"/>
  <path d="M20 34l14-12h170l-14 12z" fill="url(#${p}-oben)"/>
  <rect x="20" y="34" width="170" height="110" rx="6" fill="url(#${p}-front)"/>
  <path d="M26 38h120l-120 60z" fill="url(#${p}-glanz)" opacity=".5"/>
  <circle cx="${cx}" cy="${cy}" r="44" fill="#bdb7ab"/>
  <circle cx="${cx}" cy="${cy}" r="41" fill="url(#${p}-mulde)"/>
  <g class="rotor">${fluegel}<circle cx="${cx}" cy="${cy}" r="7" fill="url(#${p}-nabe)"/></g>
  ${ringe}
  <path d="M${cx - 41} ${cy}h82M${cx} ${cy - 41}v82" stroke="#2c2b28" stroke-width="1.4" opacity=".75"/>
  ${reif}
  ${lamelle.join("")}
  <rect x="140" y="129" width="40" height="11" rx="5.5" fill="#d8d3c9"/>
  ${glanz}
  <circle cx="176" cy="135" r="3.4" style="fill:${leuchte}"/>
  ${waerme}
  ${art === "blass" ? `<rect x="0" y="0" width="240" height="176" style="fill:var(--ds-bg,#151412)" opacity=".4"/>` : ""}
</svg>`;
}

/**
 * Plastisches Modell der ganzen Anlage für die Übersicht: Außengerät, Hauswand, Warmwasserspeicher,
 * Kamin-Speicher mit Kamin und Heizkörper, verbunden mit Leitungen. Aktive Leitungen sind farbig
 * und fließen, ruhende grau. Werte stehen als Schilder an den Geräten; Elemente mit `data-key`
 * öffnen im Panel den Verlauf.
 *
 * `d` enthält fertige Texte und Schalter, damit die Zeichnung rein bleibt: art, running, dhw, heating, regen, outdoor, flow, ret, retTarget, spread, dhwTemp,
 * dhwTarget, store, storeNote, rod, wpTitle, wpHeat, wpPower, wpStatus, links (Schlüssel mit Verlauf),
 * fire (Größe des Feuers: aus, glut, klein, mittel, gross), fireText (Status der Kaminsteuerung),
 * fireWarn (Status ist eine Warnung), flue (Abgastemperatur als Text).
 *
 * Für Anlagen, bei denen nicht alles bekannt ist: `null` lässt einen Text weg, noDhw, noStore und
 * noStove lassen Warmwasserspeicher, Kamin-Speicher und Kamin weg. Dazu storeName (sonst „Kamin“),
 * storeState (Zeile im Speicher), stoveLoads (Kamin lädt den Speicher, sonst wie regen) und
 * flueName (sonst „Abgas“).
 */
export function anlageSzene(d, p = "sz") {
  const links = new Set(d.links ?? []);
  const e = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const key = (k) => (k && links.has(k) ? ` data-key="${k}" class="link"` : "");
  const txt = (x, y, t, cls, k, anchor = "middle") =>
    t === null || t === undefined ? "" : `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}${k && links.has(k) ? " link" : ""}"${k && links.has(k) ? ` data-key="${k}"` : ""}>${e(t)}</text>`;
  const stop = (o, c, a = 1) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`;
  const lin = (id, x2, y2, stops) => `<linearGradient id="${p}-${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops}</linearGradient>`;
  const tok = (id, name, fallback) => `<radialGradient id="${p}-${id}" cx=".5" cy=".5" r=".5">
    <stop offset="0" style="stop-color:var(${name},${fallback})"/><stop offset="1" style="stop-color:var(${name},${fallback})" stop-opacity="0"/></radialGradient>`;
  const schatten = (cx, cy, rx, ry = 7) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${p}-schatten)"/>`;
  // Leitung: dunkler Mantel, farbiger Kern, bei Fluss wandernde Punkte
  const rohr = (d_, an, farbe) => `<path d="${d_}" class="mantel"/><path d="${d_}" class="kern" style="stroke:${an ? farbe : "var(--ds-surface-3,#353430)"}"/>${an ? `<path d="${d_}" class="fluss"/>` : ""}`;
  // Zylinder (Speicher): Körper mit Verlauf von links nach rechts, Deckel als Ellipse
  const zylinder = (cx, top, w, hgt, koerper, deckel, k) => {
    const x = cx - w / 2;
    const ry = w * 0.16;
    return `<g${key(k)}>${schatten(cx, top + hgt + 4, w * 0.75, 8)}
      <path d="M${x} ${top}v${hgt}a${w / 2} ${ry} 0 0 0 ${w} 0v-${hgt}z" fill="url(#${p}-${koerper})"/>
      <ellipse cx="${cx}" cy="${top}" rx="${w / 2}" ry="${ry}" fill="url(#${p}-${deckel})"/>
      <path d="M${x + 6} ${top + 10}v${hgt - 16}" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/></g>`;
  };
  const rippen = [];
  for (let i = 0; i < 9; i += 1) rippen.push(`<rect x="${222 + i * 9}" y="246" width="7" height="58" rx="3.5" fill="url(#${p}-rippe)"/>`);
  // Feuer im Brennraum (333–377 × 262–296): Flammen lodern versetzt, ihre Höhe folgt der Stufe;
  // bei Glut nur das glühende Bett mit kleinen Flämmchen.
  const stufe = d.fire && d.fire !== "aus" ? d.fire : null;
  const faktor = { glut: 0.28, klein: 0.55, mittel: 0.8, gross: 1.08 }[stufe] ?? 0;
  const flamme = (x, w, hgt, farbe, verz) => {
    const hh = Math.round(hgt * faktor * 10) / 10;
    return `<path class="flamme" style="animation-delay:${verz}s;transform-origin:${x}px 296px" d="M${x - w / 2} 296C${x - w * 0.62} ${296 - hh * 0.45} ${x - w * 0.05} ${296 - hh * 0.55} ${x + w * 0.04} ${296 - hh}C${x + w * 0.2} ${296 - hh * 0.6} ${x + w * 0.66} ${296 - hh * 0.42} ${x + w / 2} 296Q${x} ${299} ${x - w / 2} 296z" fill="${farbe}"/>`;
  };
  const bett = stufe === "glut" ? 7 : 5;
  const feuer = stufe
    ? `<g class="feuer ${stufe}"><rect x="333" y="262" width="44" height="34" rx="4" fill="url(#${p}-feuer)"/>
       <g clip-path="url(#${p}-brennraum)">
       ${flamme(344, 16, 26, "#e8742c", 0)}${flamme(366, 16, 24, "#e8742c", -0.5)}${flamme(355, 20, 31, "#f29a3a", -0.25)}
       ${flamme(348, 9, 16, "#ffd27a", -0.7)}${flamme(361, 10, 19, "#ffd27a", -0.35)}${flamme(355, 7, 12, "#fff3c4", -0.15)}
       <rect class="bett" x="336" y="${296 - bett}" width="38" height="${bett}" rx="2.5" fill="#ff8a3a"/></g></g>`
    : `<rect x="333" y="262" width="44" height="34" rx="4" fill="#141312"/><path d="M336 265h18l-18 16z" fill="#fff" opacity=".08"/>`;
  const glut = stufe
    ? `<ellipse class="glut" cx="355" cy="279" rx="${stufe === "gross" ? 54 : 44}" ry="${stufe === "gross" ? 38 : 30}" fill="url(#${p}-glut)"${stufe === "glut" ? ' opacity=".6"' : ""}/>`
    : "";
  const kaminText = [d.fireText, stufe && d.flue ? (d.fireText ? d.flue : `${d.flueName ?? "Abgas"} ${d.flue}`) : null].filter(Boolean).join(" · ");
  const waerme = d.heating ? `<ellipse cx="262" cy="276" rx="66" ry="44" fill="url(#${p}-boden)"/>` : "";
  const wp = waermepumpeBild(d.art, `${p}-wp`).replace('<svg class="wp', '<svg x="-6" y="58" width="168" height="123" class="wp');
  // Zeilen unter dem Außengerät rücken auf, wenn eine fehlt
  const zeilen = [[d.wpHeat, "heating_power"], [d.wpPower, d.wpPowerKey], [d.wpStatus, "status"]].filter(([t]) => t !== null && t !== undefined);
  const breite = d.noStore && d.noStove ? 345 : 420;
  return `<svg class="szene" viewBox="0 0 ${breite} 400" role="img" aria-label="Anlage">
  <defs>
    ${lin("tank", 1, 0, stop(0, "#d9d4ca") + stop(0.35, "#fbfaf6") + stop(1, "#b8b2a6"))}
    ${lin("tankdeckel", 1, 1, stop(0, "#ffffff") + stop(1, "#dcd7cd"))}
    ${lin("puffer", 1, 0, stop(0, "#7a5a3e") + stop(0.35, "#b9875c") + stop(1, "#5d4430"))}
    ${lin("pufferdeckel", 1, 1, stop(0, "#c99a70") + stop(1, "#8a6546"))}
    ${lin("wand", 1, 0, stop(0, "#cfc9bd") + stop(1, "#a9a397"))}
    ${lin("wandoben", 0, 1, stop(0, "#f2efe8") + stop(1, "#dcd7cd"))}
    ${lin("rippe", 1, 0, stop(0, "#f7f5f0") + stop(0.6, "#e6e1d8") + stop(1, "#c2bcb0"))}
    ${lin("ofen", 1, 0, stop(0, "#4a4844") + stop(0.4, "#34332f") + stop(1, "#1f1e1c"))}
    ${lin("ofenoben", 0, 1, stop(0, "#5c5a55") + stop(1, "#3a3936"))}
    ${lin("feuer", 0, 1, stop(0, "#1a0d07") + stop(0.6, "#4a1e0c") + stop(1, "#9a3f17"))}
    <clipPath id="${p}-brennraum"><rect x="333" y="262" width="44" height="34" rx="4"/></clipPath>
    <radialGradient id="${p}-glut" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f0a040" stop-opacity=".35"/><stop offset="1" stop-color="#f0a040" stop-opacity="0"/></radialGradient>
    ${tok("schatten", "--ds-img-shadow", "rgba(0,0,0,.5)")}
    ${tok("boden", "--ds-img-floor", "rgba(237,201,110,.1)")}
  </defs>
  ${waerme}${glut}
  <g${key("compressor_1")}>${wp}</g>
  <path d="M170 28l12-10v282l-12 10z" fill="url(#${p}-wand)"/>
  <path d="M158 28l12-10h12l-12 10z" fill="url(#${p}-wandoben)"/>
  <rect x="158" y="28" width="12" height="282" fill="url(#${p}-wand)" opacity=".85"/>
  ${[
    !d.noDhw && ["M204 134V150H217", d.running && d.dhw, "var(--c-dhw)"],
    ["M204 134V210", d.running && !d.dhw, "var(--c-flow)"],
    ["M204 210V272H218", (d.running && !d.dhw) || d.regen, d.regen && !d.running ? "var(--c-store)" : "var(--c-flow)"],
    !d.noStore && ["M338 186V210H204", d.regen, "var(--c-store)"],
    !d.noStore && !d.noStove && ["M358 226V188", d.stoveLoads ?? d.regen, "var(--c-store)"],
    ["M150 134H204", d.running, d.dhw ? "var(--c-dhw)" : "var(--c-flow)"],
  ].filter(Boolean).sort((a, b) => Number(a[1]) - Number(b[1])).map(([pfad, an, farbe]) => rohr(pfad, an, farbe)).join("")}
  ${d.noDhw ? "" : `${zylinder(252, 44, 70, 130, "tank", "tankdeckel", "hot_water_temperature")}
  ${d.rod ? `<rect x="226" y="150" width="30" height="5" rx="2.5" fill="#e8735f"/><ellipse cx="241" cy="152" rx="26" ry="10" fill="#e8735f" opacity=".25"/>` : ""}
  ${txt(252, 104, d.dhwTemp, "auf-hell gross", "hot_water_temperature")}
  ${txt(252, 122, "Warmwasser", "auf-hell klein")}
  ${d.rod ? txt(252, 140, "Heizstab an", "auf-hell klein warn", "flange_heater_e9") : ""}`}
  ${d.noStore ? "" : `${zylinder(358, 44, 70, 130, "puffer", "pufferdeckel", "regenerative_temperature")}
  ${txt(358, 108, d.store, "auf-dunkel gross", "regenerative_temperature")}
  ${txt(358, 126, d.storeName ?? "Kamin", "auf-dunkel klein")}
  ${txt(358, 143, d.storeState, "auf-dunkel klein", "store_state")}`}
  <g${key("flow_temperature")}>${schatten(261, 312, 50)}
    <rect x="218" y="240" width="88" height="70" rx="6" fill="#cfc9bd"/>${rippen.join("")}
    <rect x="216" y="236" width="92" height="8" rx="4" fill="url(#${p}-rippe)"/></g>
  ${d.noStove ? "" : `<g${key("fireplace")}>${schatten(355, 322, 42)}
    <rect x="322" y="230" width="66" height="88" rx="8" fill="url(#${p}-ofen)"/>
    <rect x="318" y="226" width="74" height="10" rx="4" fill="url(#${p}-ofenoben)"/>
    ${feuer}</g>`}
  ${txt(80, 206, d.outdoor, "wert", "outdoor_temperature")}
  ${txt(80, 224, d.outdoor === null ? null : "Außenluft", "cap")}
  ${txt(12, 268, d.wpTitle, "wert", "compressor_1", "start")}
  ${zeilen.map(([t, k], i) => txt(12, 288 + 17 * i, t, "cap", k, "start")).join("\n  ")}
  ${txt(252, 196, d.dhwTarget === null || d.noDhw ? null : `Soll ${d.dhwTarget}`, "cap", "hot_water_target_current")}
  ${txt(358, 212, d.storeNote, "cap")}
  ${txt(262, 338, "Heizung", "cap")}
  ${kaminText ? txt(355, 338, kaminText, d.fireWarn ? "cap warn" : "cap feuer-text", d.flue && stufe ? "flue_gas" : "fireplace_status") : ""}
  ${txt(196, 362, d.flow, "wert", "flow_temperature", "start")}
  ${txt(334, 362, d.ret, "wert", "return_temperature", "end")}
  ${txt(196, 379, d.flow === null ? null : "Vorlauf", "cap", "flow_temperature", "start")}
  ${txt(334, 379, d.ret === null ? null : "Rücklauf", "cap", "return_temperature", "end")}
  ${txt(262, 396, [d.retTarget === null ? null : `Soll Rücklauf ${d.retTarget}`, d.spread ? `Spreizung ${d.spread}` : null].filter(Boolean).join(" · "), "cap", "return_target_temperature")}
</svg>`;
}

/** Aussehen und Bewegung des Anlagenbilds; braucht TOKENS am selben Element. */
export const SZENE_CSS = `
.wp .rotor { transform-box: view-box; transform-origin: 80px 88px; }
.wp.laeuft .rotor { animation: szene-dreht 1.8s linear infinite; }
@media (prefers-reduced-motion: reduce) { .wp.laeuft .rotor { animation: none; } }

.szene-box { width: 100%; max-width: 640px; margin: 0 auto; }
.szene { --c-flow: var(--ds-warn); --c-dhw: var(--ds-ok); --c-store: #d9894f; width: 100%; height: auto; display: block; overflow: visible; }
.szene text { fill: var(--ds-text); font-size: 13px; }
.szene .wert { font-size: 16px; font-weight: 600; }
.szene .cap { fill: var(--ds-text-2); font-size: 12px; }
.szene .gross { font-size: 15px; font-weight: 700; }
.szene .klein { font-size: 9.5px; font-weight: 600; letter-spacing: .02em; }
.szene .auf-hell { fill: #2a2925; }
.szene .auf-dunkel { fill: #fff6ea; }
.szene .warn { fill: #c2412d; }
.szene .mantel { fill: none; stroke: rgba(0, 0, 0, .28); stroke-width: 9; stroke-linecap: round; stroke-linejoin: round; }
.szene .kern { fill: none; stroke-width: 5.5; stroke-linecap: round; stroke-linejoin: round; }
.szene .fluss { fill: none; stroke: rgba(255, 255, 255, .8); stroke-width: 5.5; stroke-dasharray: 2 12; stroke-linecap: round; stroke-linejoin: round; animation: szene-fliesst 1.2s linear infinite; }
@media (prefers-reduced-motion: reduce) { .szene .fluss { animation: none; } }
/* Kaminfeuer: Flammen strecken und neigen sich versetzt, die Glut atmet */
.szene .flamme { transform-box: view-box; animation: szene-lodert 1.1s ease-in-out infinite alternate; }
.szene .glut { animation: szene-glimmt 2.4s ease-in-out infinite alternate; }
.szene .feuer-text { fill: #f0a040; }
:host([hell]) .szene .feuer-text { fill: #b5612a; }
@keyframes szene-lodert {
  0% { transform: scale(1, 1) skewX(0deg); opacity: .95; }
  35% { transform: scale(.92, 1.12) skewX(-4deg); opacity: 1; }
  70% { transform: scale(1.06, .9) skewX(3deg); opacity: .85; }
  100% { transform: scale(.97, 1.06) skewX(-2deg); opacity: 1; }
}
@keyframes szene-glimmt { from { opacity: .7; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .szene .flamme, .szene .glut { animation: none; } }
:host([hell]) .szene { --c-store: #b5612a; }
.szene .link { cursor: pointer; }
.szene .link:focus-visible { outline: 2px solid var(--ds-gold); outline-offset: 2px; }
@keyframes szene-dreht { to { transform: rotate(360deg); } }
@keyframes szene-fliesst { to { stroke-dashoffset: -28; } }
`;
/* <<< gemeinsam: anlage.js */

/* Antippbare Teile des Bildes: Schlüssel dort, Entität des Hubs (die erste hinterlegte zählt), Name fürs Vorlesen */
const LINKS = {
  outdoor_temperature: [["ent_outdoor"], "Außentemperatur"],
  compressor_1: [["ent_compressor"], "Verdichter"],
  heating_power: [["ent_power_heat"], "Heizleistung"],
  electrical_power: [["ent_power_el"], "Strom der Wärmepumpe"],
  status: [["ent_status"], "Status der Wärmepumpe"],
  hot_water_temperature: [["ent_dhw"], "Warmwasser"],
  hot_water_target_current: [["ent_dhw_target"], "Warmwasser-Soll"],
  flange_heater_e9: [["ent_heater"], "Heizstab"],
  flow_temperature: [["ent_flow"], "Vorlauf"],
  return_temperature: [["ent_return"], "Rücklauf"],
  return_target_temperature: [["ent_return_target"], "Rücklauf-Soll"],
  regenerative_temperature: [["ent_storage"], "Speicher"],
  store_state: [["ent_lock", "ent_storage"], "Speicher, Zustand"],
  fireplace: [["ent_fireplace", "ent_fireplace_status"], "Kamin"],
  flue_gas: [["ent_fireplace"], "Kamin, Temperatur"],
  fireplace_status: [["ent_fireplace_status", "ent_fireplace"], "Kamin, Zustand"],
};

/** Entität hinter einem antippbaren Teil des Bildes oder null. */
export function linkEntity(snap, key) {
  const cfg = snap?.entities || {};
  const found = LINKS[key]?.[0].find((k) => cfg[k]);
  return found ? cfg[found] : null;
}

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

const fmtPower = (w) => (!isNum(w) ? "–" : Math.abs(w) >= 1000 ? `${nf1.format(w / 1000)} kW` : `${Math.round(w)} W`);

/** Leistung einer Entität in W, auch wenn sie in kW meldet. */
function powerW(snap, hass, key) {
  const value = entityValue(snap, hass, key);
  const unit = entityState(snap, hass, key)?.attributes?.unit_of_measurement;
  return value !== null && unit === "kW" ? value * 1000 : value;
}

/** Status als Text in der Sprache von Home Assistant, „–“ ohne Wert. */
function stateText(st, hass) {
  if (!st || isGap(st.state)) return "–";
  return hass?.formatEntityState?.(st) || st.state;
}

/** Feuer im Kamin: der Status der Kaminsteuerung geht vor, sonst entscheidet die Schwelle „Kamin gilt als an ab“. */
function fireData(live) {
  const known = kaminFeuer({ status: live.fireStatus, mitStatus: true });
  if (known.text) {
    const warn = ["overheated", "no ignition"].includes(live.fireStatus.trim().toLowerCase());
    return { fire: known.stufe, fireText: known.text === "Bereit" ? null : known.text, fireWarn: warn };
  }
  const fire = live.fireOn ? kaminFeuer({ abgas: live.fireTemp, mitFuehler: true }).stufe : "aus";
  // Unter 50 °C kennt die gemeinsame Einteilung kein Feuer; brennt es laut Schwelle trotzdem, dann klein
  return { fire: live.fireOn && fire === "aus" ? "klein" : fire, fireText: live.fireStatus || null, fireWarn: false };
}

/** Daten fürs Anlagenbild (`anlageSzene`) aus dem Abbild des Reglers; nicht Hinterlegtes ist null. */
export function sceneData(snap, hass) {
  const cfg = snap.entities || {};
  const state = (key) => entityState(snap, hass, key)?.state;
  const temp = (key) => (cfg[key] ? fmtC(entityValue(snap, hass, key)) : null);
  const compressor = state("ent_compressor");
  const running = compressor === "on";
  const status = String(state("ent_status") ?? "").toLowerCase();
  const dhw = status.includes("warmwasser") || status === "hot_water";
  const defrost = status.includes("abtau") || status === "defrost";
  const live = liveAux(snap, hass);
  const flow = entityValue(snap, hass, "ent_flow");
  const ret = entityValue(snap, hass, "ent_return");
  const noStore = !cfg.ent_storage;
  const noStove = !cfg.ent_fireplace && !cfg.ent_fireplace_status;
  const fire = noStove ? { fire: "aus" } : fireData(live);
  return {
    art: defrost ? "abtauen" : running ? "laeuft" : isGap(compressor) && isGap(state("ent_status")) ? "blass" : "steht",
    running,
    dhw,
    heating: running && !dhw,
    regen: live.drawing === true,
    ...fire,
    stoveLoads: fire.fire !== "aus",
    flue: isNum(live.fireTemp) ? `${Math.round(live.fireTemp)} °C` : null,
    flueName: "Kamin",
    outdoor: temp("ent_outdoor"),
    flow: temp("ent_flow"),
    ret: temp("ent_return"),
    retTarget: temp("ent_return_target"),
    spread: isNum(flow) && isNum(ret) ? `${nf1.format(flow - ret)} K` : null,
    dhwTemp: temp("ent_dhw"),
    dhwTarget: temp("ent_dhw_target"),
    noDhw: !cfg.ent_dhw,
    noStore,
    noStove,
    store: temp("ent_storage"),
    storeName: noStove ? "Speicher" : "Kamin",
    storeState: live.drawing ? "liefert" : live.ready === null ? null : live.ready ? "bereit" : "nicht bereit",
    storeNote: null,
    rod: state("ent_heater") === "on",
    wpTitle: !cfg.ent_compressor ? null : running ? "Verdichter an" : compressor === "off" ? "Verdichter aus" : "Verdichter –",
    wpHeat: cfg.ent_power_heat ? `Wärme ${fmtPower(powerW(snap, hass, "ent_power_heat"))}` : null,
    wpPower: cfg.ent_power_el ? `Strom ${fmtPower(powerW(snap, hass, "ent_power_el"))}` : null,
    wpPowerKey: "electrical_power",
    wpStatus: cfg.ent_status ? stateText(entityState(snap, hass, "ent_status"), hass) : null,
    links: Object.keys(LINKS).filter((key) => linkEntity(snap, key)),
  };
}

/** Rahmen fürs Anlagenbild; renderScene zeichnet hinein. */
export function buildScene() {
  const el = document.createElement("div");
  el.className = "szene-box";
  const scene = { el, html: "", snap: null };
  const pick = (event) => {
    const key = event.target.closest?.("[data-key]")?.dataset.key;
    if (!key) return false;
    event.stopPropagation();
    openMoreInfo(el, linkEntity(scene.snap, key));
    return true;
  };
  el.addEventListener("click", pick);
  el.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && pick(event)) event.preventDefault();
  });
  return scene;
}

/** Zeichnet das Bild neu, wenn sich etwas Sichtbares geändert hat. snap: Abbild des Reglers. */
export function renderScene(scene, snap, hass) {
  scene.snap = snap;
  const html = anlageSzene(sceneData(snap, hass));
  if (html === scene.html) return; // sonst begännen Lüfter und Feuer bei jeder Meldung von vorn
  const root = scene.el.getRootNode();
  const focused = scene.el.contains(root.activeElement) ? root.activeElement.dataset.key : null;
  scene.html = html;
  scene.el.innerHTML = html;
  const svg = scene.el.firstElementChild;
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label", "Anlage der Wärmepumpe mit aktuellen Werten");
  // Je Entität ein Halt mit der Tabulatortaste, auch wenn Wert und Beschriftung antippbar sind
  const seen = new Set();
  for (const node of svg.querySelectorAll("[data-key]")) {
    const { key } = node.dataset;
    if (seen.has(key)) continue;
    seen.add(key);
    node.setAttribute("tabindex", "0");
    node.setAttribute("role", "button");
    const value = node.tagName === "text" ? `${node.textContent}, ` : "";
    node.setAttribute("aria-label", `${LINKS[key][1]}: ${value}Verlauf anzeigen`);
    if (key === focused) node.focus();
  }
}

/* ------------------------------------------------------------ Karte */

const CARD_STYLE = `
${TOKENS}
:host { display: block; }
.card { height: 100%; overflow: hidden; background: var(--ds-surface); color: var(--ds-text); border-radius: var(--ds-radius-l);
  --ha-card-background: var(--ds-surface); --ha-card-border-radius: var(--ds-radius-l); --ha-card-border-color: var(--ds-line);
  font-family: var(--ha-font-family-body, Roboto, system-ui, sans-serif); -webkit-font-smoothing: antialiased; }
.wrap { padding: 16px 16px 18px; }
.head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 8px; }
.head h2 { margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.005em; }
.head a { color: var(--ds-gold-text); font-size: 13px; font-weight: 600; text-decoration: none; }
.head a:hover { text-decoration: underline; }
.note { margin: 8px 0; color: var(--ds-text-2); font-size: 14px; }
[hidden] { display: none !important; }
${SZENE_CSS}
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
    this.toggleAttribute("hell", hass?.themes?.darkMode === false);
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
    if (this._scene) {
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
    this._scene = buildScene();
    wrap.append(this._head, this._note, this._scene.el);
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
    if (!this._scene) return;
    const snap = this._snap;
    let note = this._error || "";
    if (!note && !snap) note = "Warte auf Energy Hub …";
    if (!note && !hasHeatPump(snap)) note = "In Energy Hub ist noch keine Wärmepumpe hinterlegt.";
    this._note.textContent = note;
    this._note.hidden = !note;
    this._scene.el.hidden = Boolean(note);
    if (!note) renderScene(this._scene, snap, this._hass);
  }
}

if (typeof window !== "undefined" && typeof customElements !== "undefined" && !customElements.get(CARD)) {
  customElements.define(CARD, EnergyHubHeatCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: CARD,
    name: "Energy Hub: Wärme",
    description: "Plastisches Bild der Wärmepumpe mit Kamin und Speicher, wie im Bereich Wärme von Energy Hub. Ein Klick auf einen Wert zeigt seinen Verlauf.",
    preview: true,
    documentationURL: "https://github.com/hubelbubel/ha-energy-hub#karte-fürs-dashboard",
  });
}
