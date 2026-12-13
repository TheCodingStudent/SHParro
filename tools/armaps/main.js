/*
 * ArMAPS: Leaflet map with basemaps, WMS/WMTS overlays, layer search, place search and GPS.
 * Layer and basemap definitions live in layers.js.
 */
import { $, $$, html, raw, render, on } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { initTheme } from "../../assets/js/core/theme.js";
import { setStatus, toast } from "../../assets/js/core/ui.js";
import { matchesQuery } from "../../assets/js/core/format.js";
import { CATALOG, BASEMAPS, INEGI_WMS, INEGI_MDM61_WMS } from "./layers.js";
import { hubAvailable, hubUrl, hubJson } from "../../assets/js/core/hub.js";
import { loadStations, RGNA_FRAME_LABEL } from "./rgna.js";
import { createStationPanel } from "./station-panel.js";
import { readGeoFile } from "./files.js";
import { fetchDem, paintDem, sampleDem, x3857ToLon, y3857ToLat, DEM_HANDOFF_KEY, DEM_CHANNEL } from "../../assets/js/core/dem.js";
import { readBilZip } from "../../assets/js/core/bil.js";
import { fetchCartaBytes, isCached } from "../../assets/js/core/carta-cache.js";
import { createMeasureTool } from "./measure.js";
import { createProfileTool } from "./profile.js";

initTheme();

const MEXICO_CENTER = [23.8, -102.5];
const MOBILE_MEXICO_CENTER = [23.6345, -102.5528];
const MOBILE = window.matchMedia("(max-width: 760px)");
const STATE_BADGES = {
  loading: html`<span class="sp-badge sp-badge--warning sp-badge--dot">Cargando</span>`,
  visible: html`<span class="sp-badge sp-badge--success sp-badge--dot">Visible</span>`,
  error: html`<span class="sp-badge sp-badge--danger sp-badge--dot">Sin respuesta</span>`,
  zoom: html`<span class="sp-badge">Acércate</span>`
};

/* ---------- Map ---------- */

const map = L.map("map", { center: MEXICO_CENTER, zoom: 5, minZoom: 3, zoomControl: false, attributionControl: true });
if (MOBILE.matches) map.setView(MOBILE_MEXICO_CENTER, 5.25, { animate: false });
map.createPane("overlays").style.zIndex = 450;
map.createPane("userFiles").style.zIndex = 460; // archivos del usuario, sobre los WMS
map.createPane("dem").style.zIndex = 420;        // relieve del CEM, debajo de los WMS y los archivos
map.createPane("tools").style.zIndex = 620;      // trazos de medir/perfil, sobre los marcadores
map.getPane("dem").style.pointerEvents = "none";
L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);

/* ---------- Catalog model ---------- */

const layersById = new Map();
const active = new Map(); // id → { leaflet, state }
let overlayOpacity = 1;

function indexCatalog() {
  CATALOG.forEach(source => source.groups.forEach(group => group.layers.forEach(layer => {
    layer.source = source.source;
    layer.group = group.name;
    layersById.set(layer.id, layer);
  })));
}

const serviceType = layer => layer.kind === "rgna" ? "Puntos" : layer.wmts ? "WMTS" : "WMS";
const serviceText = layer => layer.kind === "rgna" ? "puntos estaciones inegi" : `${layer.wms || layer.wmts || INEGI_WMS} ${layer.layer || ""} ${layer.wmts ? "wmts teselada" : "wms servicio mapa web"}`;
const haystack = layer => `${layer.title} ${layer.keywords || ""} ${layer.source} ${layer.group} ${serviceText(layer)}`;

/* ---------- Catalog rendering ---------- */

function layerRow(layer) {
  if (layer.unavailable) {
    return html`<div class="am-layer is-unavailable" data-layer-row="${layer.id}" title="${layer.unavailable}">
      <input type="checkbox" disabled aria-label="${layer.title}: ${layer.unavailable}">
      <span>${layer.title}</span>
      <span class="am-layer__meta"><span class="sp-badge">${layer.unavailable}</span></span>
    </div>`;
  }
  const current = active.get(layer.id);
  return html`<label class="am-layer" data-layer-row="${layer.id}">
    <input type="checkbox" data-layer-id="${layer.id}" ${current ? "checked" : ""}>
    <span>${layer.title}</span>
    <span class="am-layer__meta" data-layer-state="${layer.id}">${current ? STATE_BADGES[current.state] : html`<span class="sp-badge">${serviceType(layer)}</span>`}</span>
  </label>`;
}

function groupBody(group) {
  if (group.dynamic === "mdm61") {
    return html`<div class="sp-status am-service" id="mdm61Status" data-tone="busy">${html`<span class="sp-spinner" aria-hidden="true"></span>`}<span>Comprobando el servicio de INEGI…</span></div>
      <div class="am-group__list" id="mdm61List">${group.layers.map(layerRow)}</div>`;
  }
  return group.layers.map(layerRow);
}

