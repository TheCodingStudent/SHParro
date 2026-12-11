/*
 * Herramienta "Perfil de terreno" de ArMAPS: alineamiento horizontal (solo tangentes) en la
 * cuadrícula UTM, con cadenamientos 0+000 en planta y station tracker tipo Civil 3D.
 *
 * Planta:
 *  - Marcas perpendiculares cada intervalo (mayor rotulada, menor sin texto), en píxeles,
 *    recalculadas al hacer zoom; solo las visibles.
 *  - Intervalo automático por zoom (intervalForScale) o fijo con el selector.
 *  - Tracker: con el puntero a ≤ 24 px del eje se proyecta sobre él y muestra estación y desviación.
 */

import { html, render, on } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { formatNumber } from "../../assets/js/core/format.js";
import {
  STATION_INTERVALS, MINOR_INTERVAL, formatStation, createAlignment, pointAtStation,
  projectToAlignment, intervalForScale, intervalForLength, stationsEvery, profileStats
} from "../../assets/js/core/alignment.js";
import { downloadCsv } from "../../assets/js/core/io.js";
import { createDrawer } from "./draw.js";
import { terrainProfile } from "./terrain.js";
import { createProfileChart, elevationAtStation } from "./profile-chart.js";

const TRACK_PX = 24;
const MAX_TICKS = 600;
const LABEL_PX = 48;   // separación mínima entre rótulos de cadenamiento
const MIN_TICK_PX = 5; // separación mínima entre marcas
const HOVER = window.matchMedia("(hover: hover)");
const EXAGGERATIONS = [1, 2, 5, 10, 20];

const toPoint = latlng => ({ lat: latlng.lat, lon: latlng.lng });
const meters = (value, digits = 2) => `${formatNumber(value, digits, digits)} m`;

/** "12.30 m Der." / "4.10 m Izq." / "0.00 m" */
export function formatOffset(offset) {
  const side = Math.abs(offset) < 0.005 ? "" : offset > 0 ? " Der." : " Izq.";
  return `${formatNumber(Math.abs(offset), 2, 2)} m${side}`;
}

