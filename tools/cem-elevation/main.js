/*
 * CEM: elevation queries against INEGI.
 * - Chart downloads (MDE 1:10,000) from the elevacionesmex catalog.
 * - Point and batch elevation from the national CEM WCS (GeoTIFF read with geotiff.js).
 */
import { $, html, render } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { initTheme } from "../../assets/js/core/theme.js";
import { setStatus, setBusy, flashLabel, initTabs, toast } from "../../assets/js/core/ui.js";
import { parseNumber, formatNumber, fixed } from "../../assets/js/core/format.js";
import { copyText, toTsv, downloadCsv } from "../../assets/js/core/io.js";
import { createSheet } from "../../assets/js/core/sheet.js";
import { hubAvailable, hubJson } from "../../assets/js/core/hub.js";
import { initViewer } from "./viewer.js";

initTheme();

const WCS_URL = "https://gaia.inegi.org.mx/geoserver/cem30_workespace/wcs";
const CHART_BASE = "https://www.inegi.org.mx/app/geo2/elevacionesmex/";
const COVERAGES = { 15: "cem3_r15", 30: "cem3_r30", 60: "cem3_r60", 90: "cem3_r90", 120: "cem3_r120" };
const BOUNDS = { south: 14.5, north: 32.75, west: -117.2, east: -86.7 };

const toNumber = value => parseNumber(value, { decimalComma: true }) ?? NaN;

/* ---------- Services ---------- */

function wcsUrl(lat, lon, resolution) {
  const delta = resolution === 15 ? 0.002 : 0.01;
  const params = new URLSearchParams({
    service: "WCS", version: "1.0.0", request: "GetCoverage",
    coverage: `cem30_workespace:${COVERAGES[resolution]}`,
    crs: "EPSG:4326", bbox: [lon - delta, lat - delta, lon + delta, lat + delta].join(","),
    format: "GeoTIFF", width: "32", height: "32"
  });
  return `${WCS_URL}?${params}`;
}

const insideMexico = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon)
  && lat >= BOUNDS.south && lat <= BOUNDS.north && lon >= BOUNDS.west && lon <= BOUNDS.east;

async function queryElevation(lat, lon, resolution) {
  if (!window.GeoTIFF) throw new Error("No se pudo cargar la librería GeoTIFF; revisa la conexión.");
  const response = await fetch(wcsUrl(lat, lon, resolution));
  if (!response.ok) throw new Error(`INEGI respondió ${response.status}.`);
  const tiff = await GeoTIFF.fromArrayBuffer(await response.arrayBuffer());
  const image = await tiff.getImage();
  const raster = await image.readRasters({ samples: [0] });
  const [minX, minY, maxX, maxY] = image.getBoundingBox();
  const width = image.getWidth();
  const height = image.getHeight();
  const col = Math.max(0, Math.min(width - 1, Math.floor((lon - minX) / (maxX - minX) * width)));
  const row = Math.max(0, Math.min(height - 1, Math.floor((maxY - lat) / (maxY - minY) * height)));
  const elevation = Number(raster[0][row * width + col]);
  const nodata = Number(image.getGDALNoData?.()); // nodata real del CEM = 32767 (no -32768)
  if (!Number.isFinite(elevation) || elevation === 32767 || elevation === nodata || elevation <= -32768) {
    throw new Error("El punto no contiene una elevación válida.");
  }
  return elevation;
}

/* ---------- Chart downloads ---------- */

const FILE_FORMATS = { "_b": "Binario (BIL)", "_as": "ASCII", "_gr": "GRID", "_tif": "GeoTIFF", "_xyz": "XYZ" };

/**
 * INEGI record → product with its files. `url_descarga` is the base URL and `archivo` lists the
 * variants as "|_b.zip,4.65 MB|_as.zip,8.42 MB"; each file is base + suffix.
 */
function chartProduct(record) {
  const files = String(record.archivo || "").split("|").filter(Boolean).map(entry => {
    const [suffix, size = ""] = entry.split(",");
    const key = suffix.replace(/\.zip$/i, "");
    return { href: `${record.url_descarga}${suffix}`, label: FILE_FORMATS[key] || suffix, size: size.trim() };
  });
  return {
    title: String(record.titulo || record.cve_carta || "Modelo digital de elevación").replace(/\s+\S+$/, ""),
    meta: [record.edicion && `Edición ${record.edicion}`, record.datum].filter(Boolean).join(" · "),
    files
  };
}

