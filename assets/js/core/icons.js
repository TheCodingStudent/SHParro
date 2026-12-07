import { raw } from "./dom.js";

/* Absolute URL of the sprite, valid from the shell and from any tool folder. */
export const SPRITE_URL = new URL("../../icons.svg", import.meta.url).href;

/** Returns trusted markup for a sprite icon: icon("search"). */
export function icon(name, className = "") {
  return raw(`<svg class="sp-icon ${className}" aria-hidden="true"><use href="${SPRITE_URL}#i-${name}"></use></svg>`);
}
