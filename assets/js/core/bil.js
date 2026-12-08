/*
 * Lector de las cartas LiDAR de 5 m del CEM (formato BIL de INEGI), compartido por el visor
 * del CEM y por ArMAPS. El BIL está en UTM (ITRF2008/GRS80); se remuestrea a Web Mercator
 * invirtiendo la proyección pixel por pixel, para que no se sesgue por la convergencia de
 * cuadrícula (~0.5° cerca del borde de zona ⇒ decenas de metros).
 *
 * Datos confirmados en los sondeos (H13C66B2): FLOAT32 little-endian, 1 banda, sin cabecera en
 * el .bil, ULXMAP/ULYMAP = centro del pixel superior-izquierdo, nodata −3.4e38.
 */
import { unzip } from "./zip.js";
import { geographicToUtm, utmToGeographic } from "./geodesy.js";
import { lonLatTo3857, x3857ToLon, y3857ToLat, hypsoColor } from "./dem.js";

function parseHdr(text) {
  const hdr = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\S+)\s+(.+)$/);
    if (m) hdr[m[1].toUpperCase()] = m[2].trim();
  }
  return hdr;
}

function num(hdr, key) { return Number(hdr[key]); }

/** Zona UTM desde el meridiano central del .prj (no desde la longitud del punto: falla en el borde). */
function zoneFromPrj(prj) {
  const cm = Number((prj.match(/Central_Meridian"?\s*,\s*([-\d.]+)/i) || [])[1]);
  if (!Number.isFinite(cm)) return null;
  return Math.round((cm + 183) / 6);
}

function assertSupported(hdr, prj) {
  const layout = (hdr.LAYOUT || "").toUpperCase();
  if (layout !== "BIL") throw new Error(`Solo se admite BIL (este dice ${layout || "sin layout"}).`);
  if (num(hdr, "NBANDS") !== 1) throw new Error("El BIL debe tener una sola banda.");
  if (num(hdr, "NBITS") !== 32 || (hdr.PIXELTYPE || "").toUpperCase() !== "FLOAT") throw new Error("El BIL debe ser FLOAT de 32 bits.");
  if ((hdr.BYTEORDER || "I").toUpperCase() !== "I") throw new Error("Solo se admite orden de bytes little-endian (I).");
  const ncols = num(hdr, "NCOLS");
  const rowBytes = num(hdr, "BANDROWBYTES");
  if (Number.isFinite(rowBytes) && rowBytes !== ncols * 4) throw new Error("El BIL tiene relleno de fila no admitido.");
  if (prj && !/Transverse_Mercator/i.test(prj)) throw new Error("Proyección no soportada (se espera UTM / Transversa de Mercator).");
}

/** Lee el ZIP BIL (bytes) y devuelve un DEM con sample(lat,lon), paint() y bbox3857. */
export async function readBilZip(bytes) {
  const files = await unzip(bytes);
  const path = suffix => Object.keys(files).find(p => p.toLowerCase().endsWith(suffix));
  const hdrPath = path(".hdr"), bilPath = path(".bil"), prjPath = path(".prj");
  if (!hdrPath || !bilPath) throw new Error("El ZIP no contiene un modelo BIL (.hdr y .bil).");
  const hdr = parseHdr(new TextDecoder().decode(files[hdrPath]));
  const prj = prjPath ? new TextDecoder("latin1").decode(files[prjPath]) : "";
  assertSupported(hdr, prj);

  const zone = zoneFromPrj(prj);
  if (!zone) throw new Error("No se pudo leer la zona UTM del archivo .prj.");
  const ncols = num(hdr, "NCOLS"), nrows = num(hdr, "NROWS");
  const ulx = num(hdr, "ULXMAP"), uly = num(hdr, "ULYMAP");
  const xdim = num(hdr, "XDIM"), ydim = num(hdr, "YDIM");
  let nodata = num(hdr, "NODATA");
  if (!Number.isFinite(nodata)) nodata = -3.4028231e38;

  const bil = files[bilPath];
  if (bil.byteLength < ncols * nrows * 4) throw new Error("El archivo .bil está incompleto.");
  const view = new DataView(bil.buffer, bil.byteOffset, bil.byteLength);
  const valid = v => Number.isFinite(v) && v > -1e38 && v !== nodata;
  const at = (row, col) => view.getFloat32((row * ncols + col) * 4, true);

  // Elevación por punto geográfico (lat,lon): inverso UTM y pixel más cercano (ULXMAP = centro).
  function sample(lat, lon) {
    const { easting, northing } = geographicToUtm(lat, lon, zone);
    const col = Math.round((easting - ulx) / xdim);
    const row = Math.round((uly - northing) / ydim);
    if (col < 0 || col >= ncols || row < 0 || row >= nrows) return null;
    const v = at(row, col);
    return valid(v) ? v : null;
  }

  // Min/max de los valores válidos (para estirar la rampa).
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < ncols * nrows; i++) {
    const v = view.getFloat32(i * 4, true);
    if (!valid(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === Infinity) { min = 0; max = 0; }

  // Envolvente en 3857 a partir de las 4 esquinas de la extensión (en UTM).
  const minE = ulx - xdim / 2, maxE = ulx + (ncols - 0.5) * xdim;
  const maxN = uly + ydim / 2, minN = uly - (nrows - 0.5) * ydim;
  const south = uly < 0;
  let bminX = Infinity, bminY = Infinity, bmaxX = -Infinity, bmaxY = -Infinity;
  for (const [e, n] of [[minE, maxN], [maxE, maxN], [maxE, minN], [minE, minN]]) {
    const g = utmToGeographic(e, n, zone, { south });
    const [x, y] = lonLatTo3857(g.longitude, g.latitude);
    bminX = Math.min(bminX, x); bminY = Math.min(bminY, y);
    bmaxX = Math.max(bmaxX, x); bmaxY = Math.max(bmaxY, y);
  }
  const bbox3857 = [bminX, bminY, bmaxX, bmaxY];

  /** Pinta la carta remapeada a 3857 (envolvente); las esquinas sobrantes quedan transparentes. */
  function paint() {
    const [eMinX, eMinY, eMaxX, eMaxY] = bbox3857;
    const cw = Math.min(1100, ncols);
    const ch = Math.max(2, Math.round(cw * (eMaxY - eMinY) / (eMaxX - eMinX)));
    const canvas = document.createElement("canvas");
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(cw, ch);
    const px = image.data;
    const span = (max - min) || 1;
    for (let py = 0; py < ch; py++) {
      const y = eMaxY - (py + 0.5) / ch * (eMaxY - eMinY);
      const lat = y3857ToLat(y);
      for (let pxx = 0; pxx < cw; pxx++) {
        const x = eMinX + (pxx + 0.5) / cw * (eMaxX - eMinX);
        const v = sample(lat, x3857ToLon(x));
        const o = (py * cw + pxx) * 4;
        if (v === null) { px[o + 3] = 0; continue; }
        const [r, g, b] = hypsoColor((v - min) / span);
        px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  return { kind: "carta", zone, ncols, nrows, nodata, bbox3857, min, max, sample, paint };
}
