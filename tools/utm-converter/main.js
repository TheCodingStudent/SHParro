/*
 * Conversor UTM: UTM ⇄ geographic conversion for a single point or a pasted sheet.
 */
import { $, $$, html, render } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { initTheme } from "../../assets/js/core/theme.js";
import { setStatus, flashLabel, initTabs } from "../../assets/js/core/ui.js";
import { parseNumber, fixed } from "../../assets/js/core/format.js";
import { copyText, toTsv, downloadCsv } from "../../assets/js/core/io.js";
import { createSheet } from "../../assets/js/core/sheet.js";
import {
  ELLIPSOIDS, utmToGeographic, geographicToUtm, assertGeographicInZone,
  validateZone, zoneForLongitude, formatDms, parseAngle
} from "../../assets/js/core/geodesy.js";

initTheme();

const PRECISION = 6;
const DATUMS = {
  wgs84: { name: "WGS84", ellipsoid: ELLIPSOIDS.wgs84, axis: "6 378 137 m", flattening: "1 / 298.257223563", epoch: "Fijo", note: "Marco mundial compatible con GNSS moderno." },
  nad27: { name: "NAD27", ellipsoid: ELLIPSOIDS.clarke1866, axis: "6 378 206.4 m", flattening: "1 / 294.978698214", epoch: "Sin época dinámica", note: "Datum local norteamericano. Las transformaciones precisas requieren la rejilla regional oficial." },
  itrf92: { name: "ITRF92", ellipsoid: ELLIPSOIDS.grs80, axis: "6 378 137 m", flattening: "1 / 298.257222101", epoch: "1988.0", note: "Marco terrestre internacional referido a la época 1988.0." },
  itrf2008: { name: "ITRF2008", ellipsoid: ELLIPSOIDS.grs80, axis: "6 378 137 m", flattening: "1 / 298.257222101", epoch: "2010.0", note: "Marco terrestre internacional referido a la época 2010.0." },
  itrf2014: { name: "ITRF2014", ellipsoid: ELLIPSOIDS.grs80, axis: "6 378 137 m", flattening: "1 / 298.257222101", epoch: "2010.0", note: "Requiere coordenadas en la época indicada y el movimiento de placa para otros periodos." }
};
const MODES = {
  "utm-geographic": {
    inputs: [{ key: "a", label: "Este", numeric: true, placeholder: "500000" }, { key: "b", label: "Norte", numeric: true, placeholder: "2300000" }],
    outputs: ["Latitud", "Longitud"],
    help: "Pega desde Excel dos columnas: Este y Norte."
  },
  "geographic-utm": {
    inputs: [{ key: "a", label: "Latitud", placeholder: "20.674" }, { key: "b", label: "Longitud", placeholder: "-103.343" }],
    outputs: ["Este", "Norte", "Zona"],
    help: "Pega desde Excel dos columnas: Latitud y Longitud, en el formato seleccionado."
  }
};

let mode = "utm-geographic";
const toNumber = value => parseNumber(value, { decimalComma: true }) ?? NaN;
const datum = () => DATUMS[$("#sourceDatum").value];

/* ---------- Conversion ---------- */

function resolveZone(longitude) {
  const value = $("#zone").value;
  if (value === "auto") {
    if (!Number.isFinite(longitude)) throw new Error("Captura una longitud válida para calcular la zona.");
    return zoneForLongitude(longitude);
  }
  return validateZone(value);
}

/** Converts one pair of raw inputs according to the current mode. */
function convert(a, b) {
  const { ellipsoid } = datum();
  if (mode === "utm-geographic") {
    const zone = resolveZone();
    const result = utmToGeographic(toNumber(a), toNumber(b), zone, { south: $("#hemisphere").value === "S", ellipsoid });
    return { ...result, zone };
  }
  const format = $("#geoFormat").value;
  const latitude = parseAngle(a, format, toNumber);
  const longitude = parseAngle(b, format, toNumber);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Revisa el formato de latitud y longitud.");
  const zone = resolveZone(longitude);
  assertGeographicInZone(latitude, longitude, zone);
  return { ...geographicToUtm(latitude, longitude, zone, { ellipsoid }), zone };
}

const outputValues = result => mode === "utm-geographic"
  ? [fixed(result.latitude, PRECISION), fixed(result.longitude, PRECISION)]
  : [fixed(result.easting, PRECISION), fixed(result.northing, PRECISION), `${result.zone}${result.south ? "S" : "N"}`];

/* ---------- Single point ---------- */

function metric(label, value) {
  return html`<div class="sp-metric"><span class="sp-metric__label">${label}</span><span class="sp-metric__value">${value}</span></div>`;
}