function renderCatalog() {
  render($("#catalog"), CATALOG.map((source, sourceIndex) => html`
    <details class="sp-disclosure am-source" data-source="${source.source}" ${sourceIndex === 0 ? "open" : ""}>
      <summary>${icon("chevron-right", "sp-disclosure__chevron")}<span>${source.source}</span></summary>
      <div class="am-source__body">
        ${source.groups.map(group => html`
          <details class="sp-disclosure am-group" data-group="${group.name}">
            <summary>${icon("chevron-right", "sp-disclosure__chevron")}<span>${group.name}</span></summary>
            <div class="am-group__body">${groupBody(group)}</div>
          </details>`)}
      </div>
    </details>`));
}

function renderActive() {
  const count = active.size;
  $("#activeCount").textContent = count;
  $("#activeBadge").textContent = count;
  $("#activeBadge").hidden = !count;
  $("#activeSection").hidden = !count;
  render($("#activeList"), [...active].map(([id, entry]) => html`
    <li class="am-active__item">
      <span title="${layersById.get(id).title}">${layersById.get(id).title}</span>
      ${STATE_BADGES[entry.state]}
      ${(layersById.get(id).kind === "file" || layersById.get(id).kind === "dem") && entry.bounds ? html`<button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" type="button" data-zoom-layer="${id}" aria-label="Ir a ${layersById.get(id).title}">${icon("locate")}</button>` : ""}
      <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" type="button" data-remove-layer="${id}" aria-label="Quitar ${layersById.get(id).title}">${icon("x")}</button>
    </li>`));
  renderLegend();
}

function updateLayerState(id, state) {
  const entry = active.get(id);
  if (!entry || entry.state === state) return;
  entry.state = state;
  const badge = document.querySelector(`[data-layer-state="${CSS.escape(id)}"]`);
  if (badge) render(badge, STATE_BADGES[state]);
  renderActive();
}

/* ---------- Overlays ---------- */

function yesterday() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function createOverlay(layer) {
  const common = { opacity: overlayOpacity, keepBuffer: 2, updateWhenIdle: true, pane: "overlays" };
  if (layer.wmts) return L.tileLayer(layer.wmts.replace("{time}", yesterday()), common);
  const url = layer.wms || INEGI_WMS;
  return L.tileLayer.wms(url, {
    ...common,
    layers: layer.layer,
    format: layer.format || "image/png",
    transparent: layer.transparent !== false,
    version: layer.version || "1.3.0",
    crs: layer.crs === "EPSG:4326" ? L.CRS.EPSG4326 : L.CRS.EPSG3857,
    ...(layer.minZoom ? { minZoom: layer.minZoom } : {}),
    ...(layer.sld ? { sld_body: layer.sld } : {}),
    ...(url.includes("gibs.earthdata.nasa.gov") ? { time: yesterday() } : {})
  });
}

function enableLayer(id) {
  const layer = layersById.get(id);
  if (!layer || active.has(id) || layer.unavailable) return;
  const entry = { leaflet: null, state: map.getZoom() < layer.minZoom ? "zoom" : "loading", loaded: 0, failed: 0, retry: null };
  active.set(id, entry);
  if (layer.kind === "rgna") {
    entry.leaflet = createRgnaOverlay(layer, entry).addTo(map);
    syncCheckboxes(id, true);
    renderActive();
    return;
  }
  const leaflet = entry.leaflet = createOverlay(layer);
  leaflet.on("tileload", () => {
    entry.loaded += 1;
    entry.failed = 0;
    updateLayerState(id, "visible");
  });
  leaflet.on("tileerror", () => {
    entry.failed += 1;
    if (entry.loaded === 0 && entry.failed >= 2) {
      updateLayerState(id, "error");
      entry.retry ||= window.setTimeout(() => {
        entry.retry = null;
        if (active.get(id) === entry) leaflet.redraw();
      }, 15000);
    }
  });
  leaflet.addTo(map);
  syncCheckboxes(id, true);
  renderActive();
}

map.on("zoomend", () => active.forEach((entry, id) => {
  const { minZoom } = layersById.get(id);
  if (!minZoom) return;
  if (map.getZoom() < minZoom) updateLayerState(id, "zoom");
  else if (entry.state === "zoom") updateLayerState(id, "loading");
}));

function disableLayer(id) {
  const entry = active.get(id);
  if (!entry) return;
  const layer = layersById.get(id);
  window.clearTimeout(entry.retry);
  if (typeof entry.dem?.sample === "function") window.setTimeout(() => demsChanged()); // el perfil puede cambiar de fuente
  if (entry.leaflet) map.removeLayer(entry.leaflet); // un DEM puede seguir descargando (leaflet aún null)
  if (layer.kind === "rgna") forgetRgnaMarkers(entry.leaflet);
  active.delete(id);
  if (layer.kind === "file" || layer.kind === "dem") { layersById.delete(id); renderActive(); return; } // no están en el catálogo
  syncCheckboxes(id, false);
  const badge = document.querySelector(`[data-layer-state="${CSS.escape(id)}"]`);
  if (badge) render(badge, html`<span class="sp-badge">${serviceType(layer)}</span>`);
  renderActive();
}

function syncCheckboxes(id, checked) {
  $$(`input[data-layer-id="${CSS.escape(id)}"]`).forEach(input => { input.checked = checked; });
}

/* ---------- Archivos del usuario (KMZ/KML) ---------- */

const accentColor = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#3f4aa0";
let fileSeq = 0;

function featureStyle(feature) {
  const s = feature.properties?.style || {};
  const accent = accentColor();
  return {
    color: s.color || accent, weight: s.weight || 2, opacity: s.opacity ?? 1,
    fill: s.fill !== false, fillColor: s.fillColor || s.color || accent, fillOpacity: s.fillOpacity ?? 0.2,
    stroke: s.stroke !== false
  };
}

function filePoint(feature, latlng) {
  const s = feature.properties?.style || {};
  return L.circleMarker(latlng, { pane: "userFiles", radius: 6, color: "#fff", weight: 2, fillColor: s.iconColor || s.color || accentColor(), fillOpacity: 1 });
}

/** Texto plano e inerte de una descripción KML, que puede traer HTML. DOMParser no ejecuta ni carga nada. */
function plainText(value) {
  return new DOMParser().parseFromString(value || "", "text/html").body.textContent.trim();
}

function filePopup(feature, layer) {
  const p = feature.properties || {};
  const desc = plainText(p.description);
  const content = html`
    ${p.name ? html`<strong class="am-pop__name">${p.name}</strong>` : ""}
    ${desc ? html`<p class="am-pop__desc">${desc}</p>` : ""}
    ${p.extended?.length ? html`<dl class="sp-kv am-pop__kv">${p.extended.map(row => html`<dt>${row.name}</dt><dd>${row.value}</dd>`)}</dl>` : ""}`;
  const el = document.createElement("div");
  el.className = "am-pop";
  render(el, content);
  if (el.childNodes.length) layer.bindPopup(el, { maxWidth: 280, autoPanPaddingTopLeft: [12, 72] });
}

/** Vuela a unos límites dejando ver el dato pese al panel (cierra la hoja en móvil; mide el panel en escritorio). */
function revealBounds(bounds) {
  if (!bounds?.isValid?.()) return;
  if (MOBILE.matches) setPanel(false);
  const panel = $("#layersPanel");
  const options = { duration: 0.8, maxZoom: 15, padding: [40, 40] };
  // Si el panel o el perfil están abiertos en escritorio, reserva su tamaño real para que el dato no quede tapado.
  const profile = $("#profilePanel");
  if (!MOBILE.matches && (!panel.hidden || !profile.hidden)) {
    const reservado = panel.hidden ? 40 : Math.min(panel.getBoundingClientRect().right + 12, map.getSize().x - 120);
    const abajo = profile.hidden ? 40 : Math.min(map.getSize().y - profile.getBoundingClientRect().top + 24, map.getSize().y - 120);
    options.paddingTopLeft = [reservado, 40];
    options.paddingBottomRight = [40, abajo];
    delete options.padding;
  }
  map.flyToBounds(bounds, options);
}

/** Texto de lo que no se dibuja (imágenes, enlaces de red, recorridos GPS). */
function skippedList(skipped) {
  const parts = [];
  if (skipped.groundOverlay) parts.push(`${skipped.groundOverlay} imagen(es) GroundOverlay`);
  if (skipped.networkLink) parts.push(`${skipped.networkLink} enlace(s) de red`);
  if (skipped.track) parts.push(`${skipped.track} recorrido(s) GPS (gx:Track)`);
  return parts;
}

function addFileLayer(name, geojson) {
  const skipped = skippedList(geojson.skipped);
  if (!geojson.features.length) {
    toast(`${name}: no se dibujó ${skipped.join(" ni ")} (no compatible en esta versión).`, { tone: "warning", timeout: 6000 });
    return;
  }
  const id = `file-${++fileSeq}`;
  const leaflet = L.geoJSON(geojson, { pane: "userFiles", style: featureStyle, pointToLayer: filePoint, onEachFeature: filePopup });
  const bounds = leaflet.getBounds();
  layersById.set(id, { id, title: name, kind: "file", source: "Archivos", group: "Mis archivos" });
  active.set(id, { leaflet, state: "visible", bounds: bounds.isValid() ? bounds : null });
  leaflet.addTo(map);
  renderActive();
  revealBounds(bounds);
  const count = geojson.features.length;
  if (skipped.length) toast(`${name}: ${count} elemento${count === 1 ? "" : "s"}; no se dibujó ${skipped.join(" ni ")}.`, { tone: "warning", timeout: 6000 });
  else toast(`${name}: ${count} elemento${count === 1 ? "" : "s"} en el mapa.`, { tone: "success" });
}

async function loadFiles(fileList) {
  for (const file of fileList) {
    try {
      const { name, geojson } = await readGeoFile(file);
      addFileLayer(name, geojson);
    } catch (error) {
      toast(`${file.name}: ${error.message}`, { tone: "danger", timeout: 6000 });
    }
  }
}

const fileInput = $("#fileInput");
fileInput.addEventListener("change", () => { const files = [...fileInput.files]; fileInput.value = ""; loadFiles(files); });
$("#addFile").addEventListener("click", () => fileInput.click()); // botón de los controles: abre el selector sin abrir el panel
const fileDrop = $("#fileDrop");
["dragenter", "dragover"].forEach(type => fileDrop.addEventListener(type, event => { event.preventDefault(); fileDrop.classList.add("is-dragover"); }));
["dragleave", "drop"].forEach(type => fileDrop.addEventListener(type, () => fileDrop.classList.remove("is-dragover")));
on($("#activeList"), "click", "[data-zoom-layer]", (event, button) => {
  const entry = active.get(button.dataset.zoomLayer);
  if (entry?.bounds) revealBounds(entry.bounds);
});

/* ---------- Relieve del CEM (mandado desde la herramienta CEM) ---------- */

let demSeq = 0;

/** Pide el DEM de un bbox 3857 y lo pinta como overlay de color; se muestrea al pasar el mouse. */
async function addDemLayer({ bbox3857, resolution }) {
  if (!Array.isArray(bbox3857) || bbox3857.length !== 4) return;
  const res = resolution || 30;
  const id = `dem-${++demSeq}`;
  const entry = { leaflet: null, state: "loading", bounds: null, dem: null };
  active.set(id, entry);
  layersById.set(id, { id, title: `Relieve CEM ${res} m`, kind: "dem", source: "Relieve", group: "CEM" });
  renderActive();
  try {
    const cap = 1000;
    const aspect = (bbox3857[3] - bbox3857[1]) / (bbox3857[2] - bbox3857[0]);
    const dem = await fetchDem({ bbox3857, width: cap, height: Math.max(2, Math.min(cap, Math.round(cap * aspect))), resolution: res });
    if (active.get(id) !== entry) return; // se quitó mientras cargaba
    const bounds = L.latLngBounds(
      [y3857ToLat(bbox3857[1]), x3857ToLon(bbox3857[0])],
      [y3857ToLat(bbox3857[3]), x3857ToLon(bbox3857[2])]
    );
    entry.leaflet = L.imageOverlay(paintDem(dem).toDataURL(), bounds, { opacity: overlayOpacity, pane: "dem", interactive: false }).addTo(map);
    entry.state = "visible";
    entry.bounds = bounds;
    entry.dem = dem;
    renderActive();
    revealBounds(bounds);
    toast(`Relieve CEM ${res} m en el mapa; pasa el mouse para ver la elevación.`, { tone: "success" });
  } catch (error) {
    active.delete(id);
    layersById.delete(id);
    renderActive();
    toast(`No se pudo cargar el relieve del CEM: ${error.message}`, { tone: "danger", timeout: 6000 });
  }
}

/** Aviso a la herramienta de perfil cuando se carga o quita una carta de 5 m (se asigna abajo). */
let demsChanged = () => {};

/** Carta LiDAR 5 m mandada desde el CEM: se descarga por JARVIS, se lee el BIL y se pinta. */
async function addCartaLayer({ clave, resolucion = "5", modelo = "S" }) {
  if (!clave) return;
  if (!await isCached({ clave, resolucion, modelo }) && !await hubAvailable()) { toast("Las cartas de 5 m necesitan JARVIS (INEGI las bloquea por CORS).", { tone: "warning", timeout: 6000 }); return; }
  const id = `dem-${++demSeq}`;
  const entry = { leaflet: null, state: "loading", bounds: null, dem: null };
  active.set(id, entry);
  layersById.set(id, { id, title: `Carta CEM ${resolucion} m · ${clave}`, kind: "dem", source: "Relieve", group: "CEM" });
  renderActive();
  try {
    const { bytes } = await fetchCartaBytes({ clave, resolucion, modelo });
    const carta = await readBilZip(bytes);
    if (active.get(id) !== entry) return;
    const [minX, minY, maxX, maxY] = carta.bbox3857;
    const bounds = L.latLngBounds([y3857ToLat(minY), x3857ToLon(minX)], [y3857ToLat(maxY), x3857ToLon(maxX)]);
    entry.leaflet = L.imageOverlay(carta.paint().toDataURL(), bounds, { opacity: overlayOpacity, pane: "dem", interactive: false }).addTo(map);
    entry.state = "visible";
    entry.bounds = bounds;
    entry.dem = carta;
    renderActive();
    demsChanged();
    revealBounds(bounds);
    toast(`Carta ${clave} de 5 m en el mapa; pasa el mouse para ver la elevación.`, { tone: "success" });
  } catch (error) {
    active.delete(id);
    layersById.delete(id);
    renderActive();
    toast(`No se pudo cargar la carta ${clave}: ${error.message}`, { tone: "danger", timeout: 6000 });
  }
}

/** El DEM activo más reciente (para mostrar elevación bajo el cursor). */
function latestDem() {
  let found = null;
  active.forEach((entry, id) => { if (layersById.get(id)?.kind === "dem" && entry.dem) found = entry; });
  return found;
}

/** Elevación de un DEM activo, sea WCS (sampleDem) o carta (dem.sample). */
function demElevation(entry, lat, lon) {
  const d = entry?.dem;
  if (!d) return null;
  return typeof d.sample === "function" ? d.sample(lat, lon) : sampleDem(d, lat, lon);
}

let lastHandoffAt = 0;
function consumeDemHandoff(payload) {
  if (!payload || payload.at === lastHandoffAt) return;
  lastHandoffAt = payload.at || Date.now();
  try { sessionStorage.removeItem(DEM_HANDOFF_KEY); } catch { /* storage bloqueado */ }
  if (payload.source === "carta") addCartaLayer(payload);
  else if (Array.isArray(payload.bbox3857)) addDemLayer({ bbox3857: payload.bbox3857, resolution: payload.resolution });
}

on($("#catalog"), "change", "input[data-layer-id]", (event, input) => {
  if (input.checked) enableLayer(input.dataset.layerId);
  else disableLayer(input.dataset.layerId);
});
on($("#activeList"), "click", "[data-remove-layer]", (event, button) => disableLayer(button.dataset.removeLayer));
$("#opacity").addEventListener("input", event => {
  overlayOpacity = Number(event.target.value);
  active.forEach(entry => entry.leaflet?.setOpacity?.(overlayOpacity)); // RGNA points keep full opacity; DEM cargando aún sin leaflet
});

/* ---------- RGNA stations ---------- */

const STATION_STATUS = { current: "Vigente", cooperative: "Cooperativa", historic: "Histórica" };
const rgnaMarkers = new Map(); // station code → L.marker
let rgnaData = null;
let selectedCode = null;

const belongsTo = (station, layer) => layer.stations === "historic" ? station.status === "historic" : station.status !== "historic";
const layerForStation = station => station.status === "historic" ? "rgna-historicas" : "rgna-vigentes";

/* Station codes are validated as four letters or digits in rgna.js, so they are safe inside the icon markup. */
const stationShape = status => `<svg class="am-station-shape" viewBox="0 0 24 24" aria-hidden="true" data-status="${status}"><path d="M12 3.5 21.5 20h-19z"/><circle cx="12" cy="14.6" r="2.3"/></svg>`;

function stationIcon(station) {
  return L.divIcon({
    className: "am-station-marker",
    html: `${stationShape(station.status)}<span class="am-station-marker__label">${station.code}</span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 13]
  });
}

