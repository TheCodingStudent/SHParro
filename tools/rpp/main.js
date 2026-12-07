/*
 * Visor de escrituras del RPP de Chihuahua. Consulta un predio por folio real y muestra/descarga
 * su agregado e inscripción. Todo pasa por JARVIS (/api/rpp/...), que mantiene la sesión del RPP.
 * El PDF se dibuja con el pdf.js que ya trae el Extractor de tablas (tools/table-extract/vendor/).
 */
import { $, html, render } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { initTheme } from "../../assets/js/core/theme.js";
import { setStatus, setBusy, toast } from "../../assets/js/core/ui.js";
import { downloadBlob } from "../../assets/js/core/io.js";
import { hubAvailable, hubFetch, hubJson, HubError } from "../../assets/js/core/hub.js";
import * as pdfjsLib from "../table-extract/vendor/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("../table-extract/vendor/pdf.worker.min.mjs", import.meta.url).toString();

initTheme();

const state = { partida: null, folio: "", tieneAgregado: false, pdf: null, bytes: null, filename: "", page: 1, zoom: 1.2, renderTask: null };

/* ---------- Datos del inmueble ---------- */

const SI_NO = { S: "Sí", N: "No" };
const siNo = value => SI_NO[value] ?? "—";
const clean = value => value === null || value === undefined || String(value).trim() === "" ? "—" : String(value).trim();
const area = info => info.SUP_REST ? `${clean(info.SUP_REST)}${info.UNIDAD_MEDIDA ? ` ${String(info.UNIDAD_MEDIDA).trim()}` : ""}` : "—";

/** Campos destacados, en orden de lectura. */
function mainFields(info) {
  return [
    ["Domicilio", clean(info.DOMICILIO)],
    ["Colonia", clean(info.COLONIA)],
    ["Municipio", clean(info.MUNLOC)],
    ["Localidad", clean(info.LOCALIDAD)],
    ["Distrito", clean(info.DISTRITO)],
    ["Manzana / Lote", `${clean(info.MANZANA)} / ${clean(info.LOTE)}`],
    ["Superficie", area(info)],
    ["Inscripción", clean(info.INSCRIPCION)],
    ["Folio / Libro / Sección", `${clean(info.FOLIO)} / ${clean(info.LIBRO)} / ${clean(info.SECCION)}`],
    ["Partida", clean(info.PARTIDA)],
    ["Vigente", siNo(info.VIGENTE)],
    ["Vendido", siNo(info.VENDIDO)],
    ["Tiene agregado", siNo(info.TIENE_AGREGADO)]
  ];
}

function renderProperty(info) {
  state.partida = info.PARTIDA;
  state.folio = $("#folio").value.trim();
  state.tieneAgregado = info.TIENE_AGREGADO === "S";

  render($("#propertyData"), mainFields(info).map(([key, value]) => html`<dt>${key}</dt><dd>${value}</dd>`));
  render($("#propertyRaw"), Object.entries(info).map(([key, value]) => html`<dt>${key}</dt><dd>${clean(value)}</dd>`));
  $("#resultSubtitle").textContent = info.VIGENTE === "S" ? "Inscripción vigente." : "Inscripción no vigente.";
  $("#folioBadge").textContent = `Folio ${state.folio}`;

  const agregado = $("#viewAgregado");
  agregado.disabled = !state.tieneAgregado;
  agregado.title = state.tieneAgregado ? "" : "Este predio no tiene agregado en el RPP.";

  $("#resultCard").hidden = false;
  closeViewer();
  setStatus($("#docStatus"), "");
}

/* ---------- Visor de PDF ---------- */

function closeViewer() {
  state.renderTask?.cancel();
  state.renderTask = null;
  state.pdf?.destroy?.();
  state.pdf = null;
  state.bytes = null;
  $("#viewerCard").hidden = true;
  $("#pdfCanvas").hidden = true;
}

async function renderPage() {
  if (!state.pdf) return;
  state.page = Math.min(Math.max(state.page, 1), state.pdf.numPages);
  $("#pageIndicator").textContent = `${state.page} / ${state.pdf.numPages}`;
  $("#prevPage").disabled = state.page <= 1;
  $("#nextPage").disabled = state.page >= state.pdf.numPages;
  const canvas = $("#pdfCanvas");
  if (state.renderTask) {
    state.renderTask.cancel();
    try { await state.renderTask.promise; } catch { /* cancelada a propósito */ }
    state.renderTask = null;
  }
  try {
    const page = await state.pdf.getPage(state.page);
    const viewport = page.getViewport({ scale: state.zoom * (window.devicePixelRatio || 1) });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    canvas.style.width = `${viewport.width / (window.devicePixelRatio || 1)}px`;
    const task = page.render({ canvasContext: canvas.getContext("2d"), viewport });
    state.renderTask = task;
    await task.promise;
    if (state.renderTask === task) state.renderTask = null;
    canvas.hidden = false;
    setStatus($("#viewerStatus"), "");
  } catch (error) {
    if (error?.name === "RenderingCancelledException") return;
    canvas.hidden = true;
    setStatus($("#viewerStatus"), "No se pudo dibujar esta página.", "danger");
    console.warn(error);
  }
}

