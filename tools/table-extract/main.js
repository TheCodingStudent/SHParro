/*
 * Extractor de tablas (phase 1; remaining phases in ../PENDING.md): load PDFs locally with pdf.js,
 * preview pages and assign JSON templates to pages.
 */
import * as pdfjsLib from "./vendor/pdf.min.mjs";
import { $, html, render, on, createId, plural } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { initTheme } from "../../assets/js/core/theme.js";
import { setStatus, toast } from "../../assets/js/core/ui.js";
import { downloadJson } from "../../assets/js/core/io.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).toString();
initTheme();

const ZOOM = { min: 0.5, max: 2.5, step: 0.1 };
const PAGE_STATES = {
  "sin-plantilla": { label: "Sin plantilla", tone: "" },
  "plantilla-asignada": { label: "Plantilla asignada", tone: "success" },
  "lista-para-procesar": { label: "Lista para procesar", tone: "accent" },
  procesada: { label: "Procesada", tone: "success" },
  "requiere-revision": { label: "Requiere revisión", tone: "warning" },
  error: { label: "Error", tone: "danger" }
};

const state = { documents: [], templates: [], selectedDocumentId: null, selectedPageNumber: null, zoom: 1, renderTask: null };

const selectedDocument = () => state.documents.find(item => item.id === state.selectedDocumentId) || null;
const selectedPage = () => selectedDocument()?.pages.find(page => page.number === state.selectedPageNumber) || null;
const pageState = page => PAGE_STATES[page.status] || PAGE_STATES["sin-plantilla"];
const templateName = id => {
  const template = state.templates.find(item => item.id === id);
  return template ? (template.nombre || template.name || template.id) : "Plantilla desconocida";
};

/* ---------- Rendering ---------- */

function renderDocuments() {
  $("#documentCount").textContent = state.documents.length;
  if (!state.documents.length) {
    render($("#documentsList"), html`<div class="sp-empty">${icon("file")}<span>Añade uno o varios PDFs para comenzar.</span></div>`);
    return;
  }
  render($("#documentsList"), state.documents.map(item => html`
    <button class="te-item" type="button" data-document-id="${item.id}" aria-current="${item.id === state.selectedDocumentId}" ${item.error ? "disabled" : ""}>
      <span class="te-item__name" title="${item.name}">${item.name}</span>
      <span class="te-item__meta">
        ${item.error
          ? html`<span class="sp-badge sp-badge--danger">Error de lectura</span>`
          : html`<span>${plural(item.pageCount, "página", "páginas")}</span>`}
      </span>
    </button>`));
}

function renderPages() {
  const documentItem = selectedDocument();
  if (!documentItem) {
    render($("#pagesList"), html`<div class="sp-empty" style="grid-column: 1 / -1">${icon("file-text")}<span>Las páginas del documento aparecerán aquí.</span></div>`);
    return;
  }
  render($("#pagesList"), documentItem.pages.map(page => html`
    <button class="te-thumb" type="button" data-page-number="${page.number}" aria-current="${page.number === state.selectedPageNumber}"
      aria-label="Página ${page.number}: ${pageState(page).label}" title="${pageState(page).label}">
      <canvas aria-hidden="true"></canvas>
      <span class="sp-cluster" style="--sp-gap: 4px"><span class="te-thumb__dot" data-assigned="${Boolean(page.templateId)}"></span>${page.number}</span>
    </button>`));
  documentItem.pages.forEach(renderThumbnail);
}

async function renderThumbnail(page) {
  const canvas = $(`[data-page-number="${page.number}"] canvas`);
  const documentItem = selectedDocument();
  if (!canvas || !documentItem) return;
  try {
    const pdfPage = await documentItem.pdf.getPage(page.number);
    const viewport = pdfPage.getViewport({ scale: 0.2 });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await pdfPage.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
  } catch {
    // The main viewer reports rendering errors.
  }
}

