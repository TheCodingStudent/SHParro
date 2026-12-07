/*
 * ArMAPS: panel with everything INEGI publishes about one RGNA station.
 * The frame and epoch (ITRF2008, época 2010.0) stay visible next to the coordinates and travel with every copy.
 */
import { $, html, raw, render, on } from "../../assets/js/core/dom.js";
import { icon } from "../../assets/js/core/icons.js";
import { setStatus, notice, flashLabel } from "../../assets/js/core/ui.js";
import { copyText } from "../../assets/js/core/io.js";
import { geographicToUtm, zoneForLongitude } from "../../assets/js/core/geodesy.js";
import {
  RGNA_FRAME, RGNA_EPOCH, RGNA_ELLIPSOID, RGNA_FRAME_LABEL, COORDINATES_PAGE, COORDINATES_PDF, RINEX_PORTAL, GNSS_PROCESSING,
  photoUrl, logUrl, loadSiteLog
} from "./rgna.js";

const STATUS = {
  current: { label: "Vigente", badge: "sp-badge--success" },
  cooperative: { label: "Cooperativa", badge: "sp-badge--accent" },
  historic: { label: "Histórica · retirada", badge: "" }
};

const metres = value => value === null ? "—" : `${value.toFixed(3)} m`;
const degrees = value => `${value.toFixed(8)}°`;
/** "19 14 39.99474" → 19° 14′ 39.99474″, keeping INEGI's digits exactly. */
const dms = text => text.split(/\s+/).map((part, index) => `${part}${["°", "′", "″"][index]}`).join(" ");

function utm(station) {
  const zone = zoneForLongitude(station.lon);
  const { easting, northing } = geographicToUtm(station.lat, station.lon, zone);
  return { zone, easting, northing };
}

function sourceLine(meta) {
  return meta.origin === "live"
    ? `INEGI, servicio de coordenadas de la RGNA, consultado el ${meta.checkedAt}${meta.updated ? ` (${meta.updated})` : ""}.`
    : `Copia local de SHParro del servicio de INEGI, consultado el ${meta.checkedAt}. INEGI no respondió en este momento.`;
}

function copyableText(station, meta) {
  const { zone, easting, northing } = utm(station);
  return [
    `${station.code} — ${station.place} (RGNA, INEGI)`,
    `Marco de referencia: ${RGNA_FRAME}, época ${RGNA_EPOCH} · Elipsoide ${RGNA_ELLIPSOID} · Coordenadas referidas a la placa`,
    `Latitud N: ${station.latDms} (${degrees(station.lat)})`,
    `Longitud O: ${station.lonDms} (${degrees(station.lon)})`,
    `Altura geodésica: ${metres(station.height)}`,
    `Altura vertical de antena (placa a base de antena): ${metres(station.antennaHeight)}`,
    `UTM zona ${zone}N (${RGNA_ELLIPSOID}, calculada en SHParro): E ${easting.toFixed(3)} m · N ${northing.toFixed(3)} m`,
    `Antena: ${station.antennaModel || station.antenna}`,
    station.status === "historic" ? "Estación retirada: coordenada publicada en el documento de coordenadas de la RGNA de INEGI." : `Fuente: ${sourceLine(meta)}`
  ].join("\n");
}

/* ---------- Sections ---------- */

function headerSection(station) {
  const status = STATUS[station.status];
  return html`
    <div class="am-station__head">
      <span class="am-panel__grip" aria-hidden="true"></span>
      <div class="am-station__title">
        <h2 id="stationTitle" tabindex="-1">${station.code}</h2>
        <p>${station.place}</p>
      </div>
      <button class="sp-btn sp-btn--ghost sp-btn--icon sp-btn--sm" type="button" data-station-close aria-label="Cerrar ficha de ${station.code}">${icon("x")}</button>
    </div>
    <div class="am-station__badges">
      <span class="sp-badge ${status.badge}">${status.label}</span>
      <span class="sp-badge">${station.operator === "INEGI" ? "INEGI" : "Cooperativa con INEGI"}</span>
    </div>`;
}

