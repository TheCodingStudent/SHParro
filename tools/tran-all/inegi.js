/*
 * TRAN-ALL services: INEGI TRANINV (NAD27 ⇄ ITRF92, one point per request) and
 * TRANITRF (ITRF92 ⇄ ITRF2008, batch file + ZIP download). See README.md for the verified formats.
 */
import { utmToGeographic, geographicToUtm, decimalToDms, ELLIPSOIDS } from "../../assets/js/core/geodesy.js";
import { hubAvailable, hubUrl } from "../../assets/js/core/hub.js";

const TRANINV_URL = "https://www.inegi.org.mx/app/geo2/traninv/api/utm";
const TRANITRF_URL = "https://www.inegi.org.mx/app/geo2/tranitrf/recibe.do";
const TRANITRF_DOWNLOAD_URL = "https://www.inegi.org.mx/app/geo2/tranitrf/download.do?file=";
const TIMEOUT_MS = 30000;

export const FRAME_NAMES = { nad27: "NAD27", itrf92: "ITRF92, época 1988.0", itrf2008: "ITRF2008, época 2010.0" };
export const Z_TYPE_NAMES = { ellipsoidal: "Altura elipsoidal", orthometric: "Elevación ortométrica", unconfirmed: "Sin confirmar" };

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const GRS80 = { ellipsoid: ELLIPSOIDS.grs80 };

