/*
 * Herramienta "Medir distancia" de ArMAPS: polilínea con distancia geodésica (GRS80, Vincenty)
 * por tramo y total. La medición queda en el mapa al cerrar la herramienta hasta que se limpia.
 */

import { html, render, on } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { toast } from "../../assets/js/core/ui.js";
import { formatNumber } from "../../assets/js/core/format.js";
import { polylineLength, geodesicDistance } from "../../assets/js/core/alignment.js";
import { createDrawer } from "./draw.js";

/** 347.25 m · 1.235 km */
export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return "—";
  return meters < 1000 ? `${formatNumber(meters, 2, 2)} m` : `${formatNumber(meters / 1000, 3, 3)} km`;
}

const toPoint = latlng => ({ lat: latlng.lat, lon: latlng.lng });

export function createMeasureTool(map, { card, button, pane = "tools", color, onActivate = () => {} }) {
  let open = false;
  let labels = [];
  const live = L.tooltip({ permanent: true, direction: "right", offset: [12, 0], className: "am-measure-label am-measure-label--live" });

  const drawer = createDrawer(map, {
    pane,
    color,
    onChange: (points, phase) => {
      if (phase === "finish" || phase === "clear") live.remove();
      if (phase === "finish" && points.length < 2) drawer.clear({ silent: true });
      update();
    },
    onPointer: (pointer, points) => {
      if (!points.length) { live.remove(); return; }
      const last = points.at(-1);
      const segment = geodesicDistance(last.lat, last.lng, pointer.lat, pointer.lng);
      const total = polylineLength(points.map(toPoint)).total + segment;
      live.setLatLng(pointer).setContent(points.length > 1 ? `${formatDistance(segment)} · total ${formatDistance(total)}` : formatDistance(segment));
      if (!map.hasLayer(live)) live.addTo(map);
    }
  });

  function syncLabels(points, segments) {
    labels.forEach(l => l.remove());
    labels = segments.map((d, i) => {
      const a = points[i], b = points[i + 1];
      return L.tooltip({ permanent: true, direction: "center", className: "am-measure-label", interactive: false })
        .setLatLng([(a.lat + b.lat) / 2, (a.lng + b.lng) / 2])
        .setContent(formatDistance(d))
        .addTo(map);
    });
  }

  function summary() {
    const points = drawer.points;
    const { segments, total } = polylineLength(points.map(toPoint));
    return { points, segments, total };
  }

  function update() {
    const { points, segments, total } = summary();
    syncLabels(points, segments);
    if (open) renderCard(points, segments, total);
  }

  function renderCard(points, segments, total) {
    const drawing = drawer.drawing;
    const hint = drawing
      ? (points.length < 2 ? "Toca o haz clic en el mapa para agregar puntos." : `${matchMedia("(hover: hover)").matches ? "Doble clic o «Terminar»" : "«Terminar»"} para cerrar. Arrastra los vértices para ajustar.`)
      : (points.length ? "Arrastra los vértices para ajustar." : "");
    render(card, html`
      <div class="am-tool__head">
        <h2 class="am-tool__title">${icon("ruler")} Medir distancia</h2>
        <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" type="button" data-measure="close" aria-label="Cerrar medir">${icon("x")}</button>
      </div>
      <div class="am-tool__metric" aria-live="polite">
        <span class="am-tool__value mono">${points.length > 1 ? formatDistance(total) : "—"}</span>
        <span class="am-tool__sub">${points.length > 1 ? html`${segments.length === 1 ? "1 tramo" : `${segments.length} tramos`} · ${total >= 1000 ? `${formatNumber(total, 2, 2)} m · ` : ""}geodésica GRS80` : "Distancia geodésica GRS80"}</span>
      </div>
      ${hint ? html`<p class="am-tool__hint">${hint}</p>` : ""}
      <div class="am-tool__actions">
        ${drawing ? html`
          <button class="sp-btn sp-btn--sm" type="button" data-measure="undo" ${points.length ? "" : "disabled"}>Deshacer</button>
          <button class="sp-btn sp-btn--primary sp-btn--sm" type="button" data-measure="finish" ${points.length >= 2 ? "" : "disabled"}>Terminar</button>`
        : html`
          <button class="sp-btn sp-btn--sm" type="button" data-measure="new">Nueva medición</button>
          ${points.length ? html`<button class="sp-btn sp-btn--sm" type="button" data-measure="resume">Continuar</button>` : ""}`}
        ${points.length > 1 ? html`<button class="sp-btn sp-btn--ghost sp-btn--sm" type="button" data-measure="copy" aria-label="Copiar la medición">${icon("copy")}</button>` : ""}
        ${points.length ? html`<button class="sp-btn sp-btn--ghost sp-btn--sm" type="button" data-measure="clear" aria-label="Borrar la medición">${icon("trash")}</button>` : ""}
      </div>`);
  }

  async function copy() {
    const { segments, total } = summary();
    const lines = segments.map((d, i) => `Tramo ${i + 1}\t${d.toFixed(2)} m`);
    lines.push(`Total\t${total.toFixed(2)} m`, "Distancia geodésica GRS80");
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast("Medición copiada.", { tone: "success" });
    } catch {
      toast("No se pudo copiar al portapapeles.", { tone: "warning" });
    }
  }

  on(card, "click", "[data-measure]", (event, el) => {
    const action = el.dataset.measure;
    if (action === "close") api.deactivate();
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
      if (drawer.points.length < 2) drawer.start();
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
      if (drawer.drawing && drawer.points.length >= 2) drawer.finish();
      else api.deactivate();
    }
  };
  return api;
}
