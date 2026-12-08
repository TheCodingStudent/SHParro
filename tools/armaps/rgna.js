/*
 * RGNA (Red Geodésica Nacional Activa) de INEGI: stations, notes and IGS site logs.
 * The coordinate service allows CORS, so the browser queries it directly; rgna-snapshot.json is
 * the fallback when INEGI does not answer. Official coordinates: ITRF2008, epoch 2010.0 (GRS80).
 *
 * Sources checked on 2026-12-07:
 * - InfoC.do (POST accion=MuestraTodo): JSON with the 31 stations, CORS *. accion=ultimaActualizacion
 *   gives the log date ("Archivos Log al 15 de octubre de 2024").
 * - InfoC.do?idEstacion=<id>&accion=descargaTXT: IGS site log (DOMES, monument, equipment history).
 *   Its "approximate position" is not the official coordinate and has no epoch.
 * - muestraImagen.do?idEstacion=<id>&noimagen=1|2: two JPEG photos (~280 KB), loaded only with the panel.
 * - rgna/start.do?llam=FechasEst&est=<code>: RINEX days. Needs the session cookie from llam=init, so
 *   only JARVIS can ask for it (/api/inegi/rgna/estacion/{codigo}).
 * - cale2026_itrf2008.pdf (updated 2026-01-13): retired stations ICMX and CULC, relocations,
 *   cooperative stations and seismic notes. It lacks IGDL, which the service has.
 * There is no WMS/WFS for the RGNA. The epoch ITRF2008 2010.0 is confirmed by the service footer, the
 * PDF title and the Norma Técnica del Sistema Geodésico Nacional (2010). COL2 (~1 dm, 2022-09-19) and
 * MEXI (~2 dm, 2010-04-04) moved in earthquakes; ICMX and INAY were readjusted in 2023-11 (subsidence).
 */

export const RGNA_FRAME = "ITRF2008";
export const RGNA_EPOCH = "2010.0";
export const RGNA_ELLIPSOID = "GRS80";
export const RGNA_FRAME_LABEL = `${RGNA_FRAME} · época ${RGNA_EPOCH}`;

const SERVICE = "https://www.inegi.org.mx/app/geo2/coordenadasGeoRGNA/";
export const COORDINATES_PAGE = SERVICE;
export const RINEX_PORTAL = "https://www.inegi.org.mx/app/geo2/rgna/";
export const COORDINATES_PDF = "https://www.inegi.org.mx/contenidos/temas/geodesia_activa/doc/cale2026_itrf2008.pdf";
export const GNSS_PROCESSING = "https://www.inegi.org.mx/temas/gnss/";
const SNAPSHOT_URL = new URL("./rgna-snapshot.json", import.meta.url).href;
const TIMEOUT_MS = 12000;

export const photoUrl = (id, number) => `${SERVICE}muestraImagen.do?idEstacion=${encodeURIComponent(id)}&noimagen=${number}`;
export const logUrl = id => `${SERVICE}InfoC.do?idEstacion=${encodeURIComponent(id)}&accion=descargaTXT`;

/* ---------- Static facts from INEGI's coordinate document (cale2026_itrf2008.pdf, 13-ene-2026) and RINEX portal ---------- */

const PDF_SOURCE = "Documento de coordenadas de la RGNA, INEGI (actualización 13-ene-2026)";
const PORTAL_SOURCE = "Portal de archivos RINEX de la RGNA, INEGI";

/** Stations INEGI retired, with the official coordinates the PDF still publishes. */
const HISTORIC = [
  {
    idEstacion: null, nombre_est: "ICMX", descripcion_est: "Ciudad de México", latitud_norte: "19 24 20.30945", longitud_oeste: "99 10 15.07088",
    altura_geodesica: "2267.439", altura_vertical_antena: "0.235", receptor: "ALLOY", antena_fabricante: "Zephyr Geodetic 3", antena_national: "TRM115000.00"
  },
  {
    idEstacion: null, nombre_est: "CULC", descripcion_est: "Culiacán, Sin.", latitud_norte: "24 47 42.30742", longitud_oeste: "107 24 45.34764",
    altura_geodesica: "36.138", altura_vertical_antena: "0.090", receptor: "ALLOY", antena_fabricante: "Zephyr Geodetic 3", antena_national: "TRM115000.00"
  }
];

const COOPERATIVE = {
  IIEG: "Instituto de Información Estadística y Geográfica del Estado de Jalisco",
  IMIP: "Instituto Municipal de Investigación y Planeación de Ciudad Juárez",
  IMIE: "Instituto Metropolitano de Investigación y Planeación de Ensenada"
};

