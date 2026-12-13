/*
 * DEM (modelo digital de elevación) compartido por el CEM y por ArMAPS.
 *
 * Fuente: WCS nacional del CEM de INEGI (GeoServer). Se pide el GeoTIFF directamente
 * en EPSG:3857 (Web Mercator), el mismo CRS que usa Leaflet, para que el raster quede
 * alineado a ejes con el mapa sin reproyectar en el navegador (confirmado en la fase 0).
 *
 * Avisos aprendidos en los sondeos:
 *  - El GeoTIFF del WCS NO trae ModelTiepoint/ModelPixelScale, así que image.getBoundingBox()
 *    no es fiable: el mapeo pixel↔coordenada se hace con el bbox pedido (lo conocemos).
 *  - El valor nodata real es 32767 (no -32768); también se respeta getGDALNoData() si viene.
 *  - INEGI manda el GeoTIFF sin comprimir (~4.4 bytes por pixel). Dentro de JARVIS se pide por
 *    /api/inegi/cem/relieve, que lo comprime y deja que el navegador lo guarde.
 */

import { hubAvailable, hubUrl } from "./hub.js";

export const WCS_URL = "https://gaia.inegi.org.mx/geoserver/cem30_workespace/wcs";
export const WCS_WORKSPACE = "cem30_workespace";

/** Coberturas del CEM por resolución nominal en metros. */
export const COVERAGES = { 15: "cem3_r15", 30: "cem3_r30", 60: "cem3_r60", 90: "cem3_r90", 120: "cem3_r120" };
export const RESOLUTIONS = [15, 30, 60, 90, 120];

/** Cobertura (grados) del CEM nacional. */
export const CEM_BOUNDS = { south: 14.5, north: 32.75, west: -117.2, east: -86.7 };

const NODATA_DEFAULT = 32767;

/* Entrega de un DEM del visor del CEM a ArMAPS (mismo origen): sessionStorage + BroadcastChannel. */
export const DEM_HANDOFF_KEY = "shparro.dem.handoff";
export const DEM_CHANNEL = "shparro-dem";

/* ---------- Proyección Web Mercator (EPSG:3857) ---------- */

export function lonLatTo3857(lon, lat) {
  const x = lon * Math.PI / 180 * 6378137;
  const y = Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 6378137;
  return [x, y];
}

export function x3857ToLon(x) { return x / 6378137 * 180 / Math.PI; }
export function y3857ToLat(y) { return (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * 180 / Math.PI; }

/** Límites del CEM en metros 3857, para acotar las peticiones a la zona con datos. */
export const CEM_BOUNDS_3857 = (() => {
  const [west, south] = lonLatTo3857(CEM_BOUNDS.west, CEM_BOUNDS.south);
  const [east, north] = lonLatTo3857(CEM_BOUNDS.east, CEM_BOUNDS.north);
  return { west, south, east, north };
})();

/* ---------- Elección de cobertura ---------- */

/**
 * Elige la cobertura según los metros por pixel de la vista: usa el detalle que se nota,
 * sin pedir 15 m cuando se ve el país entero. `mpp` en metros reales (no los de 3857).
 */
export function coverageForResolution(mpp) {
  // La cobertura más fina cuyo tamaño de celda no supere ~1.3× el pixel de pantalla.
  for (const res of RESOLUTIONS) if (res >= mpp * 0.75) return res;
  return 120;
}

/* ---------- Petición WCS ---------- */

export function wcsCoverageUrl({ bbox3857, width, height, resolution }) {
  const coverage = COVERAGES[resolution] || COVERAGES[30];
  const params = new URLSearchParams({
    service: "WCS", version: "1.0.0", request: "GetCoverage",
    coverage: `${WCS_WORKSPACE}:${coverage}`,
    crs: "EPSG:3857", response_crs: "EPSG:3857",
    bbox: bbox3857.map(n => n.toFixed(2)).join(","),
    format: "GeoTIFF",
    width: String(Math.max(2, Math.round(width))),
    height: String(Math.max(2, Math.round(height)))
  });
  return `${WCS_URL}?${params}`;
}

/** Pide el GeoTIFF por JARVIS; sin JARVIS, o si su proxy falla, directo a INEGI. */
async function requestDem({ bbox3857, width, height, resolution, signal }) {
  const direct = wcsCoverageUrl({ bbox3857, width, height, resolution });
  if (!await hubAvailable()) return fetch(direct, { signal });
  const wcs = new URL(direct).searchParams;
  const params = new URLSearchParams({
    bbox: wcs.get("bbox"), ancho: wcs.get("width"), alto: wcs.get("height"),
    resolucion: COVERAGES[resolution] ? resolution : 30
  });
  const response = await fetch(hubUrl(`/inegi/cem/relieve?${params}`), { signal }).catch(() => null);
  return response?.ok ? response : fetch(direct, { signal });
}

/** Recorta un bbox 3857 [minX,minY,maxX,maxY] a la cobertura del CEM. Devuelve null si no se cruzan. */
export function clampBbox3857(bbox) {
  const b = CEM_BOUNDS_3857;
  const minX = Math.max(bbox[0], b.west), minY = Math.max(bbox[1], b.south);
  const maxX = Math.min(bbox[2], b.east), maxY = Math.min(bbox[3], b.north);
  if (maxX - minX < 1 || maxY - minY < 1) return null;
  return [minX, minY, maxX, maxY];
}

/**
 * Pide el DEM de un bbox 3857 y lo lee con geotiff.js.
 * Devuelve { data, width, height, bbox3857, nodata, min, max } con las elevaciones (en metros)
 * y el min/max de los valores válidos de la vista. `data` es un arreglo tipado fila por fila
 * desde la esquina superior-izquierda (norte-oeste).
 */
export async function fetchDem({ bbox3857, width, height, resolution, signal }) {
  if (!window.GeoTIFF) throw new Error("No se pudo cargar la librería GeoTIFF; revisa la conexión.");
  const response = await requestDem({ bbox3857, width, height, resolution, signal });
  if (!response.ok) throw new Error(`INEGI respondió ${response.status}.`);
  const buffer = await response.arrayBuffer();
  // GeoServer puede responder 200 con un XML de error en vez de un TIFF.
  const magic = new Uint8Array(buffer, 0, 2);
  if (!((magic[0] === 0x49 && magic[1] === 0x49) || (magic[0] === 0x4d && magic[1] === 0x4d))) {
    const text = new TextDecoder().decode(new Uint8Array(buffer).slice(0, 400));
    const match = text.match(/<ServiceException[^>]*>([\s\S]*?)<\/ServiceException>/i);
    throw new Error(match ? match[1].trim() : "INEGI no devolvió un raster válido.");
  }
  const tiff = await GeoTIFF.fromArrayBuffer(buffer);
  const image = await tiff.getImage();
  const rasters = await image.readRasters({ samples: [0] });
  const data = rasters[0];
  const w = image.getWidth(), h = image.getHeight();
  let nodata = Number(image.getGDALNoData?.());
  if (!Number.isFinite(nodata)) nodata = NODATA_DEFAULT;
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (v === nodata || v === NODATA_DEFAULT || !Number.isFinite(v) || v <= -1e30) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === Infinity) { min = 0; max = 0; }
  return { data, width: w, height: h, bbox3857, nodata, min, max };
}

