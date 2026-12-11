/*
 * Gráfica del perfil de terreno (SVG hecho a mano, reglas de docs/design-guide.md "Gráficas").
 *  - Eje X en cadenamientos 0+000 con el mismo intervalo que la planta; eje Y en m (un solo eje).
 *  - Rejilla --hairline mayor/menor; huecos donde no hay dato (nodata).
 *  - Exageración vertical: automática (ajusta el relieve al alto) o fija (1, 2, 5, 10, 20×): el
 *    ancho siempre ajusta y, si el relieve no cabe, la gráfica crece y el contenedor se desplaza.
 *  - Station tracker: línea vertical + punto + rótulo; setTracker() lo mueve sin redibujar.
 * El viewBox usa los píxeles reales del contenedor, para que la exageración sea verdadera.
 */

import { html, render } from "../../assets/js/core/dom.js";
import { formatNumber } from "../../assets/js/core/format.js";
import { STATION_INTERVALS, MINOR_INTERVAL, formatStation, stationsEvery, niceStep } from "../../assets/js/core/alignment.js";

const M = { top: 14, right: 14, bottom: 24, left: 50 };
const LABEL_PX = 64;   // separación mínima entre rótulos de cadenamiento
const MIN_GRID_PX = 6; // separación mínima entre líneas de rejilla menor
const isMultiple = (s, of) => Math.abs(s / of - Math.round(s / of)) < 1e-9;
const fmtZ = (z, d = 0) => formatNumber(z, d, d);

/** Elevación interpolada en un cadenamiento; null si cae en un hueco. */
export function elevationAtStation(samples, station) {
  if (!samples?.length) return null;
  let lo = 0, hi = samples.length - 1;
  if (station <= samples[0].station) return samples[0].z;
  if (station >= samples[hi].station) return samples[hi].z;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid].station <= station) lo = mid; else hi = mid; }
  const a = samples[lo], b = samples[hi];
  if (a.z == null || b.z == null) return null;
  const t = (station - a.station) / (b.station - a.station || 1);
  return a.z + (b.z - a.z) * t;
}

