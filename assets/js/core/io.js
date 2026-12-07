/*
 * Clipboard, downloads and tabular text shared by the tools.
 */

/** Copies text to the clipboard, with a fallback for browsers that block the async API. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows → TSV for pasting into Excel. */
export function toTsv(rows) {
  return rows.map(row => row.map(value => String(value ?? "").replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n");
}

/** Rows → CSV (RFC 4180, CRLF). */
export function toCsv(rows) {
  return rows.map(row => row.map(csvCell).join(",")).join("\r\n");
}

/** Downloads rows as a UTF-8 CSV with BOM so Excel opens accents correctly. */
export function downloadCsv(rows, filename) {
  downloadBlob(new Blob(["﻿" + toCsv(rows)], { type: "text/csv;charset=utf-8" }), filename);
}

export function downloadJson(data, filename) {
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), filename);
}

/**
 * Splits pasted spreadsheet text into rows of cells.
 * Tabs win; otherwise semicolons; commas only when commaSeparated is true
 * (avoid it where a comma can be a decimal or thousands separator).
 */
export function parsePastedTable(text, { commaSeparated = false } = {}) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const hasTabs = lines.some(line => line.includes("\t"));
  const hasSemicolons = !hasTabs && lines.some(line => line.includes(";"));
  return lines.map(line => {
    if (hasTabs) return line.split("\t");
    if (hasSemicolons) return line.split(";");
    if (commaSeparated) return splitCsvLine(line);
    return [line];
  }).map(cells => cells.map(cell => cell.trim()));
}

function splitCsvLine(line) {
  const cells = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') { current += '"'; index++; }
      else quoted = !quoted;
    } else if (character === "," && !quoted) {
      cells.push(current);
      current = "";
    } else {
      current += character;
    }
  }
  cells.push(current);
  return cells;
}
