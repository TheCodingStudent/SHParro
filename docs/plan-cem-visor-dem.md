# Plan: visor de DEM (mapa de color + elevación al pasar el mouse) en el CEM

Fecha: 2026-12-07 · Estado: **terminado** (fases 0–4). Pendiente de fusionar/push y de confirmar la caché (IndexedDB).
Ramas: `cem-visor-dem` en SHParro (incluye el aviso de catálogo `c9ea619`) y `cem-lidar-stream` en JARVIS (ruta de descarga).

Visualizar el modelo de elevación como **mapa de color** en un mini-mapa dentro de la herramienta CEM, con **elevación y coordenadas al pasar el mouse** (y al tocar, en móvil). Dos fuentes: WCS nacional (rápido) y la carta LiDAR de 5 m (detalle). Opción de **mandar el DEM a ArMAPS**.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Fuente | **Las dos**: WCS nacional (15–120 m, GeoTIFF, permite CORS) por defecto; carta 5 m (LiDAR) a petición. |
| Dónde | **Pestaña "Visor" en el CEM** con su mini-mapa (Leaflet), más un botón **"Mandar a ArMAPS"**. |
| Reparto | Lógica común en `assets/js/core/dem.js` (fetch, lectura GeoTIFF, nodata, color, muestreo), reusada por el CEM y por ArMAPS. |
| Caché 5 m | IndexedDB (mismo origen, lo comparten las dos páginas) para "si no está descargado ya". Se confirma al llegar a la fase 3. |
| Alcance | Mapa de color + elevación/coordenadas al pasar el mouse + leyenda + tap en móvil + mandar a ArMAPS. **Fuera:** sombreado (hillshade), curvas de nivel, perfiles. No se etiqueta datum vertical sin confirmarlo en los metadatos. |

## Fase 0: sondeos ✅ (2026-12-07)

Resueltos los 5 hechos; resultados que guían el resto:

1. **Reproyección: SÍ.** GeoServer reproyecta. Pedir con `crs=EPSG:3857` y bbox en metros devuelve un GeoTIFF con `GeoKeyDirectory` 3072 (ProjectedCSType) = `3857`. El visor pedirá el WCS directamente en Web Mercator (mismo CRS que Leaflet) para que el overlay calce alineado a ejes, sin remapeo en el navegador. **Trampa aparte:** el GeoTIFF del WCS **no incluye `ModelTiepoint` ni `ModelPixelScale`** (puede traer `ModelTransformation` 34264, que no comprobé). Para no depender de eso, el mapeo pixel↔coordenada se hace siempre con el **bbox pedido** (que conocemos), no con `image.getBoundingBox()`.
2. **nodata = 32767** (no −32768). El tag `GDAL_NODATA` vale `32767.0` y sobre mar abierto del Golfo todos los píxeles son 32767. El visor lo pinta transparente; se corrige de paso el chequeo `elevation <= -32768` de `queryElevation`. La salida WCS es entera (int32, resolución vertical ~1 m).
3. **BIL 5 m (H13C66B2):** `BYTEORDER I` (little-endian), `FLOAT` 32 bits, 1461×1163, `BANDROWBYTES`=NCOLS·4 (sin relleno), `NODATA` −3.4028231e+038. Georreferencia en **UTM 13N** (ITRF2008/GRS80): `ULXMAP/ULYMAP` = centro del pixel superior-izquierdo, `XDIM/YDIM` 5 m. El `.bil` es raster puro (NROWS·NCOLS·4 bytes, sin cabecera). Datum vertical **NAVD88**; el meridiano central es −105° y la carta está en ~−106.1° ⇒ convergencia de cuadrícula ~0.5° ⇒ un overlay alineado a ejes se sesga decenas de metros: hay que muestrear por inverso UTM.
4. **LiDAR `_b.zip`:** **sin** `Access-Control-Allow-Origin`; soporta `Range` (206); ~5 MB. `fetch` del navegador no puede leer los bytes ⇒ ruta stream en JARVIS. Prefijo real: `.../1_10_000/lidar/Superficie_ASCII/<upc>_b.zip` en host `www.inegi.org.mx`.
5. **Handoff a ArMAPS:** la shell crea **un iframe por herramienta y lo reutiliza**, y enruta por `#tool=<id>` sin pasar parámetros al iframe. Todas las herramientas son **mismo origen**. Mecanismo: la CEM escribe el encargo (bbox + cobertura) en `sessionStorage`, navega `parent.location.hash = "tool=armaps"`, y emite por `BroadcastChannel` para el caso en que ArMAPS ya esté abierto (su iframe no se recarga). ArMAPS lee el encargo al cargar y al recibir el mensaje, y lo limpia tras consumirlo.

## Fase 1: visor con WCS ✅ (2026-12-07)

Pestaña "Visor de relieve" (primera, por defecto) con mini-mapa Leaflet. Lógica común en `assets/js/core/dem.js` (petición WCS en 3857, lectura GeoTIFF, nodata, rampa hipsométrica, muestreo). `tools/cem-elevation/viewer.js` arma el mapa, el overlay de color, la lectura al pasar el mouse/tocar, la leyenda y los controles (resolución Auto/15…120, opacidad, "Mandar a ArMAPS"). Basemap Esri Light Gray (sin clave; CARTO ahora pide API key). Pan/zoom con `moveend` debounced + `AbortController`; `invalidateSize()` al mostrar la pestaña.