export function createProfileChart(container, { color, onTrack = () => {} }) {
  let state = null;  // { samples, length, interval, exaggeration, pis, stats }
  let geom = null;   // escalas del último dibujo
  let tracked = null;

  function layout() {
    const { samples, length, stats } = state;
    const W = Math.max(240, container.clientWidth);
    const viewH = Math.max(120, container.clientHeight);
    const plotW = W - M.left - M.right;
    const sx = plotW / length;
    const zMin = stats.min ?? 0, zMax = stats.max ?? 1;
    const relief = Math.max(zMax - zMin, 1);
    let sy, H, top;
    if (!state.exaggeration) {
      // Automática: el relieve ocupa el alto disponible con un 8 % de aire arriba y abajo.
      const plotH = viewH - M.top - M.bottom;
      sy = plotH / (relief * 1.16);
      H = viewH;
      top = zMax + relief * 0.08;
    } else {
      sy = sx * state.exaggeration;
      const plotH = viewH - M.top - M.bottom;
      const needed = relief * 1.16 * sy;
      H = needed > plotH ? Math.ceil(needed) + M.top + M.bottom : viewH;
      const span = (H - M.top - M.bottom) / sy;
      top = (zMax + zMin) / 2 + span / 2;
    }
    const plotH = H - M.top - M.bottom;
    const bottomZ = top - plotH / sy;
    return {
      W, H, plotW, plotH, sx, sy, top, bottomZ,
      x: s => M.left + s * sx,
      y: z => M.top + (top - z) * sy,
      exaggeration: sy / sx,
      samples
    };
  }

  function terrainPaths(g) {
    let line = "", area = "", run = [];
    const flush = () => {
      if (run.length > 1) {
        const d = run.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
        line += d;
        const base = (M.top + g.plotH).toFixed(1);
        area += `${d}L${run.at(-1)[0].toFixed(1)},${base}L${run[0][0].toFixed(1)},${base}Z`;
      }
      run = [];
    };
    g.samples.forEach(s => { if (s.z == null) flush(); else run.push([g.x(s.station), g.y(s.z)]); });
    flush();
    return { line, area };
  }

  function draw() {
    if (!state) { render(container, ""); return; }
    const g = geom = layout();
    const { length, stats, pis } = state;
    const interval = state.interval;
    const labelEvery = STATION_INTERVALS.find(i => i >= interval && i % interval === 0 && i * g.sx >= LABEL_PX) ?? STATION_INTERVALS.at(-1);
    const minor = MINOR_INTERVAL[interval];
    const gridStep = interval * g.sx >= MIN_GRID_PX ? (minor && minor * g.sx >= MIN_GRID_PX ? minor : interval) : labelEvery;
    const xs = stationsEvery(gridStep, length);
    const zStep = niceStep(g.top - g.bottomZ, Math.max(2, Math.round(g.plotH / 36)));
    const zs = [];
    for (let z = Math.ceil(g.bottomZ / zStep) * zStep; z <= g.top + 1e-9; z += zStep) zs.push(z);
    const zDec = zStep < 1 ? 1 : 0;
    const { line, area } = terrainPaths(g);
    const bottom = M.top + g.plotH;
    const exLabel = `V ${formatNumber(g.exaggeration, g.exaggeration < 10 ? 1 : 0, 0)}×`;
    const summary = stats.valid
      ? `Perfil de ${formatStation(length, 2)}: elevación de ${fmtZ(stats.min, 1)} a ${fmtZ(stats.max, 1)} m, desnivel ${fmtZ(stats.relief, 1)} m, pendiente máxima ${fmtZ(stats.maxGrade, 1)} %. Exageración vertical ${exLabel}.`
      : "Perfil sin datos de elevación.";
    const tableStations = [...stationsEvery(labelEvery, length), ...(isMultiple(length, labelEvery) ? [] : [length])];

    render(container, html`
      <svg class="am-profile__svg" viewBox="0 0 ${g.W} ${g.H}" width="${g.W}" height="${g.H}" role="img" aria-label="${summary}">
        <g class="am-profile__grid">
          ${zs.map(z => html`<line x1="${M.left}" x2="${M.left + g.plotW}" y1="${g.y(z).toFixed(1)}" y2="${g.y(z).toFixed(1)}"/>`)}
          ${xs.map(s => html`<line class="${isMultiple(s, labelEvery) ? "is-major" : isMultiple(s, interval) ? "" : "is-minor"}" x1="${g.x(s).toFixed(1)}" x2="${g.x(s).toFixed(1)}" y1="${M.top}" y2="${bottom}"/>`)}
        </g>
        <g class="am-profile__pis">
          ${pis.slice(1, -1).map((p, i) => html`<line x1="${g.x(p.station).toFixed(1)}" x2="${g.x(p.station).toFixed(1)}" y1="${M.top}" y2="${bottom}"/><text x="${(g.x(p.station) + 3).toFixed(1)}" y="${M.top + 9}">PI ${i + 1}</text>`)}
        </g>
        <path class="am-profile__area" d="${area}" fill="${color}"/>
        <path class="am-profile__line" d="${line}" stroke="${color}"/>
        <g class="am-profile__axis">
          <line x1="${M.left}" x2="${M.left + g.plotW}" y1="${bottom}" y2="${bottom}"/>
          ${zs.map(z => html`<text class="is-y" x="${M.left - 6}" y="${(g.y(z) + 3).toFixed(1)}">${fmtZ(z, zDec)}</text>`)}
          ${xs.filter(s => isMultiple(s, labelEvery)).map(s => html`<text class="is-x" x="${g.x(s).toFixed(1)}" y="${bottom + 15}">${formatStation(s)}</text>`)}
        </g>
        <text class="am-profile__ex" x="${M.left + g.plotW - 4}" y="${M.top + 11}">${exLabel}</text>
        <g class="am-profile__track" hidden>
          <line y1="${M.top}" y2="${bottom}"/>
          <circle r="5" fill="${color}"/>
        </g>
        <rect class="am-profile__hit" x="${M.left}" y="0" width="${g.plotW}" height="${g.H}"/>
      </svg>
      <div class="am-profile__tip am-glass" role="status" hidden></div>
      <table class="visually-hidden">
        <caption>Elevación del terreno por cadenamiento</caption>
        <thead><tr><th scope="col">Cadenamiento</th><th scope="col">Elevación (m)</th></tr></thead>
        <tbody>${tableStations.map(s => { const z = elevationAtStation(state.samples, s); return html`<tr><td>${formatStation(s, 2)}</td><td>${z == null ? "sin dato" : fmtZ(z, 1)}</td></tr>`; })}</tbody>
      </table>`);
    if (tracked != null) setTracker(tracked);
  }

  /** Mueve el tracker de la gráfica a un cadenamiento (null lo oculta). Devuelve la elevación. */
  function setTracker(station) {
    tracked = station;
    const grp = container.querySelector(".am-profile__track");
    const tip = container.querySelector(".am-profile__tip");
    if (!grp || !geom) return null;
    if (station == null) { grp.setAttribute("hidden", ""); tip.hidden = true; return null; }
    const z = elevationAtStation(state.samples, station);
    const x = geom.x(station).toFixed(1);
    const [ln, dot] = grp.children;
    ln.setAttribute("x1", x); ln.setAttribute("x2", x);
    if (z == null) dot.setAttribute("hidden", "");
    else { dot.removeAttribute("hidden"); dot.setAttribute("cx", x); dot.setAttribute("cy", geom.y(z).toFixed(1)); }
    grp.removeAttribute("hidden");
    // Rótulo compartido: a la derecha del cursor, o a la izquierda si no cabe.
    tip.textContent = `Est. ${formatStation(station, 2)} · Elev. ${z == null ? "sin dato" : `${fmtZ(z, 1)} m`}`;
    tip.hidden = false;
    const left = geom.x(station) + 10;
    const flip = left + tip.offsetWidth > geom.W - 4;
    tip.style.left = `${flip ? geom.x(station) - 10 - tip.offsetWidth : left}px`;
    tip.style.top = `${M.top + 4}px`;
    return z;
  }

  function stationFromEvent(event) {
    const svg = container.querySelector("svg");
    if (!svg || !geom) return null;
    const rect = svg.getBoundingClientRect();
    const px = (event.clientX - rect.left) * (geom.W / rect.width);
    const s = (px - M.left) / geom.sx;
    return Math.min(state.length, Math.max(0, s));
  }

  // Mouse: el tracker sigue al puntero y se oculta al salir. Toque: tocar o arrastrar en horizontal
  // lo mueve (touch-action: pan-y deja el desplazamiento vertical) y se queda al levantar el dedo.
  const track = event => {
    if (!state || !event.target.closest?.(".am-profile__hit")) return;
    const s = stationFromEvent(event);
    onTrack(s, setTracker(s));
  };
  container.addEventListener("pointerdown", track);
  container.addEventListener("pointermove", event => { if (event.pointerType === "mouse" || event.buttons) track(event); });
  container.addEventListener("pointerleave", event => { if (state && event.pointerType === "mouse") { setTracker(null); onTrack(null, null); } });

  const resize = new ResizeObserver(() => { if (state) draw(); });
  resize.observe(container);

  return {
    /** Dibuja: { samples, length, interval, exaggeration (null = auto), pis, stats }. */
    set(next) { state = next ? { ...next } : null; draw(); },
    update(patch) { if (state) { Object.assign(state, patch); draw(); } },
    setTracker,
    get exaggeration() { return geom?.exaggeration ?? null; },
    clear() { state = null; geom = null; tracked = null; render(container, ""); }
  };
}
