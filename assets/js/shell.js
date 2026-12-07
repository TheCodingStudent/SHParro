/*
 * SHParro shell: tool registry, sidebar, home catalog, command palette and iframe router.
 * Routes: "#tool=<id>" opens a tool; no hash shows the home catalog.
 * Each tool keeps its own iframe once opened, so switching tools preserves their state.
 */
import { $, $$, html, render } from "./core/dom.js";
import { icon } from "./core/icons.js";
import { toast } from "./core/ui.js";
import { matchesQuery } from "./core/format.js";
import { initTheme, setThemePreference, getThemePreference, onThemeChange } from "./core/theme.js";
import { hubAvailable } from "./core/hub.js";

const FALLBACK_TOOLS = [
  { id: "tran-all", name: "Transformación de coordenadas INEGI", shortName: "TRAN-ALL", description: "Transforma coordenadas UTM entre NAD27, ITRF92 y ITRF2008 con los servicios oficiales de INEGI.", category: "Geodesia y coordenadas", path: "./tools/tran-all/", status: "available", offline: false, icon: "globe" },
  { id: "utm-converter", name: "Conversor UTM", shortName: "UTM", description: "Convierte coordenadas UTM a geográficas y viceversa, punto por punto o por lote.", category: "Geodesia y coordenadas", path: "./tools/utm-converter/", status: "available", offline: true, icon: "swap" },
  { id: "gnss-sky", name: "Cielo GNSS", shortName: "GNSS", description: "Satélites GPS, GLONASS, Galileo y BeiDou en vivo, DOP y pronóstico de 24 h para tu ubicación, avisos GPS y clima espacial.", category: "Geodesia y coordenadas", path: "./tools/gnss-sky/", status: "available", offline: false, icon: "satellite" },
  { id: "armaps", name: "ArMAPS", shortName: "MAPAS", description: "Visor cartográfico con mapas base y capas WMS de INEGI, CONABIO y NASA.", category: "Mapas y relieve", path: "./tools/armaps/", status: "available", offline: false, icon: "map" },
  { id: "cem-elevation", name: "Consulta de elevaciones CEM", shortName: "CEM", description: "Consulta elevaciones por punto o por lote y descarga modelos digitales de elevación de INEGI.", category: "Mapas y relieve", path: "./tools/cem-elevation/", status: "available", offline: false, icon: "mountain" },
  { id: "field-notes", name: "Notas de campo", shortName: "NOTAS", description: "Registra notas con imágenes y la ubicación del dispositivo, organizadas por proyecto.", category: "Campo y documentos", path: "./tools/field-notes/", status: "available", offline: true, icon: "notebook" },
  { id: "table-extract", name: "Extractor de tablas", shortName: "TABLAS", description: "Carga PDFs, revisa sus páginas y asigna plantillas para extraer tablas localmente.", category: "Campo y documentos", path: "./tools/table-extract/", status: "available", offline: true, icon: "table" }
];

const SIDEBAR_KEY = "shparro.sidebar";
const RECENT_KEY = "shparro.recentTools";
const MOBILE = window.matchMedia("(max-width: 760px)");

const shell = $("#shell");
const homeView = $("#homeView");
const toolView = $("#toolView");
const toolLoading = $("#toolLoading");
const palette = $("#palette");
const paletteInput = $("#paletteInput");
const paletteList = $("#paletteList");

let tools = [];
let activeToolId = null;
const frames = new Map();

/* ---------- Helpers ---------- */

const toolById = id => tools.find(tool => tool.id === id);
const toolUrl = tool => new URL(tool.path, document.baseURI).href;
const toolIcon = tool => icon(tool.icon || "grid");

function readStorage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
}

function groupByCategory(list) {
  const groups = new Map();
  list.forEach(tool => {
    if (!groups.has(tool.category)) groups.set(tool.category, []);
    groups.get(tool.category).push(tool);
  });
  return [...groups];
}

