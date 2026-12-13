/*
 * Alineamiento horizontal (solo tangentes) y utilidades de perfil, sin DOM.
 *
 * Usado por ArMAPS para "Medir" y "Perfil de terreno":
 *  - Medir: distancia geodésica (Vincenty inverso) y área sobre GRS80.
 *  - Alineamiento: geometría plana en la cuadrícula UTM (GRS80) de la zona del primer PI,
 *    como Civil 3D. Así el cadenamiento coincide con las E/N exportadas y la proyección de
 *    un punto, el punto en un cadenamiento y las marcas perpendiculares son geometría plana.
 */

import { geographicToUtm, utmToGeographic, zoneForLongitude, ELLIPSOIDS } from "./geodesy.js";

/** Intervalos de cadenamiento permitidos (m). */
export const STATION_INTERVALS = [10, 20, 50, 100, 200, 500, 1000];

/** Marca menor (sin rótulo) para cada intervalo mayor; null si no hay. */
export const MINOR_INTERVAL = { 10: null, 20: 10, 50: 10, 100: 20, 200: 50, 500: 100, 1000: 200 };

/* ---------- Formato ---------- */

/** Cadenamiento en formato km+metros: 0 → "0+000", 1234.567 (2 dec.) → "1+234.57". */
export function formatStation(meters, decimals = 0) {
  if (!Number.isFinite(meters)) return "—";
  const scale = 10 ** decimals;
  const units = Math.round(Math.abs(meters) * scale); // entero: evita 999.995 → "0+1000.00"
  const perKm = 1000 * scale;
  const km = Math.floor(units / perKm);
  const rest = (units % perKm) / scale;
  const [int, frac] = rest.toFixed(decimals).split(".");
  const sign = meters < 0 && units > 0 ? "-" : "";
  return `${sign}${km}+${int.padStart(3, "0")}${frac ? `.${frac}` : ""}`;
}

/* ---------- Distancia geodésica (Vincenty inverso) ---------- */

/** Distancia geodésica en metros entre dos puntos (grados), sobre GRS80. */
export function geodesicDistance(lat1, lon1, lat2, lon2, ellipsoid = ELLIPSOIDS.grs80) {
  const { a, f } = ellipsoid;
  const b = a * (1 - f);
  const rad = Math.PI / 180;
  const L = (lon2 - lon1) * rad;
  const U1 = Math.atan((1 - f) * Math.tan(lat1 * rad));
  const U2 = Math.atan((1 - f) * Math.tan(lat2 * rad));
  const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1), sinU2 = Math.sin(U2), cosU2 = Math.cos(U2);
  let lambda = L, prev, sinSigma, cosSigma, sigma, cos2Alpha, cos2SigmaM;
  for (let i = 0; i < 200; i++) {
    const sinL = Math.sin(lambda), cosL = Math.cos(lambda);
    sinSigma = Math.hypot(cosU2 * sinL, cosU1 * sinU2 - sinU1 * cosU2 * cosL);
    if (sinSigma === 0) return 0; // puntos coincidentes
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosL;
    sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = cosU1 * cosU2 * sinL / sinSigma;
    cos2Alpha = 1 - sinAlpha * sinAlpha;
    cos2SigmaM = cos2Alpha === 0 ? 0 : cosSigma - 2 * sinU1 * sinU2 / cos2Alpha; // línea ecuatorial
    const C = f / 16 * cos2Alpha * (4 + f * (4 - 3 * cos2Alpha));
    prev = lambda;
    lambda = L + (1 - C) * f * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM ** 2)));
    if (Math.abs(lambda - prev) < 1e-12) break;
  }
  const u2 = cos2Alpha * (a * a - b * b) / (b * b);
  const A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dSigma = B * sinSigma * (cos2SigmaM + B / 4 * (cosSigma * (-1 + 2 * cos2SigmaM ** 2)
    - B / 6 * cos2SigmaM * (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cos2SigmaM ** 2)));
  return b * A * (sigma - dSigma);
}

/** Tramos y total geodésicos de una polilínea [{lat, lon}]. */
export function polylineLength(points) {
  const segments = [];
  for (let i = 1; i < points.length; i++) {
    segments.push(geodesicDistance(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon));
  }
  return { segments, total: segments.reduce((sum, d) => sum + d, 0) };
}

/* ---------- Área geodésica ---------- */