function createRgnaOverlay(layer, entry) {
  const group = L.layerGroup();
  loadStations().then(data => {
    rgnaData = data;
    if (active.get(layer.id) !== entry) return;
    data.stations.filter(station => belongsTo(station, layer)).forEach(station => {
      const marker = L.marker([station.lat, station.lon], {
        icon: stationIcon(station),
        title: `${station.code} · ${station.place} · ${STATION_STATUS[station.status]}`,
        riseOnHover: true
      });
      marker.stationCode = station.code;
      marker.on("click", () => selectStation(station.code));
      marker.on("add", () => marker.getElement()?.classList.toggle("is-selected", station.code === selectedCode));
      rgnaMarkers.set(station.code, marker);
      group.addLayer(marker);
    });
    updateLayerState(layer.id, "visible");
    renderLegend();
  }).catch(() => updateLayerState(layer.id, "error"));
  return group;
}

function forgetRgnaMarkers(group) {
  group.eachLayer(marker => rgnaMarkers.delete(marker.stationCode));
}

function renderLegend() {
  const legend = $("#rgnaLegend");
  const shown = Boolean(rgnaData) && [...active.keys()].some(id => layersById.get(id).kind === "rgna");
  legend.hidden = !shown;
  if (!shown) return;
  const source = rgnaData.origin === "live"
    ? `INEGI, consultado el ${rgnaData.checkedAt}`
    : `Copia local del ${rgnaData.checkedAt}: INEGI no respondió`;
  render(legend, html`
    <div class="am-legend__head">
      <strong>Estaciones RGNA</strong>
      <span class="sp-badge sp-badge--accent" title="Marco y época de las coordenadas oficiales">${RGNA_FRAME_LABEL}</span>
    </div>
    <ul class="am-legend__items">
      ${Object.entries(STATION_STATUS).map(([status, label]) => html`<li>${raw(stationShape(status))}<span>${label}</span></li>`)}
    </ul>
    <p class="am-legend__source">${source}</p>`);
}

