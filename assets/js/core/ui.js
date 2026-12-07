/*
 * Interface feedback shared by every page: toasts, dialogs, inline status, busy buttons and tabs.
 */
import { html, render } from "./dom.js";
import { icon } from "./icons.js";

const TONE_ICONS = { info: "info", success: "check-circle", warning: "alert", danger: "x-circle" };

/* ---------- Toast ---------- */

function toastRegion() {
  let region = document.querySelector(".sp-toast-region");
  if (!region) {
    region = document.createElement("div");
    region.className = "sp-toast-region";
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
  }
  return region;
}

/** toast("Guardado", { tone: "success" }). Tones: info, success, danger. */
export function toast(message, { tone = "info", timeout = 3600 } = {}) {
  const element = document.createElement("div");
  element.className = `sp-toast${tone === "danger" ? " sp-toast--danger" : ""}`;
  element.setAttribute("role", tone === "danger" ? "alert" : "status");
  render(element, html`${icon(TONE_ICONS[tone] || "info")}<span>${message}</span>`);
  toastRegion().append(element);
  window.setTimeout(() => {
    element.classList.add("is-leaving");
    window.setTimeout(() => element.remove(), 220);
  }, timeout);
}

/* ---------- Inline status ---------- */

/** Writes a status line with icon and tone (info, success, warning, danger). Empty message clears it. */
export function setStatus(element, message, tone = "info") {
  if (!element) return;
  element.dataset.tone = tone;
  if (!message) {
    element.replaceChildren();
    return;
  }
  render(element, html`${tone === "busy" ? html`<span class="sp-spinner" aria-hidden="true"></span>` : icon(TONE_ICONS[tone] || "info")}<span>${message}</span>`);
}

/** Notice markup: notice("warning", "Texto", "Título opcional"). */
export function notice(tone, message, title = "") {
  const modifier = tone === "info" ? "" : ` sp-notice--${tone}`;
  return html`<div class="sp-notice${modifier}">${icon(TONE_ICONS[tone] || "info")}<div class="sp-notice__body">${title ? html`<strong class="sp-notice__title">${title}</strong>` : ""}<span>${message}</span></div></div>`;
}

/* ---------- Busy button ---------- */

/** Disables a button and shows a spinner while busy. */
export function setBusy(button, busy, busyLabel) {
  if (!button) return;
  if (busy) {
    if (button.dataset.idleHtml === undefined) button.dataset.idleHtml = button.innerHTML;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    render(button, html`<span class="sp-spinner" aria-hidden="true"></span><span>${busyLabel || button.textContent.trim()}</span>`);
  } else if (button.dataset.idleHtml !== undefined) {
    button.innerHTML = button.dataset.idleHtml;
    delete button.dataset.idleHtml;
    button.removeAttribute("aria-busy");
    button.disabled = false;
  }
}

/** Temporarily swaps a button label, e.g. "Copiado". */
export function flashLabel(button, label, duration = 1600) {
  if (!button || button.dataset.flashing) return;
  const original = button.innerHTML;
  button.dataset.flashing = "true";
  render(button, html`${icon("check")}<span>${label}</span>`);
  window.setTimeout(() => {
    button.innerHTML = original;
    delete button.dataset.flashing;
  }, duration);
}

/* ---------- Dialogs ---------- */

function openDialog(content, { onReady } = {}) {
  const dialog = document.createElement("dialog");
  dialog.className = "sp-dialog";
  render(dialog, content);
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close("cancel"); });
    dialog.addEventListener("close", () => {
      resolve(dialog.returnValue);
      dialog.remove();
    });
    dialog.showModal();
    onReady?.(dialog);
  });
}

function dialogHeader(tone, iconName, title) {
  const modifier = tone && tone !== "info" ? ` sp-dialog__icon--${tone}` : "";
  return html`<span class="sp-dialog__icon${modifier}">${icon(iconName)}</span><h2 class="sp-dialog__title">${title}</h2>`;
}