/** Services needed to go from the source frame to the target frame. */
export function routeFor(config) {
  const { source_frame: source, target_frame: target } = config;
  if (!source || !target || source === target) return [];
  if ((source === "nad27" && target === "itrf92") || (source === "itrf92" && target === "nad27")) return ["TRANINV"];
  if (source === "nad27" && target === "itrf2008") return ["TRANINV", "TRANITRF"];
  if (source === "itrf2008" && target === "nad27") return ["TRANITRF", "TRANINV"];
  return ["TRANITRF"];
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try { return await fetch(url, { ...options, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}

async function callTraninv(point, sourceFrame, zone, attempt = 0) {
  const body = { datum: sourceFrame === "itrf92" ? "itrf92" : "nad27", zona: zone, x: point.easting, y: point.northing };
  try {
    const response = await fetchWithTimeout(TRANINV_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { throw new Error(`Respuesta no JSON de TRANINV (HTTP ${response.status}).`); }
    if (!response.ok) throw new Error(`TRANINV respondió HTTP ${response.status}: ${text.slice(0, 300)}`);
    return { request: body, response: data };
  } catch (error) {
    if (attempt === 0 && error.name !== "AbortError") {
      await sleep(500);
      return callTraninv(point, sourceFrame, zone, attempt + 1);
    }
    throw error;
  }
}

function traninvUtm(data) {
  const rows = Array.isArray(data) ? data : [data];
  const apiError = rows.find(item => item && typeof item === "object" && item.error)?.error;
  if (apiError) throw new Error(`TRANINV rechazó el punto: ${apiError}`);
  const row = rows.find(item => item.proy === "utm");
  if (!row?.itrf92 || !row?.nad27) {
    throw new Error("TRANINV no devolvió el resultado UTM. Revise que Este, Norte y Zona correspondan a coordenadas dentro de México.");
  }
  return row;
}

function tranitrfLine(point) {
  const lat = decimalToDms(point.latitude);
  const lon = decimalToDms(point.longitude);
  const pad = value => String(value).padStart(2, "0");
  return [
    point.id,
    lat.degrees, pad(lat.minutes), lat.seconds.toFixed(5), point.latitude >= 0 ? "N" : "S",
    lon.degrees, pad(lon.minutes), lon.seconds.toFixed(5), point.longitude >= 0 ? "E" : "O",
    point.height.toFixed(4)
  ].join(",");
}

async function callTranitrf(sourceFrame, geographicPoints) {
  const is92 = sourceFrame === "itrf92";
  const deA = is92 ? "de92a00" : "de00a92";
  const header = is92 ? "* ITRF 1992 época 1988.0" : "* ITRF 2008 época 2010.0";
  const inputText = `${header}\r\n${geographicPoints.map(tranitrfLine).join("\r\n")}\r\n`;
  const form = new FormData();
  form.append("todo", "upload");
  form.append("de_a", deA);
  form.append("select", is92 ? "1" : "2");
  form.append("tyfile", new File([inputText], "transformacion.txt", { type: "text/plain" }));

  const response = await fetchWithTimeout(TRANITRF_URL, { method: "POST", body: form });
  const responseText = await response.text();
  let result;
  try { result = JSON.parse(responseText); } catch { throw new Error(`Respuesta no JSON de TRANITRF (HTTP ${response.status}).`); }
  if (!response.ok || !Array.isArray(result.errores) || result.errores.length) {
    throw new Error(`TRANITRF rechaza el archivo: ${(result.errores || []).join("; ") || responseText.slice(0, 300)}`);
  }
  if (!result.archivo) throw new Error("TRANITRF no devolvió el nombre del archivo ZIP.");

  // INEGI does not allow CORS on the ZIP download: inside JARVIS it goes through its API.
  const zipResponse = await hubAvailable()
    ? await fetchWithTimeout(hubUrl(`/inegi/tranitrf/descarga?archivo=${encodeURIComponent(result.archivo)}`))
    : await fetchWithTimeout(TRANITRF_DOWNLOAD_URL + encodeURIComponent(result.archivo));
  if (!zipResponse.ok) throw new Error(`Descarga TRANITRF HTTP ${zipResponse.status}.`);
  const zipBlob = await zipResponse.blob();
  return { request: { de_a: deA, select: is92 ? "1" : "2", input_text: inputText }, response: result, zip: { size: zipBlob.size, type: zipBlob.type }, zipBlob };
}

/** Minimal ZIP reader (stored and deflate entries) using the central directory. */
async function unzipTextFiles(blob) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const files = {};
  for (let index = 0; index < bytes.length - 3; index++) {
    if (bytes[index] !== 0x50 || bytes[index + 1] !== 0x4b || bytes[index + 2] !== 1 || bytes[index + 3] !== 2) continue;
    const method = view.getUint16(index + 10, true);
    const compressedSize = view.getUint32(index + 20, true);
    const nameLength = view.getUint16(index + 28, true);
    const localOffset = view.getUint32(index + 42, true);
    const name = new TextDecoder("latin1").decode(bytes.slice(index + 46, index + 46 + nameLength));
    const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    let output;
    if (method === 0) {
      output = bytes.slice(start, start + compressedSize);
    } else if (method === 8) {
      const stream = new DecompressionStream("deflate-raw");
      const writer = stream.writable.getWriter();
      writer.write(bytes.slice(start, start + compressedSize));
      writer.close();
      output = new Uint8Array(await new Response(stream.readable).arrayBuffer());
    } else {
      throw new Error(`Método ZIP ${method} no compatible.`);
    }
    files[name.split("/").pop()] = new TextDecoder("utf-8").decode(output);
  }
  return files;
}

function parseCalculations(text) {
  const output = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/PLH\s+([^\s]+)\s+([NS])\s+(\d+)\s+(\d+)\s+([\d.]+)\s+([EW])\s+(\d+)\s+(\d+)\s+([\d.]+)\s+([\d.-]+)/i);
    if (!match) continue;
    const latitude = Number(match[3]) + Number(match[4]) / 60 + Number(match[5]) / 3600;
    const longitude = Number(match[7]) + Number(match[8]) / 60 + Number(match[9]) / 3600;
    output[match[1]] = {
      latitude: match[2].toUpperCase() === "S" ? -latitude : latitude,
      longitude: match[6].toUpperCase() === "W" ? -longitude : longitude,
      height: Number(match[10])
    };
  }
  return output;
}

function describeError(error) {
  if (error.name === "AbortError") return "Una solicitud excedió el tiempo máximo de 30 segundos.";
  if (error instanceof TypeError && /fetch|network/i.test(error.message)) {
    return "No se pudo conectar con INEGI: revisa la conexión. Si persiste, el servicio puede estar bloqueando solicitudes desde este sitio (CORS).";
  }
  return error.message;
}

const sourceOf = point => ({ easting: point.easting, northing: point.northing, z: point.z });

/**
 * Runs the full transformation. Never throws: errors are returned in messages and
 * the points processed so far remain in report.points.
 * onProgress(text) reports what is being requested.
 */
export async function transformPoints(points, config, { onProgress = () => {} } = {}) {
  const route = routeFor(config);
  const report = { started_at: new Date().toISOString(), configuration: config, route, points: [] };
  const messages = [];
  try {
    if (!config.source_frame || !config.target_frame || !config.zone || !config.z_type) throw new Error("Complete todos los campos obligatorios.");
    if (!points.length) throw new Error("Capture al menos un punto válido en la tabla.");
    if (config.z_type !== "ellipsoidal" && route.length) messages.push({ tone: "warning", text: "Z se conserva como dato original porque su tipo no está confirmado como altura elipsoidal." });

    if (!route.length) {
      report.points = points.map(point => ({ id: point.id, status: "sin_transformacion", source: sourceOf(point), target: { easting: point.easting, northing: point.northing }, warning: "Z original conservada; no fue transformada." }));
      messages.push({ tone: "info", text: "Los marcos son iguales; no se consultó INEGI." });
      return { report, messages };
    }
    if (route.includes("TRANITRF") && config.z_type !== "ellipsoidal") {
      throw new Error("TRANITRF requiere altura elipsoidal. Seleccione ese tipo de Z o elija una transformación que sólo use TRANINV.");
    }

    if (route.length === 1 && route[0] === "TRANINV") {
      for (const [index, point] of points.entries()) {
        onProgress(`Consultando TRANINV · punto ${index + 1} de ${points.length}`);
        const exchange = await callTraninv(point, config.source_frame, config.zone);
        const utm = traninvUtm(exchange.response);
        const target = config.target_frame === "itrf92" ? utm.itrf92 : utm.nad27;
        report.points.push({ id: point.id, status: "transformado", source: sourceOf(point), target: { easting: target.x, northing: target.y }, inegi: exchange });
        await sleep(50);
      }
      messages.push({ tone: "success", text: `TRANINV: ${points.length} respuestas individuales obtenidas secuencialmente.` });
      return { report, messages };
    }

    // Routes that use TRANITRF work in ITRF92/ITRF2008 geographic coordinates.
    report.points = points.map(point => ({ id: point.id, status: "procesando", source: sourceOf(point) }));
    let working;
    if (config.source_frame === "nad27") {
      working = [];
      for (const [index, point] of points.entries()) {
        onProgress(`Consultando TRANINV · punto ${index + 1} de ${points.length}`);
        const exchange = await callTraninv(point, "nad27", config.zone);
        const utm = traninvUtm(exchange.response);
        working.push({ id: point.id, height: point.z, point: utm.itrf92 });
        report.points[index] = { ...report.points[index], inegi_traninv: exchange };
        await sleep(50);
      }
      messages.push({ tone: "info", text: "TRANINV: salida intermedia NAD27 → ITRF92 obtenida secuencialmente." });
    } else {
      working = points.map(point => ({ id: point.id, height: point.z, point: { x: point.easting, y: point.northing } }));
    }

    const itrfSource = config.source_frame === "itrf2008" ? "itrf2008" : "itrf92";
    const geographic = working.map(item => {
      const coordinate = utmToGeographic(item.point.x, item.point.y, config.zone, GRS80);
      return { id: item.id, latitude: coordinate.latitude, longitude: coordinate.longitude, height: item.height };
    });
    onProgress("Enviando lote a TRANITRF y descargando el ZIP");
    const trf = await callTranitrf(itrfSource, geographic);
    const files = await unzipTextFiles(trf.zipBlob);
    if (!files["CALCULOS.txt"]) throw new Error("El ZIP de TRANITRF no contiene CALCULOS.txt.");
    const parsed = parseCalculations(files["CALCULOS.txt"]);
    trf.calculos = files["CALCULOS.txt"];
    trf.variacion = files["VARIACION.txt"] || null;

    for (const [index, point] of points.entries()) {
      const result = parsed[point.id];
      if (!result) throw new Error(`TRANITRF no devolvió el punto ${point.id} en CALCULOS.txt.`);
      const utm = geographicToUtm(result.latitude, result.longitude, config.zone, GRS80);
      let target = { easting: utm.easting, northing: utm.northing };
      let finalExchange = null;
      if (config.target_frame === "nad27") {
        onProgress(`Consultando TRANINV · punto ${index + 1} de ${points.length}`);
        finalExchange = await callTraninv(target, "itrf92", config.zone);
        const nad27 = traninvUtm(finalExchange.response).nad27;
        target = { easting: nad27.x, northing: nad27.y };
      }
      report.points[index] = {
        id: point.id,
        status: "transformado",
        source: sourceOf(point),
        target,
        target_height: result.height,
        inegi_tranitrf: trf,
        inegi_traninv: finalExchange || report.points[index].inegi_traninv,
        warning: "Altura elipsoidal transformada únicamente si CALCULOS.txt la devuelve."
      };
    }
    messages.push({ tone: "success", text: "TRANITRF: lote procesado y ZIP descargado." });
  } catch (error) {
    messages.push({ tone: "danger", text: describeError(error) });
    report.points.forEach(point => {
      if (point.status === "procesando") Object.assign(point, { status: "bloqueado", warning: "El proceso se detuvo antes de completar este punto." });
    });
  } finally {
    report.finished_at = new Date().toISOString();
  }
  return { report, messages };
}