async function openDocument(kind, button) {
  if (!state.partida) return;
  const label = kind === "agregado" ? "agregado" : "inscripción";
  setBusy(button, true, "Abriendo…");
  setStatus($("#docStatus"), `Obteniendo la ${label} del RPP…`, "busy");
  closeViewer();
  try {
    const response = await hubFetch(`/rpp/${kind}?partida=${encodeURIComponent(state.partida)}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    state.bytes = bytes;
    state.filename = `${kind}-${state.folio}.pdf`;
    state.pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    state.page = 1;
    state.zoom = 1.2;
    $("#viewerTitle").textContent = `${kind === "agregado" ? "Agregado" : "Inscripción"} · folio ${state.folio}`;
    $("#viewerCard").hidden = false;
    setStatus($("#docStatus"), "");
    await renderPage();
    $("#viewerCard").scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    const message = error instanceof HubError ? error.message
      : error instanceof TypeError ? "No se pudo conectar con JARVIS."
      : `No se pudo abrir la ${label}.`;
    setStatus($("#docStatus"), message, error instanceof HubError && error.status === 404 ? "warning" : "danger");
    if (error instanceof HubError && error.status === 401) requireLogin();
  } finally {
    setBusy(button, false);
  }
}

/* ---------- Sesión ---------- */

function setLoggedIn(loggedIn) {
  $("#loginCard").hidden = loggedIn;
  $("#workspace").hidden = !loggedIn;
  if (loggedIn) $("#folio").focus({ preventScroll: true });
  else {
    $("#resultCard").hidden = true;
    closeViewer();
    state.partida = null;
  }
}

function requireLogin() {
  setLoggedIn(false);
  setStatus($("#loginStatus"), "La sesión con el RPP caducó. Vuelve a conectar.", "warning");
}

async function login(event) {
  event.preventDefault();
  const button = $("#loginBtn");
  setBusy(button, true, "Conectando…");
  setStatus($("#loginStatus"), "Iniciando sesión en el RPP…", "busy");
  try {
    await hubJson("/rpp/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: $("#usuario").value.trim(), password: $("#password").value })
    });
    $("#password").value = "";
    setStatus($("#loginStatus"), "");
    setLoggedIn(true);
    toast("Sesión iniciada en el RPP.", { tone: "success" });
  } catch (error) {
    const message = error instanceof HubError ? error.message
      : error instanceof TypeError ? "No se pudo conectar con JARVIS."
      : "No fue posible iniciar sesión.";
    setStatus($("#loginStatus"), message, "danger");
  } finally {
    setBusy(button, false);
  }
}

async function search(event) {
  event.preventDefault();
  const folio = $("#folio").value.trim();
  if (!/^\d+$/.test(folio)) {
    setStatus($("#searchStatus"), "Escribe un folio real numérico.", "warning");
    return;
  }
  const button = $("#searchBtn");
  setBusy(button, true, "Buscando…");
  setStatus($("#searchStatus"), "Consultando el inmueble…", "busy");
  $("#resultCard").hidden = true;
  closeViewer();
  try {
    const info = await hubJson(`/rpp/inmueble?folio=${encodeURIComponent(folio)}`);
    setStatus($("#searchStatus"), "");
    renderProperty(info);
  } catch (error) {
    if (error instanceof HubError && error.status === 404) {
      setStatus($("#searchStatus"), `No se encontró el folio real ${folio}.`, "warning");
    } else if (error instanceof HubError && error.status === 401) {
      requireLogin();
    } else {
      setStatus($("#searchStatus"), error instanceof HubError ? error.message : "No se pudo consultar. Revisa la conexión con JARVIS.", "danger");
    }
  } finally {
    setBusy(button, false);
  }
}

async function logout() {
  try { await hubFetch("/rpp/logout", { method: "POST" }); } catch { /* da igual: se limpia la vista */ }
  setLoggedIn(false);
  setStatus($("#loginStatus"), "Sesión cerrada.", "info");
}

/* ---------- Arranque ---------- */

$("#loginForm").addEventListener("submit", login);
$("#searchForm").addEventListener("submit", search);
$("#logoutBtn").addEventListener("click", logout);
$("#viewAgregado").addEventListener("click", event => openDocument("agregado", event.currentTarget));
$("#viewInscripcion").addEventListener("click", event => openDocument("inscripcion", event.currentTarget));
$("#prevPage").addEventListener("click", () => { state.page -= 1; renderPage(); });
$("#nextPage").addEventListener("click", () => { state.page += 1; renderPage(); });
$("#zoomIn").addEventListener("click", () => { state.zoom = Math.min(state.zoom + 0.25, 4); renderPage(); });
$("#zoomOut").addEventListener("click", () => { state.zoom = Math.max(state.zoom - 0.25, 0.5); renderPage(); });
$("#closeViewer").addEventListener("click", closeViewer);
$("#downloadPdf").addEventListener("click", () => {
  if (state.bytes) downloadBlob(new Blob([state.bytes], { type: "application/pdf" }), state.filename);
});

(async () => {
  if (await hubAvailable()) {
    $("#loginCard").hidden = false;
    $("#usuario").focus({ preventScroll: true });
  } else {
    $("#hubNotice").hidden = false;
  }
})();