/**
 * Asks for confirmation. Resolves true when the confirm button is pressed.
 * confirmDialog({ title, message, confirmLabel, cancelLabel, tone: "danger" | "warning" | "info", icon })
 */
export async function confirmDialog({ title, message, confirmLabel = "Aceptar", cancelLabel = "Cancelar", tone = "info", icon: iconName } = {}) {
  const confirmClass = tone === "danger" ? "sp-btn sp-btn--destructive" : "sp-btn sp-btn--primary";
  const result = await openDialog(html`
    <form method="dialog" class="sp-dialog__body">
      ${dialogHeader(tone, iconName || (tone === "danger" ? "trash" : TONE_ICONS[tone]), title)}
      ${message ? html`<p class="sp-dialog__text">${message}</p>` : ""}
      <div class="sp-dialog__actions">
        <button class="sp-btn" value="cancel">${cancelLabel}</button>
        <button class="${confirmClass}" value="confirm" autofocus>${confirmLabel}</button>
      </div>
    </form>`);
  return result === "confirm";
}

/**
 * Asks for a text value. Resolves the trimmed text or null when cancelled.
 * validate(value) returns an error message or "" when valid.
 */
export async function promptDialog({ title, label, value = "", placeholder = "", confirmLabel = "Guardar", maxLength = 200, icon: iconName = "edit", validate } = {}) {
  let accepted = "";
  const result = await openDialog(html`
    <form method="dialog" class="sp-dialog__body" novalidate>
      ${dialogHeader("info", iconName, title)}
      <label class="sp-field">${label}
        <input class="sp-input" name="value" type="text" maxlength="${maxLength}" placeholder="${placeholder}" value="${value}" autocomplete="off">
        <span class="sp-field__error" role="alert"></span>
      </label>
      <div class="sp-dialog__actions">
        <button class="sp-btn" value="cancel" formnovalidate>Cancelar</button>
        <button class="sp-btn sp-btn--primary" value="confirm">${confirmLabel}</button>
      </div>
    </form>`, {
    onReady(dialog) {
      const form = dialog.querySelector("form");
      const input = form.elements.value;
      const error = form.querySelector(".sp-field__error");
      input.focus();
      input.select();
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        form.requestSubmit(form.querySelector('[value="confirm"]'));
      });
      form.addEventListener("submit", event => {
        if (event.submitter?.value === "cancel") return;
        const message = validate?.(input.value.trim()) || "";
        if (message) {
          event.preventDefault();
          error.textContent = message;
          input.setAttribute("aria-invalid", "true");
          input.focus();
          return;
        }
        accepted = input.value.trim();
        event.preventDefault();
        dialog.close("confirm");
      });
    }
  });
  return result === "confirm" ? accepted : null;
}

/* ---------- Tabs ---------- */

/**
 * Wires a .sp-tabs tablist. Each tab needs aria-controls pointing to its panel.
 * Arrow keys move between tabs. Returns select(id).
 */
export function initTabs(tablist, { onChange } = {}) {
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  function select(tab, focus = false) {
    tabs.forEach(item => {
      const selected = item === tab;
      item.setAttribute("aria-selected", String(selected));
      item.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(item.getAttribute("aria-controls"));
      if (panel) panel.hidden = !selected;
    });
    if (focus) tab.focus();
    onChange?.(tab.dataset.tab || tab.id, tab);
  }
  tabs.forEach(tab => tab.addEventListener("click", () => select(tab)));
  tablist.addEventListener("keydown", event => {
    const index = tabs.indexOf(document.activeElement);
    if (index < 0) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      select(tabs[event.key === "Home" ? 0 : tabs.length - 1], true);
    } else if (step) {
      event.preventDefault();
      select(tabs[(index + step + tabs.length) % tabs.length], true);
    }
  });
  select(tabs.find(tab => tab.getAttribute("aria-selected") === "true") || tabs[0]);
  return id => {
    const tab = tabs.find(item => (item.dataset.tab || item.id) === id);
    if (tab) select(tab);
  };
}