/**
 * Área en m² de un polígono [{lat, lon}] (sin repetir el primer punto; no importa el sentido).
 * Usa la esfera de igual área que el elipsoide (latitud autálica), con exceso esférico por lado.
 * shortcut: los lados son círculos máximos de esa esfera, no geodésicas exactas (~1e-6 relativo en
 * lados de 100 km); no admite polígonos que encierren un polo. Para más, el método de Karney.
 */
export function polygonArea(points, ellipsoid = ELLIPSOIDS.grs80) {
  if (points.length < 3) return 0;
  const { a, f } = ellipsoid;
  const e2 = f * (2 - f), e = Math.sqrt(e2);
  const q = sin => (1 - e2) * (sin / (1 - e2 * sin * sin) + Math.atanh(e * sin) / e);
  const qPole = q(1);
  const rad = Math.PI / 180;
  // tan(β/2) de la latitud autálica β
  const half = points.map(p => Math.tan(Math.asin(Math.max(-1, Math.min(1, q(Math.sin(p.lat * rad)) / qPole))) / 2));
  let excess = 0;
  points.forEach((p, i) => {
    const j = (i + 1) % points.length;
    const t = Math.tan((points[j].lon - p.lon) * rad / 2);
    excess += 2 * Math.atan2(t * (half[i] + half[j]), 1 + half[i] * half[j]);
  });
  return Math.abs(excess) * a * a * qPole / 2;
}

/** ¿Se cruzan dos lados no contiguos del polígono [{lat, lon}]? Entonces su área no tiene sentido. */
export function selfIntersects(points) {
  const n = points.length;
  const side = (p, q, r) => Math.sign((q.lon - p.lon) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lon - p.lon));
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // lados contiguos por el cierre
      const a = points[i], b = points[i + 1], c = points[j], d = points[(j + 1) % n];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  }
  return false;
}

/* ---------- Alineamiento en cuadrícula UTM ---------- */

/**
 * Alineamiento a partir de PI [{lat, lon}] (≥ 2). La zona UTM sale del primer PI salvo que se dé.
 * Devuelve { zone, south, pis: [{lat, lon, e, n, station}], length, crossesZone }.
 */
export function createAlignment(points, { zone } = {}) {
  if (!Array.isArray(points) || points.length < 2) throw new Error("El alineamiento necesita al menos dos puntos.");
  const z = zone || zoneForLongitude(points[0].lon);
  let station = 0;
  let south = false;
  const pis = points.map((p, i, all) => {
    const { easting: e, northing: n, south: s } = geographicToUtm(p.lat, p.lon, z);
    south = south || s;
    if (i > 0) {
      const prev = geographicToUtm(all[i - 1].lat, all[i - 1].lon, z);
      station += Math.hypot(e - prev.easting, n - prev.northing);
    }
    return { lat: p.lat, lon: p.lon, e, n, station };
  });
  const crossesZone = points.some(p => zoneForLongitude(p.lon) !== z);
  return { zone: z, south, pis, length: station, crossesZone };
}

function toGeo(al, e, n) {
  const { latitude, longitude } = utmToGeographic(e, n, al.zone, { south: al.south });
  return { lat: latitude, lon: longitude };
}

/** Índice del tramo que contiene el cadenamiento (los extremos van al primero/último). */
function segmentAt(al, station) {
  const { pis } = al;
  for (let i = 1; i < pis.length; i++) if (station <= pis[i].station) return i - 1;
  return pis.length - 2;
}

/**
 * Punto en un cadenamiento (recortado a [0, longitud]).
 * Devuelve { station, e, n, lat, lon, dir: [dx, dy] unitario en E/N, segment }.
 */
export function pointAtStation(al, station) {
  const s = Math.min(al.length, Math.max(0, station));
  const i = segmentAt(al, s);
  const p0 = al.pis[i], p1 = al.pis[i + 1];
  const len = p1.station - p0.station;
  const dx = len > 0 ? (p1.e - p0.e) / len : 1;
  const dy = len > 0 ? (p1.n - p0.n) / len : 0;
  const t = s - p0.station;
  const e = p0.e + dx * t, n = p0.n + dy * t;
  return { station: s, e, n, ...toGeo(al, e, n), dir: [dx, dy], segment: i };
}

/**
 * Proyección de un punto sobre el eje (el tramo más cercano en la cuadrícula).
 * offset > 0: a la derecha del sentido del cadenamiento (convención de Civil 3D).
 * Devuelve { station, offset, distance, e, n, lat, lon }.
 */
