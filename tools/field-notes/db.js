/*
 * Field notes persistence (IndexedDB).
 * Do not rename DB_NAME, the stores or ACTIVE_PROJECT_KEY: existing user data depends on them.
 */

const DB_NAME = "SHParroFieldNotes";
const DB_VERSION = 1;
const ACTIVE_PROJECT_KEY = "shparro.activeFieldProject";

let database = null;

export function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB no está disponible en este navegador."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "id" });
      if (!db.objectStoreNames.contains("notes")) {
        const notes = db.createObjectStore("notes", { keyPath: "id" });
        notes.createIndex("projectId", "projectId", { unique: false });
      }
    };
    request.onsuccess = () => {
      database = request.result;
      resolve(database);
    };
    request.onerror = () => reject(request.error || new Error("No se pudo abrir el almacenamiento local."));
  });
}

function storeRequest(storeName, mode, operation) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const getProjects = () => storeRequest("projects", "readonly", store => store.getAll());
export const saveProject = project => storeRequest("projects", "readwrite", store => store.put(project));
export const getAllNotes = () => storeRequest("notes", "readonly", store => store.getAll());
export const getProjectNotes = projectId => storeRequest("notes", "readonly", store => store.index("projectId").getAll(projectId));
export const saveNoteRecord = note => storeRequest("notes", "readwrite", store => store.put(note));
export const deleteNoteRecord = id => storeRequest("notes", "readwrite", store => store.delete(id));

export async function deleteProjectRecords(projectId) {
  const notes = await getProjectNotes(projectId);
  await Promise.all(notes.map(note => deleteNoteRecord(note.id)));
  await storeRequest("projects", "readwrite", store => store.delete(projectId));
}

export function getActiveProjectId() {
  try { return localStorage.getItem(ACTIVE_PROJECT_KEY); } catch { return null; }
}

export function setActiveProjectId(id) {
  try { localStorage.setItem(ACTIVE_PROJECT_KEY, id); } catch { /* storage blocked */ }
}
