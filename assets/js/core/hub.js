/*
 * JARVIS hub detection. When SHParro is served by JARVIS (under /shparro/), the JARVIS API
 * is available on the same origin at /api. Tools use it to reach services that block CORS
 * and to store data on the server. When SHParro runs on its own (python -m http.server),
 * hubAvailable() resolves false and tools keep working directly in the browser.
 */

let probe = null;

/** Resolves true when the JARVIS API answers /api/salud. Checked once per page. */
export function hubAvailable() {
  probe ||= fetch("/api/salud", { cache: "no-store" })
    .then(response => response.ok)
    .catch(() => false);
  return probe;
}

export const hubUrl = path => new URL(`/api${path}`, location.origin).href;

/** Error from the JARVIS API, with the server's message when it sends one. */
export class HubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** fetch() against the JARVIS API. Throws HubError on HTTP errors and TypeError when offline. */
export async function hubFetch(path, options = {}) {
  const response = await fetch(hubUrl(path), options);
  if (!response.ok) {
    let detail = `JARVIS respondió ${response.status}.`;
    try {
      const data = await response.json();
      if (typeof data.detail === "string") detail = data.detail;
    } catch { /* no JSON body */ }
    throw new HubError(detail, response.status);
  }
  return response;
}

export async function hubJson(path, options = {}) {
  const response = await hubFetch(path, options);
  return response.status === 204 ? null : response.json();
}
