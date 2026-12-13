// Pruebas de assets/js/core/alignment.js. Correr con: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import {
  formatStation, geodesicDistance, polylineLength, polygonArea, selfIntersects, createAlignment, pointAtStation,
  projectToAlignment, intervalForScale, intervalForLength, stationsEvery, sampleStations,
  profileStats, niceStep
} from "../assets/js/core/alignment.js";
import { geographicToUtm, utmToGeographic } from "../assets/js/core/geodesy.js";

const near = (actual, expected, tol, msg) => assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? ""} ${actual} ≠ ${expected} ±${tol}`);

test("formatStation", () => {
  assert.equal(formatStation(0), "0+000");
  assert.equal(formatStation(50), "0+050");
  assert.equal(formatStation(1000), "1+000");
  assert.equal(formatStation(12345.6), "12+346");
  assert.equal(formatStation(12345.6, 2), "12+345.60");
  assert.equal(formatStation(999.995, 2), "1+000.00");
  assert.equal(formatStation(999.4), "0+999");
  assert.equal(formatStation(347.254, 2), "0+347.25");
  assert.equal(formatStation(-12.3, 1), "-0+012.3");
  assert.equal(formatStation(NaN), "—");
});

test("Vincenty: Flinders Peak → Buninyong (caso clásico, 54 972.271 m)", () => {
  const dms = (d, m, s) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600);
  const d = geodesicDistance(dms(-37, 57, 3.72030), dms(144, 25, 29.52440), dms(-37, 39, 10.15610), dms(143, 55, 35.38390));
  near(d, 54972.271, 0.002);
  assert.equal(geodesicDistance(19.4, -99.1, 19.4, -99.1), 0);
});

test("polylineLength suma los tramos", () => {
  const pts = [{ lat: 19, lon: -99 }, { lat: 19.01, lon: -99 }, { lat: 19.01, lon: -98.99 }];
  const { segments, total } = polylineLength(pts);
  assert.equal(segments.length, 2);
  near(total, segments[0] + segments[1], 1e-9);
  near(segments[0], 1107, 3, "0.01° de latitud ≈ 1.1 km");
});

// Alineamiento en L construido en UTM 14 para conocer las longitudes exactas.
const ZONE = 14;
const geo = (e, n) => { const g = utmToGeographic(e, n, ZONE); return { lat: g.latitude, lon: g.longitude }; };
const L_SHAPE = [geo(480000, 2150000), geo(480300, 2150400), geo(480300, 2151000)]; // 500 m + 600 m

test("createAlignment: cadenamiento en cuadrícula UTM", () => {
  const al = createAlignment(L_SHAPE);
  assert.equal(al.zone, ZONE);
  assert.equal(al.crossesZone, false);
  near(al.pis[1].station, 500, 1e-3);
  near(al.length, 1100, 1e-3);
  assert.throws(() => createAlignment([L_SHAPE[0]]));
});

test("pointAtStation e ida y vuelta con projectToAlignment", () => {
  const al = createAlignment(L_SHAPE);
  const p = pointAtStation(al, 250);
  near(p.e, 480150, 1e-3);
  near(p.n, 2150200, 1e-3);
  assert.equal(p.segment, 0);
  const back = projectToAlignment(al, p.lat, p.lon);
  near(back.station, 250, 1e-3);
  near(back.offset, 0, 1e-3);
  near(pointAtStation(al, 800).n, 2150700, 1e-3);
  near(pointAtStation(al, -5).station, 0, 0);
  near(pointAtStation(al, 5000).station, 1100, 1e-6);
});

test("projectToAlignment: desviación derecha positiva, izquierda negativa", () => {
  const al = createAlignment(L_SHAPE);
  // Segundo tramo va al norte (E = 480300): el este queda a la derecha.
  const right = projectToAlignment(al, ...Object.values(geo(480312, 2150700)));
  near(right.station, 800, 1e-3);
  near(right.offset, 12, 1e-3);
  const left = projectToAlignment(al, ...Object.values(geo(480290, 2150900)));
  near(left.station, 1000, 1e-3);
  near(left.offset, -10, 1e-3);
  // Antes del inicio: se recorta a 0+000.
  near(projectToAlignment(al, ...Object.values(geo(479900, 2149900))).station, 0, 1e-9);
});

test("la zona sale del primer PI y se avisa si cruza", () => {
  const al = createAlignment([{ lat: 20, lon: -96.1 }, { lat: 20, lon: -95.9 }]);
  assert.equal(al.zone, 14);
  assert.equal(al.crossesZone, true);
  const { easting } = geographicToUtm(20, -96.1, 14);
  near(al.pis[0].e, easting, 1e-6);
});

test("intervalos automáticos", () => {
  assert.equal(intervalForScale(0.5), 50);   // 50 m = 100 px
  assert.equal(intervalForScale(0.1), 10);
  assert.equal(intervalForScale(3), 500);    // 200 m = 67 px < 70
  assert.equal(intervalForScale(100), 1000); // tope
  assert.equal(intervalForLength(100), 10);
  assert.equal(intervalForLength(1100), 100);
  assert.equal(intervalForLength(2400), 200);
  assert.equal(intervalForLength(80000), 1000);
});

test("stationsEvery y sampleStations", () => {
  assert.deepEqual(stationsEvery(100, 350), [0, 100, 200, 300]);
  assert.deepEqual(stationsEvery(100, 1000, 150, 420), [200, 300, 400]);
  const al = createAlignment(L_SHAPE);
  const s = sampleStations(al, 15, [100, 300.0004]);
  assert.equal(s[0], 0);
  near(s.at(-1), 1100, 1e-3);
  assert.ok(s.some(x => Math.abs(x - 500) < 1e-3), "incluye el PI");
  assert.ok(s.includes(100));
  assert.ok(!s.includes(300.0004), "duplicado a < 1 mm de otro");
  assert.ok(s.every((x, i) => i === 0 || x > s[i - 1]));
});

test("profileStats con huecos", () => {
  const st = profileStats([
    { station: 0, z: 100 }, { station: 10, z: 105 }, { station: 20, z: null },
    { station: 30, z: 90 }, { station: 40, z: 88 }
  ]);
  assert.equal(st.valid, 4);
  assert.equal(st.min, 88);
  assert.equal(st.max, 105);
  assert.equal(st.ascent, 5);
  assert.equal(st.descent, 2); // el salto 105→90 cruza un hueco y no cuenta
  near(st.maxGrade, 50, 1e-9);
  assert.equal(profileStats([{ station: 0, z: null }]).valid, 0);
});

test("profileStats con ventana de pendiente", () => {
  // DEM entero escalonado: sube 1 m cada 3 muestras de 15 m (pendiente real 2.22 %).
  const samples = Array.from({ length: 12 }, (_, i) => ({ station: i * 15, z: Math.floor(i / 3) }));
  near(profileStats(samples).maxGrade, 100 / 15, 1e-9);
  near(profileStats(samples, { gradeWindow: 45 }).maxGrade, 100 / 45, 1e-9);
});

test("niceStep", () => {
  assert.equal(niceStep(135, 5), 50);
  assert.equal(niceStep(12, 5), 5);
  assert.equal(niceStep(1000, 5), 200);
  assert.equal(niceStep(0), 1);
});

test("polygonArea: octante del elipsoide WGS84 (exacto: 1/8 de 510 065 621.724 km²)", () => {
  const octant = [{ lat: 0, lon: 0 }, { lat: 0, lon: 90 }, { lat: 90, lon: 0 }];
  near(polygonArea(octant, { a: 6378137, f: 1 / 298.257223563 }) / (510065621724088 / 8), 1, 1e-12);
});

test("polygonArea: cuadro de 1 km en UTM 13 = área de cuadrícula / k²", () => {
  // En el meridiano central k = 0.9996; a ±500 m no cambia de forma apreciable.
  const ring = [[499500, 3168000], [500500, 3168000], [500500, 3169000], [499500, 3169000]].map(([e, n]) => {
    const { latitude: lat, longitude: lon } = utmToGeographic(e, n, 13);
    return { lat, lon };
  });
  const expected = 1e6 / 0.9996 ** 2;
  near(polygonArea(ring), expected, 0.05);
  near(polygonArea([...ring].reverse()), expected, 0.05, "el sentido no importa");
  assert.equal(polygonArea(ring.slice(0, 2)), 0);
});

test("selfIntersects", () => {
  const p = (lon, lat) => ({ lat, lon });
  assert.equal(selfIntersects([p(0, 0), p(1, 0), p(1, 1), p(0, 1)]), false);
  assert.equal(selfIntersects([p(0, 0), p(1, 1), p(1, 0), p(0, 1)]), true);
  assert.equal(selfIntersects([p(0, 0), p(2, 0), p(1, .5), p(2, 2)]), false, "cóncavo");
  assert.equal(selfIntersects([p(0, 0), p(1, 0), p(0, 1)]), false);
});
