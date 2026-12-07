/*
 * Runs the 24 h forecast off the main thread so the globe keeps animating.
 * Message in:  { id, elements, observer, start (ms), mask, systems, unhealthy: [prn] }
 * Message out: { id, samples } or { id, error }
 */
import { buildCatalog, forecast } from "./orbits.js";

// The page sends the orbital elements only when they change; the catalog is kept here.
let catalog = [];

self.addEventListener("message", event => {
  const { id, elements, observer, start, mask, systems, unhealthy } = event.data;
  try {
    if (elements) catalog = buildCatalog(elements);
    const samples = forecast(catalog, observer, new Date(start), { hours: 24, stepMin: 5, mask, systems, unhealthy: new Set(unhealthy) });
    self.postMessage({ id, samples });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
});
