/*
 * Field notes: projects, notes with geotagged images.
 * Storage (store.js): in JARVIS on the server, otherwise in this browser's IndexedDB (db.js).
 */
import { $, html, render, on, createId, plural } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { initTheme } from "../../assets/js/core/theme.js";
import { setStatus, setBusy, toast, confirmDialog, promptDialog } from "../../assets/js/core/ui.js";
import * as db from "./db.js";
import { createStore, isOfflineError } from "./store.js";

initTheme();

const CATEGORIES = ["Reporte", "Inspección", "Evidencia", "Hallazgo", "Otro"];
const emptyDraft = () => ({ title: "", description: "", category: CATEGORIES[0], images: [] });

const state = {
  notes: [],
  projects: [],
  activeProjectId: null,
  draft: emptyDraft(),
  editingNoteId: null,
  store: null,
  location: { status: "unknown", position: null, pending: null },
  continueWithoutLocation: false
};

const now = () => new Date().toISOString();
const newProject = name => ({ id: createId("project"), name, createdAt: now(), updatedAt: now() });
const validateProjectName = name => name.length < 2 || name.length > 80 ? "Usa un nombre de entre 2 y 80 caracteres." : "";
const activeProject = () => state.projects.find(project => project.id === state.activeProjectId);

/* ---------- Status ---------- */

function setStorageStatus(message, tone = "success") {
  setStatus($("#storageStatus"), message, tone);
}

function showMessage(message, tone = "info") {
  setStatus($("#formMessage"), message, tone);
}

/* ---------- Location (requested once per session) ---------- */

function renderLocationStatus() {
  const { status, position } = state.location;
  const element = $("#locationStatus");
  $("#retryLocation").hidden = status !== "denied";
  if (status === "ready") {
    setStatus(element, `Ubicación activa (±${Math.round(position.coords.accuracy)} m): se asignará a las nuevas imágenes.`, "success");
  } else if (status === "denied") {
    setStatus(element, "Sin ubicación en esta sesión: las nuevas imágenes se guardarán sin coordenadas.", "warning");
  } else if (status === "requesting") {
    setStatus(element, "Solicitando la ubicación del dispositivo…", "busy");
  } else {
    setStatus(element, "Ubicación aún no solicitada.", "info");
  }
}

function requestLocation({ force = false } = {}) {
  const location = state.location;
  if (!force && location.status === "ready") return Promise.resolve(location.position);
  if (!force && location.status === "denied") return Promise.resolve(null);
  if (location.status === "requesting") return location.pending;
  if (!navigator.geolocation) {
    location.status = "denied";
    renderLocationStatus();
    return Promise.resolve(null);
  }
  location.status = "requesting";
  renderLocationStatus();
  location.pending = new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      position => {
        Object.assign(location, { status: "ready", position });
        renderLocationStatus();
        resolve(position);
      },
      () => {
        location.status = "denied";
        renderLocationStatus();
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  });
  return location.pending;
}

/* ---------- Draft images ---------- */

async function addImages(fileList) {
  const files = [...fileList].filter(file => file.type.startsWith("image/"));
  if (!files.length) return;
  const position = await requestLocation();
  if (!position && !state.continueWithoutLocation) {
    const proceed = await confirmDialog({
      title: "No se pudo obtener la ubicación",
      message: "Puedes continuar sin coordenadas; las imágenes seguirán siendo útiles para tus reportes. No se volverá a preguntar en esta sesión.",
      confirmLabel: "Continuar sin coordenadas",
      cancelLabel: "Cancelar adjunto",
      tone: "warning",
      icon: "pin-off"
    });
    if (!proceed) return;
    state.continueWithoutLocation = true;
  }
  files.forEach(file => state.draft.images.push({
    id: createId("image"),
    file,
    name: file.name,
    previewUrl: URL.createObjectURL(file),
    location: position ? {
      latitude: position.coords.latitude.toFixed(6),
      longitude: position.coords.longitude.toFixed(6),
      accuracy: Math.round(position.coords.accuracy)
    } : null
  }));
  renderDraftImages();
  showMessage(`${files.length === 1 ? "Imagen añadida" : `${files.length} imágenes añadidas`}.`, "success");
}