/** GNSS equipment change of May–June 2021 (GPS + GLONASS + Galileo, now also BeiDou). */
const EQUIPMENT_2021 = {
  CHET: "17/05/2021", COL2: "14/05/2021", CULC: "31/05/2021", ICAM: "20/05/2021", ICEP: "24/05/2021", ICHI: "17/05/2021",
  ICHS: "13/05/2021", ICMX: "13/05/2021", IDGO: "25/05/2021", IHER: "25/05/2021", IHID: "27/05/2021", INAY: "17/05/2021",
  INEG: "17/05/2021", IPAZ: "18/05/2021", ISLP: "12/05/2021", ITLA: "31/05/2021", IZAC: "14/05/2021", MERI: "12/05/2021",
  MEXI: "11/05/2021", MTY2: "18/05/2021", OAX2: "18/05/2021", TAMP: "13/05/2021", TOL2: "12/05/2021", UGTO: "01/06/2021",
  UQRO: "17/05/2021", UVER: "13/05/2021", VIL2: "12/05/2021"
};

/** Notes per station: tone warning for anything that affects accuracy. */
const NOTES = {
  COL2: [{ tone: "warning", title: "Desplazamiento por sismo", text: "El vértice se movió casi un decímetro con el sismo de magnitud 7.7 del 19 de septiembre de 2022. Con procesamiento tradicional, los levantamientos ligados a COL2 después de esa fecha tienen precisión submétrica. Para alta exactitud INEGI recomienda el procesamiento que considera la deformación del marco en el tiempo.", source: PDF_SOURCE }],
  MEXI: [{ tone: "warning", title: "Desplazamiento por sismo", text: "El vértice se movió aproximadamente dos decímetros con el sismo de magnitud 7.2 del 4 de abril de 2010. Con procesamiento tradicional, los levantamientos ligados a MEXI después de esa fecha tienen precisión submétrica. Para alta exactitud INEGI recomienda el procesamiento que considera la deformación del marco en el tiempo.", source: PDF_SOURCE }],
  INAY: [{ tone: "info", title: "Coordenadas reajustadas", text: "Por la subsidencia en Tepic, INEGI reajustó sus coordenadas ITRF2008 época 2010.0 en noviembre de 2023. Usa los valores vigentes.", source: PDF_SOURCE }],
  ICMX: [
    { tone: "warning", title: "Estación retirada", text: "Dejó de operar en octubre de 2025 y fue reubicada en Guadalajara como IGDL.", source: PORTAL_SOURCE },
    { tone: "info", title: "Coordenadas reajustadas", text: "Por la subsidencia de la Ciudad de México, INEGI reajustó sus coordenadas ITRF2008 época 2010.0 en noviembre de 2023.", source: PDF_SOURCE }
  ],
  IGDL: [{ tone: "info", title: "Estación nueva", text: "Reubicación de ICMX (Ciudad de México). Registra datos desde el 17 de julio de 2026; desde el 1 de octubre de 2026 los encabezados RINEX incluyen su coordenada en la época oficial 2010.0. Aún no aparece en el documento PDF de coordenadas.", source: PORTAL_SOURCE }],
  CULC: [{ tone: "warning", title: "Estación retirada", text: "Dejó de operar el 11 de marzo de 2024 y fue reubicada en Culiacán como CULN.", source: PDF_SOURCE }],
  CULN: [{ tone: "info", title: "Reubicación", text: "Sustituye a CULC, que dejó de operar el 11 de marzo de 2024. CULN genera datos desde el 26 de marzo de 2024.", source: PDF_SOURCE }],
  IHID: [{ tone: "info", title: "Reubicación", text: "Sustituye a IHGO (Hidalgo), que dejó de operar el 21 de octubre de 2020. IHID genera datos desde el 20 de noviembre de 2020. INEGI no publica coordenadas vigentes de IHGO.", source: PDF_SOURCE }],
  ICVT: [{ tone: "info", title: "Reubicación", text: "Sustituye a ICDV (Ciudad Victoria), que dejó de operar el 4 de agosto de 2021. ICVT genera datos desde el 16 de agosto de 2021. INEGI no publica coordenadas vigentes de ICDV.", source: PDF_SOURCE }],
  IHER: [{ tone: "info", title: "Reubicación y coordenadas mejoradas", text: "Sustituye a HER2; opera en Hermosillo desde el 31 de mayo de 2018. En mayo de 2019 INEGI mejoró el cálculo de sus coordenadas y recomienda usar los valores vigentes.", source: PDF_SOURCE }],
  IIEG: [{ tone: "info", title: "Estación cooperativa", text: "Pertenece al IIEG de Jalisco; antes funcionó como IITJ. Registra GPS, GLONASS y Galileo. Desde el 1 de febrero de 2019 su altura vertical de antena es 0.116 m. Sus archivos RINEX se descargan en iieg.gob.mx/antenas, no en el portal de INEGI.", link: "https://iieg.gob.mx/antenas/", source: PDF_SOURCE }],
  IMIP: [{ tone: "info", title: "Estación cooperativa", text: "Pertenece al IMIP de Ciudad Juárez. Opera desde el 18 de agosto de 2009 con GPS; desde el 19 de noviembre de 2021 registra GPS, GLONASS y Galileo.", source: PDF_SOURCE }],
  IMIE: [{ tone: "info", title: "Estación cooperativa", text: "Pertenece al Instituto Metropolitano de Investigación y Planeación de Ensenada. Opera desde el 1 de diciembre de 2011 y registra solo GPS.", source: PDF_SOURCE }]
};

