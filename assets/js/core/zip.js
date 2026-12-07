/*
 * Lector de ZIP mínimo y binario para el navegador, sin dependencias.
 * Lee el directorio central desde el EOCD (no escanea firmas por todo el archivo, que daría
 * falsos positivos dentro de imágenes), e infla las entradas stored (0) y deflate (8) con
 * DecompressionStream. Devuelve { rutaCompleta: Uint8Array }. El texto se decodifica aparte.
 * Usado por la carga de KMZ en ArMAPS. No sustituye al lector de tran-all (ese queda igual).
 */

const EOCD_SIG = 0x06054b50; // PK\x05\x06
const CEN_SIG = 0x02014b50;  // PK\x01\x02

async function inflateRaw(bytes) {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  writer.write(bytes);
  writer.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

/** Posición del End Of Central Directory, buscando desde el final (comentario de hasta 65535 bytes). */
function findEocd(view, length) {
  const min = Math.max(0, length - 22 - 0xffff);
  for (let i = length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) return i;
  }
  return -1;
}

/**
 * Descomprime un ZIP (Blob, ArrayBuffer o Uint8Array).
 * Devuelve un objeto { rutaCompleta: Uint8Array } con el contenido de cada archivo.
 */
export async function unzip(input) {
  const buffer = input instanceof Blob ? await input.arrayBuffer()
    : input instanceof Uint8Array ? input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength)
    : input;
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const eocd = findEocd(view, bytes.length);
  if (eocd < 0) throw new Error("No es un ZIP válido (sin EOCD).");
  const entries = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  if (offset === 0xffffffff) throw new Error("ZIP64 no es compatible.");

  const files = {};
  for (let n = 0; n < entries; n++) {
    if (view.getUint32(offset, true) !== CEN_SIG) throw new Error("Directorio central del ZIP corrupto.");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder("utf-8").decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith("/")) continue; // carpeta
    // El encabezado local tiene sus propias longitudes de nombre/extra; de ahí sale el inicio de los datos.
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const chunk = bytes.subarray(start, start + compressedSize);
    if (method === 0) files[name] = chunk.slice();
    else if (method === 8) files[name] = await inflateRaw(chunk);
    else throw new Error(`Método de compresión ZIP ${method} no compatible.`);
  }
  return files;
}
