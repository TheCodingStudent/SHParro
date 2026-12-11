/*
 * Elevaciones del terreno a lo largo de un alineamiento, desde la mejor fuente disponible:
 *  1. Una carta LiDAR de 5 m ya cargada en ArMAPS que cubra TODAS las muestras con dato.
 *  2. Si no, el CEM nacional por WCS a 15 m, solo del corredor de la línea, en tramos de
 *     ≤ MAX_PX píxeles por lado. Si harían falta más de MAX_REQUESTS tramos, se baja la
 *     resolución (30, 60…) y se avisa. No se mezclan fuentes en un mismo perfil.
 */

import { fetchDem, sampleDem, lonLatTo3857, clampBbox3857, RESOLUTIONS } from "../../assets/js/core/dem.js";
import { pointAtStation, sampleStations } from "../../assets/js/core/alignment.js";

const MAX_PX = 1000;
const MAX_REQUESTS = 12;
const PAD_M = 60; // margen del corredor alrededor de la línea (m reales)

function samplesFor(al, step, extra) {
  return sampleStations(al, step, extra).map(station => {
    const p = pointAtStation(al, station);
    return { station, e: p.e, n: p.n, lat: p.lat, lon: p.lon, z: null };
  });
}

/** Carta (dem.sample) cuyo bbox contiene todas las muestras y que da dato en todas. */
function pickCarta(dems, al, extra) {
  for (const dem of dems) {
    if (typeof dem?.sample !== "function" || !dem.bbox3857) continue;
    const [minX, minY, maxX, maxY] = dem.bbox3857;
    const samples = samplesFor(al, 5, extra);
    const inside = samples.every(s => { const [x, y] = lonLatTo3857(s.lon, s.lat); return x >= minX && x <= maxX && y >= minY && y <= maxY; });
    if (!inside) continue;
    samples.forEach(s => { s.z = dem.sample(s.lat, s.lon); });
    if (samples.every(s => s.z != null)) return { samples, dem };
  }
  return null;
}

/** Bbox 3857 de los PI entre dos cadenamientos, con margen; y su tamaño en píxeles a `res` m. */
function corridor(al, from, to, res) {
  const pts = [pointAtStation(al, from), ...al.pis.filter(p => p.station > from && p.station < to), pointAtStation(al, to)];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, latSum = 0;
  pts.forEach(p => {
    const [x, y] = lonLatTo3857(p.lon, p.lat);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    latSum += p.lat;
  });
  const k = 1 / Math.cos(latSum / pts.length * Math.PI / 180); // m reales → m de 3857
  const pad = PAD_M * k;
  const bbox = [minX - pad, minY - pad, maxX + pad, maxY + pad];
  return { bbox, width: Math.ceil((bbox[2] - bbox[0]) / (res * k)), height: Math.ceil((bbox[3] - bbox[1]) / (res * k)) };
}

/** Parte [0, L] en tramos cuyo corredor quepa en MAX_PX a `res`. */
function chunksFor(al, res) {
  const chunks = [];
  let from = 0;
  while (from < al.length - 1e-6) {
    let len = Math.min(al.length - from, MAX_PX * res * 0.9);
    let c = corridor(al, from, from + len, res);
    while ((c.width > MAX_PX || c.height > MAX_PX) && len > res * 10) {
      len /= 2;
      c = corridor(al, from, from + len, res);
    }
    chunks.push({ from, to: from + len, ...c });
    from += len;
    if (chunks.length > MAX_REQUESTS) return null;
  }
  return chunks;
}

/**
 * Perfil de terreno: { samples: [{station, e, n, lat, lon, z}], source: { kind, label, resolution }, warning }.
 * `extra`: cadenamientos que deben ir en las muestras (los rotulados).
 */
export async function terrainProfile(al, { dems = [], extra = [], signal } = {}) {
  const carta = pickCarta(dems, al, extra);
  if (carta) return { samples: carta.samples, source: { kind: "carta", label: "Carta LiDAR 5 m", resolution: 5 }, warning: null };

  let res = null, chunks = null;
  for (const r of RESOLUTIONS) { chunks = chunksFor(al, r); if (chunks) { res = r; break; } }
  if (!chunks) throw new Error("El alineamiento es demasiado largo para pedir su perfil.");
  const samples = samplesFor(al, res, extra);
  const warning = res > 15 ? `Línea larga: se usó el CEM a ${res} m.` : null;

  let missing = 0;
  for (const chunk of chunks) {
    const bbox = clampBbox3857(chunk.bbox);
    if (!bbox) { missing++; continue; }
    const dem = await fetchDem({ bbox3857: bbox, width: Math.max(2, chunk.width), height: Math.max(2, chunk.height), resolution: res, signal });
    samples.forEach(s => {
      if (s.z == null && s.station >= chunk.from - 1e-6 && s.station <= chunk.to + 1e-6) s.z = sampleDem(dem, s.lat, s.lon);
    });
  }
  return {
    samples,
    source: { kind: "wcs", label: `CEM ${res} m (WCS INEGI)`, resolution: res },
    warning: missing ? "Parte del alineamiento queda fuera de la cobertura del CEM." : warning
  };
}