function renderDraftImages() {
  const images = state.draft.images;
  if (!images.length) {
    render($("#draftImages"), "");
    return;
  }
  render($("#draftImages"), images.map((image, index) => html`
    <li class="notes-image" draggable="true" data-image-id="${image.id}">
      <img class="notes-image__thumb" src="${image.previewUrl}" alt="Vista previa de ${image.name}">
      <div class="notes-image__info">
        <span class="notes-image__name" title="${image.name}">${image.name}</span>
        ${image.location
          ? html`<span class="notes-image__coords">${image.location.latitude}, ${image.location.longitude} · ±${image.location.accuracy} m</span>
                 <span class="sp-badge sp-badge--success">${icon("pin")}Con ubicación</span>`
          : html`<span class="sp-badge sp-badge--warning">${icon("pin-off")}Sin ubicación</span>`}
      </div>
      <div class="notes-image__actions">
        <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" type="button" data-action="up" aria-label="Subir imagen ${index + 1}" ${index === 0 ? "disabled" : ""}>${icon("arrow-up")}</button>
        <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" type="button" data-action="down" aria-label="Bajar imagen ${index + 1}" ${index === images.length - 1 ? "disabled" : ""}>${icon("arrow-down")}</button>
        <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm sp-btn--danger" type="button" data-action="remove" aria-label="Quitar imagen ${index + 1}">${icon("x")}</button>
      </div>
    </li>`));
}

function moveImage(from, to) {
  const images = state.draft.images;
  if (to < 0 || to >= images.length || from === to) return;
  const [moved] = images.splice(from, 1);
  images.splice(to, 0, moved);
  renderDraftImages();
}

const imageIndex = element => state.draft.images.findIndex(image => image.id === element.closest("[data-image-id]")?.dataset.imageId);

on($("#draftImages"), "click", "[data-action]", (event, button) => {
  const index = imageIndex(button);
  if (index < 0) return;
  if (button.dataset.action === "remove") {
    const [removed] = state.draft.images.splice(index, 1);
    const persisted = state.notes.some(note => note.images.some(image => image.id === removed.id));
    if (!persisted) URL.revokeObjectURL(removed.previewUrl);
    renderDraftImages();
  } else {
    moveImage(index, index + (button.dataset.action === "up" ? -1 : 1));
  }
});

let draggedIndex = -1;
on($("#draftImages"), "dragstart", "[data-image-id]", (event, item) => {
  draggedIndex = imageIndex(item);
  item.classList.add("is-dragging");
});
on($("#draftImages"), "dragend", "[data-image-id]", (event, item) => item.classList.remove("is-dragging"));
on($("#draftImages"), "dragover", "[data-image-id]", event => event.preventDefault());
on($("#draftImages"), "drop", "[data-image-id]", (event, item) => {
  event.preventDefault();
  moveImage(draggedIndex, imageIndex(item));
});

/* ---------- Editor ---------- */

function readDraftFields() {
  state.draft.title = $("#noteTitle").value.trim();
  state.draft.description = $("#noteDescription").value.trim();
  state.draft.category = $("#noteCategory").value;
}

function resetEditor() {
  state.draft = emptyDraft();
  state.editingNoteId = null;
  $("#noteTitle").value = "";
  $("#noteDescription").value = "";
  $("#noteCategory").value = CATEGORIES[0];
  $("#editorTitle").textContent = "Crear nota";
  $("#editorMode").textContent = "Nueva nota";
  $("#cancelEdit").hidden = true;
  renderDraftImages();
}

function editNote(id) {
  const note = state.notes.find(item => item.id === id);
  if (!note) return;
  state.editingNoteId = id;
  state.draft = { title: note.title, description: note.description, category: note.category, images: note.images.map(image => ({ ...image })) };
  $("#noteTitle").value = note.title;
  $("#noteDescription").value = note.description;
  $("#noteCategory").value = note.category;
  $("#editorTitle").textContent = "Editar nota";
  $("#editorMode").textContent = "Edición";
  $("#cancelEdit").hidden = false;
  renderDraftImages();
  renderSavedNotes();
  $(".notes-editor").scrollIntoView({ behavior: "smooth", block: "start" });
  $("#noteTitle").focus({ preventScroll: true });
}

const STATUS_TEXT = {
  server: ["Guardado en JARVIS: tus notas están disponibles en todos tus dispositivos.", "success"],
  local: ["Los cambios se guardan automáticamente en este dispositivo.", "success"],
  session: ["El almacenamiento local no está disponible: las notas sólo duran mientras esta pestaña siga abierta.", "danger"]
};

