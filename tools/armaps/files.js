/*
 * Lectura de archivos del usuario para ArMAPS: KMZ (ZIP con un KML) y KML sueltos → GeoJSON.
 * La lógica de parseo vive en core/zip.js y core/kml.js; aquí solo se decide el tipo y se arma el resultado.
 */
import { unzip } from "../../assets/js/core/zip.js";
import { decodeKml, pickKml, kmlToGeoJSON } from "../../assets/js/core/kml.js";

const isKmz = (name, bytes) =>
  /\.kmz$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04);

/**
 * Lee un File (KMZ o KML) y devuelve { name, geojson } con la FeatureCollection.
 * Lanza un Error con mensaje legible si el archivo no sirve.
 */
export async function readGeoFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let kmlText;
  if (isKmz(file.name, bytes)) {
    const files = await unzip(bytes);
    kmlText = pickKml(files);
    if (!kmlText) throw new Error("El KMZ no contiene un archivo KML.");
  } else {
    kmlText = decodeKml(bytes);
  }
  const geojson = kmlToGeoJSON(kmlText);
  const { groundOverlay, networkLink, track } = geojson.skipped;
  if (!geojson.features.length && !groundOverlay && !networkLink && !track) {
    throw new Error("El archivo no tiene puntos, líneas ni polígonos que mostrar.");
  }
  return { name: file.name, geojson };
}
