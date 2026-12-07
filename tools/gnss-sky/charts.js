/*
 * Hand-built SVG charts for Cielo GNSS, following the dataviz skill:
 * one axis per chart (PDOP and satellite counts are separate charts), thin marks,
 * recessive grid, text in text inks, status bands always labeled, hover tooltips,
 * and a visually hidden table for screen readers.
 */
import { html, render } from "../../assets/js/core/dom.js";
import { SYSTEMS, SYSTEM_ORDER, shapePath } from "./systems.js";
import { pdopBand } from "./orbits.js";

const timeFormat = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });
const hourFormat = new Intl.DateTimeFormat("es-MX", { hour: "numeric" });
const dayTimeFormat = new Intl.DateTimeFormat("es-MX", { weekday: "short", hour: "numeric", minute: "2-digit" });

/* ---------- Shared tooltip ---------- */

let tooltip = null;
function showTooltip(content, x, y) {
  if (!tooltip) {
    tooltip = document.createElement("div");
    tooltip.className = "gs-tooltip";
    tooltip.setAttribute("role", "status");
    document.body.append(tooltip);
  }
  render(tooltip, content);
  tooltip.hidden = false;
  const box = tooltip.getBoundingClientRect();
  const left = Math.min(window.innerWidth - box.width - 8, Math.max(8, x + 14));
  const top = Math.max(8, y - box.height - 12);
  tooltip.style.transform = `translate(${left}px, ${top}px)`;
}
export function hideTooltip() { if (tooltip) tooltip.hidden = true; }

/** Wires hover/touch on an SVG: locate(clientX, clientY) returns tooltip content or null. */
function hoverLayer(svg, locate, onMove) {
  const handler = event => {
    const content = locate(event);
    if (content) showTooltip(content, event.clientX, event.clientY);
    else hideTooltip();
    onMove?.(event);
  };
  svg.addEventListener("pointermove", handler);
  svg.addEventListener("pointerdown", handler);
  svg.addEventListener("pointerleave", () => { hideTooltip(); onMove?.(null); });
}

const svgPoint = (svg, event) => {
  const box = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  return { x: (event.clientX - box.left) * vb.width / box.width, y: (event.clientY - box.top) * vb.height / box.height };
};

/* ---------- Sky plot ---------- */

/**
 * Polar plot: center = zenith, edge = horizon. Rings at 0°, 30°, 60° and a dashed ring at the
 * elevation mask. Satellites below the mask are faint; unhealthy ones are hollow.
 */
export function skyPlot(container, sky, { mask, systems, selectedId, onSelect }) {
  const size = 260, c = size / 2, R = 112;
  const radius = el => R * (90 - Math.max(0, el)) / 90;
  const items = sky.filter(item => item.el > 0 && systems.includes(item.entry.system));
  const point = item => {
    const r = radius(item.el), a = item.az * Math.PI / 180;
    return [c + r * Math.sin(a), c - r * Math.cos(a)];
  };
  render(container, html`
    <svg class="gs-sky" viewBox="0 0 ${size} ${size}" role="img" aria-label="Vista del cielo: ${items.filter(i => i.visible).length} satélites sobre la máscara de ${mask}°">
      <circle cx="${c}" cy="${c}" r="${R}" class="gs-sky__ring"/>
      <circle cx="${c}" cy="${c}" r="${radius(30)}" class="gs-sky__ring"/>
      <circle cx="${c}" cy="${c}" r="${radius(60)}" class="gs-sky__ring"/>
      <circle cx="${c}" cy="${c}" r="${radius(mask)}" class="gs-sky__mask"/>
      <path d="M${c} ${c - R}V${c + R}M${c - R} ${c}H${c + R}" class="gs-sky__axis"/>
      <text x="${c}" y="${c - R - 6}" class="gs-sky__cardinal">N</text>
      <text x="${c + R + 8}" y="${c + 4}" class="gs-sky__cardinal">E</text>
      <text x="${c}" y="${c + R + 14}" class="gs-sky__cardinal">S</text>
      <text x="${c - R - 8}" y="${c + 4}" class="gs-sky__cardinal">O</text>
      <text x="${c + 3}" y="${c - radius(mask) + 11}" class="gs-sky__label">${mask}°</text>
      ${items.map(item => {
        const [x, y] = point(item);
        const system = SYSTEMS[item.entry.system];
        const hollow = !item.healthy || !item.entry.active;
        return html`<g class="gs-sky__sat${item.visible ? "" : " is-low"}${item.entry.id === selectedId ? " is-selected" : ""}" data-id="${item.entry.id}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
          <circle r="11" class="gs-sky__hit"/>
          <path d="${shapePath(system.shape, 5)}" fill="${hollow ? "none" : system.color}" stroke="${system.color}" stroke-width="${hollow ? 1.6 : 1}"/>
          ${item.visible ? html`<text x="8" y="-6" class="gs-sky__prn">${item.entry.prn || ""}</text>` : ""}
        </g>`;
      })}
    </svg>`);
  const svg = container.querySelector("svg");
  svg.addEventListener("click", event => {
    const target = event.target.closest("[data-id]");
    if (target) onSelect?.(target.dataset.id);
  });
  hoverLayer(svg, event => {
    const target = event.target.closest?.("[data-id]");
    if (!target) return null;
    const item = items.find(i => i.entry.id === target.dataset.id);
    return item ? satTooltip(item) : null;
  });
}