function highlightStation(code) {
  if (selectedCode) rgnaMarkers.get(selectedCode)?.getElement()?.classList.remove("is-selected");
  selectedCode = code;
  if (code) rgnaMarkers.get(code)?.getElement()?.classList.add("is-selected");
}

const stationPanel = createStationPanel($("#stationPanel"), {
  onOpen: () => {
    setBasemapMenu(false);
    if (MOBILE.matches) { setPanel(false); measureTool.deactivate(); profileTool.deactivate(); }
  },
  onClose: () => highlightStation(null),
  // INEGI's RINEX portal needs a session cookie: only the JARVIS API can ask it (null outside JARVIS).
  loadRinex: async station => await hubAvailable() ? hubJson(`/inegi/rgna/estacion/${encodeURIComponent(station.code)}`) : null
});

/** Pans the map so the station is not hidden under the station panel (right side, or bottom sheet on mobile). */
function revealStation(station) {
  const size = map.getSize();
  const point = map.latLngToContainerPoint([station.lat, station.lon]);
  const visible = MOBILE.matches
    ? { minX: 24, maxX: size.x - 64, minY: 80, maxY: size.y * 0.28 - 24 }
    : { minX: 24, maxX: size.x - 480, minY: 24, maxY: size.y - 24 };
  const target = L.point(
    Math.min(Math.max(point.x, visible.minX), Math.max(visible.minX, visible.maxX)),
    Math.min(Math.max(point.y, visible.minY), Math.max(visible.minY, visible.maxY))
  );
  if (!point.equals(target)) map.panBy(point.subtract(target), { duration: 0.5 });
}

