/*
 * TRAN-ALL interface: configuration, editable point sheet, transformation run and results.
 * Service logic lives in inegi.js; the printable report in report.js.
 */
import { $, $$, html, render } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { initTheme } from "../../assets/js/core/theme.js";
import { setStatus, setBusy, flashLabel, notice, toast } from "../../assets/js/core/ui.js";
import { parseNumber, formatNumber } from "../../assets/js/core/format.js";
import { copyText, toTsv } from "../../assets/js/core/io.js";
import { createSheet } from "../../assets/js/core/sheet.js";
import { routeFor, transformPoints } from "./inegi.js";
import { openReport } from "./report.js";

initTheme();

const FIELDS = { sourceFrame: "source_frame", targetFrame: "target_frame", zone: "zone", zType: "z_type" };
const STATUS = {
  transformado: { label: "Transformado", tone: "success" },
  sin_transformacion: { label: "Sin transformación", tone: "" },
  procesando: { label: "Procesando", tone: "warning" },
  bloqueado: { label: "Bloqueado", tone: "danger" }
};
const HEADERS = ["ID", "Este origen", "Norte origen", "Z original", "Este destino", "Norte destino", "Altura destino", "Estado", "Observaciones"];

let busy = false;
let lastRun = null;

/* ---------- Configuration ---------- */

function configuration() {
  const config = Object.fromEntries(Object.entries(FIELDS).map(([id, key]) => {
    const value = $(`#${id}`).value;
    return [key, id === "zone" && value ? Number(value) : value];
  }));
  config.hemisphere = "N";
  return config;
}

const configComplete = config => Object.values(FIELDS).every(key => config[key]);

function renderRouteNotice() {
  const config = configuration();
  const container = $("#routeNotice");
  if (!config.source_frame || !config.target_frame) {
    render(container, "");
    return;
  }
  const route = routeFor(config);
  if (!route.length) {
    render(container, notice("info", "Los marcos son iguales: las coordenadas se conservan sin consultar a INEGI."));
  } else if (route.includes("TRANITRF") && config.z_type && config.z_type !== "ellipsoidal") {
    render(container, notice("warning", `La ruta ${route.join(" → ")} usa TRANITRF, que requiere Z como altura elipsoidal.`, "Tipo de Z incompatible"));
  } else {
    const detail = route.includes("TRANITRF") ? "TRANITRF procesa el lote completo y requiere altura elipsoidal." : "TRANINV consulta cada punto por separado.";
    render(container, notice("info", detail, `Ruta: ${route.join(" → ")}`));
  }
}

/* ---------- Points ---------- */

const newPoint = index => ({ id: `P${String(index + 1).padStart(2, "0")}`, easting: "", northing: "", z: "" });

const sheet = createSheet($("#pointsSheet"), {
  columns: [
    { key: "id", label: "ID", placeholder: "P01" },
    { key: "easting", label: "Este", numeric: true, placeholder: "500000" },
    { key: "northing", label: "Norte", numeric: true, placeholder: "2300000" },
    { key: "z", label: "Z", numeric: true, placeholder: "0" }
  ],
  minRows: 0,
  newRow: newPoint,
  emptyText: "No hay puntos. Pega datos desde Excel o agrega una fila.",
  onChange: updateInterface
});

function validPoints() {
  return sheet.getRows().map(row => ({
    id: String(row.id ?? "").trim(),
    easting: parseNumber(row.easting),
    northing: parseNumber(row.northing),
    z: parseNumber(row.z)
  })).filter(point => point.id && point.easting !== null && point.northing !== null && point.z !== null);
}

/* ---------- Interface state ---------- */

function setStep(name, state) {
  const step = $(`.sp-step[data-step="${name}"]`);
  step.dataset.state = state;
  render(step.querySelector(".sp-step__num"), state === "done" ? icon("check") : String([...step.parentElement.children].indexOf(step) + 1));
}