export function satTooltip(item) {
  const status = !item.entry.active ? "Sin PRN asignado" : !item.healthy ? "Fuera de servicio" : item.visible ? "Visible" : "Bajo la máscara";
  return html`<strong>${SYSTEMS[item.entry.system].name} ${item.entry.prn || ""}</strong>
    <span>Elevación ${item.el.toFixed(0)}° · Azimut ${item.az.toFixed(0)}°</span><span>${status}</span>`;
}

/* ---------- Time axis helpers ---------- */

function timeTicks(start, end, x) {
  const ticks = [];
  const first = new Date(start);
  first.setMinutes(0, 0, 0);
  for (let t = first.getTime() + 3600e3; t < end; t += 3600e3) {
    if (new Date(t).getHours() % 6 === 0) ticks.push(t);
  }
  return ticks.map(t => html`<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="100%" class="gs-chart__grid"/>`);
}

function tickLabels(start, end, x, y) {
  const labels = [];
  const first = new Date(start);
  first.setMinutes(0, 0, 0);
  for (let t = first.getTime() + 3600e3; t < end; t += 3600e3) {
    if (new Date(t).getHours() % 6 === 0) labels.push(html`<text x="${x(t)}" y="${y}" class="gs-chart__tick">${hourFormat.format(t)}</text>`);
  }
  return labels;
}

/* ---------- PDOP forecast ---------- */

const PDOP_BANDS = [
  { id: "good", label: "Buena", from: 0, to: 2 },
  { id: "fair", label: "Aceptable", from: 2, to: 4 },
  { id: "bad", label: "Mala", from: 4, to: Infinity }
];