Verificado en navegador (Edge headless, caché off, 1280 y 390 px):
- El overlay **pinta** (100 % de píxeles opacos sobre tierra; colores de la rampa), no solo "está en el DOM".
- **La lectura al hacer clic en CDMX = 2,229.0 m, idéntica a la consulta por punto** (requisito del plan). En móvil, tocar deja pin con elevación/coordenadas.
- La reproyección en 3857 (fase 0) evita la trampa: overlay alineado a ejes, sin remapeo en el navegador. El tamaño del overlay es el natural (900 px), sin encogerse por `base.css` (regla `#demMap img,canvas,svg { max-width:none }`).

Pendiente de la fase 4: capturas de alineación a **zoom amplio** (nacional/costa), no solo CDMX.

## Fase 2: mandar a ArMAPS ✅ (2026-12-07)

Botón "Mandar a ArMAPS" en el visor: deja `{bbox3857, resolution}` en `sessionStorage`, emite por `BroadcastChannel` y navega `parent.location.hash = "tool=armaps"` (o abre `../armaps/` fuera de la shell). ArMAPS incluye geotiff.js, registra la capa `kind:"dem"` (pane propio z420, bajo WMS y archivos), la pide y pinta con `core/dem.js`, muestra la elevación en `#coordinates` al pasar el mouse, y reusa `revealBounds` y el botón "ir a". Las constantes del handoff viven en `core/dem.js`.

**Bug corregido:** el consumidor del encargo corría al inicializar el módulo y `addDemLayer → renderActive → renderLegend` leía `rgnaData`/`STATION_STATUS` (declarados más abajo) ⇒ error de zona muerta temporal. Se movió la invocación al final del arranque.

Verificado en navegador (las dos rutas): navegación directa (sessionStorage) y shell con ArMAPS ya abierto (BroadcastChannel, sin recargar el iframe). En ambas: capa "Relieve CEM N m" visible, overlay alineado y `#coordinates` = **2229 m** bajo el cursor en CDMX.

## Fase 3: carta 5 m (LiDAR) ✅ (2026-12-07)

- **Descarga:** ruta nueva en JARVIS `GET /api/inegi/cem/lidar?clave&resolucion&modelo` que hace **stream** del `_b.zip` (RAM escasa). La URL se arma desde el catálogo oficial (no la manda el cliente) y se valida host/ruta/sufijo (anti-SSRF), sin seguir redirecciones, con tope de 60 MB. Commit `b9b982f` en el repo JARVIS, rama `cem-lidar-stream`. También se puede cargar un `_b.zip` local (`core/bil.js` + `core/zip.js`), sin JARVIS.
- **Lector BIL (`core/bil.js`, compartido):** valida `.hdr` (BIL/1 banda/FLOAT32/little-endian/sin relleno) y lee los floats con `DataView` (robusto ante el byteOffset del `unzip`). nodata `v <= -1e38`. Zona UTM del meridiano central del `.prj` (no de la longitud del punto). `ULXMAP/ULYMAP` son centros de pixel (`round`, no `floor`).
- **Warp UTM→3857:** envolvente de las 4 esquinas; por cada pixel de salida 3857 → lon/lat → `geographicToUtm` → valor del BIL. El hover muestrea el BIL, no el lienzo. Así se corrige la convergencia de cuadrícula (~0.55° en Chihuahua): las esquinas de la envolvente quedan transparentes.
- **Visor:** modo "carta" (deja de pedir WCS al mover), leyenda con min/max de la carta, botón "Volver al CEM nacional", y "Ver esta carta de 5 m en el visor" en los resultados de Cartas (solo 5 m; el 1.5 m suele ser enorme). Caché de sesión por `clave|res|modelo` ("si no está descargado ya").
- **Mandar a ArMAPS:** `{source:"carta", clave, resolucion, modelo}`; ArMAPS la baja por la misma ruta, lee el BIL y la pinta (gated en JARVIS). La elevación bajo el cursor sirve WCS y carta.

**Verificación numérica (análoga al 2229):** en node, el pixel (700,500) del `.bil` = 1520.80 m; `sample()` en su lat/lon = 1520.80 (match exacto); cruce independiente con WCS r15 = 1517.0 m (dif 3.8 m ⇒ georreferencia correcta, no sesgada). En navegador: carta pintada 1100×1383 con ~60 k píxeles transparentes (warp real), 1,515.6 m bajo el cursor; handoff a ArMAPS = "Carta CEM 5 m" con 1507 m.

**Decisión abierta (para el usuario):** la caché es de sesión y por página (el KMZ también era solo-sesión). Compartir cartas entre el CEM y ArMAPS sin re-descargar necesitaría **IndexedDB** (mismo origen) + "borrar caché". Queda pendiente de confirmar.

## Fase 4: documentación y verificación ✅ (2026-12-07)

Verificado en navegador (Edge headless, caché off): 1280 y 390 px, tema claro y oscuro; **alineación a zoom amplio** (el relieve calza con la costa del Golfo, no solo CDMX); hover = punto (2229 m); carta 5 m con warp real y cruce numérico (ver fase 3). Docs actualizadas: `checklist-regresion.md` (visor, carta, relieve en ArMAPS, nodata), `project-context.md` (core/dem.js, core/bil.js, filas CEM/ArMAPS), `README.md`, y la tabla de endpoints de `JARVIS/CLAUDE.md` (`/api/inegi/cem/lidar`).

## Riesgos

- Reproyección 4326→3857: si GeoServer no reproyecta, hay que remapear en el navegador.
- Memoria (servidor 4 GB): topar el tamaño de petición y no cargar rasters enormes; el 5 m se lee por carta, no por mosaicos grandes.
- Tono vertical/datum: no afirmar nada sin leer los metadatos de la cobertura.