function updateInterface() {
  const config = configuration();
  const total = sheet.getRows().length;
  const valid = validPoints().length;
  const incompatibleZ = routeFor(config).includes("TRANITRF") && config.z_type && config.z_type !== "ellipsoidal";
  const ready = configComplete(config) && valid > 0 && !incompatibleZ;
  $("#transform").disabled = busy || !ready;
  setStep("config", configComplete(config) ? "done" : "current");
  setStep("points", valid ? "done" : configComplete(config) ? "current" : "");
  setStep("results", lastRun ? "done" : ready ? "current" : "");

  const status = $("#pointsStatus");
  if (!total) setStatus(status, "");
  else if (valid === total) setStatus(status, `${valid} ${valid === 1 ? "punto válido" : "puntos válidos"}.`, "success");
  else setStatus(status, `${valid} de ${total} filas válidas. Cada punto necesita ID, Este, Norte y Z numéricos.`, "warning");
}

/* ---------- Results ---------- */

function resultCells(source, point) {
  const status = STATUS[point.status] || { label: point.status || "", tone: "" };
  return [
    { text: source.id },
    { text: formatNumber(source.easting), numeric: true },
    { text: formatNumber(source.northing), numeric: true },
    { text: formatNumber(source.z), numeric: true },
    { text: formatNumber(point.target?.easting), numeric: true },
    { text: formatNumber(point.target?.northing), numeric: true },
    { text: formatNumber(point.target_height), numeric: true },
    { text: status.label, tone: status.tone, badge: true },
    { text: point.warning || "", wrap: true }
  ];
}

function renderResults(points, report, messages) {
  const byId = new Map(report.points.map(point => [point.id, point]));
  const failed = messages.some(message => message.tone === "danger");
  const rows = points.map(source => resultCells(source, byId.get(source.id) || { status: "bloqueado", warning: failed ? "El proceso se detuvo antes de este punto." : "" }));
  lastRun = { report, rows };
  render($("#resultRows"), rows.map(cells => html`<tr>${cells.map(cell => cell.badge
    ? html`<td><span class="sp-badge${cell.tone ? ` sp-badge--${cell.tone}` : ""}">${cell.text}</span></td>`
    : html`<td class="${cell.numeric ? "is-num" : cell.wrap ? "is-wrap" : ""}">${cell.text}</td>`)}</tr>`));
  render($("#messages"), messages.map(message => notice(message.tone, message.text)));
  $("#copyResults").disabled = !rows.length;
  $("#generateReport").disabled = !rows.length;
}

async function runTransformation() {
  if (busy) return;
  const points = validPoints();
  busy = true;
  updateInterface();
  setBusy($("#transform"), true, "Transformando…");
  render($("#messages"), "");
  $("#resultsCard").scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const { report, messages } = await transformPoints(points, configuration(), {
      onProgress: text => setStatus($("#progress"), text, "busy")
    });
    renderResults(points, report, messages);
  } finally {
    busy = false;
    setBusy($("#transform"), false);
    setStatus($("#progress"), "");
    updateInterface();
  }
}

async function copyResults(event) {
  if (!lastRun?.rows.length) return;
  const text = toTsv([HEADERS, ...lastRun.rows.map(cells => cells.map(cell => cell.text))]);
  if (await copyText(text)) flashLabel(event.currentTarget, "Copiado");
  else toast("No se pudo copiar al portapapeles.", { tone: "danger" });
}

function generateReport() {
  if (!lastRun) return;
  if (!openReport(lastRun.report, HEADERS, lastRun.rows)) {
    toast("El navegador bloqueó la pestaña del reporte. Permite las ventanas emergentes para este sitio.", { tone: "danger" });
  }
}

/* ---------- Events ---------- */

Object.keys(FIELDS).forEach(id => $(`#${id}`).addEventListener("change", () => {
  renderRouteNotice();
  updateInterface();
}));
$("#addPoint").addEventListener("click", () => sheet.addRow());
$("#swapCoordinates").addEventListener("click", () => sheet.swap("easting", "northing"));
$("#clearPoints").addEventListener("click", () => sheet.clear());
$("#transform").addEventListener("click", runTransformation);
$("#copyResults").addEventListener("click", copyResults);
$("#generateReport").addEventListener("click", generateReport);

$$(".sp-step").forEach(step => { step.dataset.state = ""; });
updateInterface();