/** Line chart of PDOP over 24 h on top of labeled quality bands. cursor = time (ms) of the slider. */
export function pdopChart(container, samples, { cursor, onScrub }) {
  const W = 320, H = 132, left = 30, right = 62, top = 8, bottom = 22;
  const start = samples[0].t, end = samples.at(-1).t;
  const values = samples.map(s => s.dop?.pdop ?? null);
  const maxY = Math.min(8, Math.max(5, Math.ceil(Math.max(...values.filter(v => v != null)) + 0.5)));
  const x = t => left + (t - start) / (end - start) * (W - left - right);
  const y = v => top + (1 - Math.min(v, maxY) / maxY) * (H - top - bottom);
  let path = "", open = false;
  samples.forEach((s, i) => {
    if (values[i] == null) { open = false; return; }
    path += `${open ? "L" : "M"}${x(s.t).toFixed(1)} ${y(values[i]).toFixed(1)}`;
    open = true;
  });
  const cursorX = cursor ? x(Math.min(end, Math.max(start, cursor))) : null;
  render(container, html`
    <svg class="gs-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="PDOP pronosticado para las próximas 24 horas">
      ${PDOP_BANDS.map(band => html`<rect x="${left}" width="${W - left - right}" y="${y(Math.min(band.to, maxY))}" height="${y(band.from) - y(Math.min(band.to, maxY))}" class="gs-band gs-band--${band.id}"/>
        <text x="${W - right + 6}" y="${(y(band.from) + y(Math.min(band.to, maxY))) / 2 + 4}" class="gs-band__label gs-band__label--${band.id}">${band.label}</text>`)}
      <g>${timeTicks(start, end, x)}</g>
      ${[0, 2, 4].map(v => html`<text x="${left - 6}" y="${y(v) + 4}" class="gs-chart__tick gs-chart__tick--y">${v}</text>`)}
      <text x="${left - 6}" y="${top + 8}" class="gs-chart__tick gs-chart__tick--y">${maxY}</text>
      <path d="${path}" class="gs-chart__line"/>
      ${cursorX != null ? html`<line x1="${cursorX}" x2="${cursorX}" y1="${top}" y2="${H - bottom}" class="gs-chart__cursor"/>` : ""}
      <line class="gs-chart__hover" y1="${top}" y2="${H - bottom}" hidden/>
      ${tickLabels(start, end, x, H - 6)}
    </svg>
    ${dataTable(samples)}`);
  const svg = container.querySelector("svg");
  const hoverLine = svg.querySelector(".gs-chart__hover");
  const sampleAt = event => {
    const { x: px } = svgPoint(svg, event);
    const t = start + (px - left) / (W - left - right) * (end - start);
    if (t < start || t > end) return null;
    return samples[Math.round((t - start) / (end - start) * (samples.length - 1))];
  };
  hoverLayer(svg, event => {
    const s = sampleAt(event);
    if (!s) return null;
    hoverLine.setAttribute("x1", x(s.t));
    hoverLine.setAttribute("x2", x(s.t));
    hoverLine.hidden = false;
    const band = pdopBand(s.dop?.pdop);
    return html`<strong>${dayTimeFormat.format(s.t)}</strong><span>PDOP ${s.dop ? s.dop.pdop.toFixed(2) : "—"} · ${band.label}</span><span>${s.total} satélites utilizables</span>`;
  }, event => { if (!event) hoverLine.hidden = true; });
  svg.addEventListener("click", event => {
    const s = sampleAt(event);
    if (s) onScrub?.(s.t);
  });
}

/* ---------- Visible satellites per hour ---------- */

/** Stacked bars (one per hour) of usable satellites by system, fixed system order, 2 px gaps. */
export function countsChart(container, samples, { systems, cursor }) {
  const W = 320, H = 120, left = 30, right = 8, top = 8, bottom = 22;
  const hourly = samples.filter((_, i) => i % 12 === 0);
  const start = samples[0].t, end = samples.at(-1).t;
  const active = SYSTEM_ORDER.filter(id => systems.includes(id));
  const totals = hourly.map(s => active.reduce((sum, id) => sum + s.counts[id], 0));
  const maxY = Math.max(10, Math.ceil(Math.max(...totals) / 10) * 10);
  const slot = (W - left - right) / hourly.length;
  const barW = Math.max(3, slot - 3);
  const x = t => left + (t - start) / (end - start) * (W - left - right);
  const y = v => top + (1 - v / maxY) * (H - top - bottom);
  const cursorIndex = cursor ? Math.min(hourly.length - 1, Math.max(0, Math.floor((cursor - start) / 3600e3))) : -1;
  render(container, html`
    <svg class="gs-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Satélites utilizables por hora y por sistema">
      ${[0, maxY / 2, maxY].map(v => html`<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" class="gs-chart__grid"/>
        <text x="${left - 6}" y="${y(v) + 4}" class="gs-chart__tick gs-chart__tick--y">${v}</text>`)}
      ${hourly.map((s, i) => {
        let acc = 0;
        const bx = left + i * slot + (slot - barW) / 2;
        return html`<g class="gs-bar${i === cursorIndex ? " is-current" : ""}" data-index="${i}">
          <rect x="${left + i * slot}" y="${top}" width="${slot}" height="${H - top - bottom}" class="gs-bar__hit"/>
          ${active.map(id => {
            const v = s.counts[id];
            if (!v) return "";
            const y0 = y(acc), y1 = y(acc + v);
            acc += v;
            return html`<rect x="${bx.toFixed(1)}" y="${(y1 + 1).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, y0 - y1 - 2).toFixed(1)}" rx="1.5" fill="${SYSTEMS[id].color}"/>`;
          })}
        </g>`;
      })}
      ${tickLabels(start, end, x, H - 6)}
    </svg>`);
  const svg = container.querySelector("svg");
  hoverLayer(svg, event => {
    const target = event.target.closest?.("[data-index]");
    if (!target) return null;
    const s = hourly[Number(target.dataset.index)];
    return html`<strong>${dayTimeFormat.format(s.t)}</strong>${active.map(id => html`<span>${SYSTEMS[id].name}: ${s.counts[id]}</span>`)}<span>Total: ${active.reduce((sum, id) => sum + s.counts[id], 0)}</span>`;
  });
}