function renderTemplates() {
  $("#templateCount").textContent = state.templates.length;
  if (!state.templates.length) {
    render($("#templatesList"), html`<div class="sp-empty">${icon("json")}<span>Importa un archivo JSON para agregar plantillas.</span></div>`);
    return;
  }
  const page = selectedPage();
  render($("#templatesList"), state.templates.map(template => {
    const assigned = page?.templateId === template.id;
    return html`<div class="te-item te-template">
      <span class="sp-stack" style="--sp-gap: 2px">
        <span class="te-item__name" title="${templateName(template.id)}">${templateName(template.id)}</span>
        <span class="te-item__meta">${template.descripcion || template.description || "Sin descripción"}</span>
      </span>
      <button class="sp-btn sp-btn--sm${assigned ? "" : " sp-btn--primary"}" type="button" data-assign-template="${template.id}" ${!page || assigned ? "disabled" : ""}>
        ${assigned ? html`${icon("check")}Asignada` : "Asignar"}
      </button>
    </div>`;
  }));
}

function updateViewerControls() {
  const documentItem = selectedDocument();
  const page = selectedPage();
  $("#previousPage").disabled = !page || page.number <= 1;
  $("#nextPage").disabled = !page || page.number >= documentItem.pageCount;
  $("#zoomOut").disabled = !page || state.zoom <= ZOOM.min + 1e-9;
  $("#zoomIn").disabled = !page || state.zoom >= ZOOM.max - 1e-9;
  $("#pageIndicator").textContent = page ? `${page.number} / ${documentItem.pageCount}` : "— / —";
  $("#zoomIndicator").textContent = `${Math.round(state.zoom * 100)}%`;
}

async function renderCurrentPage() {
  const documentItem = selectedDocument();
  const page = selectedPage();
  const canvas = $("#pageCanvas");
  if (state.renderTask) {
    state.renderTask.cancel();
    try { await state.renderTask.promise; } catch { /* cancelled on purpose */ }
    state.renderTask = null;
  }
  updateViewerControls();
  renderTemplates();
  $("#viewerDrop").hidden = Boolean(page);
  if (!documentItem || !page) {
    canvas.hidden = true;
    $("#viewerTitle").textContent = "Sin documento";
    setStatus($("#pageStatus"), "");
    return;
  }
  $("#viewerTitle").textContent = documentItem.name;
  $("#viewerTitle").title = documentItem.name;
  try {
    const pdfPage = await documentItem.pdf.getPage(page.number);
    const viewport = pdfPage.getViewport({ scale: state.zoom });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const renderTask = pdfPage.render({ canvasContext: canvas.getContext("2d"), viewport });
    state.renderTask = renderTask;
    await renderTask.promise;
    if (state.renderTask === renderTask) state.renderTask = null;
    canvas.hidden = false;
    const status = pageState(page);
    setStatus($("#pageStatus"), `Página ${page.number}: ${status.label}${page.templateId ? ` · ${templateName(page.templateId)}` : ""}`, page.templateId ? "success" : "info");
  } catch (error) {
    if (error?.name === "RenderingCancelledException") return;
    canvas.hidden = true;
    setStatus($("#pageStatus"), "No se pudo renderizar esta página.", "danger");
    console.warn(error);
  }
}

/* ---------- Actions ---------- */

function selectDocument(id) {
  state.selectedDocumentId = id;
  state.selectedPageNumber = selectedDocument()?.pages[0]?.number || null;
  state.zoom = 1;
  renderDocuments();
  renderPages();
  renderCurrentPage();
}

