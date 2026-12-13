/*
 * Trazo de polilíneas en el mapa, compartido por "Medir" y "Perfil".
 *
 * - Clic agrega un vértice; doble clic o finish() cierra el trazo (doubleClickZoom se apaga
 *   mientras se traza, y el segundo clic del doble clic cae sobre el último vértice y se ignora).
 * - Línea elástica del último vértice al puntero (solo con mouse).
 * - Los vértices son manijas arrastrables durante y después del trazo.
 * - Con setClosed(true) el trazo es un polígono: se cierra solo, lleva relleno y pide 3 vértices;
 *   un clic en el primero también lo termina.
 * - Mientras se traza, el contenedor del mapa lleva .am-drawing: el CSS apaga los clics de las
 *   demás capas (popups de archivos, estaciones RGNA) para que no roben el clic.
 *
 * onChange(points, phase) con points = [L.LatLng] y phase en:
 *   "add" | "undo" | "drag" | "dragend" | "finish" | "clear" | "move" (puntero, solo durante el trazo).
 */

const SAME_POINT_PX = 6;
const HOVER = window.matchMedia("(hover: hover)"); // sin puntero fino (táctil): sin línea elástica

export function createDrawer(map, { pane = "tools", color = "#3f4aa0", onChange = () => {}, onPointer = () => {} } = {}) {
  let points = [];
  let drawing = false;
  let closed = false;
  let handles = [];
  let pointer = null;
  const fill = L.polygon([], { pane, stroke: false, fillColor: color, fillOpacity: .18, interactive: false });
  const line = L.polyline([], { pane, color, weight: 3, opacity: .95, interactive: false });
  const halo = L.polyline([], { pane, color: "#fff", weight: 6, opacity: .7, interactive: false });
  const rubber = L.polyline([], { pane, color, weight: 2, dashArray: "6 6", opacity: .9, interactive: false });
  const container = map.getContainer();
  let hadDoubleClickZoom = map.doubleClickZoom.enabled();

  function redraw() {
    const live = drawing && pointer && points.length;
    // Mientras se traza, el lado de cierre va punteado; al terminar se vuelve parte del contorno.
    const path = closed && !drawing && points.length > 2 ? [...points, points[0]] : points;
    halo.setLatLngs(path);
    line.setLatLngs(path);
    fill.setLatLngs(closed ? (live ? [...points, pointer] : points) : []);
    if (live) rubber.setLatLngs(closed && points.length > 1 ? [points.at(-1), pointer, points[0]] : [points.at(-1), pointer]);
    else rubber.setLatLngs(closed && drawing && points.length > 2 ? [points.at(-1), points[0]] : []);
  }

  function handleIcon(index) {
    const first = index === 0;
    return L.divIcon({ className: `am-draw-handle${first ? " am-draw-handle--start" : ""}`, iconSize: [14, 14], iconAnchor: [7, 7] });
  }

  function syncHandles() {
    handles.forEach(h => h.remove());
    handles = points.map((latlng, index) => {
      const handle = L.marker(latlng, { pane, icon: handleIcon(index), draggable: true, keyboard: false, bubblingMouseEvents: false, title: `Vértice ${index + 1}` });
      handle.on("drag", () => { points[index] = handle.getLatLng(); redraw(); onChange(points, "drag"); });
      handle.on("dragend", () => { points[index] = handle.getLatLng(); redraw(); onChange(points, "dragend"); });
      handle.on("click", () => { if (closed && drawing && index === 0 && points.length > 2) api.finish(); });
      // El doble clic para terminar cae sobre la manija recién creada, no sobre el mapa.
      handle.on("dblclick", event => { L.DomEvent.stop(event); if (index === points.length - 1) onDoubleClick(); });
      return handle.addTo(map);
    });
  }

  function attach() {
    [fill, halo, line, rubber].forEach(l => { if (!map.hasLayer(l)) l.addTo(map); });
  }

  function onClick(event) {
    if (!drawing) return;
    const last = points.at(-1);
    if (last && map.latLngToContainerPoint(last).distanceTo(event.containerPoint) < SAME_POINT_PX) return;
    points.push(event.latlng);
    redraw();
    syncHandles();
    onChange(points, "add");
  }

  function onMove(event) {
    if (!drawing || !HOVER.matches) return;
    pointer = event.latlng;
    redraw();
    onPointer(pointer, points);
  }

  /** Termina solo si el doble clic cae sobre el último vértice (dos toques rápidos en sitios distintos no cierran). */
  function onDoubleClick(event) {
    if (!drawing || points.length < api.minPoints) return;
    const last = map.latLngToContainerPoint(points.at(-1));
    if (event?.containerPoint && last.distanceTo(event.containerPoint) > SAME_POINT_PX * 2) return;
    api.finish();
  }

  function setDrawing(value) {
    drawing = value;
    container.classList.toggle("am-drawing", value);
    if (value) {
      hadDoubleClickZoom = map.doubleClickZoom.enabled();
      map.doubleClickZoom.disable();
    } else {
      pointer = null;
      if (hadDoubleClickZoom) setTimeout(() => { if (!drawing) map.doubleClickZoom.enable(); }, 0); // tras el dblclick en curso
    }
    redraw();
  }

  map.on("click", onClick);
  map.on("mousemove", onMove);
  map.on("dblclick", onDoubleClick);

  const api = {
    get points() { return points; },
    get drawing() { return drawing; },
    get minPoints() { return closed ? 3 : 2; },
    /** Cambia entre línea y polígono sin perder los vértices. */
    setClosed(value) { closed = value; redraw(); },
    /** Empieza un trazo nuevo (borra el anterior). */
    start() {
      api.clear({ silent: true });
      attach();
      setDrawing(true);
    },
    /** Retoma el trazo actual para seguir agregando vértices al final. */
    resume() {
      attach();
      setDrawing(true);
    },
    undo() {
      if (!points.length) return;
      points.pop();
      redraw();
      syncHandles();
      onChange(points, "undo");
    },
    finish() {
      if (!drawing) return;
      setDrawing(false);
      onChange(points, "finish");
    },
    /** Pone vértices desde fuera (p. ej. restaurar). */
    setPoints(latlngs) {
      points = latlngs.map(p => L.latLng(p));
      attach();
      redraw();
      syncHandles();
    },
    clear({ silent = false } = {}) {
      points = [];
      if (drawing) setDrawing(false);
      redraw();
      syncHandles();
      if (!silent) onChange(points, "clear");
    },
    /** Quita todo del mapa y suelta los eventos. */
    destroy() {
      api.clear({ silent: true });
      [fill, halo, line, rubber].forEach(l => l.remove());
      map.off("click", onClick);
      map.off("mousemove", onMove);
      map.off("dblclick", onDoubleClick);
    }
  };
  return api;
}