function selectStation(code) {
  const station = rgnaData?.stations.find(item => item.code === code);
  if (!station) return;
  highlightStation(code);
  stationPanel.open(station, rgnaData);
  revealStation(station);
}

/** Turns on the station's layer, centers the map on it and selects it. */
async function showStation(code) {
  const data = await loadStations();
  const station = data.stations.find(item => item.code === code);
  if (!station) return;
  highlightStation(code); // a marker added later picks up the selection in its "add" handler
  enableLayer(layerForStation(station));
  if (MOBILE.matches) setPanel(false);
  map.once("moveend", () => selectStation(code));
  map.flyTo([station.lat, station.lon], Math.max(map.getZoom(), 10), { duration: 1.2 });
}

/** Lists the stations that match the layer search; returns how many. */
function renderStationResults(query) {
  const section = $("#stationResults");
  section.hidden = true;
  if (query.length < 3) return 0;
  if (!rgnaData) {
    loadStations().then(data => {
      rgnaData = data;
      if ($("#layerSearch").value.trim() === query) filterLayers();
    }).catch(() => { /* the layer itself reports the error */ });
    return 0;
  }
  const matches = rgnaData.stations.filter(station => matchesQuery(`${station.code} ${station.place} ${STATION_STATUS[station.status]} rgna estacion`, query)).slice(0, 8);
  section.hidden = !matches.length;
  render($("#stationList"), matches.map(station => html`
    <li><button class="am-result am-station-result" type="button" data-station="${station.code}">
      ${raw(stationShape(station.status))}
      <strong>${station.code}</strong>
      <span>${station.place} · ${STATION_STATUS[station.status]}</span>
    </button></li>`));
  return matches.length;
}
on($("#stationList"), "click", "[data-station]", (event, button) => showStation(button.dataset.station));

