/*
 * Number and text formatting shared by the tools.
 */

/**
 * Parses numbers typed or pasted in Mexican or European style:
 * "2,345,678.12", "2.345.678,12", "2345678,12", "500 000". Returns null when invalid.
 * A single comma followed by exactly three digits is read as a thousands separator ("2,345"),
 * unless decimalComma is true (coordinates in degrees: "-99,133" → -99.133).
 */
export function parseNumber(value, { decimalComma = false } = {}) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let text = String(value ?? "").trim().replace(/[\s _'"]/g, "");
  if (!text) return null;
  const commas = (text.match(/,/g) || []).length;
  const dots = (text.match(/\./g) || []).length;
  if (commas && dots) {
    // The last separator is the decimal one.
    text = text.lastIndexOf(",") > text.lastIndexOf(".")
      ? text.replace(/\./g, "").replace(",", ".")
      : text.replace(/,/g, "");
  } else if (commas > 1) {
    text = text.replace(/,/g, "");
  } else if (commas === 1) {
    const [, decimals] = text.split(",");
    const thousands = !decimalComma && decimals.length === 3 && !/^-?0,/.test(text);
    text = thousands ? text.replace(",", "") : text.replace(",", ".");
  } else if (dots > 1) {
    text = text.replace(/\./g, "");
  }
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

const formatters = new Map();

/** Locale number with up to maxDigits decimals: 2,345,678.1234 */
export function formatNumber(value, maxDigits = 10, minDigits = 0) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "";
  const key = `${minDigits}-${maxDigits}`;
  if (!formatters.has(key)) {
    formatters.set(key, new Intl.NumberFormat("es-MX", { minimumFractionDigits: minDigits, maximumFractionDigits: maxDigits }));
  }
  return formatters.get(key).format(Number(value));
}

/** Plain fixed decimals without grouping, suitable for copying into spreadsheets. */
export function fixed(value, digits) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "";
}

/** Lowercase text without accents, for search. */
export function normalizeText(value) {
  return String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Splits a query into normalized terms and tests a haystack against all of them. */
export function matchesQuery(haystack, query) {
  const terms = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const text = normalizeText(haystack);
  return terms.every(term => text.includes(term));
}
