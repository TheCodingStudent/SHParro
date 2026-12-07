/*
 * The four GNSS systems: identity is color + shape + RINEX prefix, never color alone.
 * Colors validated with the dataviz skill's palette checker on the dark scene surface
 * (#0b1020, all-pairs): normal-vision ΔE ≥ 17, CVD ΔE 6.1 (legal with the shape encoding).
 */

export const SYSTEMS = {
  GPS: { id: "GPS", name: "GPS", prefix: "G", shape: "circle", color: "#338ced" },
  GLONASS: { id: "GLONASS", name: "GLONASS", prefix: "R", shape: "triangle", color: "#ef5a72" },
  Galileo: { id: "Galileo", name: "Galileo", prefix: "E", shape: "diamond", color: "#d28e05" },
  BeiDou: { id: "BeiDou", name: "BeiDou", prefix: "C", shape: "square", color: "#00a888" }
};

export const SYSTEM_ORDER = ["GPS", "GLONASS", "Galileo", "BeiDou"];

/** SVG path of a shape centered at (0,0) with radius r. */
export function shapePath(shape, r) {
  switch (shape) {
    case "triangle": {
      const h = r * 1.15;
      return `M0 ${-h} L${h * 0.95} ${h * 0.7} L${-h * 0.95} ${h * 0.7} Z`;
    }
    case "diamond": return `M0 ${-r * 1.25} L${r * 1.1} 0 L0 ${r * 1.25} L${-r * 1.1} 0 Z`;
    case "square": return `M${-r * 0.88} ${-r * 0.88} H${r * 0.88} V${r * 0.88} H${-r * 0.88} Z`;
    default: return `M${r} 0 A${r} ${r} 0 1 1 ${-r} 0 A${r} ${r} 0 1 1 ${r} 0 Z`;
  }
}

/** Inline SVG markup of a system glyph (legends, chips, globe markers). */
export function glyph(systemId, size = 14, { hollow = false } = {}) {
  const system = SYSTEMS[systemId];
  const r = size * 0.36;
  const fill = hollow ? "none" : system.color;
  return `<svg class="gs-glyph" width="${size}" height="${size}" viewBox="${-size / 2} ${-size / 2} ${size} ${size}" aria-hidden="true"><path d="${shapePath(system.shape, r)}" fill="${fill}" stroke="${system.color}" stroke-width="${hollow ? 1.6 : 1}" stroke-linejoin="round"/></svg>`;
}