/* ---------- Layer search ---------- */

function filterLayers() {
  const query = $("#layerSearch").value.trim();
  let visible = 0;
  $$("[data-layer-row]").forEach(row => {
    const matches = matchesQuery(haystack(layersById.get(row.dataset.layerRow)), query);
    row.hidden = !matches;
    if (matches) visible += 1;
  });
  $$(".am-group, .am-source").forEach(details => {
    const hasRows = [...details.querySelectorAll("[data-layer-row]")].some(row => !row.hidden);
    const isDynamicLoading = details.querySelector("#mdm61Status") && !details.querySelector("[data-layer-row]");
    details.hidden = Boolean(query) && !hasRows && !isDynamicLoading;
    if (query && hasRows) details.open = true;
  });
  const stations = renderStationResults(query);
  const found = [`${visible} ${visible === 1 ? "capa encontrada" : "capas encontradas"}`];
  if (stations) found.push(`${stations} ${stations === 1 ? "estación RGNA" : "estaciones RGNA"}`);
  setStatus($("#layerSearchStatus"), query ? found.join(" · ") : "", visible || stations ? "info" : "warning");
}
$("#layerSearch").addEventListener("input", filterLayers);

/* ---------- INEGI Mapa Digital v6.1 catalog ---------- */

async function loadMdm61() {
  const group = CATALOG[0].groups.find(item => item.dynamic === "mdm61");
  try {
    // INEGI does not allow CORS on GetCapabilities: inside JARVIS it goes through its API (cached 6 h, here too).
    const capabilitiesUrl = await hubAvailable()
      ? hubUrl("/inegi/mdm61/capacidades")
      : `${INEGI_MDM61_WMS}service=WMS&request=GetCapabilities&version=1.1.1`;
    const response = await fetch(capabilitiesUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const xml = new DOMParser().parseFromString(await response.text(), "application/xml");
    if (xml.querySelector("parsererror")) throw new Error("GetCapabilities inválido");
    const names = new Set();
    [...xml.querySelectorAll("Layer")].forEach(node => {
      const name = node.querySelector(":scope > Name")?.textContent.trim();
      if (!name || names.has(name)) return;
      names.add(name);
      const title = node.querySelector(":scope > Title")?.textContent.trim() || name;
      const layer = {
        id: `mdm61-${name}`, title, layer: name, wms: INEGI_MDM61_WMS, version: "1.1.1", crs: "EPSG:4326",
        keywords: `INEGI Mapa Digital v6.1 ${name}`, source: CATALOG[0].source, group: group.name
      };
      group.layers.push(layer);
      layersById.set(layer.id, layer);
    });
    if (!names.size) throw new Error("El catálogo no contiene capas nombradas");
    render($("#mdm61List"), group.layers.map(layerRow));
    setStatus($("#mdm61Status"), `Servicio disponible · ${names.size} capas`, "success");
  } catch {
    setStatus($("#mdm61Status"), "Catálogo de INEGI temporalmente no disponible.", "danger");
  }
  filterLayers();
}

/* ---------- Panel ---------- */

function setPanel(open) {
  $("#layersPanel").hidden = !open;
  $("#togglePanel").setAttribute("aria-expanded", String(open));
  if (open) {
    setBasemapMenu(false);
    if (MOBILE.matches) { stationPanel.close(); measureTool.deactivate(); profileTool.deactivate(); }
    if (!MOBILE.matches) $("#layerSearch").focus({ preventScroll: true });
  }
}
$("#togglePanel").addEventListener("click", () => setPanel($("#layersPanel").hidden));
$("#closePanel").addEventListener("click", () => setPanel(false));

/* ---------- Basemaps ---------- */

let activeBase = null;

function basemapPreview(basemap) {
  // Tile z5/x6/y13 covers central Mexico.
  return basemap.url.replace("{s}", "a").replace("{z}", "5").replace("{x}", "6").replace("{y}", "13");
}

function setBasemap(id) {
  const basemap = BASEMAPS.find(item => item.id === id) || BASEMAPS[0];
  if (activeBase) map.removeLayer(activeBase.leaflet);
  activeBase = { id: basemap.id, leaflet: L.tileLayer(basemap.url, basemap.options).addTo(map) };
  activeBase.leaflet.bringToBack();
  $$("[data-basemap]").forEach(button => button.setAttribute("aria-checked", String(button.dataset.basemap === basemap.id)));
  $("#toggleBasemap").title = `Mapa base: ${basemap.label}`;
  try { localStorage.setItem("shparro.armaps.basemap", basemap.id); } catch { /* storage blocked */ }
}

function setBasemapMenu(open) {
  $("#basemapMenu").hidden = !open;
  $("#toggleBasemap").setAttribute("aria-expanded", String(open));
  if (open && MOBILE.matches) setPanel(false);
}

render($("#basemapMenu"), BASEMAPS.map(basemap => html`
  <button class="am-basemap-option" type="button" role="radio" data-basemap="${basemap.id}" aria-checked="false">
    <img src="${basemapPreview(basemap)}" alt="" loading="lazy"><span>${basemap.label}</span>
  </button>`));
on($("#basemapMenu"), "click", "[data-basemap]", (event, button) => {
  setBasemap(button.dataset.basemap);
  setBasemapMenu(false);
});
$("#toggleBasemap").addEventListener("click", () => setBasemapMenu($("#basemapMenu").hidden));

/* ---------- Place search (Nominatim) ---------- */

function closePlaceResults() {
  $("#placeResults").hidden = true;
}

async function searchPlace(event) {
  event.preventDefault();
  const query = $("#placeSearch").value.trim();
  if (!query) return;
  const results = $("#placeResults");
  results.hidden = false;
  render($("#placeList"), "");
  setStatus($("#placeStatus"), "Buscando…", "busy");
  try {
    const params = new URLSearchParams({ q: query, format: "jsonv2", limit: "5", countrycodes: "mx" });
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { "Accept-Language": "es-MX" } });
    if (!response.ok) throw new Error(`Servicio de búsqueda: ${response.status}`);
    const places = await response.json();
    if (!places.length) {
      setStatus($("#placeStatus"), `Sin resultados para “${query}”.`, "warning");
      return;
    }
    setStatus($("#placeStatus"), "");
    render($("#placeList"), places.map((place, index) => {
      const [name, ...rest] = place.display_name.split(", ");
      return html`<li><button class="am-result" type="button" data-place="${index}"><strong>${name}</strong><span>${rest.join(", ")}</span></button></li>`;
    }));
    $("#placeList").onclick = clickEvent => {
      const button = clickEvent.target.closest("[data-place]");
      if (!button) return;
      const place = places[Number(button.dataset.place)];
      const [south, north, west, east] = (place.boundingbox || []).map(Number);
      if ([south, north, west, east].every(Number.isFinite)) map.flyToBounds([[south, west], [north, east]], { duration: 1.2, maxZoom: 15 });
      else map.flyTo([Number(place.lat), Number(place.lon)], 12, { duration: 1.2 });
      $("#placeSearch").value = place.display_name.split(", ")[0];
      closePlaceResults();
    };
  } catch {
    setStatus($("#placeStatus"), "No fue posible buscar el lugar. Revisa la conexión.", "danger");
  }
}
$("#placeForm").addEventListener("submit", searchPlace);
$("#placeSearch").addEventListener("input", () => { if (!$("#placeSearch").value) closePlaceResults(); });

