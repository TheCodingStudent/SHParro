/*
 * Herramienta "Medir" de ArMAPS, con dos modos sobre los mismos vértices:
 *  - Distancia: polilínea con distancia geodésica (GRS80, Vincenty) por tramo y total.
 *  - Área: polígono con área y perímetro geodésicos (GRS80).
 * La medición queda en el mapa al cerrar la herramienta hasta que se limpia.
 */

import { html, render, on } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { toast } from "../../assets/js/core/ui.js";
import { formatNumber } from "../../assets/js/core/format.js";
import { polylineLength, geodesicDistance, polygonArea, selfIntersects } from "../../assets/js/core/alignment.js";
import { createDrawer } from "./draw.js";

/** 347.25 m · 1.235 km */
export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return "—";
  return meters < 1000 ? `${formatNumber(meters, 2, 2)} m` : `${formatNumber(meters / 1000, 3, 3)} km`;
}

/** 8,250.40 m² · 12.3457 ha (4 decimales = 1 m²) · 1,250.000 km² */
export function formatArea(m2) {
  if (!Number.isFinite(m2)) return "—";
  if (m2 < 1e4) return `${formatNumber(m2, 2, 2)} m²`;
  return m2 < 1e8 ? `${formatNumber(m2 / 1e4, 4, 4)} ha` : `${formatNumber(m2 / 1e6, 3, 3)} km²`;
}

const CROSSED = "El contorno se cruza: corrige los vértices.";
const toPoint = latlng => ({ lat: latlng.lat, lon: latlng.lng });