function availabilityBadge(tool) {
  return tool.offline
    ? html`<span class="sp-badge sp-badge--success">${icon("check")}Funciona sin conexión</span>`
    : html`<span class="sp-badge">${icon("wifi")}Requiere internet</span>`;
}

/* ---------- Rendering ---------- */

function renderNav() {
  render($("#toolNav"), groupByCategory(tools).map(([category, items]) => html`
    <div class="shell-nav__group" role="group" aria-label="${category}">
      <span class="shell-nav__label">${category}</span>
      ${items.map(tool => html`<a class="shell-nav__item" href="#tool=${encodeURIComponent(tool.id)}" data-tool-id="${tool.id}" title="${tool.name}">
        ${toolIcon(tool)}<span class="shell-hide-collapsed">${tool.name}</span></a>`)}
    </div>`));
}

function renderCatalog() {
  render($("#catalog"), groupByCategory(tools).map(([category, items]) => html`
    <section class="shell-section" aria-label="${category}">
      <h2 class="shell-section__title">${category}</h2>
      <div class="tool-grid">
        ${items.map(tool => html`<a class="tool-card" href="#tool=${encodeURIComponent(tool.id)}">
          <span class="tool-card__icon">${toolIcon(tool)}</span>
          <span class="tool-card__body">
            <span class="tool-card__name">${tool.name}</span>
            <span class="tool-card__desc">${tool.description}</span>
          </span>
          <span class="tool-card__meta"><span class="sp-badge sp-badge--accent">${tool.shortName}</span>${availabilityBadge(tool)}</span>
        </a>`)}
      </div>
    </section>`));
}

function renderRecent() {
  const recent = readStorage(RECENT_KEY, []).map(toolById).filter(Boolean).slice(0, 4);
  $("#recentSection").hidden = !recent.length;
  render($("#recentList"), recent.map(tool => html`<a class="sp-btn" href="#tool=${encodeURIComponent(tool.id)}">${toolIcon(tool)}${tool.name}</a>`));
}

function rememberTool(id) {
  const recent = readStorage(RECENT_KEY, []).filter(item => item !== id);
  writeStorage(RECENT_KEY, [id, ...recent].slice(0, 6));
}

function renderTopbar(tool) {
  const title = $("#topbarTitle");
  if (!tool) {
    render(title, html`<span class="shell-topbar__text"><span class="shell-topbar__name">Inicio</span></span>`);
    $("#toolActions").hidden = true;
    document.title = "SHParro — Herramientas geoespaciales";
    return;
  }
  render(title, html`<span class="shell-topbar__icon">${toolIcon(tool)}</span>
    <span class="shell-topbar__text"><span class="shell-topbar__name">${tool.name}</span><span class="shell-topbar__meta">${tool.description}</span></span>`);
  $("#toolActions").hidden = false;
  $("#openToolTab").href = toolUrl(tool);
  document.title = `${tool.name} — SHParro`;
}