export function createProfileTool(map, { card, button, panel, getDems = () => [], pane = "tools", color, onActivate = () => {}, onAlignment = () => {}, onTrack = () => {}, onPanel = () => {} }) {
  let open = false;
  let alignment = null;
  let fixedInterval = null; // null = automático
  // Perfil (gráfica): elevaciones del alineamiento actual.
  let profile = null;       // { samples, source, warning, stats }
  let loading = false;
  let error = null;
  let request = null;       // AbortController de la petición en curso
  let timer = null;
  let exaggeration = null;  // null = automática
  let collapsed = false;
  const stationLayer = L.layerGroup().addTo(map);
  const tracker = {
    line: L.polyline([], { pane, color, weight: 1.5, dashArray: "4 4", interactive: false }),
    dot: L.circleMarker([0, 0], { pane, radius: 6, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1, interactive: false }),
    label: L.tooltip({ permanent: true, direction: "top", offset: [0, -10], className: "am-measure-label am-track-label" })
  };

  const drawer = createDrawer(map, {
    pane,
    color,
    onChange: (points, phase) => {
      if (phase === "finish" && points.length < 2) drawer.clear({ silent: true });
      rebuild(phase);
    }
  });

  /* ---------- Alineamiento y cadenamientos en planta ---------- */

  function rebuild(phase) {
    const points = drawer.points;
    alignment = points.length >= 2 ? createAlignment(points.map(toPoint)) : null;
    drawStations();
    hideTracker();
    if (open) renderCard();
    if (phase !== "drag") requestProfile();
    onAlignment(alignment, { phase, drawing: drawer.drawing });
  }

  function metersPerPixel() {
    const size = map.getSize();
    const y = size.y / 2;
    const a = map.containerPointToLatLng([size.x / 2 - 50, y]);
    const b = map.containerPointToLatLng([size.x / 2 + 50, y]);
    return map.distance(a, b) / 100;
  }

  function currentInterval() {
    return fixedInterval || intervalForScale(metersPerPixel());
  }

  /** Dirección del eje en pantalla (unitaria) en el tramo `segment`. */
  function screenDir(segment) {
    const a = map.latLngToContainerPoint([alignment.pis[segment].lat, alignment.pis[segment].lon]);
    const b = map.latLngToContainerPoint([alignment.pis[segment + 1].lat, alignment.pis[segment + 1].lon]);
    const len = a.distanceTo(b) || 1;
    return [(b.x - a.x) / len, (b.y - a.y) / len];
  }

  function stationLabel(text, at, nx, ny, kind = "") {
    // Rótulo perpendicular al eje, como en Civil 3D, siempre legible (nunca de cabeza).
    let angle = Math.atan2(ny, nx) * 180 / Math.PI;
    let outward = true;
    if (angle > 90 || angle <= -90) { angle += 180; outward = false; }
    const style = `transform: translate(${outward ? "0" : "-100%"}, -50%) rotate(${angle.toFixed(1)}deg); transform-origin: ${outward ? "0" : "100%"} 50%`;
    return L.marker(map.containerPointToLatLng(at), {
      pane,
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: "am-sta", iconSize: [0, 0], html: `<span class="am-sta__text${kind ? ` am-sta__text--${kind}` : ""}" style="${style}">${text}</span>` })
    });
  }

  function drawStations() {
    stationLayer.clearLayers();
    if (!alignment) return;
    const mpp = metersPerPixel();
    const interval = currentInterval();
    // Con un intervalo fijo muy denso, se rotulan solo sus múltiplos que quepan (≥ LABEL_PX) y las
    // marcas menores se omiten si quedan a < MIN_TICK_PX.
    const labelEvery = STATION_INTERVALS.find(i => i >= interval && i % interval === 0 && i / mpp >= LABEL_PX) ?? STATION_INTERVALS.at(-1);
    const minor = MINOR_INTERVAL[interval];
    const step = minor && minor / mpp >= MIN_TICK_PX ? minor : interval;
    const bounds = map.getBounds().pad(0.2);
    const visible = s => { const p = pointAtStation(alignment, s); return bounds.contains([p.lat, p.lon]); };
    const isMultiple = (s, of) => Math.abs(s / of - Math.round(s / of)) < 1e-9;
    let stations = interval / mpp >= MIN_TICK_PX ? stationsEvery(step, alignment.length).filter(visible) : stationsEvery(labelEvery, alignment.length).filter(visible);
    if (stations.length > MAX_TICKS) stations = stations.filter(s => isMultiple(s, labelEvery)).slice(0, MAX_TICKS);

    const tick = (station, half, label, kind) => {
      const p = pointAtStation(alignment, station);
      const c = map.latLngToContainerPoint([p.lat, p.lon]);
      const [dx, dy] = screenDir(p.segment);
      const nx = dy, ny = -dx; // izquierda del sentido del cadenamiento, en pantalla (y hacia abajo)
      const a = map.containerPointToLatLng([c.x + nx * half, c.y + ny * half]);
      const b = map.containerPointToLatLng([c.x - nx * half, c.y - ny * half]);
      stationLayer.addLayer(L.polyline([a, b], { pane, color, weight: kind === "minor" ? 1 : 2, interactive: false }));
      if (label) stationLayer.addLayer(stationLabel(label, L.point(c.x + nx * (half + 4), c.y + ny * (half + 4)), nx, ny, kind));
    };

    stations.forEach(s => {
      if (isMultiple(s, labelEvery)) tick(s, 9, formatStation(s), s === 0 ? "start" : "");
      else if (isMultiple(s, interval)) tick(s, 7, null, "");
      else tick(s, 5, null, "minor");
    });
    // Final del alineamiento con su cadenamiento exacto.
    if (alignment.length - (stations.at(-1) ?? 0) > 1e-6 || !stations.length) tick(alignment.length, 9, formatStation(alignment.length, 2), "end");
  }

  map.on("zoomend", () => { if (alignment) drawStations(); });
  map.on("moveend", () => { if (alignment) drawStations(); });

  /* ---------- Station tracker en planta ---------- */

  function hideTracker() {
    tracker.line.remove();
    tracker.dot.remove();
    tracker.label.remove();
  }

  /** Muestra el tracker en un cadenamiento (con el puntero opcional para la línea de desviación). */
  function showTracker(station, { pointer = null, offset = null, elevation = null } = {}) {
    if (!alignment) return;
    const p = pointAtStation(alignment, station);
    const at = L.latLng(p.lat, p.lon);
    tracker.dot.setLatLng(at).addTo(map);
    if (pointer) tracker.line.setLatLngs([at, pointer]).addTo(map); else tracker.line.remove();
    const parts = [`Est. ${formatStation(p.station, 2)}`];
    if (offset != null) parts.push(`Desv. ${formatOffset(offset)}`);
    if (elevation != null) parts.push(`Elev. ${meters(elevation, 1)}`);
    tracker.label.setLatLng(at).setContent(parts.join(" · "));
    if (!map.hasLayer(tracker.label)) tracker.label.addTo(map);
  }

  map.on("mousemove", event => {
    if (!open || !alignment || drawer.drawing || !HOVER.matches) return;
    const proj = projectToAlignment(alignment, event.latlng.lat, event.latlng.lng);
    const px = map.latLngToContainerPoint([proj.lat, proj.lon]).distanceTo(event.containerPoint);
    if (px > TRACK_PX) { hideTracker(); chart.setTracker(null); onTrack(null, "plan"); return; }
    onTrack(proj.station, "plan", { pointer: event.latlng, offset: proj.offset });
    const elevation = profile ? chart.setTracker(proj.station) : null;
    showTracker(proj.station, { pointer: event.latlng, offset: proj.offset, elevation });
  });
  map.on("mouseout", () => { if (open) { hideTracker(); chart.setTracker(null); onTrack(null, "plan"); } });

  /* ---------- Perfil: elevaciones, panel y gráfica ---------- */

  const head = panel.querySelector(".am-profile__head");
  const chart = createProfileChart(panel.querySelector(".am-profile__chart"), {
    color,
    onTrack: (station, elevation) => {
      if (station == null) { hideTracker(); onTrack(null, "profile"); return; }
      showTracker(station, { elevation });
      onTrack(station, "profile");
    }
  });

  // Alto real del panel (plegado o no) para que lo demás se acomode encima: --am-profile-space.
  new ResizeObserver(() => {
    document.documentElement.style.setProperty("--am-profile-space", `${panel.hidden ? 0 : Math.ceil(panel.offsetHeight)}px`);
  }).observe(panel);

  const chartInterval = () => fixedInterval || intervalForLength(alignment.length);
  const panelVisible = () => open && !!alignment && !drawer.drawing;

  /** Pide las elevaciones del alineamiento (con espera corta y cancelando la anterior). */
  function requestProfile() {
    clearTimeout(timer);
    request?.abort();
    request = null;
    profile = null;
    error = null;
    loading = panelVisible();
    chart.clear();
    renderPanel();
    if (!loading) return;
    const al = alignment;
    const ctrl = request = new AbortController();
    timer = setTimeout(async () => {
      try {
        const result = await terrainProfile(al, { dems: getDems(), extra: stationsEvery(chartInterval(), al.length), signal: ctrl.signal });
        if (ctrl.signal.aborted || al !== alignment) return;
        profile = { ...result, stats: profileStats(result.samples, { gradeWindow: Math.max(20, 3 * result.source.resolution) }) };
      } catch (err) {
        if (ctrl.signal.aborted) return;
        error = err?.message || "No se pudo obtener la elevación.";
      }
      loading = false;
      request = null;
      renderPanel();
      drawChart();
    }, 250);
  }

  function drawChart() {
    if (!profile || panel.hidden || collapsed) return;
    chart.set({ samples: profile.samples, length: alignment.length, interval: chartInterval(), exaggeration, pis: alignment.pis, stats: profile.stats });
    renderPanel(); // rótulo "Auto (V n×)"
  }

  function exportCsv() {
    if (!profile) return;
    const z = alignment.zone + (alignment.south ? "S" : "N");
    downloadCsv([
      ["Cadenamiento", "Distancia (m)", "Este (m)", "Norte (m)", "Zona UTM", "Latitud", "Longitud", "Elevación (m)"],
      ...profile.samples.map(s => [formatStation(s.station, 2), s.station.toFixed(3), s.e.toFixed(3), s.n.toFixed(3), z, s.lat.toFixed(8), s.lon.toFixed(8), s.z == null ? "" : s.z.toFixed(2)])
    ], "perfil-terreno.csv");
  }

  function renderPanel() {
    const visible = panelVisible();
    if (panel.hidden === visible) { panel.hidden = !visible; onPanel(visible); }
    panel.classList.toggle("am-profile--collapsed", collapsed);
    if (!visible) return;
    const st = profile?.stats;
    const stat = (label, value) => html`<div class="am-profile__stat"><dt>${label}</dt><dd class="mono">${value}</dd></div>`;
    const autoEx = !exaggeration && chart.exaggeration ? ` (${formatNumber(chart.exaggeration, chart.exaggeration < 10 ? 1 : 0, 0)}×)` : "";
    render(head, html`
      <div class="am-profile__title">
        <h2>${icon("profile")} Perfil de terreno</h2>
        <span class="am-profile__source">${loading ? "Obteniendo elevaciones…" : error ? "" : profile?.source.label}</span>
      </div>
      ${st?.valid ? html`<dl class="am-profile__stats">
        ${stat("Longitud", meters(alignment.length))}
        ${stat("Elev. mín. / máx.", `${formatNumber(st.min, 1, 1)} / ${formatNumber(st.max, 1, 1)} m`)}
        ${stat("Desnivel", meters(st.relief, 1))}
        ${stat("Ascenso / descenso", `${formatNumber(st.ascent, 0, 0)} / ${formatNumber(st.descent, 0, 0)} m`)}
        ${stat("Pendiente máx.", `${formatNumber(st.maxGrade, 1, 1)} %`)}
      </dl>` : ""}
      ${error ? html`<p class="am-profile__msg am-tool__hint--warn" role="alert">${error} <button class="sp-btn sp-btn--sm" type="button" data-profile="retry">Reintentar</button></p>` : ""}
      ${profile?.warning ? html`<p class="am-profile__msg am-tool__hint--warn">${profile.warning}</p>` : ""}
      ${profile && !st?.valid ? html`<p class="am-profile__msg am-tool__hint--warn">No hay datos de elevación en este alineamiento.</p>` : ""}
      <div class="am-profile__actions">
        <label class="am-tool__field"><span>Exag.<span class="am-profile__long"> vertical</span></span>
          <select class="sp-select sp-select--sm" data-profile="exaggeration">
            <option value="auto" ${exaggeration ? "" : "selected"}>Auto${autoEx}</option>
            ${EXAGGERATIONS.map(v => html`<option value="${v}" ${exaggeration === v ? "selected" : ""}>${v}×</option>`)}
          </select>
        </label>
        <button class="sp-btn sp-btn--ghost sp-btn--sm" type="button" data-profile="csv" ${profile ? "" : "disabled"} title="Descargar CSV">${icon("download")} CSV</button>
        <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm am-profile__collapse" type="button" data-profile="collapse" aria-expanded="${collapsed ? "false" : "true"}" aria-label="${collapsed ? "Mostrar la gráfica" : "Ocultar la gráfica"}">${icon("chevron-down")}</button>
      </div>`);
  }

  on(head, "click", "[data-profile]", (event, el) => {
    const action = el.dataset.profile;
    if (action === "csv") exportCsv();
    else if (action === "retry") requestProfile();
    else if (action === "collapse") { collapsed = !collapsed; renderPanel(); drawChart(); }
  });
  on(head, "change", "[data-profile=exaggeration]", (event, el) => {
    exaggeration = el.value === "auto" ? null : Number(el.value);
    drawChart();
  });

  /* ---------- Tarjeta ---------- */

  function intervalOptions() {
    const auto = alignment ? intervalForScale(metersPerPixel()) : null;
    return html`<option value="auto" ${fixedInterval ? "" : "selected"}>Auto${auto ? ` (${auto} m)` : ""}</option>
      ${STATION_INTERVALS.map(i => html`<option value="${i}" ${fixedInterval === i ? "selected" : ""}>${i} m</option>`)}`;
  }

  function renderCard() {
    const drawing = drawer.drawing;
    const n = drawer.points.length;
    const hint = drawing
      ? (n < 2 ? "Toca o haz clic en el mapa para poner los PI del alineamiento." : `${HOVER.matches ? "Doble clic o «Terminar»" : "«Terminar»"} para cerrar.`)
      : (alignment ? `Arrastra los PI para ajustar.${HOVER.matches ? " Pasa el puntero cerca del eje para ver la estación." : ""}` : "");
    render(card, html`
      <div class="am-tool__head">
        <h2 class="am-tool__title">${icon("profile")} Perfil de terreno</h2>
        <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" type="button" data-profile="close" aria-label="Cerrar perfil de terreno">${icon("x")}</button>
      </div>
      <div class="am-tool__metric" aria-live="polite">
        <span class="am-tool__value mono">${alignment ? meters(alignment.length) : "—"}</span>
        <span class="am-tool__sub">${alignment
          ? html`${formatStation(0)} a ${formatStation(alignment.length, 2)} · ${n} PI · cuadrícula UTM zona ${alignment.zone}${alignment.south ? "S" : "N"}`
          : "Longitud en cuadrícula UTM"}</span>
      </div>
      ${alignment?.crossesZone ? html`<p class="am-tool__hint am-tool__hint--warn">El alineamiento sale de la zona ${alignment.zone}; se calcula en esa zona.</p>` : ""}
      ${hint ? html`<p class="am-tool__hint">${hint}</p>` : ""}
      <label class="am-tool__field">Cadenamientos cada
        <select class="sp-select sp-select--sm" data-profile="interval">${intervalOptions()}</select>
      </label>
      <div class="am-tool__actions">
        ${drawing ? html`
          <button class="sp-btn sp-btn--sm" type="button" data-profile="undo" ${n ? "" : "disabled"}>Deshacer</button>
          <button class="sp-btn sp-btn--primary sp-btn--sm" type="button" data-profile="finish" ${n >= 2 ? "" : "disabled"}>Terminar</button>`
        : html`
          <button class="sp-btn sp-btn--sm" type="button" data-profile="new">Nuevo trazo</button>
          ${n ? html`<button class="sp-btn sp-btn--sm" type="button" data-profile="resume">Continuar</button>` : ""}`}
        ${n ? html`<button class="sp-btn sp-btn--ghost sp-btn--sm" type="button" data-profile="clear" aria-label="Borrar el alineamiento">${icon("trash")}</button>` : ""}
      </div>`);
  }

  on(card, "click", "[data-profile]", (event, el) => {
    const action = el.dataset.profile;
    if (action === "close") api.deactivate();
    else if (action === "undo") drawer.undo();
    else if (action === "finish") drawer.finish();
    else if (action === "new") { drawer.start(); rebuild("new"); }
    else if (action === "resume") { drawer.resume(); renderCard(); requestProfile(); }
    else if (action === "clear") { drawer.clear(); drawer.start(); renderCard(); requestProfile(); }
  });
  on(card, "change", "[data-profile=interval]", (event, el) => {
    fixedInterval = el.value === "auto" ? null : Number(el.value);
    drawStations();
    drawChart();
  });
  map.on("zoomend", () => { if (open && alignment && !fixedInterval) renderCard(); }); // rótulo "Auto (n m)"

  const api = {
    get open() { return open; },
    get alignment() { return alignment; },
    get drawing() { return drawer.drawing; },
    get fixedInterval() { return fixedInterval; },
    get profile() { return profile; },
    showTracker,
    hideTracker,
    /** Vuelve a pedir el perfil (p. ej. al cargar o quitar una carta). */
    refresh() { if (alignment && !drawer.drawing) requestProfile(); },
    elevationAt: station => (profile ? elevationAtStation(profile.samples, station) : null),
    activate() {
      if (open) return;
      open = true;
      onActivate();
      button.setAttribute("aria-pressed", "true");
      card.hidden = false;
      if (drawer.points.length < 2) drawer.start();
      renderCard();
      renderPanel();
      if (panelVisible() && !profile && !loading) requestProfile(); else drawChart();
    },
    deactivate() {
      if (!open) return;
      open = false;
      if (drawer.drawing) drawer.finish();
      hideTracker();
      button.setAttribute("aria-pressed", "false");
      card.hidden = true;
      renderPanel();
    },
    toggle() { if (open) api.deactivate(); else api.activate(); },
    escape() {
      if (drawer.drawing && drawer.points.length >= 2) drawer.finish();
      else api.deactivate();
    }
  };
  return api;
}
