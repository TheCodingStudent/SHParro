/*
 * The 3D Earth (globe.gl, vendored): daily satellite texture, GNSS satellites as HTML glyphs
 * (shape + color per system), the observer and the orbit of the selected satellite.
 */
import { hubAvailable, hubUrl } from "../../assets/js/core/hub.js";
import { SYSTEMS, glyph } from "./systems.js";

const EARTH_RADIUS_KM = 6371;
const GIBS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";

function gibsUrl(layer, date) {
  const params = new URLSearchParams({
    SERVICE: "WMS", REQUEST: "GetMap", VERSION: "1.1.1", SRS: "EPSG:4326", BBOX: "-180,-90,180,90",
    WIDTH: "2048", HEIGHT: "1024", FORMAT: "image/jpeg", LAYERS: layer
  });
  if (date) params.set("TIME", date);
  return `${GIBS}?${params}`;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

/** NASA forbids caching its images; JARVIS serves the same ones cacheable. Falls back to NASA. */
async function loadEarth(hubPath, layer, date) {
  const direct = gibsUrl(layer, date);
  if (!await hubAvailable()) return loadImage(direct);
  return loadImage(hubUrl(`/espacio/tierra/${hubPath}`)).catch(() => loadImage(direct));
}

/**
 * Yesterday's VIIRS true-color mosaic (today is still incomplete), with Blue Marble filling
 * the gaps: polar night and missing swaths come out black in VIIRS.
 */
export async function buildTexture() {
  // 30 h back: the date changes at 06 UTC, when yesterday's last swaths are in. The image is
  // cached for its whole day, so it must not be requested half done.
  const yesterday = new Date(Date.now() - 30 * 36e5).toISOString().slice(0, 10);
  const [base, daily] = await Promise.allSettled([
    // Shaded relief + bathymetry: its ocean is light enough that gaps don't look like holes.
    loadEarth("base", "BlueMarble_ShadedRelief_Bathymetry"),
    loadEarth(`diaria?fecha=${yesterday}`, "VIIRS_NOAA20_CorrectedReflectance_TrueColor", yesterday)
  ]);
  if (base.status !== "fulfilled") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(base.value, 0, 0, 2048, 1024);
  if (daily.status === "fulfilled") {
    const baseData = context.getImageData(0, 0, 2048, 1024);
    context.drawImage(daily.value, 0, 0, 2048, 1024);
    const dailyData = context.getImageData(0, 0, 2048, 1024);
    const b = baseData.data, d = dailyData.data;
    // Polar night and missing swaths are near-black (not exactly 0) in VIIRS: blend them
    // into Blue Marble with a soft ramp so the seam does not show.
    for (let i = 0; i < d.length; i += 4) {
      const sum = d[i] + d[i + 1] + d[i + 2];
      if (sum < 90) {
        const w = Math.max(0, (sum - 45) / 45); // 0 = all Blue Marble, 1 = all VIIRS
        d[i] = b[i] + (d[i] - b[i]) * w;
        d[i + 1] = b[i + 1] + (d[i + 1] - b[i + 1]) * w;
        d[i + 2] = b[i + 2] + (d[i + 2] - b[i + 2]) * w;
      }
    }
    context.putImageData(dailyData, 0, 0);
  }
  return { url: canvas.toDataURL("image/jpeg", 0.88), daily: daily.status === "fulfilled", date: yesterday };
}

/**
 * Creates the globe. Returns an API to update satellites, observer and selection.
 * onSatClick(id) when a satellite is tapped; onPick({lat, lng}) when the globe is tapped.
 */
export function createGlobe(container, { onSatClick, onPick, reducedMotion }) {
  const markers = new Map(); // satellite id → { el, lat, lng, alt, ... }
  let markerList = [];

  const globe = window.Globe({ animateIn: !reducedMotion })(container)
    .backgroundColor("rgba(0,0,0,0)")
    .showAtmosphere(true)
    .atmosphereColor("#8fb8ff")
    .atmosphereAltitude(0.16)
    .htmlLat("lat").htmlLng("lng").htmlAltitude("alt")
    .htmlElement(d => d.el)
    .htmlTransitionDuration(0)
    .htmlElementVisibilityModifier((el, visible) => { el.dataset.behind = String(!visible); })
    .pointsData([]).pointLat("lat").pointLng("lng").pointColor(() => "#ffffff").pointAltitude(0.004).pointRadius(0.9)
    .ringsData([]).ringLat("lat").ringLng("lng").ringColor(() => t => `rgba(255,255,255,${1 - t})`)
    .ringMaxRadius(6).ringPropagationSpeed(reducedMotion ? 0 : 2).ringRepeatPeriod(reducedMotion ? 0 : 1600)
    .pathsData([]).pathPoints("points").pathPointLat(p => p[0]).pathPointLng(p => p[1]).pathPointAlt(p => p[2] / EARTH_RADIUS_KM)
    .pathColor(d => d.color).pathStroke(1.6).pathTransitionDuration(0)
    .onGlobeClick(({ lat, lng }) => onPick?.({ lat, lng }));

  const controls = globe.controls();
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.25;
  controls.enableDamping = true;
  controls.minDistance = 180;
  controls.maxDistance = 2400;
  globe.pointOfView({ lat: 25, lng: -102, altitude: 7.2 }, 0);
  ["pointerdown", "wheel"].forEach(type => container.addEventListener(type, () => { controls.autoRotate = false; }, { passive: true }));

  function markerFor(entry) {
    let marker = markers.get(entry.id);
    if (!marker) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "gs-sat";
      el.dataset.system = entry.system;
      el.innerHTML = `${glyph(entry.system, 16)}<span class="gs-sat__label"></span>`;
      el.querySelector(".gs-sat__label").textContent = entry.prn || "—";
      el.setAttribute("aria-label", `${SYSTEMS[entry.system].name} ${entry.prn || entry.name}`);
      el.addEventListener("click", event => { event.stopPropagation(); onSatClick?.(entry.id); });
      marker = { id: entry.id, el, lat: 0, lng: 0, alt: 0 };
      markers.set(entry.id, marker);
    }
    return marker;
  }

  return {
    globe,
    setTexture(url) { globe.globeImageUrl(url); },
    /** sky: output of skyAt() for the current observer and time. */
    updateSatellites(sky, { selectedId, systems }) {
      markerList = sky.map(item => {
        const marker = markerFor(item.entry);
        marker.lat = item.pos.lat;
        marker.lng = item.pos.lng;
        marker.alt = item.pos.altKm / EARTH_RADIUS_KM;
        const el = marker.el;
        el.dataset.visible = String(item.visible);
        el.dataset.usable = String(item.usable);
        el.dataset.healthy = String(item.healthy && item.entry.active);
        el.dataset.selected = String(item.entry.id === selectedId);
        el.hidden = !systems.includes(item.entry.system);
        return marker;
      });
      globe.htmlElementsData(markerList);
    },
    setObserver(observer) {
      const point = [{ lat: observer.lat, lng: observer.lon }];
      globe.pointsData(point).ringsData(point);
    },
    setTrack(track, color) {
      globe.pathsData(track ? [{ points: track, color }] : []);
    },
    focus(lat, lng, altitude = 4.2) {
      controls.autoRotate = false;
      globe.pointOfView({ lat, lng, altitude }, 1200);
    },
    resize(width, height) { globe.width(width).height(height); },
    pause() { globe.pauseAnimation(); },
    resume() { globe.resumeAnimation(); }
  };
}