export function createMeasureTool(map, { card, button, pane = "tools", color, onActivate = () => {} }) {
  let open = false;
  let mode = "distance"; // "distance" | "area"
  let labels = [];
  const live = L.tooltip({ permanent: true, direction: "right", offset: [12, 0], className: "am-measure-label am-measure-label--live" });

  const drawer = createDrawer(map, {
    pane,
    color,
    onChange: (points, phase) => {
      if (phase === "finish" || phase === "clear") live.remove();
      if (phase === "finish" && points.length < drawer.minPoints) drawer.clear({ silent: true });
      update();
    },
    onPointer: (pointer, points) => {
      if (!points.length) { live.remove(); return; }
      const last = points.at(-1);
      const segment = geodesicDistance(last.lat, last.lng, pointer.lat, pointer.lng);
      let extra = "";
      if (points.length > 1 && mode === "area") {
        const ring = [...points, pointer].map(toPoint);
        extra = ` · ${selfIntersects(ring) ? "se cruza" : formatArea(polygonArea(ring))}`;
      } else if (points.length > 1) extra = ` · total ${formatDistance(polylineLength(points.map(toPoint)).total + segment)}`;
      live.setLatLng(pointer).setContent(formatDistance(segment) + extra);
      if (!map.hasLayer(live)) live.addTo(map);
    }
  });

  const label = (latlng, content, extra = "") =>
    L.tooltip({ permanent: true, direction: "center", className: `am-measure-label${extra}`, interactive: false })
      .setLatLng(latlng).setContent(content).addTo(map);

  function syncLabels({ points, segments, area, crossed }) {
    labels.forEach(l => l.remove());
    labels = segments.map((d, i) => {
      const a = points[i], b = points[(i + 1) % points.length];
      return label([(a.lat + b.lat) / 2, (a.lng + b.lng) / 2], formatDistance(d));
    });
    if (area !== null && !crossed && !drawer.drawing) labels.push(label(L.latLngBounds(points).getCenter(), formatArea(area), " am-measure-label--live"));
  }

  function summary() {
    const points = drawer.points;
    const ring = points.map(toPoint);
    const closed = mode === "area" && points.length > 2;
    const { segments, total } = polylineLength(closed ? [...ring, ring[0]] : ring);
    return { points, segments, total, area: closed ? polygonArea(ring) : null, crossed: closed && selfIntersects(ring) };
  }

  function update() {
    const data = summary();
    syncLabels(data);
    if (open) renderCard(data);
  }

  function metric({ points, segments, total, area, crossed }) {
    if (mode === "area") return {
      value: area === null || crossed ? "—" : formatArea(area),
      sub: area === null ? "Área geodésica GRS80"
        : `${!crossed && area >= 1e4 ? `${formatNumber(area, 2, 2)} m² · ` : ""}perímetro ${formatDistance(total)} · geodésica GRS80`
    };
    if (points.length < 2) return { value: "—", sub: "Distancia geodésica GRS80" };
    return {
      value: formatDistance(total),
      sub: `${segments.length === 1 ? "1 tramo" : `${segments.length} tramos`} · ${total >= 1000 ? `${formatNumber(total, 2, 2)} m · ` : ""}geodésica GRS80`
    };
  }

  function renderCard(data) {
    const { points, crossed } = data;
    const drawing = drawer.drawing;
    const ready = points.length >= drawer.minPoints;
    const { value, sub } = metric(data);
    const focused = card.contains(document.activeElement) ? document.activeElement.dataset.measure : null;
    const hint = drawing
      ? (!ready ? "Toca o haz clic en el mapa para agregar puntos." : `${matchMedia("(hover: hover)").matches ? "Doble clic o «Terminar»" : "«Terminar»"} para cerrar. Arrastra los vértices para ajustar.`)
      : (points.length ? "Arrastra los vértices para ajustar." : "");
    render(card, html`
      <div class="am-tool__head">
        <h2 class="am-tool__title">${icon("ruler")} Medir</h2>
        <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" type="button" data-measure="close" aria-label="Cerrar medir">${icon("x")}</button>
      </div>
      <div class="sp-tabs sp-tabs--fill" role="group" aria-label="Qué medir">
        <button class="sp-tab" type="button" data-measure="distance" aria-pressed="${mode === "distance"}">Distancia</button>
        <button class="sp-tab" type="button" data-measure="area" aria-pressed="${mode === "area"}">Área</button>
      </div>
      <div class="am-tool__metric" aria-live="polite">
        <span class="am-tool__value mono">${value}</span>
        <span class="am-tool__sub">${sub}</span>
      </div>
      ${crossed ? html`<p class="am-tool__hint am-tool__hint--warn" role="alert">${CROSSED}</p>` : ""}
      ${hint ? html`<p class="am-tool__hint">${hint}</p>` : ""}
      <div class="am-tool__actions">
        ${drawing ? html`
          <button class="sp-btn sp-btn--sm" type="button" data-measure="undo" ${points.length ? "" : "disabled"}>Deshacer</button>
          <button class="sp-btn sp-btn--primary sp-btn--sm" type="button" data-measure="finish" ${ready ? "" : "disabled"}>Terminar</button>`
        : html`
          <button class="sp-btn sp-btn--sm" type="button" data-measure="new">Nueva medición</button>
          ${points.length ? html`<button class="sp-btn sp-btn--sm" type="button" data-measure="resume">Continuar</button>` : ""}`}
        ${points.length > 1 ? html`<button class="sp-btn sp-btn--ghost sp-btn--sm" type="button" data-measure="copy" aria-label="Copiar la medición">${icon("copy")}</button>` : ""}
        ${points.length ? html`<button class="sp-btn sp-btn--ghost sp-btn--sm" type="button" data-measure="clear" aria-label="Borrar la medición">${icon("trash")}</button>` : ""}
      </div>`);
    if (focused) card.querySelector(`[data-measure="${focused}"]`)?.focus(); // el redibujo no debe soltar el foco
  }

  async function copy() {
    const { segments, total, area, crossed } = summary();
    if (crossed) { toast(CROSSED, { tone: "warning" }); return; }
    const lines = segments.map((d, i) => `${area === null ? "Tramo" : "Lado"} ${i + 1}\t${d.toFixed(2)} m`);
    if (area === null) lines.push(`Total\t${total.toFixed(2)} m`, "Distancia geodésica GRS80");
    else lines.push(`Perímetro\t${total.toFixed(2)} m`, `Área\t${area.toFixed(2)} m²`, `Área\t${(area / 1e4).toFixed(4)} ha`, "Área y perímetro geodésicos GRS80");
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast("Medición copiada.", { tone: "success" });
    } catch {
      toast("No se pudo copiar al portapapeles.", { tone: "warning" });
    }
  }

  function setMode(value) {
    if (value === mode) return;
    mode = value;
    live.remove();
    drawer.setClosed(mode === "area");
    if (!drawer.drawing && drawer.points.length < drawer.minPoints) drawer.resume(); // p. ej. una línea de 2 puntos que pasa a área
    update();
  }

  on(card, "click", "[data-measure]", (event, el) => {
    const action = el.dataset.measure;
    if (action === "close") api.deactivate();
    else if (action === "distance" || action === "area") setMode(action);
    else if (action === "undo") drawer.undo();
    else if (action === "finish") drawer.finish();
    else if (action === "new") { drawer.start(); update(); }
    else if (action === "resume") { drawer.resume(); update(); }
    else if (action === "clear") { drawer.clear(); drawer.start(); update(); }
    else if (action === "copy") copy();
  });

  const api = {
    get open() { return open; },
    activate() {
      if (open) return;
      open = true;
      onActivate();
      button.setAttribute("aria-pressed", "true");
      card.hidden = false;
      if (drawer.points.length < drawer.minPoints) drawer.start();
      update();
    },
    deactivate() {
      if (!open) return;
      open = false;
      if (drawer.drawing) drawer.finish();
      live.remove();
      button.setAttribute("aria-pressed", "false");
      card.hidden = true;
    },
    toggle() { if (open) api.deactivate(); else api.activate(); },
    /** Esc: cierra el trazo si se puede; si no, cierra la herramienta. */
    escape() {
      if (drawer.drawing && drawer.points.length >= drawer.minPoints) drawer.finish();
      else api.deactivate();
    }
  };
  return api;
}
