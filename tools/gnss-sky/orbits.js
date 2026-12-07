/*
 * Cielo GNSS engine: SGP4 propagation, look angles, DOP and the 24 h forecast.
 * Pure functions; used by the page and by forecast-worker.js.
 * GP/TLE orbits are good for planning (visibility, DOP), not for positioning.
 */
import * as sat from "./vendor/satellite/satellite.js";
import { SYSTEM_ORDER } from "./systems.js";

const DEG = Math.PI / 180;

/**
 * API response (/api/espacio/elementos) → catalog of satellites with their satrec.
 * A satellite without a current PRN (not assigned by the IGS) is kept on the globe but
 * marked inactive and left out of DOP.
 */
export function buildCatalog(elements) {
  const catalog = [];
  for (const systemId of SYSTEM_ORDER) {
    for (const omm of elements.sistemas?.[systemId] || []) {
      let satrec;
      try { satrec = sat.json2satrec(omm); } catch { continue; }
      const prn = omm.PRN || fallbackPrn(systemId, omm.OBJECT_NAME);
      catalog.push({
        id: String(omm.NORAD_CAT_ID),
        name: omm.OBJECT_NAME.replace(/\s+/g, " ").trim(),
        system: systemId,
        prn,
        active: Boolean(prn),
        epoch: omm.EPOCH,
        satrec
      });
    }
  }
  return catalog;
}

function fallbackPrn(systemId, name) {
  if (systemId === "GPS") {
    const match = name.match(/PRN\s*(\d+)/);
    return match ? `G${match[1].padStart(2, "0")}` : null;
  }
  if (systemId === "BeiDou") return name.match(/\((C\d{2})\)/)?.[1] || null;
  return null;
}

/** Observer in degrees and meters → satellite.js geodetic (radians, km). */
export const observerGd = ({ lat, lon, height = 0 }) => ({ latitude: lat * DEG, longitude: lon * DEG, height: height / 1000 });

/** Position of one satellite at a date: geodetic (deg, km) and ECF (km), or null. */
export function satPosition(entry, date, gmst = sat.gstime(date)) {
  const pv = sat.propagate(entry.satrec, date);
  if (!pv || !pv.position || typeof pv.position === "boolean") return null;
  const ecf = sat.eciToEcf(pv.position, gmst);
  const geo = sat.eciToGeodetic(pv.position, gmst);
  return { lat: geo.latitude / DEG, lng: geo.longitude / DEG, altKm: geo.height, ecf };
}

/**
 * Sky as seen from an observer: azimuth/elevation of every satellite, flagged as
 * visible (above the mask) and usable (visible, active, healthy and system enabled).
 */
export function skyAt(catalog, observer, date, { mask = 15, systems = SYSTEM_ORDER, unhealthy = new Set() } = {}) {
  const gmst = sat.gstime(date);
  const gd = observerGd(observer);
  const out = [];
  for (const entry of catalog) {
    const pos = satPosition(entry, date, gmst);
    if (!pos) continue;
    const look = sat.ecfToLookAngles(gd, pos.ecf);
    const az = (look.azimuth / DEG + 360) % 360;
    const el = look.elevation / DEG;
    const visible = el >= mask;
    const healthy = !unhealthy.has(entry.prn);
    out.push({ entry, pos, az, el, visible, healthy, usable: visible && entry.active && healthy && systems.includes(entry.system) });
  }
  return out;
}

/** Inverse of a small symmetric positive matrix (Gauss–Jordan). Returns null if singular. */
function invert(matrix) {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const p = a[col][col];
    for (let j = 0; j < 2 * n; j++) a[col][j] /= p;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const f = a[row][col];
      if (f) for (let j = 0; j < 2 * n; j++) a[row][j] -= f * a[col][j];
    }
  }
  return a.map(row => row.slice(n));
}

/**
 * Dilution of precision from usable satellites. One receiver clock term per system
 * present (inter-system bias), like multi-GNSS receivers solve.
 * Returns { gdop, pdop, hdop, vdop, tdop, used } or null when geometry is insufficient.
 */
export function dop(sky) {
  const usable = sky.filter(item => item.usable);
  const systems = [...new Set(usable.map(item => item.entry.system))];
  const cols = 3 + systems.length;
  if (usable.length < cols) return null;
  const normal = Array.from({ length: cols }, () => new Array(cols).fill(0));
  for (const item of usable) {
    const el = item.el * DEG;
    const az = item.az * DEG;
    const row = new Array(cols).fill(0);
    row[0] = -Math.cos(el) * Math.sin(az);
    row[1] = -Math.cos(el) * Math.cos(az);
    row[2] = -Math.sin(el);
    row[3 + systems.indexOf(item.entry.system)] = 1;
    for (let i = 0; i < cols; i++) for (let j = 0; j < cols; j++) normal[i][j] += row[i] * row[j];
  }
  const q = invert(normal);
  if (!q) return null;
  const pdop = Math.sqrt(q[0][0] + q[1][1] + q[2][2]);
  const trace = q.reduce((sum, row, i) => sum + row[i], 0);
  return {
    gdop: Math.sqrt(trace),
    pdop,
    hdop: Math.sqrt(q[0][0] + q[1][1]),
    vdop: Math.sqrt(q[2][2]),
    tdop: Math.sqrt(q[3][3]),
    used: usable.length
  };
}

/** Quality band for PDOP, with the label used everywhere in the interface. */
export function pdopBand(pdop) {
  if (pdop == null || !Number.isFinite(pdop)) return { id: "bad", label: "Sin solución" };
  if (pdop < 2) return { id: "good", label: "Buena" };
  if (pdop <= 4) return { id: "fair", label: "Aceptable" };
  return { id: "bad", label: "Mala" };
}

/** Counts of visible satellites by system (above the mask, active, healthy). */
export function countBySystem(sky) {
  const counts = Object.fromEntries(SYSTEM_ORDER.map(id => [id, 0]));
  for (const item of sky) if (item.visible && item.entry.active && item.healthy) counts[item.entry.system] += 1;
  return counts;
}

/**
 * Forecast from `start`: samples every `stepMin` minutes over `hours`.
 * Each sample: { t (ms), counts by system, total usable, dop }.
 */
export function forecast(catalog, observer, start, { hours = 24, stepMin = 5, mask, systems, unhealthy } = {}) {
  const samples = [];
  const steps = Math.round(hours * 60 / stepMin);
  for (let i = 0; i <= steps; i++) {
    const date = new Date(start.getTime() + i * stepMin * 60000);
    const sky = skyAt(catalog, observer, date, { mask, systems, unhealthy });
    const counts = countBySystem(sky);
    const result = dop(sky);
    samples.push({ t: date.getTime(), counts, total: result?.used ?? sky.filter(item => item.usable).length, dop: result });
  }
  return samples;
}

/** Orbit track of a satellite for one revolution, as [lat, lng, altKm] points. */
export function orbitTrack(entry, date, points = 90) {
  const periodMin = (2 * Math.PI) / entry.satrec.no; // satrec.no is rad/min
  const track = [];
  for (let i = 0; i <= points; i++) {
    const pos = satPosition(entry, new Date(date.getTime() + (i / points) * periodMin * 60000));
    if (pos) track.push([pos.lat, pos.lng, pos.altKm]);
  }
  return track;
}