/* ---------- Kp ---------- */

export function kpLevel(kp) {
  if (kp >= 5) return { id: "storm", label: "Tormenta" };
  if (kp >= 4) return { id: "active", label: "Activo" };
  return { id: "quiet", label: "Tranquilo" };
}

/** Kp bars every 3 h: observed solid, forecast hatched; colored by status level with labels. */
export function kpChart(container, observed, predicted) {
  const series = [...observed.map(p => ({ ...p, predicted: false })), ...predicted.filter(p => p.tipo !== "observed").map(p => ({ ...p, predicted: true }))]
    .filter((p, i, all) => all.findIndex(q => q.hora === p.hora) === i)
    .slice(-40);
  const W = 320, H = 110, left = 22, right = 6, top = 8, bottom = 20;
  const maxY = 9;
  const slot = (W - left - right) / series.length;
  const barW = Math.max(2, slot - 2);
  const y = v => top + (1 - v / maxY) * (H - top - bottom);
  const nowIndex = series.findIndex(p => p.predicted);
  render(container, html`
    <svg class="gs-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Índice Kp observado y pronosticado">
      <defs><pattern id="kpHatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="4" fill="currentColor"/></pattern></defs>
      ${[0, 4, 5, 9].map(v => html`<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" class="gs-chart__grid${v === 5 ? " gs-chart__grid--storm" : ""}"/>
        <text x="${left - 5}" y="${y(v) + 4}" class="gs-chart__tick gs-chart__tick--y">${v}</text>`)}
      ${series.map((p, i) => {
        const level = kpLevel(p.kp);
        const h = Math.max(1.5, y(0) - y(p.kp));
        return html`<g class="gs-kp gs-kp--${level.id}" data-index="${i}">
          <rect x="${left + i * slot}" y="${top}" width="${slot}" height="${H - top - bottom}" class="gs-bar__hit"/>
          <rect x="${(left + i * slot + (slot - barW) / 2).toFixed(1)}" y="${(y(0) - h).toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" class="gs-kp__bar${p.predicted ? " is-predicted" : ""}"/>
        </g>`;
      })}
      ${nowIndex > 0 ? html`<line x1="${left + nowIndex * slot}" x2="${left + nowIndex * slot}" y1="${top}" y2="${H - bottom}" class="gs-chart__cursor"/>
        <text x="${left + nowIndex * slot + 4}" y="${H - 6}" class="gs-chart__tick gs-chart__tick--start">Pronóstico →</text>` : ""}
      <text x="${left}" y="${H - 6}" class="gs-chart__tick gs-chart__tick--start">Hace 3 días</text>
    </svg>`);
  const svg = container.querySelector("svg");
  hoverLayer(svg, event => {
    const target = event.target.closest?.("[data-index]");
    if (!target) return null;
    const p = series[Number(target.dataset.index)];
    return html`<strong>${dayTimeFormat.format(new Date(p.hora))}</strong><span>Kp ${p.kp.toFixed(1)} · ${kpLevel(p.kp).label}</span><span>${p.predicted ? "Pronóstico" : "Observado"}</span>`;
  });
}

/* ---------- Accessible data table ---------- */

function dataTable(samples) {
  const hourly = samples.filter((_, i) => i % 12 === 0);
  return html`<table class="visually-hidden"><caption>Pronóstico por hora</caption>
    <thead><tr><th>Hora</th><th>PDOP</th>${SYSTEM_ORDER.map(id => html`<th>${SYSTEMS[id].name}</th>`)}</tr></thead>
    <tbody>${hourly.map(s => html`<tr><td>${timeFormat.format(s.t)}</td><td>${s.dop ? s.dop.pdop.toFixed(2) : "—"}</td>${SYSTEM_ORDER.map(id => html`<td>${s.counts[id]}</td>`)}</tr>`)}</tbody></table>`;
}