function selectPage(number) {
  state.selectedPageNumber = number;
  renderPages();
  renderCurrentPage();
  $(`[data-page-number="${number}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function assignTemplate(templateId) {
  const page = selectedPage();
  if (!page) {
    toast("Selecciona una página antes de asignar una plantilla.", { tone: "danger" });
    return;
  }
  page.templateId = templateId;
  page.status = "plantilla-asignada";
  renderPages();
  renderCurrentPage();
  toast(`Plantilla asignada a la página ${page.number}.`, { tone: "success" });
}

const isPdf = file => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

async function addFiles(fileList) {
  const files = [...fileList].filter(isPdf);
  if (!files.length) {
    if (fileList.length) toast("Sólo se aceptan archivos PDF.", { tone: "danger" });
    return;
  }
  let added = 0;
  let skipped = 0;
  for (const file of files) {
    const duplicate = state.documents.some(item => item.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified);
    if (duplicate) { skipped += 1; continue; }
    const documentItem = { id: createId("pdf"), file, name: file.name, pdf: null, pageCount: 0, pages: [], error: null };
    try {
      documentItem.pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      documentItem.pageCount = documentItem.pdf.numPages;
      documentItem.pages = Array.from({ length: documentItem.pageCount }, (_, index) => ({ number: index + 1, status: "sin-plantilla", templateId: null }));
    } catch (error) {
      documentItem.error = error?.message || "PDF no válido";
    }
    state.documents.push(documentItem);
    added += 1;
  }
  renderDocuments();
  if (!selectedDocument()) {
    const firstValid = state.documents.find(item => !item.error);
    if (firstValid) selectDocument(firstValid.id);
  }
  const errors = state.documents.filter(item => item.error).length;
  toast(`${plural(added, "documento añadido", "documentos añadidos")}${skipped ? ` · ${skipped} duplicado${skipped === 1 ? "" : "s"} omitido${skipped === 1 ? "" : "s"}` : ""}${errors ? ` · ${errors} con error` : ""}.`, { tone: errors ? "danger" : "success" });
}

function setTemplates(parsed) {
  const templates = Array.isArray(parsed) ? parsed : parsed?.plantillas;
  if (!Array.isArray(templates)) throw new Error("El JSON no contiene un arreglo de plantillas.");
  state.templates = templates.filter(template => template && template.id);
  renderTemplates();
}

async function importTemplates(file) {
  try {
    setTemplates(JSON.parse(await file.text()));
    renderCurrentPage();
    toast(`${plural(state.templates.length, "plantilla cargada", "plantillas cargadas")}.`, { tone: "success" });
  } catch (error) {
    toast(`No se pudo importar el JSON: ${error.message}`, { tone: "danger" });
  }
}

async function loadStarterTemplates() {
  try {
    const response = await fetch("./templates.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    setTemplates(await response.json());
  } catch {
    state.templates = [];
    renderTemplates();
  }
}

function setZoom(value) {
  state.zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(value * 10) / 10));
  renderCurrentPage();
}

/* ---------- Events ---------- */

["#pdfFiles", "#pdfFolder", "#pdfDrop"].forEach(selector => $(selector).addEventListener("change", event => {
  const files = [...event.target.files];
  event.target.value = "";
  addFiles(files);
}));
$("#templateFile").addEventListener("change", event => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file) importTemplates(file);
});
$("#exportTemplates").addEventListener("click", () => {
  downloadJson({ version: "1.0", plantillas: state.templates }, "plantillas-table-extract.json");
  toast("Archivo JSON de plantillas descargado.");
});

on($("#documentsList"), "click", "[data-document-id]", (event, button) => selectDocument(button.dataset.documentId));
on($("#pagesList"), "click", "[data-page-number]", (event, button) => selectPage(Number(button.dataset.pageNumber)));
on($("#templatesList"), "click", "[data-assign-template]", (event, button) => assignTemplate(button.dataset.assignTemplate));

$("#previousPage").addEventListener("click", () => selectPage(state.selectedPageNumber - 1));
$("#nextPage").addEventListener("click", () => selectPage(state.selectedPageNumber + 1));
$("#zoomOut").addEventListener("click", () => setZoom(state.zoom - ZOOM.step));
$("#zoomIn").addEventListener("click", () => setZoom(state.zoom + ZOOM.step));

// Drop PDFs anywhere on the viewer, also once a document is open.
const canvasWrap = $("#canvasWrap");
canvasWrap.addEventListener("dragover", event => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  $("#viewerDrop").classList.add("is-dragover");
});
canvasWrap.addEventListener("dragleave", () => $("#viewerDrop").classList.remove("is-dragover"));
canvasWrap.addEventListener("drop", event => {
  $("#viewerDrop").classList.remove("is-dragover");
  if (event.target.closest?.("#viewerDrop")) return; // the file input handles it
  event.preventDefault();
  addFiles(event.dataTransfer.files);
});

renderDocuments();
renderPages();
renderCurrentPage();
loadStarterTemplates();
