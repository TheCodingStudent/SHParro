/*
 * Visor de relieve del CEM: mini-mapa Leaflet que pinta el DEM como mapa de color y da
 * elevación + coordenadas al pasar el mouse (o al tocar, en móvil). Reusa core/dem.js.
 * Botón "Mandar a ArMAPS": deja el encargo (bbox + cobertura) para que ArMAPS lo pinte.
 */
import { $, html, render } from "../../assets/js/core/dom.js";
import { setStatus, toast } from "../../assets/js/core/ui.js";
import { formatNumber, fixed } from "../../assets/js/core/format.js";
import { hubAvailable } from "../../assets/js/core/hub.js";
import { zoneForLongitude, geographicToUtm } from "../../assets/js/core/geodesy.js";
import { fetchCartaBytes, isCached, cartaKey, cacheUsage, clearCartaCache } from "../../assets/js/core/carta-cache.js";
import {
  fetchDem, paintDem, sampleDem, clampBbox3857, coverageForResolution,
  lonLatTo3857, x3857ToLon, y3857ToLat, hypsoGradientCss, DEM_HANDOFF_KEY, DEM_CHANNEL
} from "../../assets/js/core/dem.js";
import { readBilZip } from "../../assets/js/core/bil.js";

const MAX_PX = 900; // tope del raster pedido, para no cargar imágenes enormes
const CDMX = [19.4326, -99.1332];