async function fetchCharts(params) {
  // INEGI no permite CORS en este catálogo, así que solo funciona por el proxy de JARVIS.
  if (!await hubAvailable()) {
    throw new Error("El catálogo de cartas de INEGI necesita JARVIS (lo bloquea por CORS). Abre SHParro desde JARVIS para descargar cartas.");
  }
  return hubJson("/inegi/cem/cartas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clave: params.cve, resolucion: params.res, modelo: params.mod })
  });
}

$("#chartForm").addEventListener("submit", async event => {
  event.preventDefault();
  const code = $("#chartCode").value.trim().toUpperCase();
  const resolution = $("#chartResolution").value;
  const model = $("#chartModel").value;
  const list = $("#chartResult");
  const status = $("#chartStatus");
  list.hidden = true;
  $("#viewChartInViewer").hidden = true;
  if (!code) {
    setStatus(status, "Captura una clave de carta.", "warning");
    $("#chartCode").focus();
    return;
  }
  setBusy($("#findChart"), true, "Buscando…");
  setStatus(status, "Consultando el catálogo oficial de cartas…", "busy");
  try {
    const records = await fetchCharts({ res: resolution, mod: model, cve: code });
    if (!Array.isArray(records) || !records.length) {
      setStatus(status, `No se encontró la carta ${code} con resolución ${resolution} m en el modelo seleccionado. Las claves 1:10,000 tienen 8 caracteres, por ejemplo E14A39F2.`, "warning");
      return;
    }
    const products = records.map(chartProduct);
    render(list, products.map(product => html`
      <li class="cem-download">${icon("file")}
        <span class="cem-download__info"><span class="cem-download__name">${product.title}</span><span class="sp-muted">${product.meta}</span></span>
        <span class="sp-cluster cem-download__files">${product.files.map(file => html`
          <a class="sp-btn sp-btn--sm" href="${file.href}" download>${icon("download")}${file.label}${file.size ? html` <span class="sp-muted">${file.size}</span>` : ""}</a>`)}
        </span></li>`));
    list.hidden = false;
    // La carta de 5 m se puede abrir en el visor (mapa de color + elevación). El 1.5 m suele ser demasiado grande.
    const viewBtn = $("#viewChartInViewer");
    if (resolution === "5") {
      viewBtn.dataset.clave = code;
      viewBtn.dataset.modelo = model;
      viewBtn.hidden = false;
    }
    setStatus(status, `${products.length} ${products.length === 1 ? "producto disponible" : "productos disponibles"} para ${code}.`, "success");
  } catch (error) {
    const detail = error instanceof TypeError ? "no se pudo conectar con JARVIS" : error.message;
    render(status, html`${icon("x-circle")}<span>${detail} <a href="${CHART_BASE}" target="_blank" rel="noopener">Abrir el catálogo oficial de INEGI</a></span>`);
    status.dataset.tone = "danger";
  } finally {
    setBusy($("#findChart"), false);
  }
});

/* ---------- Point query ---------- */

function metric(label, value, hero = false) {
  return html`<div class="sp-metric${hero ? " sp-metric--hero" : ""}"><span class="sp-metric__label">${label}</span><span class="sp-metric__value">${value}</span></div>`;
}

$("#pointForm").addEventListener("submit", async event => {
  event.preventDefault();
  const lat = toNumber($("#latitude").value);
  const lon = toNumber($("#longitude").value);
  const resolution = Number($("#pointResolution").value);
  const result = $("#pointResult");
  const status = $("#pointStatus");
  result.hidden = true;
  if (!insideMexico(lat, lon)) {
    setStatus(status, "Captura coordenadas geográficas válidas dentro de la cobertura del CEM (territorio nacional).", "warning");
    return;
  }
  setBusy($("#queryPoint"), true, "Consultando…");
  setStatus(status, "Consultando la cobertura WCS de INEGI…", "busy");
  try {
    const elevation = await queryElevation(lat, lon, resolution);
    render(result, html`
      ${metric("Elevación", `${formatNumber(elevation, 2, 2)} m`, true)}
      <div class="sp-result__grid">
        ${metric("Latitud", fixed(lat, 6))}${metric("Longitud", fixed(lon, 6))}${metric("Modelo", `CEM ${resolution} m`)}
      </div>
      <div class="sp-cluster">
        <a class="sp-btn sp-btn--sm" href="${wcsUrl(lat, lon, resolution)}" target="_blank" rel="noopener">${icon("download")}Raster del área (GeoTIFF)</a>
      </div>`);
    result.hidden = false;
    setStatus(status, "");
  } catch (error) {
    setStatus(status, `${error.message} El servicio de INEGI puede no estar disponible o bloquear solicitudes desde este sitio (CORS).`, "danger");
  } finally {
    setBusy($("#queryPoint"), false);
  }
});

