/*
 * Storage for field notes, with two modes:
 *
 * - "server": SHParro runs inside JARVIS. Projects, notes and photos live in the JARVIS API
 *   (/api/campo/...), so every device sees the same data. A note saved without connection is
 *   kept in IndexedDB marked `pendingSync` and uploaded by sync() when the connection returns.
 *   Notes created before this mode existed (local only, no flag) can be moved with migrateLocal().
 * - "local": SHParro runs on its own. Everything stays in this browser's IndexedDB.
 *
 * Notes use the same shape in both modes:
 *   { id, projectId, title, description, category, createdAt, pending, remote,
 *     images: [{ id, name, location, file?, previewUrl, remote }] }
 */
import * as db from "./db.js";
import { hubAvailable, hubJson, hubFetch, hubUrl } from "../../assets/js/core/hub.js";

/** fetch() rejects with TypeError when there is no connection to the server. */
export const isOfflineError = error => error instanceof TypeError;

const photoUrl = id => hubUrl(`/campo/imagenes/${encodeURIComponent(id)}`);

/** IndexedDB record → note. Images without blob are already on the server. */
function hydrate(record) {
  return {
    ...record,
    pending: Boolean(record.pendingSync),
    remote: false,
    images: record.images.map(image => image.blob
      ? { ...image, file: image.blob, previewUrl: URL.createObjectURL(image.blob), remote: false }
      : { ...image, previewUrl: photoUrl(image.id), remote: true })
  };
}

/** note → IndexedDB record. */
function serialize(note, extra = {}) {
  return {
    id: note.id,
    projectId: note.projectId,
    title: note.title,
    description: note.description,
    category: note.category,
    createdAt: note.createdAt,
    images: note.images.map(image => ({
      id: image.id,
      name: image.name,
      location: image.location || null,
      ...(image.remote ? {} : { blob: image.blob || image.file })
    })),
    ...extra
  };
}

const fromServerProject = row => ({ id: row.id, name: row.nombre, createdAt: row.creado, updatedAt: row.actualizado });

const fromServerNote = row => ({
  id: row.id,
  projectId: row.proyecto_id,
  title: row.titulo,
  description: row.descripcion,
  category: row.categoria,
  createdAt: row.creado,
  pending: false,
  remote: true,
  images: row.imagenes.map(image => ({ id: image.id, name: image.nombre, location: image.ubicacion, previewUrl: photoUrl(image.id), remote: true }))
});

const toServerNote = note => ({
  proyecto_id: note.projectId,
  titulo: note.title,
  descripcion: note.description || "",
  categoria: note.category,
  creado: note.createdAt,
  imagenes: note.images.map(image => ({ id: image.id, nombre: image.name, ubicacion: image.location || null }))
});

function localStore(persistent) {
  return {
    mode: "local",
    persistent,
    listProjects: () => db.getProjects(),
    saveProject: project => db.saveProject(project),
    deleteProject: id => db.deleteProjectRecords(id),
    async listNotes(projectId) {
      return (await db.getProjectNotes(projectId)).map(hydrate);
    },
    async saveNote(note) {
      await db.saveNoteRecord(serialize(note));
      return { pending: false };
    },
    deleteNote: note => db.deleteNoteRecord(note.id),
    sync: async () => ({ uploaded: 0, remaining: 0 }),
    localNotesCount: async () => 0,
    migrateLocal: async () => 0
  };
}

