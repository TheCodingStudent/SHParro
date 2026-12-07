/*
 * KML → GeoJSON para el navegador, sin dependencias. Cubre lo común de los KMZ de campo:
 * Point, LineString, Polygon (con huecos) y MultiGeometry, con estilos de color.
 * Busca elementos por nombre local (getElementsByTagNameNS("*", ...)), así sirve con el namespace
 * kml/2.2, el viejo earth.google.com y archivos con prefijo kml:. Las coordenadas KML son lon,lat[,alt].
 * La descripción se devuelve tal cual (texto); la vista la neutraliza antes de mostrarla (ver main.js).
 */

/** Decodifica bytes de KML: UTF-8 estricto y, si falla, windows-1252 (igual que decodeLog de rgna.js). */
export function decodeKml(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Elige el KML de un KMZ ya descomprimido: doc.kml de la raíz, si no el primer .kml del directorio. */
export function pickKml(files) {
  const names = Object.keys(files);
  const root = names.find(n => n.toLowerCase() === "doc.kml");
  const name = root || names.find(n => n.toLowerCase().endsWith(".kml"));
  return name ? decodeKml(files[name]) : null;
}

const all = (el, name) => [...el.getElementsByTagNameNS("*", name)];
const first = (el, name) => el.getElementsByTagNameNS("*", name)[0] || null;
const text = (el, name) => first(el, name)?.textContent.trim() || "";
const childElements = el => [...el.children];

/** "aabbggrr" → { color:"#rrggbb", opacity:0..1 }. */
function kmlColor(hex) {
  const clean = (hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{8}$/.test(clean)) return null;
  const a = parseInt(clean.slice(0, 2), 16);
  const b = clean.slice(2, 4), g = clean.slice(4, 6), r = clean.slice(6, 8);
  return { color: `#${r}${g}${b}`, opacity: a / 255 };
}

function parseStyle(styleEl) {
  const style = {};
  const line = first(styleEl, "LineStyle");
  if (line) {
    const color = kmlColor(text(line, "color"));
    if (color) { style.color = color.color; style.opacity = color.opacity; }
    const width = Number(text(line, "width"));
    if (Number.isFinite(width) && width > 0) style.weight = width;
  }
  const poly = first(styleEl, "PolyStyle");
  if (poly) {
    const color = kmlColor(text(poly, "color"));
    if (color) { style.fillColor = color.color; style.fillOpacity = color.opacity; }
    if (text(poly, "fill") === "0") style.fill = false;
    if (text(poly, "outline") === "0") style.stroke = false;
  }
  const icon = first(styleEl, "IconStyle");
  if (icon) {
    const color = kmlColor(text(icon, "color"));
    if (color) style.iconColor = color.color;
    const href = text(icon, "href");
    if (href) style.iconHref = href;
  }
  return style;
}

/** Mapa de id → estilo, resolviendo StyleMap (par "normal") a su Style. */
function collectStyles(doc) {
  const styles = {};
  for (const el of all(doc, "Style")) {
    const id = el.getAttribute("id");
    if (id) styles[`#${id}`] = parseStyle(el);
  }
  const maps = {};
  for (const el of all(doc, "StyleMap")) {
    const id = el.getAttribute("id");
    if (!id) continue;
    for (const pair of all(el, "Pair")) {
      if (text(pair, "key") === "normal") maps[`#${id}`] = text(pair, "styleUrl");
    }
  }
  const resolve = ref => {
    const seen = new Set();
    while (ref && maps[ref] && !seen.has(ref)) { seen.add(ref); ref = maps[ref]; }
    return styles[ref] || null;
  };
  return { styles, resolve };
}

function parseCoords(node) {
  if (!node) return [];
  return node.textContent.trim().split(/\s+/).map(tuple => {
    const [lon, lat] = tuple.split(",").map(Number);
    return [lon, lat];
  }).filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat));
}

function parseGeometry(el) {
  switch (el.localName) {
    case "Point": {
      const c = parseCoords(first(el, "coordinates"));
      return c.length ? { type: "Point", coordinates: c[0] } : null;
    }
    case "LineString": {
      const c = parseCoords(first(el, "coordinates"));
      return c.length >= 2 ? { type: "LineString", coordinates: c } : null;
    }
    case "Polygon": {
      const outer = parseCoords(first(first(el, "outerBoundaryIs") || el, "coordinates"));
      if (outer.length < 3) return null;
      const rings = [outer];
      for (const inner of all(el, "innerBoundaryIs")) {
        const hole = parseCoords(first(inner, "coordinates"));
        if (hole.length >= 3) rings.push(hole);
      }
      return { type: "Polygon", coordinates: rings };
    }
    case "MultiGeometry": {
      const geometries = childElements(el).map(parseGeometry).filter(Boolean);
      return geometries.length ? { type: "GeometryCollection", geometries } : null;
    }
    default:
      return null;
  }
}

const GEOMETRY_TYPES = new Set(["Point", "LineString", "Polygon", "MultiGeometry"]);

function parseExtendedData(placemark) {
  const ext = first(placemark, "ExtendedData");
  if (!ext) return [];
  const rows = [];
  for (const data of all(ext, "Data")) {
    const name = data.getAttribute("name");
    if (name) rows.push({ name, value: text(data, "value") });
  }
  for (const simple of all(ext, "SimpleData")) {
    const name = simple.getAttribute("name");
    if (name) rows.push({ name, value: simple.textContent.trim() });
  }
  return rows;
}

/**
 * KML (texto) → { type:"FeatureCollection", features:[...], skipped:{groundOverlay,networkLink} }.
 * Cada feature.properties lleva name, description (texto crudo), extended[] y style{}.
 * Lanza si el XML no es válido.
 */
export function kmlToGeoJSON(kmlText) {
  const doc = new DOMParser().parseFromString(kmlText, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("El KML no es un XML válido.");
  const { resolve } = collectStyles(doc);

  const features = [];
  for (const placemark of all(doc, "Placemark")) {
    const geometryEl = childElements(placemark).find(child => GEOMETRY_TYPES.has(child.localName));
    const geometry = geometryEl && parseGeometry(geometryEl);
    if (!geometry) continue;

    const inline = first(placemark, "Style");
    const style = { ...(resolve(text(placemark, "styleUrl")) || {}), ...(inline ? parseStyle(inline) : {}) };
    features.push({
      type: "Feature",
      geometry,
      properties: {
        name: text(placemark, "name"),
        description: first(placemark, "description")?.textContent ?? "",
        extended: parseExtendedData(placemark),
        style
      }
    });
  }

  return {
    type: "FeatureCollection",
    features,
    skipped: {
      groundOverlay: all(doc, "GroundOverlay").length,
      networkLink: all(doc, "NetworkLink").length,
      track: all(doc, "Track").length // gx:Track / gx:MultiTrack (recorridos GPS); no se dibujan en esta versión
    }
  };
}