function coordinatesSection(station) {
  const { zone, easting, northing } = utm(station);
  return html`
    <section class="am-station__section am-epoch" aria-labelledby="stationCoordsTitle">
      <div class="am-epoch__head">
        <h3 id="stationCoordsTitle">Coordenadas oficiales</h3>
        <span class="sp-badge sp-badge--accent am-epoch__badge">${RGNA_FRAME_LABEL}</span>
      </div>
      <p class="am-epoch__frame">Marco <strong>${RGNA_FRAME}</strong> · época <strong>${RGNA_EPOCH}</strong> · elipsoide ${RGNA_ELLIPSOID} · referidas a la placa</p>
      <dl class="sp-kv">
        <dt>Latitud N</dt><dd>${dms(station.latDms)}<br><span class="am-muted">${degrees(station.lat)}</span></dd>
        <dt>Longitud O</dt><dd>${dms(station.lonDms)}<br><span class="am-muted">${degrees(station.lon)}</span></dd>
        <dt>Altura geodésica</dt><dd>${metres(station.height)}</dd>
        <dt>Altura vertical de antena</dt><dd>${metres(station.antennaHeight)}<br><span class="am-muted">placa → base de antena</span></dd>
        <dt>UTM zona ${zone}N</dt><dd>E ${easting.toFixed(3)}<br>N ${northing.toFixed(3)}<br><span class="am-muted">calculada en SHParro</span></dd>
      </dl>
      <button class="sp-btn sp-btn--sm" type="button" data-station-copy>${icon("copy")}<span>Copiar con marco y época</span></button>
      ${notice("info", raw(`Es la posición de la estación en la época ${RGNA_EPOCH}, no la de hoy: las placas tectónicas se mueven del orden de centímetros por año. Para alta exactitud, INEGI recomienda el <a href="${GNSS_PROCESSING}" target="_blank" rel="noopener">procesamiento que considera la deformación del marco en el tiempo</a>.`), "Época 2010.0")}
    </section>`;
}

function notesSection(station) {
  if (!station.notes.length) return "";
  return html`
    <section class="am-station__section" aria-label="Avisos de INEGI">
      ${station.notes.map(note => notice(note.tone, html`${note.text}${note.link ? html` <a href="${note.link}" target="_blank" rel="noopener">${note.link.replace(/^https?:\/\//, "")}</a>` : ""}<br><span class="am-muted">${note.source}</span>`, note.title))}
    </section>`;
}

function equipmentSection(station) {
  return html`
    <section class="am-station__section" aria-labelledby="stationEquipmentTitle">
      <h3 id="stationEquipmentTitle">Equipo según INEGI</h3>
      <dl class="sp-kv">
        <dt>Receptor</dt><dd>${station.receiver || "—"}</dd>
        <dt>Antena (fabricante)</dt><dd>${station.antenna || "—"}</dd>
        <dt>Modelo de antena NGS</dt><dd>${station.antennaModel || "—"}</dd>
        ${station.equipment2021 ? html`<dt>Cambio a equipo GNSS</dt><dd>${station.equipment2021}</dd>` : ""}
      </dl>
    </section>`;
}

function photosSection(station) {
  if (!station.id) return "";
  return html`
    <section class="am-station__section" aria-labelledby="stationPhotosTitle">
      <h3 id="stationPhotosTitle">Fotos de la estación</h3>
      <div class="am-station__photos">
        ${[1, 2].map(number => html`<a href="${photoUrl(station.id, number)}" target="_blank" rel="noopener" aria-label="Abrir foto ${number} de ${station.code} en tamaño completo">
          <img src="${photoUrl(station.id, number)}" alt="Foto ${number} de la estación ${station.code}" loading="lazy" decoding="async" data-station-photo>
        </a>`)}
      </div>
    </section>`;
}

function logSection(station) {
  if (!station.id) return "";
  if (!station.logFile) {
    return html`
      <section class="am-station__section" aria-labelledby="stationLogTitle">
        <h3 id="stationLogTitle">Log IGS de la estación</h3>
        <p class="am-muted">INEGI no publica el log de esta estación.</p>
      </section>`;
  }
  return html`
    <section class="am-station__section" aria-labelledby="stationLogTitle">
      <div class="am-station__section-head">
        <h3 id="stationLogTitle">Log IGS de la estación</h3>
        <a class="sp-btn sp-btn--ghost sp-btn--sm" href="${logUrl(station.id)}" download="${station.logFile}">${icon("download")}<span>${station.logFile}${station.logSize ? ` · ${station.logSize}` : ""}</span></a>
      </div>
      <div class="sp-status" id="stationLogStatus" role="status" aria-live="polite"></div>
      <div id="stationLog"></div>
    </section>`;
}

function equipmentTable(title, rows, columns) {
  return html`
    <details class="sp-disclosure am-station__history">
      <summary>${icon("chevron-right", "sp-disclosure__chevron")}<span>${title}</span></summary>
      <div class="sp-table-wrap am-station__table">
        <table class="sp-table">
          <thead><tr>${columns.map(([label]) => html`<th scope="col">${label}</th>`)}</tr></thead>
          <tbody>${[...rows].reverse().map(row => html`<tr>${columns.map(([, key]) => html`<td>${row[key] || "—"}</td>`)}</tr>`)}</tbody>
        </table>
      </div>
    </details>`;
}

