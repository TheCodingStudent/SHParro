/*
 * Printable HTML report of a TRAN-ALL run, opened in a new tab.
 */
import { escapeHtml } from "../../assets/js/core/dom.js";
import { FRAME_NAMES, Z_TYPE_NAMES } from "./inegi.js";

const STYLE = `
  :root{color-scheme:light}
  body{margin:0;background:#f3efe8;color:#22242a;font:14px "Segoe UI",Arial,sans-serif}
  .page{max-width:1180px;margin:auto;padding:40px}
  .brand{display:flex;gap:16px;align-items:center}
  .mark{display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:#3f4aa0;color:#fff;font-weight:800}
  h1{margin:0;font-size:26px;letter-spacing:-.01em}
  .brand p{margin:4px 0 0;color:#62656d}
  .meta{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:28px 0}
  .meta div{border:1px solid #e0d8cc;border-radius:10px;padding:12px;background:#fffdf9}
  .meta small{display:block;color:#62656d;font-size:11px}
  .meta strong{display:block;margin-top:4px;font-size:13px}
  .table-wrap{overflow:auto;border:1px solid #e0d8cc;border-radius:10px;background:#fffdf9}
  table{width:100%;border-collapse:collapse;min-width:900px;font-size:12px}
  th,td{border-bottom:1px solid #e0d8cc;padding:9px 10px;text-align:left}
  th{background:#f8f4ee;color:#4f525a;font-size:11px}
  td.num{font-family:Consolas,monospace;text-align:right}
  .footer{display:flex;justify-content:space-between;margin-top:16px;color:#62656d;font-size:11px}
  .print{margin-top:20px;padding:8px 16px;border:0;border-radius:8px;background:#3f4aa0;color:#fff;font:inherit;cursor:pointer}
  @media print{body{background:#fff}.page{padding:0}.print{display:none}.table-wrap{overflow:visible}table{min-width:0;font-size:11px}th,td{padding:6px}td:first-child{white-space:nowrap}tr{break-inside:avoid}@page{size:landscape;margin:12mm}}
`;

/**
 * @param {object} report  report returned by transformPoints
 * @param {string[]} headers result table headers
 * @param {Array<Array<{text:string,numeric:boolean}>>} rows result table cells
 * @returns {boolean} false when the browser blocked the new tab
 */
export function openReport(report, headers, rows) {
  const config = report.configuration;
  const meta = [
    ["Marco origen", FRAME_NAMES[config.source_frame]],
    ["Marco destino", FRAME_NAMES[config.target_frame]],
    ["Zona UTM", config.zone],
    ["Tipo de Z", Z_TYPE_NAMES[config.z_type]]
  ];
  const generated = new Date(report.finished_at || Date.now()).toLocaleString("es-MX");
  const documentHtml = `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Reporte TRAN-ALL</title><style>${STYLE}</style></head><body><div class="page">
<div class="brand"><span class="mark">SH</span><div><h1>Reporte de transformación geodésica</h1><p>TRAN-ALL · servicios oficiales de INEGI${report.route.length ? ` · ruta ${escapeHtml(report.route.join(" → "))}` : ""}</p></div></div>
<section class="meta">${meta.map(([label, value]) => `<div><small>${label}</small><strong>${escapeHtml(value ?? "—")}</strong></div>`).join("")}</section>
<div class="table-wrap"><table><thead><tr>${headers.map(header => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>
<tbody>${rows.map(row => `<tr>${row.map(cell => `<td${cell.numeric ? ' class="num"' : ""}>${escapeHtml(cell.text)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<div class="footer"><span>${report.points.length} puntos procesados</span><span>Generado: ${escapeHtml(generated)}</span></div>
<button class="print" onclick="print()">Imprimir o guardar como PDF</button>
</div></body></html>`;
  const url = URL.createObjectURL(new Blob([documentHtml], { type: "text/html" }));
  // "noopener" would make window.open return null even on success, hiding real pop-up blocks.
  const opened = window.open(url, "_blank");
  if (opened) opened.opener = null;
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  return Boolean(opened);
}
