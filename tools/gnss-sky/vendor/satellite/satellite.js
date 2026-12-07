// Punto de entrada reducido de satellite.js 7.2.0 (MIT, ver LICENSE.md): solo SGP4 y
// transformaciones, sin el módulo WASM que importa el index original.
export { json2satrec } from "./io.js";
export { propagate, gstime } from "./propagation.js";
export { eciToEcf, eciToGeodetic, ecfToLookAngles, geodeticToEcf, degreesLat, degreesLong, degreesToRadians, radiansToDegrees } from "./transforms.js";
export { sunPos } from "./sun.js";
