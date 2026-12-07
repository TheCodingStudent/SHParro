/*
 * Editable spreadsheet table used by TRAN-ALL, the UTM converter and CEM.
 * - Paste rows/columns from Excel starting at the focused cell (headers are skipped).
 * - Arrow up/down and Enter move between rows; numeric cells are normalized on blur.
 * - Optional read-only result columns rendered next to the inputs.
 */
import { html, render } from "./dom.js";
import { icon } from "./icons.js";
import { parseNumber } from "./format.js";
import { parsePastedTable } from "./io.js";

/**
 * @param {HTMLTableElement} table
 * @param {object} options
 *   columns        [{ key, label, numeric, placeholder }]
 *   resultColumns  [{ key, label, numeric, render(row, index) }]
 *   rows           initial rows (objects keyed by column key)
 *   minRows        rows kept when clearing or deleting (default 1)
 *   autoGrow       keep one empty row at the end (default false)
 *   newRow(index)  factory for added rows
 *   parse          numeric parser (default parseNumber)
 *   commaSeparated split pasted single-column text on commas
 *   emptyText      message when there are no rows
 *   onChange(rows) called after any edit
 */
export function createSheet(table, options) {
  const settings = {
    resultColumns: [],
    rows: [],
    minRows: 1,
    autoGrow: false,
    parse: value => parseNumber(value),
    commaSeparated: false,
    emptyText: "Sin filas. Pega datos desde Excel o agrega una fila.",
    ...options
  };
  let columns = settings.columns;
  let rows = [];

  table.classList.add("sp-table", "sp-table--sheet");
  const thead = table.tHead || table.createTHead();
  const tbody = table.tBodies[0] || table.createTBody();

  const blankRow = index => settings.newRow?.(index) || Object.fromEntries(columns.map(column => [column.key, ""]));
  const isFilled = row => columns.some(column => String(row[column.key] ?? "").trim() !== "");

  function normalizeRows() {
    while (rows.length < settings.minRows) rows.push(blankRow(rows.length));
    if (settings.autoGrow && (!rows.length || isFilled(rows[rows.length - 1]))) rows.push(blankRow(rows.length));
  }

  function renderHead() {
    render(thead, html`<tr>
      <th class="is-index" scope="col">#</th>
      ${columns.map(column => html`<th scope="col">${column.label}</th>`)}
      ${settings.resultColumns.map(column => html`<th scope="col" class="${column.numeric ? "is-num" : ""}">${column.label}</th>`)}
      <th class="is-action" scope="col"><span class="visually-hidden">Acciones</span></th>
    </tr>`);
  }

  function renderBody() {
    const span = columns.length + settings.resultColumns.length + 2;
    if (!rows.length) {
      render(tbody, html`<tr class="sp-table__empty"><td colspan="${span}">${settings.emptyText}</td></tr>`);
      return;
    }
    render(tbody, rows.map((row, index) => html`<tr>
      <td class="is-index">${index + 1}</td>
      ${columns.map(column => html`<td><input class="sp-sheet-input" data-row="${index}" data-key="${column.key}"
        value="${row[column.key] ?? ""}" inputmode="${column.numeric ? "decimal" : "text"}"
        placeholder="${index === 0 ? column.placeholder || "" : ""}" autocomplete="off" spellcheck="false"
        aria-label="${column.label}, fila ${index + 1}"></td>`)}
      ${settings.resultColumns.map(column => html`<td class="is-result ${column.numeric ? "is-num" : ""}">${column.render(row, index)}</td>`)}
      <td class="is-action"><button type="button" class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" data-remove="${index}"
        aria-label="Eliminar fila ${index + 1}" title="Eliminar fila">${icon("x")}</button></td>
    </tr>`));
  }

  function refresh() {
    renderBody();
  }

  function changed() {
    settings.onChange?.(rows);
  }

  function focusCell(rowIndex, key, select = false) {
    const input = tbody.querySelector(`input[data-row="${rowIndex}"][data-key="${CSS.escape(key)}"]`);
    if (!input) return;
    input.focus();
    if (select) input.select();
    else input.setSelectionRange?.(input.value.length, input.value.length);
  }

  /* --- Events --- */

  tbody.addEventListener("input", event => {
    const input = event.target.closest?.(".sp-sheet-input");
    if (!input) return;
    const rowIndex = Number(input.dataset.row);
    rows[rowIndex][input.dataset.key] = input.value;
    if (settings.autoGrow && rowIndex === rows.length - 1 && input.value.trim()) {
      rows.push(blankRow(rows.length));
      renderBody();
      focusCell(rowIndex, input.dataset.key);
    }
    changed();
  });

  tbody.addEventListener("focusout", event => {
    const input = event.target.closest?.(".sp-sheet-input");
    if (!input) return;
    const column = columns.find(item => item.key === input.dataset.key);
    if (!column?.numeric || !input.value.trim()) return;
    const value = settings.parse(input.value);
    if (value === null) {
      input.setAttribute("aria-invalid", "true");
      return;
    }
    input.removeAttribute("aria-invalid");
    const text = String(value);
    if (text !== input.value) {
      input.value = text;
      rows[Number(input.dataset.row)][column.key] = text;
      changed();
    }
  });

  tbody.addEventListener("paste", event => {
    const input = event.target.closest?.(".sp-sheet-input");
    const text = event.clipboardData?.getData("text/plain");
    if (!input || !text) return;
    const multiCell = /[\t\n;]/.test(text.trim()) || (settings.commaSeparated && text.includes(","));
    if (!multiCell) return;
    event.preventDefault();
    let data = parsePastedTable(text, { commaSeparated: settings.commaSeparated });
    const startRow = Number(input.dataset.row);
    const startColumn = Math.max(0, columns.findIndex(column => column.key === input.dataset.key));
    const mapped = cells => cells.map((cell, offset) => [columns[startColumn + offset], cell]).filter(([column]) => column);
    const numericCells = mapped(data[0] || []).filter(([column, cell]) => column.numeric && cell);
    const looksLikeHeader = numericCells.length > 0 && numericCells.every(([, cell]) => settings.parse(cell) === null);
    if (looksLikeHeader) data = data.slice(1);
    data.forEach((cells, offset) => {
      const rowIndex = startRow + offset;
      while (rows.length <= rowIndex) rows.push(blankRow(rows.length));
      mapped(cells).forEach(([column, cell]) => { rows[rowIndex][column.key] = cell; });
    });
    normalizeRows();
    renderBody();
    focusCell(startRow, input.dataset.key);
    changed();
    settings.onPaste?.(data.length);
  });

  tbody.addEventListener("keydown", event => {
    const input = event.target.closest?.(".sp-sheet-input");
    if (!input) return;
    const rowIndex = Number(input.dataset.row);
    const key = input.dataset.key;
    if (event.key === "ArrowDown" || event.key === "Enter") {
      event.preventDefault();
      if (rowIndex === rows.length - 1 && event.key === "Enter") {
        rows.push(blankRow(rows.length));
        renderBody();
        changed();
      }
      focusCell(rowIndex + 1, key, true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusCell(rowIndex - 1, key, true);
    }
  });

  tbody.addEventListener("click", event => {
    const button = event.target.closest?.("[data-remove]");
    if (!button) return;
    rows.splice(Number(button.dataset.remove), 1);
    normalizeRows();
    renderBody();
    changed();
  });

  /* --- API --- */

  const api = {
    /** All rows, including empty ones. */
    getRows: () => rows,
    /** Rows with at least one value, each with its sheet index. */
    getFilledRows: () => rows.map((row, index) => ({ row, index })).filter(({ row }) => isFilled(row)),
    setRows(next) {
      rows = next.map(row => ({ ...row }));
      normalizeRows();
      renderBody();
      changed();
    },
    addRow() {
      rows.push(blankRow(rows.length));
      renderBody();
      changed();
      focusCell(rows.length - 1, columns[0].key);
    },
    clear() {
      rows = [];
      normalizeRows();
      renderBody();
      changed();
    },
    /** Exchanges the values of two columns in every row. */
    swap(keyA, keyB) {
      rows.forEach(row => { [row[keyA], row[keyB]] = [row[keyB], row[keyA]]; });
      renderBody();
      changed();
    },
    /** Replaces the input columns and, optionally, the result columns. */
    setColumns(next, nextResults = settings.resultColumns) {
      columns = next;
      settings.resultColumns = nextResults;
      renderHead();
      renderBody();
    },
    refresh,
    focusCell
  };

  rows = settings.rows.map(row => ({ ...row }));
  normalizeRows();
  renderHead();
  renderBody();
  return api;
}
