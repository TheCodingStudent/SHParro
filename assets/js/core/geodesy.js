/*
 * UTM ⇄ geographic conversion (Transverse Mercator series, Snyder 1987) shared by
 * TRAN-ALL and the UTM converter. Accuracy is sub-millimetric inside a zone.
 */

export const ELLIPSOIDS = {
  wgs84: { name: "WGS84", a: 6378137, f: 1 / 298.257223563 },
  grs80: { name: "GRS80", a: 6378137, f: 1 / 298.257222101 },
  clarke1866: { name: "Clarke 1866", a: 6378206.4, f: 1 / 294.978698214 }
};

const K0 = 0.9996;
const FALSE_EASTING = 500000;
const FALSE_NORTHING_SOUTH = 10000000;
const DEG = Math.PI / 180;

export function centralMeridian(zone) {
  return (zone - 1) * 6 - 180 + 3;
}

export function zoneForLongitude(longitude) {
  return Math.min(60, Math.max(1, Math.floor((longitude + 180) / 6) + 1));
}

export function validateZone(zone) {
  const value = Number(zone);
  if (!Number.isInteger(value) || value < 1 || value > 60) throw new Error("La zona UTM debe estar entre 1 y 60.");
  return value;
}

/** Throws a readable error when a geographic point cannot be projected in the zone. */
export function assertGeographicInZone(latitude, longitude, zone) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Latitud y longitud deben ser números válidos.");
  if (latitude < -80 || latitude > 84) throw new Error("La latitud debe estar entre −80° y 84°.");
  const meridian = centralMeridian(zone);
  if (longitude < meridian - 3 || longitude > meridian + 3) {
    throw new Error(`La longitud no pertenece a la zona ${zone}; el rango es de ${meridian - 3}° a ${meridian + 3}°.`);
  }
}

function constants(ellipsoid) {
  const { a, f } = ellipsoid;
  const e2 = f * (2 - f);
  return { a, e2, ep2: e2 / (1 - e2) };
}

/** UTM → { latitude, longitude } in decimal degrees. */
export function utmToGeographic(easting, northing, zone, { south = false, ellipsoid = ELLIPSOIDS.grs80 } = {}) {
  if (!Number.isFinite(easting) || !Number.isFinite(northing)) throw new Error("Este y Norte deben ser números válidos.");
  const { a, e2, ep2 } = constants(ellipsoid);
  const x = easting - FALSE_EASTING;
  const y = south ? northing - FALSE_NORTHING_SOUTH : northing;
  const mu = y / K0 / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 = mu
    + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
    + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
    + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const sin = Math.sin(phi1), cos = Math.cos(phi1), tan = Math.tan(phi1);
  const N1 = a / Math.sqrt(1 - e2 * sin * sin);
  const T1 = tan * tan;
  const C1 = ep2 * cos * cos;
  const R1 = a * (1 - e2) / (1 - e2 * sin * sin) ** 1.5;
  const D = x / (N1 * K0);
  const latitude = phi1 - (N1 * tan / R1) * (
    D ** 2 / 2
    - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720);
  const longitude = centralMeridian(zone) * DEG + (
    D
    - (1 + 2 * T1 + C1) * D ** 3 / 6
    + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / cos;
  return { latitude: latitude / DEG, longitude: longitude / DEG };
}

/** Geographic (decimal degrees) → { easting, northing, south }. The hemisphere follows the latitude. */
export function geographicToUtm(latitude, longitude, zone, { ellipsoid = ELLIPSOIDS.grs80 } = {}) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Latitud y longitud deben ser números válidos.");
  const { a, e2, ep2 } = constants(ellipsoid);
  const lat = latitude * DEG;
  const sin = Math.sin(lat), cos = Math.cos(lat), tan = Math.tan(lat);
  const N = a / Math.sqrt(1 - e2 * sin * sin);
  const T = tan * tan;
  const C = ep2 * cos * cos;
  const A = cos * (longitude - centralMeridian(zone)) * DEG;
  const M = a * (
    (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * lat
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * lat)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * lat)
    - (35 * e2 ** 3 / 3072) * Math.sin(6 * lat));
  const easting = K0 * N * (A + (1 - T + C) * A ** 3 / 6
    + (5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5 / 120) + FALSE_EASTING;
  let northing = K0 * (M + N * tan * (A ** 2 / 2
    + (5 - T + 9 * C + 4 * C ** 2) * A ** 4 / 24
    + (61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6 / 720));
  const south = latitude < 0;
  if (south) northing += FALSE_NORTHING_SOUTH;
  return { easting, northing, south };
}

/** Decimal degrees → { degrees, minutes, seconds } of the absolute value. */
export function decimalToDms(value) {
  const absolute = Math.abs(value);
  const degrees = Math.floor(absolute);
  const minutesFloat = (absolute - degrees) * 60;
  const minutes = Math.floor(minutesFloat);
  return { degrees, minutes, seconds: (minutesFloat - minutes) * 60 };
}

/** −19.5 → −19° 30' 0.000000" */
export function formatDms(value, digits = 6) {
  const { degrees, minutes, seconds } = decimalToDms(value);
  return `${value < 0 ? "-" : ""}${degrees}° ${minutes}' ${seconds.toFixed(digits)}"`;
}

/**
 * Parses an angle in DD ("-103.34"), DMS ("-103 20 34.8", "103°20'34.8\"") or DMM ("-103 20.58").
 * Returns NaN when the text does not match the format.
 */
export function parseAngle(value, format = "dd", parse = Number) {
  const text = String(value ?? "").trim();
  if (!text) return NaN;
  if (format === "dd") {
    const number = parse(text);
    return number === null ? NaN : number;
  }
  const negative = /^[-−]/.test(text) || /[SOW]\s*$/i.test(text);
  const parts = text.replace(/[−-]/g, "").replace(/[NSEOW]\s*$/i, "").replace(/,/g, ".")
    .split(/[\s°º'′"″]+/u).filter(Boolean).map(Number);
  if (parts.some(part => !Number.isFinite(part))) return NaN;
  let result;
  if (format === "dmm" && parts.length === 2) result = parts[0] + parts[1] / 60;
  else if (format === "dms" && parts.length === 3) result = parts[0] + parts[1] / 60 + parts[2] / 3600;
  else return NaN;
  return negative ? -result : result;
}