/* ---------- GPS ---------- */

let locationLayers = [];
$("#locate").addEventListener("click", () => {
  const button = $("#locate");
  if (!navigator.geolocation) {
    toast("Este navegador no admite geolocalización.", { tone: "danger" });
    return;
  }
  button.classList.add("is-loading");
  button.setAttribute("aria-busy", "true");
  navigator.geolocation.getCurrentPosition(position => {
    button.classList.remove("is-loading");
    button.classList.add("is-active");
    button.removeAttribute("aria-busy");
    const latLng = [position.coords.latitude, position.coords.longitude];
    const color = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#3f4aa0";
    locationLayers.forEach(layer => map.removeLayer(layer));
    locationLayers = [
      L.circle(latLng, { radius: position.coords.accuracy, color, fillColor: color, fillOpacity: 0.12, weight: 1 }).addTo(map),
      L.circleMarker(latLng, { radius: 7, color: "#ffffff", fillColor: color, fillOpacity: 1, weight: 2 }).addTo(map)
    ];
    map.setView(latLng, Math.max(map.getZoom(), 16), { animate: true, duration: 1.2 });
    toast(`Ubicación obtenida · precisión aproximada de ${Math.round(position.coords.accuracy)} m.`, { tone: "success" });
  }, error => {
    button.classList.remove("is-loading");
    button.removeAttribute("aria-busy");
    const messages = {
      1: "Permiso de ubicación denegado. Actívalo en la configuración del navegador.",
      2: "No fue posible obtener la ubicación del dispositivo.",
      3: "La ubicación tardó demasiado en responder."
    };
    toast(messages[error.code] || "No fue posible obtener la ubicación.", { tone: "danger" });
  }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });
});

