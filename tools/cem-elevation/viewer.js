/*
 * Visor de relieve del CEM: mini-mapa Leaflet que pinta el DEM como mapa de color y da
 * elevación + coordenadas al pasar el mouse (o al tocar, en móvil). Reusa core/dem.js.
 * Botón "Mandar a ArMAPS": deja el encargo (bbox + cobertura) para que ArMAPS lo pinte.
 */
import { $, html, render } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { setStatus, toast } from "../../assets/js/core/ui.js";
import { formatNumber, fixed } from "../../assets/js/core/format.js";
import {
  fetchDem, paintDem, sampleDem, clampBbox3857, coverageForResolution,
  lonLatTo3857, x3857ToLon, y3857ToLat, hypsoGradientCss, RESOLUTIONS
} from "../../assets/js/core/dem.js";

export const DEM_HANDOFF_KEY = "shparro.dem.handoff";
export const DEM_CHANNEL = "shparro-dem";

const MOBILE = window.matchMedia("(max-width: 760px)");
const MAX_PX = 900; // tope del raster pedido, para no cargar imágenes enormes
const CDMX = [19.4326, -99.1332];

export function initViewer() {
  if (!window.L) {
    setStatus($("#viewerStatus"), "No se pudo cargar el mapa (Leaflet). Revisa la conexión.", "danger");
    return { invalidate() {} };
  }

  const map = L.map("demMap", { center: CDMX, zoom: 11, minZoom: 5, maxZoom: 16, zoomControl: false, attributionControl: true });
  L.control.zoom({ position: "topright" }).addTo(map);
  map.createPane("dem").style.zIndex = 350;
  map.getPane("dem").style.pointerEvents = "none";
  // Mapa base claro en escala de grises (Esri, sin clave) para que resalte el color del relieve.
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 16, attribution: 'Mapa base &copy; Esri · Relieve: INEGI (CEM)'
  }).addTo(map);

  let dem = null;         // DEM descargado de la vista actual
  let usedRes = 30;       // resolución efectiva del DEM actual
  let overlay = null;     // L.imageOverlay con el mapa de color
  let controller = null;  // aborta la petición anterior
  let reqId = 0;
  let autoRes = true;
  let manualRes = 30;
  let opacity = 0.82;
  let active = false;     // la pestaña del visor está visible

  /* ---------- Lectura bajo el cursor ---------- */

  function showReadout(lat, lon, { pinned = false } = {}) {
    const elev = dem ? sampleDem(dem, lat, lon) : null;
    render($("#demReadout"), html`
      <span class="cem-readout__elev">${elev === null ? "—" : html`${formatNumber(elev, 1, 1)} <small>m</small>`}</span>
      <span class="cem-readout__coord">${fixed(lat, 5)}, ${fixed(lon, 5)}</span>`);
    $("#demReadout").classList.toggle("is-pinned", pinned);
  }

  let pin = null;
  function dropPin(latlng) {
    if (pin) pin.setLatLng(latlng);
    else pin = L.circleMarker(latlng, { radius: 6, color: "#fff", weight: 2, fillColor: "#1a6636", fillOpacity: 1 }).addTo(map);
    showReadout(latlng.lat, latlng.lng, { pinned: true });
  }

  map.on("mousemove", event => { if (matchMedia("(hover: hover)").matches) showReadout(event.latlng.lat, event.latlng.lng); });
  map.on("click", event => dropPin(event.latlng));

  /* ---------- Carga del DEM para la vista ---------- */

  function pickResolution(bbox) {
    const widthPx = Math.min(MAX_PX, map.getSize().x) || 800;
    const metersWide = (bbox[2] - bbox[0]) * Math.cos(map.getCenter().lat * Math.PI / 180); // 3857 → metros reales
    return coverageForResolution(metersWide / widthPx);
  }

  function updateLegend() {
    const span = $("#demLegend");
    if (!dem) { span.hidden = true; return; }
    span.hidden = false;
    render(span, html`
      <div class="cem-legend__bar" style="background:${hypsoGradientCss()}" aria-hidden="true"></div>
      <div class="cem-legend__scale">
        <span>${formatNumber(dem.max, 0)} m</span>
        <span class="sp-muted">CEM ${usedRes} m</span>
        <span>${formatNumber(dem.min, 0)} m</span>
      </div>`);
  }

  async function refresh() {
    if (!active) return;
    const size = map.getSize();
    const b = map.getBounds();
    const [minX, minY] = lonLatTo3857(b.getWest(), b.getSouth());
    const [maxX, maxY] = lonLatTo3857(b.getEast(), b.getNorth());
    const clamped = clampBbox3857([minX, minY, maxX, maxY]);
    if (!clamped) {
      overlay?.remove(); overlay = null; dem = null;
      updateLegend();
      setStatus($("#viewerStatus"), "La vista está fuera de la cobertura del CEM (territorio nacional). Acércate a México.", "warning");
      return;
    }
    const res = autoRes ? pickResolution(clamped) : manualRes;
    const widthPx = Math.min(MAX_PX, Math.max(2, size.x));
    const aspect = (clamped[3] - clamped[1]) / (clamped[2] - clamped[0]);
    const width = widthPx;
    const height = Math.min(MAX_PX, Math.max(2, Math.round(widthPx * aspect)));

    const id = ++reqId;
    controller?.abort();
    controller = new AbortController();
    setStatus($("#viewerStatus"), "Consultando el relieve del CEM…", "busy");
    try {
      const next = await fetchDem({ bbox3857: clamped, width, height, resolution: res, signal: controller.signal });
      if (id !== reqId) return;
      dem = next; usedRes = res;
      const url = paintDem(dem).toDataURL();
      const bounds = [[y3857ToLat(clamped[1]), x3857ToLon(clamped[0])], [y3857ToLat(clamped[3]), x3857ToLon(clamped[2])]];
      overlay?.remove();
      overlay = L.imageOverlay(url, bounds, { opacity, pane: "dem", interactive: false }).addTo(map);
      updateLegend();
      setStatus($("#viewerStatus"), "");
      if (pin) showReadout(pin.getLatLng().lat, pin.getLatLng().lng, { pinned: true });
    } catch (error) {
      if (error.name === "AbortError" || id !== reqId) return;
      const detail = error instanceof TypeError ? "No se pudo conectar con el servicio de INEGI (CEM)." : error.message;
      setStatus($("#viewerStatus"), detail, "danger");
    }
  }

  let debounce = null;
  map.on("moveend", () => { window.clearTimeout(debounce); debounce = window.setTimeout(refresh, 450); });

  /* ---------- Controles ---------- */

  $("#demResolution").addEventListener("change", event => {
    autoRes = event.target.value === "auto";
    if (!autoRes) manualRes = Number(event.target.value);
    refresh();
  });
  $("#demOpacity").addEventListener("input", event => {
    opacity = Number(event.target.value);
    overlay?.setOpacity(opacity);
  });
  $("#sendToArmaps").addEventListener("click", () => {
    if (!dem) { toast("Espera a que cargue el relieve antes de mandarlo.", { tone: "warning" }); return; }
    const payload = { bbox3857: dem.bbox3857, resolution: usedRes, at: Date.now() };
    try { sessionStorage.setItem(DEM_HANDOFF_KEY, JSON.stringify(payload)); } catch { /* storage bloqueado */ }
    try { new BroadcastChannel(DEM_CHANNEL).postMessage(payload); } catch { /* sin BroadcastChannel */ }
    if (window.parent !== window) {
      try { window.parent.location.hash = "tool=armaps"; return; } catch { /* distinto origen: cae al enlace */ }
    }
    location.href = "../armaps/";
  });

  /* ---------- Visibilidad de la pestaña ---------- */

  function invalidate() {
    active = true;
    // Un mapa creado en una pestaña oculta mide 0×0: recalcula y carga al mostrarse.
    map.invalidateSize();
    window.setTimeout(() => { map.invalidateSize(); refresh(); }, 60);
  }

  return { invalidate, deactivate() { active = false; } };
}