function serverStore(localReady) {
  const json = { "Content-Type": "application/json" };

  async function upload(note) {
    for (const image of note.images) {
      if (image.remote) continue;
      const blob = image.blob || image.file;
      await hubFetch(`/campo/imagenes/${encodeURIComponent(image.id)}`, {
        method: "PUT",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob
      });
      image.remote = true;
    }
    await hubJson(`/campo/notas/${encodeURIComponent(note.id)}`, { method: "PUT", headers: json, body: JSON.stringify(toServerNote(note)) });
    if (localReady) await db.deleteNoteRecord(note.id);
    note.pending = false;
    note.remote = true;
  }

  async function localRecords(filter) {
    if (!localReady) return [];
    return (await db.getAllNotes()).filter(filter);
  }

  return {
    mode: "server",
    persistent: true,
    async listProjects() {
      return (await hubJson("/campo/proyectos")).map(fromServerProject);
    },
    async saveProject(project) {
      await hubJson(`/campo/proyectos/${encodeURIComponent(project.id)}`, {
        method: "PUT", headers: json, body: JSON.stringify({ nombre: project.name, creado: project.createdAt })
      });
    },
    async deleteProject(id) {
      await hubFetch(`/campo/proyectos/${encodeURIComponent(id)}`, { method: "DELETE" });
      for (const record of await localRecords(record => record.projectId === id)) await db.deleteNoteRecord(record.id);
    },
    async listNotes(projectId) {
      const remote = (await hubJson(`/campo/proyectos/${encodeURIComponent(projectId)}/notas`)).map(fromServerNote);
      const pending = (await localRecords(record => record.pendingSync && record.projectId === projectId)).map(hydrate);
      const byId = new Map(remote.map(note => [note.id, note]));
      pending.forEach(note => byId.set(note.id, { ...note, remote: byId.has(note.id) }));
      return [...byId.values()];
    },
    /** Uploads the note; without connection it is kept on the device as pending. */
    async saveNote(note) {
      try {
        await upload(note);
        return { pending: false };
      } catch (error) {
        if (!isOfflineError(error) || !localReady) throw error;
        await db.saveNoteRecord(serialize(note, { pendingSync: true }));
        note.pending = true;
        return { pending: true };
      }
    },
    async deleteNote(note) {
      try {
        await hubFetch(`/campo/notas/${encodeURIComponent(note.id)}`, { method: "DELETE" });
      } catch (error) {
        // A note that only exists on this device (never uploaded) can be deleted offline.
        const onlyLocal = error.status === 404 || (isOfflineError(error) && note.pending && !note.remote);
        if (!onlyLocal) throw error;
      }
      if (localReady) await db.deleteNoteRecord(note.id);
    },
    /** Uploads notes saved without connection. */
    async sync() {
      const pending = await localRecords(record => record.pendingSync);
      let uploaded = 0;
      for (const record of pending) {
        try {
          await upload(hydrate(record));
          uploaded += 1;
        } catch (error) {
          if (isOfflineError(error)) break;
        }
      }
      return { uploaded, remaining: pending.length - uploaded };
    },
    /** Notes created on this device before JARVIS stored them (no pendingSync flag). */
    async localNotesCount() {
      return (await localRecords(record => !record.pendingSync)).length;
    },
    /** Copies those local notes, with their projects and photos, to JARVIS. */
    async migrateLocal() {
      const notes = await localRecords(record => !record.pendingSync);
      const projects = new Map((await db.getProjects()).map(project => [project.id, project]));
      const remoteProjects = new Set((await hubJson("/campo/proyectos")).map(row => row.id));
      let moved = 0;
      for (const record of notes) {
        const project = projects.get(record.projectId) || { id: record.projectId, name: "Proyecto de campo", createdAt: record.createdAt };
        if (!remoteProjects.has(project.id)) {
          await this.saveProject(project);
          remoteProjects.add(project.id);
        }
        await upload(hydrate(record));
        moved += 1;
      }
      for (const project of projects.values()) {
        if (!(await db.getProjectNotes(project.id)).length) await db.deleteProjectRecords(project.id);
      }
      return moved;
    }
  };
}

export async function createStore() {
  let localReady = false;
  try {
    await db.openDatabase();
    localReady = true;
  } catch (error) {
    console.warn(error);
  }
  return (await hubAvailable()) ? serverStore(localReady) : localStore(localReady);
}