/* ---------- Rampa hipsométrica ---------- */

/*
 * Rampa de relieve convencional (verde valles → tonos tierra → nieve), la que espera
 * quien usa productos de INEGI. No es un arcoíris: la luminosidad sube en conjunto hacia
 * las cimas. Se interpola en sRGB (continuo, suficiente para un campo de elevación).
 */
const HYPSO = [
  [0.00, [26, 102, 54]],   // verde profundo
  [0.22, [95, 164, 80]],   // verde
  [0.42, [183, 195, 106]], // verde oliva
  [0.60, [217, 185, 125]], // tostado
  [0.78, [176, 138, 90]],  // tierra
  [1.00, [244, 241, 236]]  // nieve / cumbre
];

/** Color RGB [0..255] para un valor normalizado t∈[0,1]. */
export function hypsoColor(t) {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 1; i < HYPSO.length; i++) {
    if (clamped <= HYPSO[i][0]) {
      const [t0, c0] = HYPSO[i - 1], [t1, c1] = HYPSO[i];
      const f = (clamped - t0) / (t1 - t0 || 1);
      return [0, 1, 2].map(k => Math.round(c0[k] + (c1[k] - c0[k]) * f));
    }
  }
  return HYPSO[HYPSO.length - 1][1];
}

/** CSS para una muestra de la rampa, para pintar la leyenda. */
export function hypsoGradientCss() {
  return `linear-gradient(to top, ${HYPSO.map(([t, c]) => `rgb(${c.join(",")}) ${(t * 100).toFixed(0)}%`).join(", ")})`;
}

/**
 * Pinta el DEM en un canvas con la rampa estirada a [min,max]; los nodata quedan transparentes.
 * Devuelve el canvas (mismo tamaño que el raster).
 */
export function paintDem(dem, { min = dem.min, max = dem.max } = {}) {
  const { data, width, height, nodata } = dem;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(width, height);
  const pixels = image.data;
  const span = (max - min) || 1;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    const o = i * 4;
    if (v === nodata || v === NODATA_DEFAULT || !Number.isFinite(v) || v <= -1e30) {
      pixels[o + 3] = 0; // transparente
      continue;
    }
    const [r, g, b] = hypsoColor((v - min) / span);
    pixels[o] = r; pixels[o + 1] = g; pixels[o + 2] = b; pixels[o + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Elevación (en metros) en un punto geográfico, muestreando el raster ya descargado.
 * Devuelve null si cae fuera del raster o sobre nodata. Usa el bbox pedido (no getBoundingBox).
 */
export function sampleDem(dem, lat, lon) {
  const [x, y] = lonLatTo3857(lon, lat);
  const [minX, minY, maxX, maxY] = dem.bbox3857;
  if (x < minX || x > maxX || y < minY || y > maxY) return null;
  const col = Math.min(dem.width - 1, Math.max(0, Math.floor((x - minX) / (maxX - minX) * dem.width)));
  const row = Math.min(dem.height - 1, Math.max(0, Math.floor((maxY - y) / (maxY - minY) * dem.height)));
  const v = dem.data[row * dem.width + col];
  if (v === dem.nodata || v === NODATA_DEFAULT || !Number.isFinite(v) || v <= -1e30) return null;
  return Number(v);
}
