/*
 * Theme preference shared by the shell and every tool (same origin, same localStorage key).
 * The shell writes the preference; tools inside the iframe follow it through the storage event.
 */

const STORAGE_KEY = "shparro.theme";
const THEMES = ["auto", "light", "dark"];
const systemDark = window.matchMedia?.("(prefers-color-scheme: dark)");
const listeners = new Set();

export function getThemePreference() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return THEMES.includes(value) ? value : "auto";
  } catch {
    return "auto";
  }
}

function resolve(preference) {
  if (preference === "auto") return systemDark?.matches ? "dark" : "light";
  return preference;
}

function apply() {
  const preference = getThemePreference();
  const theme = resolve(preference);
  document.documentElement.dataset.theme = theme;
  listeners.forEach(listener => listener({ preference, theme }));
}

export function setThemePreference(preference) {
  if (!THEMES.includes(preference)) return;
  try { localStorage.setItem(STORAGE_KEY, preference); } catch { /* storage blocked: apply for this page only */ }
  apply();
}

export function onThemeChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function initTheme() {
  apply();
  systemDark?.addEventListener("change", apply);
  window.addEventListener("storage", event => { if (event.key === STORAGE_KEY) apply(); });
}