/* ---------- Coordinates ---------- */

/** "88 17 57.20961" → 88.299225… Returns NaN on anything else. */
export function parseDms(text) {
  const parts = String(text ?? "").trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some(part => !Number.isFinite(part))) return NaN;
  const [degrees, minutes, seconds] = parts;
  if (minutes < 0 || minutes >= 60 || seconds < 0 || seconds >= 60) return NaN;
  return degrees + minutes / 60 + seconds / 3600;
}

function normalize(record, status) {
  const code = String(record.nombre_est || "").trim().toUpperCase();
  const lat = parseDms(record.latitud_norte);
  const lon = -parseDms(record.longitud_oeste); // INEGI publishes west longitude as a positive value
  if (!/^[A-Z0-9]{4}$/.test(code) || !(lat > 14 && lat < 33) || !(lon > -119 && lon < -86)) return null;
  const number = value => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  return {
    id: record.idEstacion ?? null,
    code,
    place: String(record.descripcion_est || "").trim(),
    status: status === "historic" ? "historic" : COOPERATIVE[code] ? "cooperative" : "current",
    operator: COOPERATIVE[code] || "INEGI",
    lat,
    lon,
    latDms: String(record.latitud_norte).trim(),
    lonDms: String(record.longitud_oeste).trim(),
    height: number(record.altura_geodesica),
    antennaHeight: number(record.altura_vertical_antena),
    receiver: String(record.receptor || "").trim(),
    antenna: String(record.antena_fabricante || "").trim(),
    antennaModel: String(record.antena_national || "").trim(),
    logFile: String(record.ftp_geodesia || "").trim(),
    logSize: String(record.tamanio || "").trim(),
    equipment2021: EQUIPMENT_2021[code] || "",
    notes: NOTES[code] || []
  };
}