function describeError(error, fallback) {
  if (isOfflineError(error)) return "Sin conexión con JARVIS. Intenta de nuevo cuando tengas señal.";
  return error?.message ? `${fallback} ${error.message}` : fallback;
}

async function saveNote() {
  readDraftFields();
  if (!state.draft.title) {
    showMessage("Agrega un título para guardar la nota.", "danger");
    $("#noteTitle").focus();
    return;
  }
  if (!state.draft.images.length) {
    showMessage("Añade al menos una imagen para guardar la nota.", "danger");
    return;
  }
  const editing = state.editingNoteId;
  const previous = state.notes.find(item => item.id === editing);
  const note = {
    id: editing || createId("note"),
    projectId: state.activeProjectId,
    title: state.draft.title,
    description: state.draft.description,
    category: state.draft.category,
    images: state.draft.images.map(image => ({ ...image })),
    createdAt: previous?.createdAt || now(),
    remote: previous?.remote || false
  };
  let result = { pending: false };
  if (state.store) {
    setBusy($("#saveNote"), true, "Guardando…");
    try {
      result = await state.store.saveNote(note);
    } catch (error) {
      showMessage(describeError(error, "No se pudo guardar la nota."), "danger");
      return;
    } finally {
      setBusy($("#saveNote"), false);
    }
  }
  const index = state.notes.findIndex(item => item.id === note.id);
  if (index >= 0) state.notes.splice(index, 1, note);
  else state.notes.unshift(note);
  resetEditor();
  renderSavedNotes();
  if (result.pending) showMessage("Sin conexión: la nota quedó guardada en este dispositivo y se subirá a JARVIS al recuperar la señal.", "warning");
  else showMessage(editing ? "Nota actualizada." : "Nota guardada.", "success");
}

async function deleteNote(id) {
  const note = state.notes.find(item => item.id === id);
  if (!note) return;
  const where = state.store?.mode === "server" ? "de JARVIS" : "de este dispositivo";
  const confirmed = await confirmDialog({ title: "¿Eliminar esta nota?", message: `“${note.title}” y sus ${plural(note.images.length, "imagen", "imágenes")} se borrarán ${where}.`, confirmLabel: "Eliminar nota", tone: "danger" });
  if (!confirmed) return;
  try {
    await state.store?.deleteNote(note);
  } catch (error) {
    toast(describeError(error, "No se pudo eliminar la nota."), { tone: "danger" });
    return;
  }
  note.images.forEach(image => { if (image.previewUrl.startsWith("blob:")) URL.revokeObjectURL(image.previewUrl); });
  state.notes = state.notes.filter(item => item.id !== id);
  if (state.editingNoteId === id) resetEditor();
  renderSavedNotes();
  toast("Nota eliminada.");
}

/* ---------- Saved notes ---------- */

const dateFormat = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });

function renderSavedNotes() {
  $("#notesCount").textContent = state.notes.length;
  if (!state.notes.length) {
    render($("#savedNotes"), html`<div class="sp-empty">${icon("notebook")}<strong>Sin notas todavía</strong><span>Las notas que guardes en este proyecto aparecerán aquí.</span></div>`);
    return;
  }
  render($("#savedNotes"), state.notes.map(note => {
    const located = note.images.filter(image => image.location).length;
    const extra = note.images.length - 3;
    return html`<article class="notes-card${note.id === state.editingNoteId ? " is-editing" : ""}">
      <div class="notes-card__thumbs">
        ${note.images.slice(0, 3).map(image => html`<img src="${image.previewUrl}" alt="" loading="lazy">`)}
        ${extra > 0 ? html`<span class="notes-card__more">+${extra}</span>` : ""}
      </div>
      <div class="notes-card__body">
        <div class="notes-card__title"><h3 title="${note.title}">${note.title}</h3><span class="sp-badge sp-badge--accent">${note.category}</span></div>
        ${note.pending ? html`<span class="sp-badge sp-badge--warning sp-badge--dot">Pendiente de subir a JARVIS</span>` : ""}
        ${note.description ? html`<p class="notes-card__desc">${note.description}</p>` : ""}
        <span class="sp-muted">${dateFormat.format(new Date(note.createdAt))} · ${plural(note.images.length, "imagen", "imágenes")} · ${located} con ubicación</span>
      </div>
      <div class="notes-card__actions">
        <button class="sp-btn sp-btn--sm" type="button" data-note-action="edit" data-note-id="${note.id}">${icon("edit")}Editar</button>
        <button class="sp-btn sp-btn--sm sp-btn--ghost sp-btn--danger" type="button" data-note-action="delete" data-note-id="${note.id}">${icon("trash")}Eliminar</button>
      </div>
    </article>`;
  }));
}