$("#singleForm").addEventListener("submit", event => {
  event.preventDefault();
  const status = $("#singleStatus");
  const resultBox = $("#singleResult");
  try {
    const [a, b] = mode === "utm-geographic"
      ? [$("#singleEasting").value, $("#singleNorthing").value]
      : [$("#latitude").value, $("#longitude").value];
    const result = convert(a, b);
    const values = outputValues(result);
    const metrics = mode === "utm-geographic"
      ? [metric("Latitud", values[0]), metric("Longitud", values[1]), metric("Latitud DMS", formatDms(result.latitude)), metric("Longitud DMS", formatDms(result.longitude))]
      : [metric("Este (m)", values[0]), metric("Norte (m)", values[1]), metric("Zona", values[2])];
    render(resultBox, html`
      <div class="sp-result__grid">${metrics}</div>
      <div class="sp-cluster">
        <span class="sp-muted">Datum de origen: ${datum().name}</span>
        <button class="sp-btn sp-btn--sm sp-spacer" type="button" id="copySingle">${icon("copy")}Copiar</button>
      </div>`);
    resultBox.hidden = false;
    $("#copySingle").addEventListener("click", async event => {
      if (await copyText(values.join("\t"))) flashLabel(event.currentTarget, "Copiado");
    });
    setStatus(status, "");
  } catch (error) {
    resultBox.hidden = true;
    setStatus(status, error.message, "danger");
  }
});

/* ---------- Sheet ---------- */

let batchDone = false;
const sheet = createSheet($("#sheet"), {
  columns: MODES[mode].inputs,
  resultColumns: resultColumns(),
  commaSeparated: false,
  parse: value => parseNumber(value, { decimalComma: true }),
  onChange: () => {
    if (!batchDone) return;
    batchDone = false;
    sheet.getRows().forEach(row => { delete row.out; delete row.error; });
    sheet.refresh();
    setBatchOutputs(false);
  }
});

function resultColumns() {
  return MODES[mode].outputs.map((label, index) => ({
    key: `out${index}`,
    label,
    numeric: true,
    render: row => row.error && index === 0
      ? html`<span class="utm-row-error">${row.error}</span>`
      : row.out?.[index] ?? ""
  }));
}

function setBatchOutputs(enabled) {
  $("#copyResults").disabled = !enabled;
  $("#downloadCsv").disabled = !enabled;
}

function convertBatch() {
  const filled = sheet.getFilledRows();
  if (!filled.length) {
    setStatus($("#batchStatus"), "Captura o pega al menos una coordenada.", "warning");
    return;
  }
  let errors = 0;
  sheet.getRows().forEach(row => { delete row.out; delete row.error; });
  filled.forEach(({ row }) => {
    try {
      row.out = outputValues(convert(row.a, row.b));
    } catch (error) {
      row.error = error.message;
      errors += 1;
    }
  });
  sheet.refresh();
  batchDone = true;
  setBatchOutputs(filled.length > errors);
  const converted = filled.length - errors;
  setStatus($("#batchStatus"),
    errors
      ? `${converted} de ${filled.length} filas convertidas; ${errors === 1 ? "revisa la fila con error" : `revisa las ${errors} filas con error`}.`
      : `${converted} ${converted === 1 ? "coordenada convertida" : "coordenadas convertidas"} con ${datum().name}.`,
    errors ? "warning" : "success");
}

function batchTable() {
  const header = [...MODES[mode].inputs.map(column => column.label), ...MODES[mode].outputs, "Datum"];
  const rows = sheet.getFilledRows().filter(({ row }) => row.out).map(({ row }) => [row.a, row.b, ...row.out, datum().name]);
  return [header, ...rows];
}

$("#convertBatch").addEventListener("click", convertBatch);
$("#swapColumns").addEventListener("click", () => sheet.swap("a", "b"));
$("#clearSheet").addEventListener("click", () => {
  sheet.clear();
  setStatus($("#batchStatus"), "");
});
$("#copyResults").addEventListener("click", async event => {
  if (await copyText(toTsv(batchTable()))) flashLabel(event.currentTarget, "Copiado");
});
$("#downloadCsv").addEventListener("click", () => downloadCsv(batchTable(), "coordenadas_convertidas.csv"));

/* ---------- Mode and datum ---------- */

function setMode(next) {
  mode = next;
  $$("[data-mode]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  $$("[data-mode-only]").forEach(element => { element.hidden = element.dataset.modeOnly !== mode; });
  const autoOption = $("#zone option[data-geo-only]");
  autoOption.hidden = mode !== "geographic-utm";
  autoOption.disabled = mode !== "geographic-utm";
  if (mode !== "geographic-utm" && $("#zone").value === "auto") $("#zone").value = "14";
  $("#batchHelp").textContent = MODES[mode].help;
  $("#singleResult").hidden = true;
  setStatus($("#singleStatus"), "");
  setStatus($("#batchStatus"), "");
  batchDone = false;
  sheet.getRows().forEach(row => { delete row.out; delete row.error; });
  sheet.setColumns(MODES[mode].inputs, resultColumns());
}

function renderDatum() {
  const current = datum();
  render($("#datumSummary"), html`
    <strong>${current.name}</strong>
    <p>${current.note}</p>
    <dl class="sp-kv">
      <dt>Elipsoide</dt><dd>${current.ellipsoid.name}</dd>
      <dt>Semieje mayor</dt><dd>${current.axis}</dd>
      <dt>Aplanamiento</dt><dd>${current.flattening}</dd>
      <dt>Época</dt><dd>${current.epoch}</dd>
    </dl>`);
}

$$("[data-mode]").forEach(button => button.addEventListener("click", () => setMode(button.dataset.mode)));
$("#sourceDatum").addEventListener("change", () => {
  renderDatum();
  if (batchDone) convertBatch();
});

if (window.matchMedia("(max-width: 760px)").matches) $("#datumDetails").open = false;
initTabs($(".utm-sections"));
renderDatum();
setMode(mode);