async function postService(accion) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${SERVICE}InfoC.do`, { method: "POST", body: new URLSearchParams({ accion }), signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

let loading = null;

/**
 * Loads every station once per page.
 * Resolves { stations, origin: "live" | "snapshot", checkedAt, updated }; stations include the historic ones.
 */
export function loadStations() {
  loading ||= (async () => {
    let records, origin, checkedAt, updated;
    try {
      const [all, lastUpdate] = await Promise.all([postService("MuestraTodo"), postService("ultimaActualizacion").catch(() => "")]);
      if (!Array.isArray(all) || !all.length) throw new Error("Respuesta sin estaciones");
      records = all;
      origin = "live";
      checkedAt = new Date().toISOString().slice(0, 10);
      updated = typeof lastUpdate === "string" ? lastUpdate : "";
    } catch {
      const response = await fetch(SNAPSHOT_URL);
      if (!response.ok) throw new Error("Sin datos de la RGNA");
      const snapshot = await response.json();
      records = snapshot.estaciones;
      origin = "snapshot";
      checkedAt = snapshot.consultado;
      updated = snapshot.actualizacion;
    }
    const current = records.map(record => normalize(record, "current")).filter(Boolean);
    const codes = new Set(current.map(station => station.code));
    const historic = HISTORIC.filter(record => !codes.has(record.nombre_est)).map(record => normalize(record, "historic")).filter(Boolean);
    if (!current.length) throw new Error("Sin estaciones válidas");
    return { stations: [...current, ...historic].sort((a, b) => a.code.localeCompare(b.code)), origin, checkedAt, updated };
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

/* ---------- IGS site log ---------- */

const isPlaceholder = value => !value || /^\(.*\)$/.test(value);

/**
 * Parses an IGS Site Information Form into numbered blocks:
 * [{ id: "3.19", section: 3, fields: { "Receiver Type": "TRIMBLE ALLOY", … } }]. Template blocks (".x") are skipped.
 */
export function parseSiteLog(text) {
  const blocks = [];
  let current = null;
  let lastKey = null;
  for (const line of String(text).split(/\r?\n/)) {
    const start = line.match(/^(\d+)\.(\d+|x)?\s+(.*)$/);
    if (start) {
      current = start[2] === "x" ? null : { id: start[2] ? `${start[1]}.${start[2]}` : start[1], section: Number(start[1]), fields: {} };
      if (current) blocks.push(current);
      lastKey = null;
      const rest = start[3];
      if (current && rest.includes(":")) {
        const [key, ...value] = rest.split(":");
        lastKey = key.trim();
        current.fields[lastKey] = value.join(":").trim();
      }
      continue;
    }
    if (!current) continue;
    const pair = line.match(/^\s+([^:]*?)\s*:\s?(.*)$/);
    if (!pair) continue;
    const [, key, value] = pair;
    if (key) {
      lastKey = key.trim();
      const previous = current.fields[lastKey];
      if (!previous || isPlaceholder(previous)) current.fields[lastKey] = value.trim(); // first non-empty value wins
    } else if (lastKey && value.trim() && !isPlaceholder(value.trim())) {
      const previous = current.fields[lastKey];
      current.fields[lastKey] = isPlaceholder(previous) || !previous ? value.trim() : `${previous} ${value.trim()}`;
    }
  }
  for (const block of blocks) {
    for (const key of Object.keys(block.fields)) if (isPlaceholder(block.fields[key])) delete block.fields[key];
  }
  return blocks;
}

const field = (blocks, id, key) => blocks.find(block => block.id === id)?.fields[key] || "";
const date = value => (value || "").slice(0, 10);

/** Summary used by the station panel. */
export function summarizeSiteLog(text) {
  const blocks = parseSiteLog(text);
  const history = (section, typeKey) => blocks
    .filter(block => block.section === section && block.id.includes(".") && block.fields[typeKey])
    .map(block => ({
      id: block.id,
      type: block.fields[typeKey].replace(/\s+/g, " "),
      serial: block.fields["Serial Number"] || "",
      firmware: block.fields["Firmware Version"] || "",
      systems: block.fields["Satellite System"] || "",
      cutoff: block.fields["Elevation Cutoff Setting"] || "",
      up: block.fields["Marker->ARP Up Ecc. (m)"] || "",
      radome: block.fields["Antenna Radome Type"] || "",
      installed: date(block.fields["Date Installed"]),
      removed: date(block.fields["Date Removed"])
    }));
  const receivers = history(3, "Receiver Type");
  const antennas = history(4, "Antenna Type");
  const approx = ["X coordinate (m)", "Y coordinate (m)", "Z coordinate (m)"].map(key => Number.parseFloat(field(blocks, "2", key)));
  return {
    prepared: date(field(blocks, "0", "Date Prepared")),
    siteName: field(blocks, "1", "Site Name"),
    domes: field(blocks, "1", "IERS DOMES Number"),
    monument: field(blocks, "1", "Monument Description"),
    foundation: field(blocks, "1", "Monument Foundation"),
    installed: date(field(blocks, "1", "Date Installed")),
    city: field(blocks, "2", "City or Town"),
    state: field(blocks, "2", "State or Province"),
    plate: field(blocks, "2", "Tectonic Plate"),
    approxXyz: approx.every(Number.isFinite) ? approx : null,
    receivers,
    antennas,
    receiver: receivers.find(item => !item.removed) || receivers.at(-1) || null,
    antenna: antennas.find(item => !item.removed) || antennas.at(-1) || null,
    agency: field(blocks, "11", "Agency"),
    email: field(blocks, "11", "E-mail")
  };
}

/** INEGI labels the logs UTF-8 but some are Latin-1: decode strictly first, then fall back. */
function decodeLog(buffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

const logs = new Map();

/** Downloads and summarizes a station's IGS log (cached per page). */
export function loadSiteLog(station) {
  if (!station.id || !station.logFile) return Promise.resolve(null);
  if (!logs.has(station.id)) {
    const request = fetch(logUrl(station.id), { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then(decodeLog)
      .then(summarizeSiteLog);
    request.catch(() => logs.delete(station.id));
    logs.set(station.id, request);
  }
  return logs.get(station.id);
}