on($("#savedNotes"), "click", "[data-note-action]", (event, button) => {
  if (button.dataset.noteAction === "edit") editNote(button.dataset.noteId);
  else deleteNote(button.dataset.noteId);
});

/* ---------- Projects ---------- */

function renderProjectSelect() {
  render($("#projectSelect"), state.projects.map(project => html`<option value="${project.id}">${project.name}</option>`));
  $("#projectSelect").value = state.activeProjectId || "";
}

async function loadActiveProject() {
  let notes = [];
  if (state.store) {
    try {
      notes = await state.store.listNotes(state.activeProjectId);
    } catch (error) {
      toast(describeError(error, "No se pudieron cargar las notas."), { tone: "danger" });
    }
  }
  state.notes.forEach(note => note.images.forEach(image => { if (image.previewUrl.startsWith("blob:")) URL.revokeObjectURL(image.previewUrl); }));
  state.notes = notes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  resetEditor();
  renderSavedNotes();
  renderProjectSelect();
}

async function selectProject(id) {
  if (!state.projects.some(project => project.id === id)) return;
  state.activeProjectId = id;
  db.setActiveProjectId(id);
  await loadActiveProject();
}

function requireStorage() {
  if (state.store?.persistent) return true;
  toast("Los proyectos requieren almacenamiento disponible.", { tone: "danger" });
  return false;
}

/** Runs a project change against the store and reports connection errors. */
async function projectAction(action, fallback) {
  try {
    await action();
    return true;
  } catch (error) {
    toast(describeError(error, fallback), { tone: "danger" });
    return false;
  }
}

async function createProjectFlow() {
  if (!requireStorage()) return;
  const name = await promptDialog({ title: "Nuevo proyecto", label: "Nombre del proyecto", placeholder: "Ej. Inspección norte", confirmLabel: "Crear proyecto", maxLength: 80, icon: "notebook", validate: validateProjectName });
  if (!name) return;
  const project = newProject(name);
  if (!(await projectAction(() => state.store.saveProject(project), "No se pudo crear el proyecto."))) return;
  state.projects.push(project);
  await selectProject(project.id);
  toast(`Proyecto “${name}” creado.`, { tone: "success" });
}

async function renameProjectFlow() {
  if (!requireStorage()) return;
  const project = activeProject();
  if (!project) return;
  const name = await promptDialog({ title: "Renombrar proyecto", label: "Nombre del proyecto", value: project.name, confirmLabel: "Guardar nombre", maxLength: 80, validate: validateProjectName });
  if (!name || name === project.name) return;
  const renamed = { ...project, name, updatedAt: now() };
  if (!(await projectAction(() => state.store.saveProject(renamed), "No se pudo renombrar el proyecto."))) return;
  Object.assign(project, renamed);
  renderProjectSelect();
  toast("Proyecto renombrado.", { tone: "success" });
}

async function deleteProjectFlow() {
  if (!requireStorage()) return;
  const project = activeProject();
  if (!project) return;
  const where = state.store.mode === "server" ? "de JARVIS" : "de este dispositivo";
  const confirmed = await confirmDialog({
    title: "¿Eliminar el proyecto?",
    message: `“${project.name}” y sus ${plural(state.notes.length, "nota", "notas")} se borrarán ${where}. Esta acción no se puede deshacer.`,
    confirmLabel: "Eliminar proyecto",
    tone: "danger"
  });
  if (!confirmed) return;
  if (!(await projectAction(() => state.store.deleteProject(project.id), "No se pudo eliminar el proyecto."))) return;
  state.projects = state.projects.filter(item => item.id !== project.id);
  if (!state.projects.length) {
    const fallback = newProject("Proyecto de campo");
    await projectAction(() => state.store.saveProject(fallback), "No se pudo crear el proyecto por defecto.");
    state.projects.push(fallback);
  }
  await selectProject(state.projects[0].id);
  toast("Proyecto eliminado.");
}

/* ---------- Sync with JARVIS ---------- */