function logDetails(log) {
  const receiver = log.receiver;
  const antenna = log.antenna;
  return html`
    <dl class="sp-kv">
      ${log.domes ? html`<dt>Número DOMES (IERS)</dt><dd>${log.domes}</dd>` : ""}
      ${log.installed ? html`<dt>Instalada</dt><dd>${log.installed}</dd>` : ""}
      ${log.monument ? html`<dt>Monumento</dt><dd>${log.monument}${log.foundation ? ` · ${log.foundation}` : ""}</dd>` : ""}
      ${log.plate ? html`<dt>Placa tectónica</dt><dd>${log.plate}</dd>` : ""}
      ${receiver ? html`<dt>Receptor vigente</dt><dd>${receiver.type}<br><span class="am-muted">${[receiver.serial && `S/N ${receiver.serial}`, receiver.firmware && `firmware ${receiver.firmware}`].filter(Boolean).join(" · ")}</span></dd>` : ""}
      ${receiver?.systems ? html`<dt>Constelaciones</dt><dd>${receiver.systems}</dd>` : ""}
      ${receiver?.cutoff ? html`<dt>Máscara del receptor</dt><dd>${receiver.cutoff}°</dd>` : ""}
      ${receiver?.installed ? html`<dt>Receptor desde</dt><dd>${receiver.installed}</dd>` : ""}
      ${antenna ? html`<dt>Antena vigente</dt><dd>${antenna.type}${antenna.serial ? html`<br><span class="am-muted">S/N ${antenna.serial}</span>` : ""}</dd>` : ""}
      ${antenna?.up ? html`<dt>Marca → ARP (vertical)</dt><dd>${antenna.up} m</dd>` : ""}
      ${antenna?.installed ? html`<dt>Antena desde</dt><dd>${antenna.installed}</dd>` : ""}
      ${log.agency ? html`<dt>Responsable</dt><dd>${log.agency}</dd>` : ""}
      ${log.email ? html`<dt>Contacto</dt><dd><a href="mailto:${log.email}">${log.email}</a></dd>` : ""}
      ${log.prepared ? html`<dt>Log preparado</dt><dd>${log.prepared}</dd>` : ""}
    </dl>
    ${log.receivers.length ? equipmentTable(`Historial de receptores · ${log.receivers.length}`, log.receivers, [["Tipo", "type"], ["Constelaciones", "systems"], ["Desde", "installed"], ["Hasta", "removed"]]) : ""}
    ${log.antennas.length ? equipmentTable(`Historial de antenas · ${log.antennas.length}`, log.antennas, [["Tipo", "type"], ["ARP (m)", "up"], ["Desde", "installed"], ["Hasta", "removed"]]) : ""}
    ${log.approxXyz ? html`
      <details class="sp-disclosure am-station__history">
        <summary>${icon("chevron-right", "sp-disclosure__chevron")}<span>Posición aproximada del log (XYZ)</span></summary>
        <div class="am-station__approx">
          ${notice("warning", "No es la coordenada oficial ni tiene época: es la posición aproximada que pide el formato del IGS. Para trabajo geodésico usa las coordenadas oficiales de arriba.")}
          <dl class="sp-kv">
            <dt>X</dt><dd>${log.approxXyz[0].toFixed(3)} m</dd>
            <dt>Y</dt><dd>${log.approxXyz[1].toFixed(3)} m</dd>
            <dt>Z</dt><dd>${log.approxXyz[2].toFixed(3)} m</dd>
          </dl>
        </div>
      </details>` : ""}`;
}

function rinexSection(station) {
  const content = station.status === "historic"
    ? html`<p class="am-muted">Estación retirada: el portal de INEGI ya no ofrece sus archivos.</p>`
    : station.code === "IIEG"
      ? html`<p>Los archivos RINEX de IIEG se descargan en el sitio del IIEG.</p><a class="sp-btn sp-btn--sm" href="https://iieg.gob.mx/antenas/" target="_blank" rel="noopener">${icon("external")}<span>Antenas del IIEG</span></a>`
      : html`
        <div class="sp-status" id="stationRinexStatus" role="status" aria-live="polite"></div>
        <dl class="sp-kv" id="stationRinex" hidden></dl>
        <div class="am-station__rinex-notes" id="stationRinexNotes"></div>
        <p class="am-muted">Archivos RINEX 2.11 y 3.04 por hora en el portal, o por SFTP en geodesia2.inegi.org.mx (puerto 22; usuario y contraseña publicados en el portal).</p>
        <a class="sp-btn sp-btn--sm" href="${RINEX_PORTAL}" target="_blank" rel="noopener">${icon("external")}<span>Portal RINEX de INEGI</span></a>`;
  return html`
    <section class="am-station__section" aria-labelledby="stationRinexTitle">
      <h3 id="stationRinexTitle">Datos RINEX</h3>
      ${content}
    </section>`;
}