export function projectToAlignment(al, lat, lon) {
  const { easting: pe, northing: pn } = geographicToUtm(lat, lon, al.zone);
  let best = null;
  for (let i = 1; i < al.pis.length; i++) {
    const a = al.pis[i - 1], b = al.pis[i];
    const vx = b.e - a.e, vy = b.n - a.n;
    const len2 = vx * vx + vy * vy;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((pe - a.e) * vx + (pn - a.n) * vy) / len2)) : 0;
    const e = a.e + vx * t, n = a.n + vy * t;
    const distance = Math.hypot(pe - e, pn - n);
    if (!best || distance < best.distance) {
      const len = Math.sqrt(len2);
      const cross = len > 0 ? (vx * (pn - a.n) - vy * (pe - a.e)) / len : 0; // > 0 a la izquierda
      best = { station: a.station + t * len, offset: -cross, distance, e, n };
    }
  }
  return { ...best, ...toGeo(al, best.e, best.n) };
}

/* ---------- Intervalos y muestreo ---------- */

/** Intervalo para planta: el menor cuya separación en pantalla sea ≥ minPx. */
export function intervalForScale(metersPerPixel, minPx = 70) {
  return STATION_INTERVALS.find(i => i / metersPerPixel >= minPx) ?? STATION_INTERVALS.at(-1);
}

/** Intervalo para el perfil: el menor que deje ≤ maxDivisions divisiones. */
export function intervalForLength(length, maxDivisions = 12) {
  return STATION_INTERVALS.find(i => length / i <= maxDivisions) ?? STATION_INTERVALS.at(-1);
}

/** Cadenamientos múltiplos del intervalo dentro de [from, to] (incluye 0; no el final si no es múltiplo). */
export function stationsEvery(interval, length, from = 0, to = length) {
  const out = [];
  const start = Math.max(0, Math.ceil(from / interval - 1e-9) * interval);
  const end = Math.min(length, to);
  for (let s = start; s <= end + 1e-9; s += interval) out.push(Math.round(s * 1e6) / 1e6);
  return out;
}

/**
 * Cadenamientos donde muestrear el terreno: cada `step`, más los PI, el final y `extra`
 * (p. ej. los cadenamientos rotulados). Ordenados y sin duplicados (tolerancia 1 mm).
 */
export function sampleStations(al, step, extra = []) {
  const all = [...stationsEvery(step, al.length), ...al.pis.map(p => p.station), al.length, ...extra]
    .filter(s => s >= 0 && s <= al.length + 1e-9)
    .sort((x, y) => x - y);
  return all.filter((s, i) => i === 0 || s - all[i - 1] > 1e-3);
}

/* ---------- Perfil ---------- */

/**
 * Estadísticas de un perfil [{station, z}] (z null = sin dato).
 * Ascenso y descenso entre muestras consecutivas con dato. La pendiente máxima se mide entre
 * muestras separadas al menos `gradeWindow` m (0 = consecutivas), para que el escalonado de un
 * DEM entero no la infle; nunca a través de un hueco.
 */
export function profileStats(samples, { gradeWindow = 0 } = {}) {
  let min = Infinity, max = -Infinity, ascent = 0, descent = 0, maxGrade = 0, valid = 0;
  let prev = null;
  let runStart = 0; // índice donde empieza el tramo continuo con dato
  let j = 0;        // muestra de referencia para la pendiente (ventana)
  samples.forEach((s, i) => {
    if (s.z == null || !Number.isFinite(s.z)) { prev = null; runStart = j = i + 1; return; }
    valid++;
    min = Math.min(min, s.z);
    max = Math.max(max, s.z);
    if (prev) {
      const dz = s.z - prev.z;
      if (dz > 0) ascent += dz; else descent -= dz;
    }
    // Avanza j mientras la siguiente aún deje una separación ≥ gradeWindow.
    while (j + 1 < i && s.station - samples[j + 1].station >= gradeWindow) j++;
    if (j >= runStart && j < i) {
      const ds = s.station - samples[j].station;
      if (ds > 0 && ds >= gradeWindow) maxGrade = Math.max(maxGrade, Math.abs((s.z - samples[j].z) / ds) * 100);
    }
    prev = s;
  });
  if (!valid) return { valid: 0, min: null, max: null, relief: null, ascent: 0, descent: 0, maxGrade: 0 };
  return { valid, min, max, relief: max - min, ascent, descent, maxGrade };
}

/** Paso "redondo" (1, 2, 5 × 10ⁿ) para unas `target` divisiones de un rango. */
export function niceStep(range, target = 5) {
  if (!(range > 0)) return 1;
  const raw = range / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const m = raw / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow;
}
