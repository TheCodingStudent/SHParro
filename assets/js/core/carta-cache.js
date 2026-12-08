/*
 * Caché de cartas LiDAR (ZIP BIL de INEGI) en IndexedDB, compartida por el visor del CEM y
 * ArMAPS (mismo origen): una carta ya descargada no se vuelve a pedir a JARVIS, ni en otra
 * página ni en otra sesión. Se guardan los bytes del ZIP; leerlos (readBilZip) es rápido.
 *
 * Dos almacenes: "meta" (clave, tamaño, último uso; ligero, para sumar y desalojar) y "bytes".
 * Límite total MAX_BYTES: al pasarlo se borran las cartas usadas hace más tiempo.
 * Sin IndexedDB (modo privado, bloqueado) todo sigue funcionando, solo que sin caché.
 */
import { hubUrl } from "./hub.js";

const DB_NAME = "SHParroCartas";
const META = "meta";
const BYTES = "bytes";
const MAX_BYTES = 400 * 1024 * 1024;

let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) { reject(new Error("Sin IndexedDB")); return; }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(META, { keyPath: "key" });
        request.result.createObjectStore(BYTES);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => { dbPromise = null; throw error; });
  }
  return dbPromise;
}

/** Ejecuta fn(stores) en una transacción; resuelve con lo que fn devuelva (un IDBRequest o nada). */
async function tx(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction([META, BYTES], mode);
    let result;
    const request = fn({ meta: t.objectStore(META), bytes: t.objectStore(BYTES) });
    if (request) request.onsuccess = () => { result = request.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const cartaKey = ({ clave, resolucion = "5", modelo = "S" }) => `${String(clave).toUpperCase()}|${resolucion}|${modelo}`;

async function getCached(key) {
  try {
    const buffer = await tx("readonly", s => s.bytes.get(key));
    if (!buffer) return null;
    tx("readwrite", s => {
      const req = s.meta.get(key);
      req.onsuccess = () => { if (req.result) s.meta.put({ ...req.result, usedAt: Date.now() }); };
    }).catch(() => {});
    return new Uint8Array(buffer);
  } catch { return null; }
}

async function putCached(key, info, bytes) {
  try {
    const metas = await tx("readonly", s => s.meta.getAll());
    let total = metas.reduce((sum, m) => sum + m.size, 0) + bytes.byteLength;
    const evict = [];
    for (const m of metas.filter(m => m.key !== key).sort((a, b) => a.usedAt - b.usedAt)) {
      if (total <= MAX_BYTES) break;
      evict.push(m.key);
      total -= m.size;
    }
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const now = Date.now();
    await tx("readwrite", s => {
      evict.forEach(k => { s.meta.delete(k); s.bytes.delete(k); });
      s.bytes.put(buffer, key);
      s.meta.put({ key, ...info, size: bytes.byteLength, savedAt: now, usedAt: now });
    });
  } catch { /* sin caché (cuota llena, bloqueado): no es un error para el usuario */ }
}

/** true si la carta ya está guardada (para no exigir JARVIS cuando no hace falta). */
export async function isCached(meta) {
  try { return Boolean(await tx("readonly", s => s.meta.count(cartaKey(meta)))); } catch { return false; }
}

/**
 * Bytes del ZIP de la carta: de la caché si ya se descargó; si no, por JARVIS (INEGI bloquea
 * CORS) y se guarda. Devuelve { bytes, fromCache }.
 */
export async function fetchCartaBytes({ clave, resolucion = "5", modelo = "S" }, { signal } = {}) {
  const key = cartaKey({ clave, resolucion, modelo });
  const cached = await getCached(key);
  if (cached) return { bytes: cached, fromCache: true };
  const response = await fetch(hubUrl(`/inegi/cem/lidar?clave=${encodeURIComponent(clave)}&resolucion=${resolucion}&modelo=${modelo}`), { signal });
  if (!response.ok) throw new Error(`JARVIS respondió ${response.status}.`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await putCached(key, { clave: String(clave).toUpperCase(), resolucion: String(resolucion), modelo }, bytes);
  return { bytes, fromCache: false };
}

/** { count, bytes } de lo guardado; null si no hay IndexedDB. */
export async function cacheUsage() {
  try {
    const metas = await tx("readonly", s => s.meta.getAll());
    return { count: metas.length, bytes: metas.reduce((sum, m) => sum + m.size, 0) };
  } catch { return null; }
}

export async function clearCartaCache() {
  await tx("readwrite", s => { s.meta.clear(); s.bytes.clear(); });
}
