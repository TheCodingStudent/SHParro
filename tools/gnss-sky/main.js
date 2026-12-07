/*
 * Cielo GNSS: where the GNSS satellites are, what the device's location sees, the DOP now
 * and over the next 24 h, GPS notices and space weather. Plan: docs/plan-satelites.md.
 *
 * Location: the device's own GPS (so in Ciudad Juárez the phone computes for Ciudad Juárez).
 * Fallback: Chihuahua, Chihuahua, clearly labeled. "Desde JARVIS" repeats it for the server.
 */
import { $, $$, html, raw, render } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { toast } from "../../assets/js/core/ui.js";
import { hubAvailable, hubJson } from "../../assets/js/core/hub.js";
import { SYSTEMS, SYSTEM_ORDER, glyph } from "./systems.js";
import { buildCatalog, skyAt, dop, countBySystem, pdopBand, orbitTrack } from "./orbits.js";
import { createGlobe, buildTexture } from "./globe.js";
import { skyPlot, pdopChart, countsChart, kpChart, kpLevel, hideTooltip } from "./charts.js";

const FALLBACK = { lat: 28.6353, lon: -106.0889, height: 1430, label: "Chihuahua, Chihuahua", source: "fallback" };
const CELESTRAK = "https://celestrak.org/NORAD/elements/gp.php";
const GROUPS = { GPS: "gps-ops", GLONASS: "glo-ops", Galileo: "galileo", BeiDou: "beidou" };
const STEP_MS = 5 * 60000;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  hub: false,
  elements: null,
  catalog: [],
  unhealthy: new Set(),
  notices: null,
  space: null,
  observer: { ...FALLBACK, label: "Obteniendo ubicación…" },
  server: null,
  mask: 15,
  systems: [...SYSTEM_ORDER],
  live: true,
  forecastStart: Date.now(),
  timeOffset: 0, // minutes from forecastStart when not live
  samples: null,
  selectedId: null,
  picking: false,
  sky: []
};

const timeFormat = new Intl.DateTimeFormat("es-MX", { weekday: "short", hour: "numeric", minute: "2-digit" });
const shortTime = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });

const currentTime = () => state.live ? new Date() : new Date(state.forecastStart + state.timeOffset * 60000);
const setStatus = text => render($("#sceneStatus"), text ? html`<span class="sp-spinner" aria-hidden="true"></span><span>${text}</span>` : "");

/* ---------- Data ---------- */

async function loadElements() {
  if (state.hub) return hubJson("/espacio/elementos");
  // Outside JARVIS: CelesTrak allows CORS. Galileo and GLONASS PRNs need JARVIS (IGS metadata).
  const entries = await Promise.all(Object.entries(GROUPS).map(async ([system, group]) => {
    const response = await fetch(`${CELESTRAK}?GROUP=${group}&FORMAT=json`);
    if (!response.ok) throw new Error(`CelesTrak respondió ${response.status}`);
    return [system, await response.json()];
  }));
  return { sistemas: Object.fromEntries(entries) };
}

async function loadSpaceWeather() {
  if (state.hub) return hubJson("/espacio/clima");
  const response = await fetch("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json");
  const kp = (await response.json()).slice(-24).map(x => ({ hora: `${x.time_tag}Z`, kp: Number(x.Kp) }));
  const last = kp.at(-1)?.kp ?? 0;
  const nivel = last >= 7 ? "alto" : last >= 5 ? "medio" : last >= 4 ? "moderado" : "bajo";
  return { kp, kp_pronostico: [], riesgo_rtk: { nivel, texto: "Estimado con el último Kp (sin JARVIS no hay pronóstico).", kp_max_24h: last } };
}

/* ---------- Location ---------- */

function setObserver(observer) {
  state.observer = observer;
  globe?.setObserver(observer);
  renderLocationLabel();
  update();
  requestForecast();
}

function renderLocationLabel() {
  const o = state.observer;
  const button = $("#locationButton");
  button.classList.toggle("gs-pill--warning", o.source === "fallback");
  $("#locationLabel").textContent = o.label;
  button.title = `${o.lat.toFixed(4)}, ${o.lon.toFixed(4)}`;
  $("#systemsCaption").textContent = o.source === "fallback"
    ? "No compartiste tu ubicación: se calcula para Chihuahua, Chihuahua."
    : `Satélites sobre la máscara de ${state.mask}° desde ${o.source === "gps" ? "tu ubicación" : o.label}.`;
}