/* ---------- Batch query ---------- */

let batchDone = false;
const sheet = createSheet($("#batchSheet"), {
  columns: [
    { key: "lat", label: "Latitud", numeric: true, placeholder: "19.4326" },
    { key: "lon", label: "Longitud", numeric: true, placeholder: "-99.1332" }
  ],
  resultColumns: [{
    key: "elevation",
    label: "Elevación (m)",
    numeric: true,
    render: row => row.error ? html`<span class="sp-badge sp-badge--danger">${row.error}</span>` : row.elevation ?? ""
  }],
  autoGrow: true,
  commaSeparated: true,
  parse: value => parseNumber(value, { decimalComma: true }),
  onChange: () => {
    if (!batchDone) return;
    batchDone = false;
    $("#copyBatch").disabled = true;
    $("#downloadCsv").disabled = true;
  }
});

function batchTable() {
  return [["Latitud", "Longitud", "Elevación m"], ...sheet.getFilledRows().map(({ row }) => [row.lat, row.lon, row.error || row.elevation || ""])];
}

$("#queryBatch").addEventListener("click", async () => {
  const filled = sheet.getFilledRows();
  const status = $("#batchStatus");
  if (!filled.length) {
    setStatus(status, "Pega o captura al menos una coordenada.", "warning");
    return;
  }
  const resolution = Number($("#batchResolution").value);
  sheet.getRows().forEach(row => { delete row.elevation; delete row.error; });
  setBusy($("#queryBatch"), true, "Consultando…");
  let failed = 0;
  for (const [position, { row }] of filled.entries()) {
    setStatus(status, `Consultando ${position + 1} de ${filled.length}…`, "busy");
    const lat = toNumber(row.lat);
    const lon = toNumber(row.lon);
    if (!insideMexico(lat, lon)) {
      row.error = "Coordenada inválida";
      failed += 1;
    } else {
      try {
        row.elevation = fixed(await queryElevation(lat, lon, resolution), 2);
      } catch {
        row.error = "Sin respuesta";
        failed += 1;
      }
    }
    sheet.refresh();
  }
  batchDone = true;
  setBusy($("#queryBatch"), false);
  $("#copyBatch").disabled = false;
  $("#downloadCsv").disabled = false;
  const done = filled.length - failed;
  setStatus(status, failed ? `${done} de ${filled.length} elevaciones obtenidas; ${failed} con error.` : `${done} ${done === 1 ? "elevación obtenida" : "elevaciones obtenidas"} con CEM ${resolution} m.`, failed ? "warning" : "success");
});

$("#clearBatch").addEventListener("click", () => {
  sheet.clear();
  setStatus($("#batchStatus"), "");
});
$("#copyBatch").addEventListener("click", async event => {
  if (await copyText(toTsv(batchTable()))) flashLabel(event.currentTarget, "Copiado");
  else toast("No se pudo copiar al portapapeles.", { tone: "danger" });
});
$("#downloadCsv").addEventListener("click", () => downloadCsv(batchTable(), "consultas_cem.csv"));

const viewer = initViewer();
const selectTab = initTabs($("#sourceTabs"), {
  onChange: id => { if (id === "tabViewer") viewer.invalidate(); else viewer.deactivate(); }
});
$("#viewChartInViewer").addEventListener("click", event => {
  const { clave, modelo } = event.currentTarget.dataset;
  selectTab("tabViewer");
  viewer.loadCartaFromHub({ clave, resolucion: "5", modelo });
});
hubAvailable().then(available => { $("#chartHubNotice").hidden = available; });