export function initViewer() {
  if (!window.L) {
    setStatus($("#viewerStatus"), "No se pudo cargar el mapa (Leaflet). Revisa la conexión.", "danger");
    return { invalidate() {}, deactivate() {}, loadCartaFromHub() {} };
  }

  const map = L.map("demMap", { center: CDMX, zoom: 11, minZoom: 5, maxZoom: 16, zoomControl: false, attributionControl: true });
  L.control.zoom({ position: "topright" }).addTo(map);
  map.createPane("dem").style.zIndex = 350;
  map.getPane("dem").style.pointerEvents = "none";
  // Mapa base claro en escala de grises (Esri, sin clave) para que resalte el color del relieve.
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 16, attribution: 'Mapa base &copy; Esri · Relieve: INEGI (CEM)'
  }).addTo(map);

  let mode = "wcs";       // "wcs" = CEM nacional (WCS) · "carta" = carta LiDAR 5 m
  let dem = null;         // DEM WCS de la vista actual
  let carta = null;       // DEM de la carta 5 m cargada (tiene su propio sample)
  let cartaMeta = null;   // { clave, resolucion, modelo } para poder mandarla a ArMAPS
  let usedRes = 30;       // resolución efectiva del DEM WCS actual
  let overlay = null;     // L.imageOverlay con el mapa de color (compartido por los dos modos)
  let controller = null;  // aborta la petición anterior
  let reqId = 0;
  let autoRes = true;
  let manualRes = 30;
  let opacity = 0.82;
  let active = false;     // la pestaña del visor está visible

  /* ---------- Lectura bajo el cursor ---------- */

  function sampleHere(lat, lon) {
    if (mode === "carta") return carta ? carta.sample(lat, lon) : null;
    return dem ? sampleDem(dem, lat, lon) : null;
  }

  function utmText(lat, lon) {
    try {
      const zone = zoneForLongitude(lon);
      const { easting, northing } = geographicToUtm(lat, lon, zone);
      return `UTM ${zone} · ${formatNumber(easting, 0)} E · ${formatNumber(northing, 0)} N`;
    } catch { return ""; }
  }

  function showReadout(lat, lon, { pinned = false } = {}) {
    const elev = sampleHere(lat, lon);
    const here = pinned && located && located.lat === lat && located.lon === lon;
    const utm = pinned ? utmText(lat, lon) : "";
    render($("#demReadout"), html`
      <span class="cem-readout__elev">${elev === null ? "—" : html`${formatNumber(elev, 1, 1)} <small>m</small>`}</span>
      <span class="cem-readout__coord">${fixed(lat, 5)}, ${fixed(lon, 5)}</span>
      ${utm ? html`<span class="cem-readout__coord">${utm}</span>` : ""}
      ${here ? html`<span class="cem-readout__here">Mi ubicación · ±${formatNumber(located.accuracy, 0)} m</span>` : ""}`);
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
    const src = mode === "carta" ? carta : dem;
    if (!src) { span.hidden = true; return; }
    span.hidden = false;
    const label = mode === "carta" ? `Carta ${cartaMeta?.resolucion || 5} m` : `CEM ${usedRes} m`;
    render(span, html`
      <div class="cem-legend__bar" style="background:${hypsoGradientCss()}" aria-hidden="true"></div>
      <div class="cem-legend__scale">
        <span>${formatNumber(src.max, 0)} m</span>
        <span class="sp-muted">${label}</span>
        <span>${formatNumber(src.min, 0)} m</span>
      </div>`);
  }

  async function refresh() {
    if (!active || mode !== "wcs") return; // en modo carta no se re-pide WCS al mover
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

  /* ---------- Carta LiDAR 5 m ---------- */

  function showCarta(cartaDem, meta) {
    controller?.abort();            // cancela cualquier WCS en vuelo
    reqId++;
    mode = "carta";
    carta = cartaDem;
    cartaMeta = meta;
    const [minX, minY, maxX, maxY] = cartaDem.bbox3857;
    const bounds = L.latLngBounds([y3857ToLat(minY), x3857ToLon(minX)], [y3857ToLat(maxY), x3857ToLon(maxX)]);
    overlay?.remove();
    overlay = L.imageOverlay(cartaDem.paint().toDataURL(), bounds, { opacity, pane: "dem", interactive: false }).addTo(map);
    updateLegend();
    $("#backToNational").hidden = false;
    map.fitBounds(bounds, { padding: [20, 20] });
    setStatus($("#viewerStatus"), `Carta ${meta?.clave || "LiDAR"} de 5 m: ${formatNumber(cartaDem.min, 0)}–${formatNumber(cartaDem.max, 0)} m.`, "success");
    if (pin) showReadout(pin.getLatLng().lat, pin.getLatLng().lng, { pinned: true });
  }

  function backToNational() {
    mode = "wcs";
    carta = null;
    cartaMeta = null;
    overlay?.remove();
    overlay = null;
    $("#backToNational").hidden = true;
    updateLegend();
    refresh();
  }

  async function loadCartaFromBytes(bytes, meta) {
    setStatus($("#viewerStatus"), "Leyendo la carta de 5 m…", "busy");
    try {
      const cartaDem = await readBilZip(bytes);
      showCarta(cartaDem, meta);
    } catch (error) {
      setStatus($("#viewerStatus"), `No se pudo leer la carta: ${error.message}`, "danger");
    }
  }

  // Cartas ya leídas en esta página (evita volver a leer el BIL); los bytes quedan además en
  // IndexedDB (core/carta-cache.js), compartidos con ArMAPS y entre sesiones.
  const cartaMemo = new Map();

  /** Muestra la carta: de memoria, de la caché del dispositivo o descargándola por JARVIS. */
  async function loadCartaFromHub({ clave, resolucion = "5", modelo = "S" }) {
    const meta = { clave, resolucion, modelo };
    const key = cartaKey(meta);
    const memo = cartaMemo.get(key);
    if (memo) { showCarta(memo, meta); return; }
    const cached = await isCached(meta);
    if (!cached && !await hubAvailable()) {
      setStatus($("#viewerStatus"), "Las cartas de 5 m se descargan por JARVIS (INEGI las bloquea por CORS). Abre SHParro desde JARVIS, o carga un _b.zip local.", "warning");
      return;
    }
    setStatus($("#viewerStatus"), cached ? `Abriendo la carta ${clave} guardada en este dispositivo…` : `Descargando la carta ${clave} de 5 m…`, "busy");
    try {
      const { bytes } = await fetchCartaBytes(meta);
      setStatus($("#viewerStatus"), "Leyendo la carta de 5 m…", "busy");
      const cartaDem = await readBilZip(bytes);
      cartaMemo.set(key, cartaDem);
      showCarta(cartaDem, meta);
      updateCacheButton();
    } catch (error) {
      const detail = error instanceof TypeError ? "no se pudo conectar con JARVIS" : error.message;
      setStatus($("#viewerStatus"), `No se pudo descargar la carta: ${detail}`, "danger");
    }
  }

  /* ---------- Caché de cartas en el dispositivo ---------- */

  async function updateCacheButton() {
    const button = $("#clearCartaCache");
    const usage = await cacheUsage();
    button.hidden = !usage?.count;
    if (!usage?.count) return;
    const mb = formatNumber(usage.bytes / 1048576, 1, 1);
    button.title = `${usage.count} ${usage.count === 1 ? "carta guardada" : "cartas guardadas"} en este dispositivo (${mb} MB). Se comparten con ArMAPS.`;
    render($("#clearCartaCacheLabel"), html`Borrar caché (${usage.count} · ${mb} MB)`);
  }

  $("#clearCartaCache").addEventListener("click", async () => {
    try {
      await clearCartaCache();
      cartaMemo.clear();
      toast("Se borraron las cartas guardadas en este dispositivo.", { tone: "success" });
    } catch {
      toast("No se pudo borrar la caché de cartas.", { tone: "danger" });
    }
    updateCacheButton();
  });
  updateCacheButton();

  /* ---------- Mi ubicación ---------- */

  let accuracyCircle = null;
  let located = null; // { lat, lon, accuracy } de la última ubicación, para el readout

  $("#locateMe").addEventListener("click", () => {
    const button = $("#locateMe");
    if (!navigator.geolocation) { toast("Este navegador no admite geolocalización.", { tone: "danger" }); return; }
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    setStatus($("#viewerStatus"), "Obteniendo tu ubicación…", "busy");
    navigator.geolocation.getCurrentPosition(position => {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      const { latitude: lat, longitude: lon, accuracy } = position.coords;
      located = { lat, lon, accuracy };
      const latlng = L.latLng(lat, lon);
      accuracyCircle?.remove();
      accuracyCircle = L.circle(latlng, { radius: accuracy, color: "#1a6636", fillColor: "#1a6636", fillOpacity: 0.1, weight: 1, interactive: false }).addTo(map);
      // Si hay una carta abierta y la ubicación cae fuera, vuelve al CEM nacional.
      if (mode === "carta" && carta && carta.sample(lat, lon) === null) backToNational();
      map.setView(latlng, Math.max(map.getZoom(), 14));
      dropPin(latlng);
      setStatus($("#viewerStatus"), `Tu ubicación, con precisión aproximada de ${formatNumber(accuracy, 0)} m. La elevación sale del ${mode === "carta" ? "modelo de la carta" : "CEM"}, no del GPS.`, "success");
    }, error => {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      const messages = {
        1: "Permiso de ubicación denegado. Actívalo en la configuración del navegador.",
        2: "No fue posible obtener la ubicación del dispositivo.",
        3: "Se agotó el tiempo para obtener la ubicación."
      };
      setStatus($("#viewerStatus"), messages[error.code] || "No se pudo obtener la ubicación.", "danger");
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });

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
  $("#backToNational").addEventListener("click", backToNational);

  const cartaFile = $("#cartaFile");
  cartaFile.addEventListener("change", async () => {
    const file = cartaFile.files[0];
    cartaFile.value = "";
    if (file) await loadCartaFromBytes(new Uint8Array(await file.arrayBuffer()), { clave: file.name.replace(/\.zip$/i, "") });
  });

  $("#sendToArmaps").addEventListener("click", () => {
    let payload;
    if (mode === "carta") {
      if (!carta) { toast("Espera a que cargue la carta antes de mandarla.", { tone: "warning" }); return; }
      if (!cartaMeta?.clave || !cartaMeta?.resolucion) { toast("Una carta cargada desde un archivo local no se puede mandar a ArMAPS (no tiene clave).", { tone: "warning", timeout: 6000 }); return; }
      payload = { source: "carta", clave: cartaMeta.clave, resolucion: cartaMeta.resolucion, modelo: cartaMeta.modelo || "S", at: Date.now() };
    } else {
      if (!dem) { toast("Espera a que cargue el relieve antes de mandarlo.", { tone: "warning" }); return; }
      payload = { source: "wcs", bbox3857: dem.bbox3857, resolution: usedRes, at: Date.now() };
    }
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

  return { invalidate, deactivate() { active = false; }, loadCartaFromHub };
}