function locateDevice({ announce = false } = {}) {
  if (!navigator.geolocation) {
    setObserver({ ...FALLBACK });
    return;
  }
  navigator.geolocation.getCurrentPosition(position => {
    const { latitude, longitude, altitude, accuracy } = position.coords;
    setObserver({ lat: latitude, lon: longitude, height: altitude ?? 0, label: `Mi ubicación (±${Math.round(accuracy)} m)`, source: "gps" });
    globe?.focus(latitude, longitude, 4.6);
    if (announce) toast("Ubicación del dispositivo actualizada.", { tone: "success" });
  }, () => {
    setObserver({ ...FALLBACK });
    if (announce) toast("No se pudo obtener la ubicación del dispositivo; se usa Chihuahua.", { tone: "danger" });
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

/* ---------- Forecast (Web Worker) ---------- */

const worker = new Worker(new URL("./forecast-worker.js", import.meta.url), { type: "module" });
let requestId = 0;
let elementsSent = false;
const pending = new Map();

function runForecast(observer) {
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({
      id,
      elements: elementsSent ? null : state.elements,
      observer,
      start: state.forecastStart,
      mask: state.mask,
      systems: state.systems,
      unhealthy: [...state.unhealthy]
    });
    elementsSent = true;
  });
}

worker.addEventListener("message", event => {
  const { id, samples, error } = event.data;
  const job = pending.get(id);
  pending.delete(id);
  if (error) job?.reject(new Error(error));
  else job?.resolve(samples);
});

let forecastTimer = 0;
function requestForecast() {
  if (!state.catalog.length) return;
  clearTimeout(forecastTimer);
  forecastTimer = setTimeout(async () => {
    $("#forecastStatus").textContent = "Calculando…";
    const observer = state.observer;
    try {
      const samples = await runForecast(observer);
      if (observer !== state.observer) return; // the location changed meanwhile
      state.samples = samples;
      renderForecast();
      $("#forecastStatus").textContent = `cada 5 min · desde ${shortTime.format(state.forecastStart)}`;
    } catch (error) {
      $("#forecastStatus").textContent = "No se pudo calcular el pronóstico.";
      console.warn(error);
    }
    renderServer();
  }, 150);
}

/* ---------- Rendering ---------- */

function renderSystems(counts) {
  render($("#systemsList"), SYSTEM_ORDER.map(id => {
    const total = state.catalog.filter(e => e.system === id && e.active).length;
    const on = state.systems.includes(id);
    return html`<li class="gs-system${on ? "" : " is-off"}">
      ${raw(glyph(id, 18))}
      <span class="gs-system__name">${SYSTEMS[id].name}<small>${SYSTEMS[id].prefix}</small></span>
      <span class="gs-system__count">${counts[id]}<small> / ${total}</small></span>
    </li>`;
  }));
}

function renderDop(result, sky) {
  const band = pdopBand(result?.pdop);
  const usable = sky.filter(item => item.usable).length;
  render($("#dopNow"), html`
    <div class="gs-dop__hero"><span>PDOP</span><strong>${result ? result.pdop.toFixed(2) : "—"}</strong></div>
    <span class="gs-dop__band" data-band="${band.id}">${band.label} · ${usable} satélites</span>
    <span class="gs-dop__parts">${result ? `HDOP ${result.hdop.toFixed(2)} · VDOP ${result.vdop.toFixed(2)} · GDOP ${result.gdop.toFixed(2)}` : "Geometría insuficiente"}</span>`);
}

function renderForecast() {
  const samples = state.samples;
  if (!samples?.length) return;
  const cursor = currentTime().getTime();
  pdopChart($("#pdopChart"), samples, { cursor, onScrub: t => setTime(t) });
  countsChart($("#countsChart"), samples, { systems: state.systems, cursor });
  render($("#countsLegend"), SYSTEM_ORDER.filter(id => state.systems.includes(id)).map(id => html`<span>${raw(glyph(id, 12))}${SYSTEMS[id].name}</span>`));

  const pdops = samples.map(s => s.dop?.pdop ?? Infinity);
  const bad = samples.filter((s, i) => pdops[i] > 4);
  const fair = samples.filter((s, i) => pdops[i] >= 2 && pdops[i] <= 4);
  const best = samples[pdops.indexOf(Math.min(...pdops))];
  const counts = samples.map(s => s.total);
  let summary;
  if (!bad.length && !fair.length) summary = `Geometría buena todo el día (PDOP máx. ${Math.max(...pdops).toFixed(2)}).`;
  else if (bad.length) summary = `${windowsText(bad)} con geometría mala (PDOP > 4). Mejor momento: ${timeFormat.format(best.t)}.`;
  else summary = `${windowsText(fair)} con geometría solo aceptable. Mejor momento: ${timeFormat.format(best.t)}.`;
  $("#forecastSummary").textContent = `${summary} Entre ${Math.min(...counts)} y ${Math.max(...counts)} satélites utilizables.`;
}

/** Groups consecutive samples into "de 14:05 a 15:20" style ranges. */
function windowsText(samples) {
  const ranges = [];
  for (const s of samples) {
    const last = ranges.at(-1);
    if (last && s.t - last.end <= STEP_MS) last.end = s.t;
    else ranges.push({ start: s.t, end: s.t });
  }
  const text = ranges.slice(0, 3).map(r => r.start === r.end ? shortTime.format(r.start) : `de ${shortTime.format(r.start)} a ${shortTime.format(r.end)}`).join(", ");
  return (ranges.length > 3 ? `${text} y ${ranges.length - 3} más` : text).replace(/^./, c => c.toUpperCase());
}

function renderNotices() {
  const container = $("#notices");
  if (!state.hub) {
    render(container, html`<p class="gs-caption">Los avisos de NAVCEN solo están disponibles dentro de JARVIS.</p>`);
    return;
  }
  const data = state.notices;
  if (!data) {
    render(container, html`<p class="gs-caption">No se pudieron leer los avisos de NAVCEN.</p>`);
    return;
  }
  const relevant = data.avisos.filter(a => a.prn && a.seccion !== "general").slice(0, 5);
  const now = new Date().toISOString();
  const typeText = { FCSTSUMM: "Mantenimiento terminado", FCSTDV: "Mantenimiento programado", FCSTMX: "Mantenimiento programado", FCSTEXTD: "Mantenimiento extendido", UNUSUFN: "Fuera de servicio hasta nuevo aviso", UNUSABLE: "Fuera de servicio", DECOM: "Dado de baja", USABINIT: "En servicio por primera vez", LAUNCH: "Lanzamiento" };
  render(container, html`
    ${data.fuera_de_servicio.length
      ? html`<p class="gs-caption">Fuera de servicio ahora: <strong>${data.fuera_de_servicio.map(p => `G${String(p).padStart(2, "0")}`).join(", ")}</strong> (excluidos del DOP).</p>`
      : html`<p class="gs-ok">Los ${data.prns_activos.length} satélites GPS están en servicio.</p>`}
    ${relevant.map(a => {
      const active = a.inicio && a.inicio <= now && (!a.fin || a.fin >= now);
      return html`<div class="gs-notice${active ? " gs-notice--now" : ""}">
        <strong>G${String(a.prn).padStart(2, "0")} · ${typeText[a.tipo] || a.tipo}</strong>
        <span>${a.inicio ? timeFormat.format(new Date(a.inicio)) : "—"}${a.fin ? ` → ${timeFormat.format(new Date(a.fin))}` : ""}</span>
        <span>NANU ${a.nanu}</span>
      </div>`;
    })}
    <p class="gs-caption">Fuente: NAVCEN (USCG). GLONASS, Galileo y BeiDou no publican avisos en un formato equivalente.</p>`);
}

function renderSpace() {
  const data = state.space;
  if (!data) {
    $("#riskText").textContent = "No se pudo consultar el clima espacial.";
    return;
  }
  const risk = data.riesgo_rtk;
  const badge = $("#riskBadge");
  badge.dataset.level = risk.nivel;
  badge.textContent = `Riesgo RTK ${risk.nivel}`;
  $("#riskText").textContent = `${risk.texto} Kp máximo próximas 24 h: ${risk.kp_max_24h.toFixed(1)}.`;
  kpChart($("#kpChart"), data.kp, data.kp_pronostico || []);
  render($("#kpLegend"), ["quiet", "active", "storm"].map(id => html`<span class="gs-kp--${id}"><i class="gs-swatch"></i>${kpLevel(id === "quiet" ? 0 : id === "active" ? 4 : 5).label}</span>`).concat(
    data.kp_pronostico?.length ? [html`<span class="gs-kp--quiet"><i class="gs-swatch gs-swatch--hatch"></i>Pronóstico</span>`] : []));
  const wind = data.viento_solar;
  render($("#solarWind"), wind ? html`<dt>Viento solar</dt><dd>${wind.proton_speed} km/s</dd><dt>Campo magnético Bz</dt><dd>${wind.bz_gsm} nT</dd>
    <dt>Escalas NOAA hoy</dt><dd>R${data.escalas?.["0"]?.R?.Scale ?? "—"} S${data.escalas?.["0"]?.S?.Scale ?? "—"} G${data.escalas?.["0"]?.G?.Scale ?? "—"}</dd>` : "");
}

function renderServer() {
  const server = state.server;
  if (!server) return;
  $("#serverWindow").hidden = false;
  const date = currentTime();
  const sky = skyAt(state.catalog, server, date, { mask: state.mask, systems: state.systems, unhealthy: state.unhealthy });
  const result = dop(sky);
  const mine = dop(state.sky);
  $("#serverCaption").textContent = `${server.label} · mismo instante y máscara.`;
  const cell = (title, value, detail) => html`<div class="gs-compare__cell"><span>${title}</span><strong>${value}</strong><small>${detail}</small></div>`;
  render($("#serverCompare"), [
    cell("JARVIS · PDOP", result ? result.pdop.toFixed(2) : "—", `${pdopBand(result?.pdop).label} · ${result?.used ?? 0} satélites`),
    cell(state.observer.source === "server" ? "Vista actual" : "Tú · PDOP", mine ? mine.pdop.toFixed(2) : "—", `${pdopBand(mine?.pdop).label} · ${mine?.used ?? 0} satélites`)
  ]);
}

function renderSatCard() {
  const card = $("#satCard");
  const item = state.sky.find(i => i.entry.id === state.selectedId);
  if (!item) {
    card.hidden = true;
    globe?.setTrack(null);
    return;
  }
  const { entry } = item;
  const status = !entry.active ? "Sin PRN asignado (no se usa en el DOP)" : !item.healthy ? "Fuera de servicio según NAVCEN" : item.visible ? "Visible desde tu ubicación" : `Bajo la máscara de ${state.mask}°`;
  render(card, html`
    <div class="gs-card__head">${raw(glyph(entry.system, 22, { hollow: !entry.active || !item.healthy }))}
      <h2 id="satCardTitle">${SYSTEMS[entry.system].name} ${entry.prn || ""}</h2>
      <button class="gs-card__close" type="button" aria-label="Cerrar">${icon("x")}</button></div>
    <dl class="gs-facts">
      <dt>Nombre</dt><dd>${entry.name}</dd>
      <dt>Elevación · azimut</dt><dd>${item.el.toFixed(1)}° · ${item.az.toFixed(1)}°</dd>
      <dt>Altitud</dt><dd>${Math.round(item.pos.altKm).toLocaleString("es-MX")} km</dd>
      <dt>Subpunto</dt><dd>${item.pos.lat.toFixed(2)}, ${item.pos.lng.toFixed(2)}</dd>
      <dt>NORAD</dt><dd>${entry.id}</dd>
      <dt>Elementos del</dt><dd>${new Date(`${entry.epoch}Z`).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" })}</dd>
    </dl>
    <p class="gs-caption">${status}</p>`);
  card.hidden = false;
  card.querySelector(".gs-card__close").addEventListener("click", () => selectSatellite(null));
}

function selectSatellite(id) {
  state.selectedId = state.selectedId === id ? null : id;
  const entry = state.catalog.find(e => e.id === state.selectedId);
  globe?.setTrack(entry ? orbitTrack(entry, currentTime()) : null, entry ? SYSTEMS[entry.system].color : null);
  update();
}

/* ---------- Main update ---------- */

function update() {
  if (!state.catalog.length) return;
  const date = currentTime();
  const sky = skyAt(state.catalog, state.observer, date, { mask: state.mask, systems: state.systems, unhealthy: state.unhealthy });
  state.sky = sky;
  globe?.updateSatellites(sky, { selectedId: state.selectedId, systems: state.systems });
  const result = dop(sky);
  renderSystems(countBySystem(sky));
  skyPlot($("#skyPlot"), sky, { mask: state.mask, systems: state.systems, selectedId: state.selectedId, onSelect: selectSatellite });
  renderDop(result, sky);
  $("#skyTime").textContent = state.live ? "en vivo" : timeFormat.format(date);
  $("#timeLabel").textContent = state.live ? `Ahora · ${shortTime.format(date)}` : timeFormat.format(date);
  if (!state.selectedId) $("#satCard").hidden = true;
  else renderSatCard();
}

function setTime(t) {
  const offset = Math.round((t - state.forecastStart) / 60000);
  state.live = offset <= 0;
  state.timeOffset = Math.max(0, Math.min(24 * 60, offset));
  $("#timeSlider").value = Math.round(state.timeOffset / 5);
  $("#nowButton").setAttribute("aria-pressed", String(state.live));
  update();
  renderForecast();
  renderServer();
}

/* ---------- Controls ---------- */

function renderToggles() {
  render($("#systemToggles"), SYSTEM_ORDER.map(id => html`<button class="gs-chip" type="button" data-system="${id}" aria-pressed="${state.systems.includes(id)}" title="${SYSTEMS[id].name}">${raw(glyph(id, 14))}<span>${SYSTEMS[id].prefix}</span></button>`));
}

$("#systemToggles").addEventListener("click", event => {
  const chip = event.target.closest("[data-system]");
  if (!chip) return;
  const id = chip.dataset.system;
  const next = state.systems.includes(id) ? state.systems.filter(s => s !== id) : [...state.systems, id];
  if (!next.length) return;
  state.systems = SYSTEM_ORDER.filter(s => next.includes(s));
  renderToggles();
  update();
  requestForecast();
});

$$("[data-mask]").forEach(button => button.addEventListener("click", () => {
  state.mask = Number(button.dataset.mask);
  $$("[data-mask]").forEach(b => b.setAttribute("aria-pressed", String(b === button)));
  renderLocationLabel();
  update();
  requestForecast();
}));

$("#timeSlider").addEventListener("input", event => setTime(state.forecastStart + Number(event.target.value) * STEP_MS));
$("#nowButton").addEventListener("click", () => setTime(state.forecastStart));

const menu = $("#locationMenu");
const toggleMenu = open => {
  menu.hidden = !open;
  $("#locationButton").setAttribute("aria-expanded", String(open));
};
$("#locationButton").addEventListener("click", () => toggleMenu(menu.hidden));
menu.addEventListener("click", event => {
  const option = event.target.closest("[data-location]")?.dataset.location;
  if (!option) return;
  toggleMenu(false);
  if (option === "gps") locateDevice({ announce: true });
  else if (option === "server") {
    if (!state.server) { toast("La ubicación del servidor solo está disponible dentro de JARVIS.", { tone: "danger" }); return; }
    setObserver({ ...state.server, source: "server" });
    globe?.focus(state.server.lat, state.server.lon, 4.6);
  } else {
    state.picking = true;
    toast("Toca un punto del globo para calcular desde ahí.");
  }
});
document.addEventListener("pointerdown", event => {
  if (!menu.hidden && !event.target.closest(".gs-location")) toggleMenu(false);
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  toggleMenu(false);
  hideTooltip();
  if (state.selectedId) selectSatellite(null);
});

/* ---------- Startup ---------- */

let globe = null;

async function start() {
  state.hub = await hubAvailable();
  try {
    globe = createGlobe($("#globe"), {
      reducedMotion,
      onSatClick: selectSatellite,
      onPick: ({ lat, lng }) => {
        if (!state.picking) return;
        state.picking = false;
        setObserver({ lat, lon: lng, height: 0, label: `Punto ${lat.toFixed(3)}, ${lng.toFixed(3)}`, source: "picked" });
      }
    });
    const resize = () => {
      const box = $("#globe").getBoundingClientRect();
      globe.resize(box.width, box.height);
    };
    new ResizeObserver(resize).observe($("#globe"));
    buildTexture().then(texture => { if (texture) globe.setTexture(texture.url); }).catch(() => {});
  } catch (error) {
    console.warn("Globo no disponible", error);
  }

  renderToggles();
  locateDevice();

  try {
    state.elements = await loadElements();
    state.catalog = buildCatalog(state.elements);
    setStatus("");
  } catch (error) {
    setStatus("");
    render($("#sceneStatus"), html`${icon("x-circle")}<span>No se pudieron cargar las órbitas: ${error.message}</span>`);
    return;
  }

  const [notices, space, server] = await Promise.allSettled([
    state.hub ? hubJson("/espacio/avisos") : Promise.resolve(null),
    loadSpaceWeather(),
    state.hub ? hubJson("/ajustes/ubicacion") : Promise.resolve(null)
  ]);
  state.notices = notices.status === "fulfilled" ? notices.value : null;
  state.unhealthy = new Set((state.notices?.fuera_de_servicio || []).map(prn => `G${String(prn).padStart(2, "0")}`));
  state.space = space.status === "fulfilled" ? space.value : null;
  if (server.status === "fulfilled" && server.value) {
    state.server = { lat: server.value.lat, lon: server.value.lon, height: 0, label: `JARVIS · ${server.value.nombre}` };
  }

  renderNotices();
  renderSpace();
  update();
  requestForecast();

  // Live loop: positions every second; the forecast window rolls forward every 30 minutes.
  setInterval(() => { if (!document.hidden && state.live) update(); }, 1000);
  setInterval(() => {
    if (!state.live) return;
    state.forecastStart = Date.now();
    requestForecast();
  }, 30 * 60000);
  document.addEventListener("visibilitychange", () => (document.hidden ? globe?.pause() : globe?.resume()));
}

start();