/* ---------- Zoom and coordinates ---------- */

$("#zoomIn").addEventListener("click", () => map.zoomIn());
$("#zoomOut").addEventListener("click", () => map.zoomOut());

const showCoordinates = latLng => {
  const coords = `Lat ${latLng.lat.toFixed(5)} · Lon ${latLng.lng.toFixed(5)}`;
  const elevation = demElevation(latestDem(), latLng.lat, latLng.lng);
  $("#coordinates").textContent = elevation === null ? coords : `${elevation.toFixed(1)} m · ${coords}`;
};
map.on("mousemove", event => showCoordinates(event.latlng));
map.on("move", () => { if (MOBILE.matches || !matchMedia("(hover: hover)").matches) showCoordinates(map.getCenter()); });
map.on("mouseout", () => showCoordinates(map.getCenter()));
const syncStationLabels = () => $("#map").classList.toggle("am-show-labels", map.getZoom() >= 7);
map.on("zoomend", syncStationLabels);

/* ---------- Herramientas de consulta: medir y perfil (una a la vez) ---------- */

function beforeTool(other) {
  other.deactivate();
  setBasemapMenu(false);
  if (MOBILE.matches) { setPanel(false); stationPanel.close(); }
}
const measureTool = createMeasureTool(map, {
  card: $("#measureCard"),
  button: $("#measureTool"),
  color: accentColor(),
  onActivate: () => beforeTool(profileTool)
});
const profileTool = createProfileTool(map, {
  card: $("#profileCard"),
  button: $("#profileTool"),
  panel: $("#profilePanel"),
  getDems: () => [...active.entries()].filter(([id, entry]) => layersById.get(id)?.kind === "dem" && entry.dem).map(([, entry]) => entry.dem).reverse(),
  color: accentColor(),
  onActivate: () => beforeTool(measureTool)
});
demsChanged = () => profileTool.refresh();
$("#measureTool").addEventListener("click", () => measureTool.toggle());
$("#profileTool").addEventListener("click", () => profileTool.toggle());

/* ---------- Dismiss popovers ---------- */

document.addEventListener("pointerdown", event => {
  if (!event.target.closest(".am-basemap")) setBasemapMenu(false);
  if (!event.target.closest(".am-search")) closePlaceResults();
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  if (measureTool.open) { measureTool.escape(); return; }
  if (profileTool.open) { profileTool.escape(); return; }
  setBasemapMenu(false);
  closePlaceResults();
  if (stationPanel.isOpen()) stationPanel.close();
  else if (MOBILE.matches) setPanel(false);
});

/* ---------- Start ---------- */

indexCatalog();
renderCatalog();
renderActive();
let storedBasemap = null;
try { storedBasemap = localStorage.getItem("shparro.armaps.basemap"); } catch { /* storage blocked */ }
setBasemap(storedBasemap || "streets");
showCoordinates(map.getCenter());
syncStationLabels();
loadMdm61();

// Encargo de relieve desde la herramienta CEM: al cargar (su iframe se crea con el encargo puesto)
// y en vivo por BroadcastChannel si ArMAPS ya estaba abierto. Al final, con todo ya inicializado.
try { const stored = sessionStorage.getItem(DEM_HANDOFF_KEY); if (stored) consumeDemHandoff(JSON.parse(stored)); } catch { /* sin encargo */ }
try { const demChannel = new BroadcastChannel(DEM_CHANNEL); demChannel.onmessage = event => consumeDemHandoff(event.data); } catch { /* sin BroadcastChannel */ }
