/*
 * DOM helpers. Use html`` for every template that contains data: values are escaped
 * unless wrapped in raw() or produced by another html`` call.
 */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ESCAPES[character]);
}

class SafeHtml {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

/** Marks trusted markup so html`` inserts it unescaped. */
export const raw = value => new SafeHtml(String(value ?? ""));

function stringify(value) {
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(stringify).join("");
  if (value === null || value === undefined || value === false) return "";
  return escapeHtml(value);
}

/** Tagged template that escapes interpolated values. Arrays are joined. */
export function html(strings, ...values) {
  let output = strings[0];
  values.forEach((value, index) => { output += stringify(value) + strings[index + 1]; });
  return new SafeHtml(output);
}

/** Replaces the element content with an html`` result (or escaped text). */
export function render(element, content) {
  element.innerHTML = stringify(content);
}

/** Delegated event listener: handler(event, matchedElement). */
export function on(root, type, selector, handler, options) {
  root.addEventListener(type, event => {
    const target = event.target instanceof Element ? event.target.closest(selector) : null;
    if (target && root.contains(target)) handler(event, target);
  }, options);
}

export function createId(prefix) {
  const random = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}

/** plural(3, "imagen", "imágenes") → "3 imágenes" */
export function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}