function sourcesSection(station, meta) {
  return html`
    <section class="am-station__section am-station__sources" aria-labelledby="stationSourcesTitle">
      <h3 id="stationSourcesTitle">Fuente</h3>
      <p>${station.status === "historic" ? "Coordenadas del documento de coordenadas de la RGNA de INEGI (actualización 13-ene-2026); la estación ya no aparece en el servicio." : sourceLine(meta)}</p>
      <ul>
        <li><a href="${COORDINATES_PAGE}" target="_blank" rel="noopener">Coordenadas de las estaciones de la RGNA</a></li>
        <li><a href="${COORDINATES_PDF}" target="_blank" rel="noopener">Documento de coordenadas y calendario GPS (PDF)</a></li>
        <li><a href="${RINEX_PORTAL}" target="_blank" rel="noopener">Archivos RINEX de la RGNA</a></li>
      </ul>
    </section>`;
}

/* ---------- Panel ---------- */

/**
 * createStationPanel(root, { onClose, onOpen, loadRinex })
 * loadRinex(station) resolves the JARVIS answer { primero, ultimo, dias, avisos } or null when JARVIS is not available.
 */
export function createStationPanel(root, { onClose = () => {}, onOpen = () => {}, loadRinex = async () => null } = {}) {
  let current = null;
  let copyable = "";

  async function fillLog(station) {
    const status = $("#stationLogStatus", root);
    if (!status) return;
    setStatus(status, "Leyendo el log IGS en INEGI…", "busy");
    try {
      const log = await loadSiteLog(station);
      if (current !== station || !log) return;
      setStatus(status, "");
      render($("#stationLog", root), logDetails(log));
    } catch {
      if (current === station) setStatus(status, "INEGI no entregó el log en este momento. Puedes descargarlo con el botón.", "warning");
    }
  }

  async function fillRinex(station) {
    const status = $("#stationRinexStatus", root);
    if (!status) return;
    setStatus(status, "Consultando los días disponibles…", "busy");
    try {
      const rinex = await loadRinex(station);
      if (current !== station) return;
      if (!rinex) {
        setStatus(status, "Abre SHParro desde JARVIS para ver los días que ofrece el portal y sus avisos.", "info");
        return;
      }
      setStatus(status, "");
      const list = $("#stationRinex", root);
      render(list, rinex.dias
        ? html`
          <dt>Desde</dt><dd>${rinex.primero}</dd>
          <dt>Hasta</dt><dd>${rinex.ultimo}</dd>
          <dt>Días en el portal</dt><dd>${rinex.dias}</dd>`
        : html`<dt>Días en el portal</dt><dd>Ninguno</dd>`);
      list.hidden = false;
      render($("#stationRinexNotes", root), html`
        <p class="am-muted">Es la ventana de días que el portal permite consultar; no confirma que cada día tenga archivo.</p>
        ${rinex.avisos.map(text => notice("warning", text, "Aviso del portal RINEX de INEGI"))}`);
    } catch {
      if (current === station) setStatus(status, "No fue posible consultar los días disponibles. Revisa el portal.", "warning");
    }
  }

  function open(station, meta) {
    current = station;
    render(root, html`
      ${headerSection(station)}
      <div class="am-station__body">
        ${coordinatesSection(station)}
        ${notesSection(station)}
        ${equipmentSection(station)}
        ${photosSection(station)}
        ${logSection(station)}
        ${rinexSection(station)}
        ${sourcesSection(station, meta)}
      </div>`);
    copyable = copyableText(station, meta);
    root.hidden = false;
    $(".am-station__body", root).scrollTop = 0;
    $("#stationTitle", root).focus({ preventScroll: true });
    onOpen(station);
    fillLog(station);
    fillRinex(station);
  }

  function close() {
    if (root.hidden) return;
    current = null;
    root.hidden = true;
    onClose();
  }

  on(root, "click", "[data-station-close]", close);
  on(root, "click", "[data-station-copy]", async (event, button) => {
    const copied = await copyText(copyable);
    flashLabel(button, copied ? "Copiado" : "No se pudo copiar");
  });
  root.addEventListener("error", event => {
    if (event.target.matches?.("[data-station-photo]")) event.target.closest("a").hidden = true;
  }, true);

  return { open, close, get station() { return current; }, isOpen: () => !root.hidden };
}