function markActiveNav() {
  $$(".shell-nav__item[data-tool-id]").forEach(item => {
    if (item.dataset.toolId === activeToolId) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  $$('.shell-nav__item[data-nav="home"]').forEach(item => {
    if (!activeToolId) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
}

/* ---------- Routing ---------- */

function frameFor(tool) {
  if (frames.has(tool.id)) return frames.get(tool.id);
  const frame = document.createElement("iframe");
  frame.title = tool.name;
  frame.allow = "geolocation; clipboard-read; clipboard-write; fullscreen";
  frame.hidden = true;
  frame.addEventListener("load", () => {
    if (activeToolId === tool.id) toolLoading.hidden = true;
    // Same-origin tools: let Ctrl+K and Escape reach the shell while focus is inside the tool.
    try { frame.contentWindow.addEventListener("keydown", handleGlobalKeys); } catch { /* cross-origin tool */ }
  });
  frame.src = toolUrl(tool);
  toolView.append(frame);
  frames.set(tool.id, frame);
  toolLoading.hidden = false;
  return frame;
}

function showHome() {
  activeToolId = null;
  homeView.hidden = false;
  toolView.hidden = true;
  frames.forEach(frame => { frame.hidden = true; });
  renderTopbar(null);
  renderRecent();
  markActiveNav();
}

function showTool(id) {
  const tool = toolById(id);
  if (!tool) {
    toast("La herramienta solicitada no está registrada.", { tone: "danger" });
    history.replaceState(null, "", location.pathname + location.search);
    showHome();
    return;
  }
  activeToolId = id;
  homeView.hidden = true;
  toolView.hidden = false;
  toolLoading.hidden = true;
  const frame = frameFor(tool);
  frames.forEach((item, key) => { item.hidden = key !== id; });
  renderTopbar(tool);
  markActiveNav();
  rememberTool(id);
  if (!tool.offline && !navigator.onLine) toast("Sin conexión: esta herramienta necesita internet para consultar sus servicios.", { tone: "danger" });
  frame.focus?.();
}

function route() {
  const match = location.hash.match(/^#tool=([^&]+)/);
  if (match) showTool(decodeURIComponent(match[1]));
  else showHome();
  closeDrawer();
}

function goHome(event) {
  event?.preventDefault();
  if (location.hash) history.pushState(null, "", location.pathname + location.search);
  route();
}

/* ---------- Sidebar and drawer ---------- */

function setCollapsed(collapsed) {
  shell.dataset.sidebar = collapsed ? "collapsed" : "expanded";
  const button = $("#collapseSidebar");
  button.setAttribute("aria-expanded", String(!collapsed));
  button.setAttribute("aria-label", collapsed ? "Expandir barra lateral" : "Contraer barra lateral");
  button.title = button.getAttribute("aria-label");
  writeStorage(SIDEBAR_KEY, collapsed ? "collapsed" : "expanded");
}

function openDrawer() {
  shell.dataset.drawer = "open";
  $("#scrim").hidden = false;
  $("#openDrawer").setAttribute("aria-expanded", "true");
  $("#sidebar .shell-nav__item")?.focus();
}

function closeDrawer() {
  if (shell.dataset.drawer !== "open") return;
  delete shell.dataset.drawer;
  $("#scrim").hidden = true;
  $("#openDrawer").setAttribute("aria-expanded", "false");
}

/* ---------- Command palette ---------- */

let paletteResults = [];
let paletteIndex = 0;

function renderPalette() {
  const query = paletteInput.value;
  paletteResults = tools.filter(tool => matchesQuery(`${tool.name} ${tool.shortName} ${tool.description} ${tool.category} ${tool.keywords || ""}`, query));
  paletteIndex = Math.min(paletteIndex, Math.max(0, paletteResults.length - 1));
  if (!paletteResults.length) {
    render(paletteList, html`<li class="shell-palette__empty">No se encontraron herramientas para “${query}”.</li>`);
    paletteInput.removeAttribute("aria-activedescendant");
    return;
  }
  render(paletteList, paletteResults.map((tool, index) => html`
    <li class="shell-palette__item" id="palette-${tool.id}" role="option" data-index="${index}" aria-selected="${index === paletteIndex}">
      <span class="tool-card__icon">${toolIcon(tool)}</span>
      <span class="shell-palette__text"><strong>${tool.name}</strong><span>${tool.category} · ${tool.description}</span></span>
      ${tool.id === activeToolId ? html`<span class="sp-badge sp-badge--accent">Abierta</span>` : ""}
    </li>`));
  paletteInput.setAttribute("aria-activedescendant", `palette-${paletteResults[paletteIndex].id}`);
  $(`#palette-${CSS.escape(paletteResults[paletteIndex].id)}`)?.scrollIntoView({ block: "nearest" });
}

function openPalette() {
  if (palette.open) return;
  closeDrawer();
  paletteInput.value = "";
  paletteIndex = 0;
  renderPalette();
  palette.showModal();
  paletteInput.focus();
}

function choosePaletteItem(index) {
  const tool = paletteResults[index];
  if (!tool) return;
  palette.close();
  location.hash = `tool=${encodeURIComponent(tool.id)}`;
}

paletteInput.addEventListener("input", () => { paletteIndex = 0; renderPalette(); });
paletteInput.addEventListener("keydown", event => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (!paletteResults.length) return;
    paletteIndex = (paletteIndex + (event.key === "ArrowDown" ? 1 : -1) + paletteResults.length) % paletteResults.length;
    renderPalette();
  } else if (event.key === "Enter") {
    event.preventDefault();
    choosePaletteItem(paletteIndex);
  }
});
paletteList.addEventListener("click", event => {
  const item = event.target.closest(".shell-palette__item");
  if (item) choosePaletteItem(Number(item.dataset.index));
});
palette.addEventListener("click", event => { if (event.target === palette) palette.close(); });

/* ---------- Global keys, theme and connection ---------- */

function handleGlobalKeys(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openPalette();
  } else if (event.key === "Escape") {
    closeDrawer();
  }
}

function syncThemeButtons() {
  const preference = getThemePreference();
  $$("[data-theme-choice]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.themeChoice === preference)));
  const meta = document.querySelectorAll('meta[name="theme-color"]');
  const color = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  meta.forEach(item => item.setAttribute("content", color));
}

function updateConnection(notify = false) {
  const online = navigator.onLine;
  const status = $("#connectionStatus");
  status.dataset.online = String(online);
  status.title = online ? "En línea" : "Sin conexión";
  render(status, html`${icon(online ? "wifi" : "wifi-off")}<span>${online ? "En línea" : "Sin conexión"}</span>`);
  if (notify) toast(online ? "Conexión restablecida." : "Sin conexión. Las herramientas sin conexión siguen disponibles.", { tone: online ? "success" : "danger" });
}

/* ---------- Startup ---------- */

async function loadTools() {
  try {
    const response = await fetch("./tools.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    tools = await response.json();
  } catch (error) {
    tools = FALLBACK_TOOLS;
    toast("No se pudo cargar tools.json; se usa el registro interno.", { tone: "danger" });
    console.warn(error);
  }
}

async function start() {
  initTheme();
  onThemeChange(syncThemeButtons);
  syncThemeButtons();
  setCollapsed(readStorage(SIDEBAR_KEY, "expanded") === "collapsed");
  updateConnection();

  $$("[data-theme-choice]").forEach(button => button.addEventListener("click", () => setThemePreference(button.dataset.themeChoice)));
  $("#collapseSidebar").addEventListener("click", () => setCollapsed(shell.dataset.sidebar !== "collapsed"));
  $("#openDrawer").addEventListener("click", openDrawer);
  $("#scrim").addEventListener("click", closeDrawer);
  ["#openPaletteSidebar", "#openPaletteHero", "#openPaletteTopbar"].forEach(selector => $(selector).addEventListener("click", openPalette));
  $$('[data-nav="home"]').forEach(link => link.addEventListener("click", goHome));
  $("#reloadTool").addEventListener("click", () => {
    const frame = frames.get(activeToolId);
    if (!frame) return;
    toolLoading.hidden = false;
    frame.contentWindow?.location.reload();
  });
  $("#sidebar").addEventListener("click", event => { if (event.target.closest(".shell-nav__item") && MOBILE.matches) closeDrawer(); });
  document.addEventListener("keydown", handleGlobalKeys);
  window.addEventListener("hashchange", route);
  window.addEventListener("online", () => updateConnection(true));
  window.addEventListener("offline", () => updateConnection(true));
  MOBILE.addEventListener("change", closeDrawer);

  hubAvailable().then(available => { $("#hubLink").hidden = !available; });

  await loadTools();
  renderNav();
  renderCatalog();
  route();
}

start();