async function renderSyncNotice() {
  const container = $("#syncNotice");
  const count = state.store?.mode === "server" ? await state.store.localNotesCount() : 0;
  if (!count) {
    render(container, "");
    return;
  }
  render(container, html`<div class="sp-notice sp-notice--warning notes-sync">${icon("upload")}
    <div class="sp-notice__body">
      <strong class="sp-notice__title">${plural(count, "nota guardada", "notas guardadas")} sólo en este dispositivo</strong>
      <span>Se crearon antes de usar JARVIS. Súbelas para verlas desde cualquier dispositivo; se conservan sus proyectos y fotos.</span>
    </div>
    <button class="sp-btn sp-btn--sm sp-btn--primary" type="button" id="migrateNotes">${icon("upload")}Subir a JARVIS</button>
  </div>`);
  $("#migrateNotes").addEventListener("click", async event => {
    setBusy(event.currentTarget, true, "Subiendo…");
    try {
      const moved = await state.store.migrateLocal();
      toast(`${plural(moved, "nota subida", "notas subidas")} a JARVIS.`, { tone: "success" });
      await reloadProjects();
    } catch (error) {
      toast(describeError(error, "No se pudieron subir las notas."), { tone: "danger" });
      setBusy(event.currentTarget, false);
    }
    renderSyncNotice();
  });
}

async function syncPending() {
  if (state.store?.mode !== "server") return;
  const { uploaded, remaining } = await state.store.sync();
  if (uploaded) {
    toast(`${plural(uploaded, "nota pendiente subida", "notas pendientes subidas")} a JARVIS.`, { tone: "success" });
    await loadActiveProject();
  }
  if (remaining) setStorageStatus(`${plural(remaining, "nota pendiente", "notas pendientes")} de subir; se intentará de nuevo al recuperar la conexión.`, "warning");
  else setStorageStatus(...STATUS_TEXT.server);
}

/* ---------- Startup ---------- */

async function reloadProjects() {
  state.projects = await state.store.listProjects();
  if (!state.projects.length) {
    const project = newProject("Proyecto de campo");
    await state.store.saveProject(project);
    state.projects = [project];
  }
  const storedId = state.activeProjectId || db.getActiveProjectId();
  state.activeProjectId = state.projects.some(project => project.id === storedId) ? storedId : state.projects[0].id;
  db.setActiveProjectId(state.activeProjectId);
  await loadActiveProject();
}

async function initializeStorage() {
  try {
    state.store = await createStore();
    if (!state.store.persistent) throw new Error("Sin almacenamiento persistente");
    await reloadProjects();
    setStorageStatus(...STATUS_TEXT[state.store.mode]);
    if (state.store.mode === "server") {
      await syncPending();
      renderSyncNotice();
      window.addEventListener("online", syncPending);
    }
  } catch (error) {
    if (state.store?.mode === "server" && isOfflineError(error)) {
      setStorageStatus("No se pudo conectar con JARVIS. Revisa la conexión y recarga la página.", "danger");
      return;
    }
    state.store = null;
    state.projects = [{ id: "session-project", name: "Proyecto de sesión", createdAt: now(), updatedAt: now() }];
    state.activeProjectId = state.projects[0].id;
    renderProjectSelect();
    renderSavedNotes();
    setStorageStatus(...STATUS_TEXT.session);
    console.warn(error);
  }
}

$("#imageInput").addEventListener("change", event => {
  const files = [...event.target.files];
  event.target.value = "";
  addImages(files);
});
const dropzone = $("#dropzone");
["dragenter", "dragover"].forEach(type => dropzone.addEventListener(type, () => dropzone.classList.add("is-dragover")));
["dragleave", "drop"].forEach(type => dropzone.addEventListener(type, () => dropzone.classList.remove("is-dragover")));
$("#retryLocation").addEventListener("click", () => requestLocation({ force: true }));
$("#saveNote").addEventListener("click", saveNote);
$("#clearDraft").addEventListener("click", () => { resetEditor(); showMessage("Borrador limpiado."); });
$("#cancelEdit").addEventListener("click", () => { resetEditor(); renderSavedNotes(); showMessage("Edición cancelada."); });
$("#projectSelect").addEventListener("change", event => selectProject(event.target.value));
$("#newProject").addEventListener("click", createProjectFlow);
$("#renameProject").addEventListener("click", renameProjectFlow);
$("#deleteProject").addEventListener("click", deleteProjectFlow);

renderLocationStatus();
renderDraftImages();
renderSavedNotes();
initializeStorage();
