# Plan: visor de DEM (mapa de color + elevación al pasar el mouse) en el CEM

Fecha: 2026-12-07 · Estado: **planeado**, sin fases ejecutadas.
Rama: `cem-visor-dem` (incluye el commit del aviso de catálogo `c9ea619`).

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

1. **Reproyección: SÍ.** GeoServer reproyecta. Pedir con `crs=EPSG:3857` y bbox en metros devuelve un GeoTIFF con `GeoKeyDirectory` 3072 (ProjectedCSType) = `3857`. El visor pedirá el WCS directamente en Web Mercator (mismo CRS que Leaflet) para que el overlay calce alineado a ejes, sin remapeo en el navegador. **Trampa aparte:** el GeoTIFF del WCS **no incluye `ModelTiepoint` ni `ModelPixelScale`**, así que `image.getBoundingBox()` no es fiable — el mapeo pixel↔coordenada se hace con el **bbox pedido** (que conocemos). (Esto también explica por qué la consulta puntual actual "acierta" solo porque el bbox es diminuto.)
2. **nodata = 32767** (no −32768). El tag `GDAL_NODATA` vale `32767.0` y sobre mar abierto del Golfo todos los píxeles son 32767. El visor lo pinta transparente; se corrige de paso el chequeo `elevation <= -32768` de `queryElevation`. La salida WCS es entera (int32, resolución vertical ~1 m).
3. **BIL 5 m (H13C66B2):** `BYTEORDER I` (little-endian), `FLOAT` 32 bits, 1461×1163, `BANDROWBYTES`=NCOLS·4 (sin relleno), `NODATA` −3.4028231e+038. Georreferencia en **UTM 13N** (ITRF2008/GRS80): `ULXMAP/ULYMAP` = centro del pixel superior-izquierdo, `XDIM/YDIM` 5 m. El `.bil` es raster puro (NROWS·NCOLS·4 bytes, sin cabecera). Datum vertical **NAVD88**; el meridiano central es −105° y la carta está en ~−106.1° ⇒ convergencia de cuadrícula ~0.5° ⇒ un overlay alineado a ejes se sesga decenas de metros: hay que muestrear por inverso UTM.
4. **LiDAR `_b.zip`:** **sin** `Access-Control-Allow-Origin`; soporta `Range` (206); ~5 MB. `fetch` del navegador no puede leer los bytes ⇒ ruta stream en JARVIS. Prefijo real: `.../1_10_000/lidar/Superficie_ASCII/<upc>_b.zip` en host `www.inegi.org.mx`.
5. **Handoff a ArMAPS:** la shell crea **un iframe por herramienta y lo reutiliza**, y enruta por `#tool=<id>` sin pasar parámetros al iframe. Todas las herramientas son **mismo origen**. Mecanismo: la CEM escribe el encargo (bbox + cobertura) en `sessionStorage`, navega `parent.location.hash = "tool=armaps"`, y emite por `BroadcastChannel` para el caso en que ArMAPS ya esté abierto (su iframe no se recarga). ArMAPS lee el encargo al cargar y al recibir el mensaje, y lo limpia tras consumirlo.

## Fase 1: visor con WCS (GeoTIFF)

- **`core/dem.js`:** pide el WCS para un bbox a una resolución, lee el GeoTIFF (geotiff.js), aplica nodata (transparente), colorea con una rampa hipsométrica estirada al min/max de la vista, y muestrea elevación por lat/lon. El valor al pasar el mouse en CDMX **debe coincidir** con la consulta por punto (2229 m).
- **Proyección (la trampa principal):** un raster 4326 puesto con `L.imageOverlay` se estira en Web Mercator; a escala estatal/nacional (14–32° N) el color se despega del mapa base y del cursor. Se corrige pidiendo el WCS en **EPSG:3857** (si el sondeo 1 confirma reproyección) o remapeando filas a un lienzo 3857. Muestrear la elevación en la misma retícula que se dibuja. Probar alineación a zoom amplio contra una costa o el borde de cobertura, no solo en CDMX.
- **Petición:** bbox del mapa; ancho/alto desde el tamaño en píxeles del mapa, tope ~1024; cobertura elegida automáticamente por metros/pixel (selector "Auto / 15 / 30 / …"); mostrar la resolución usada junto al dato.
- **Pan/zoom:** `moveend` con debounce; `AbortController` + id de petición para que una respuesta vieja no pise a una nueva; estado "cargando"; revocar el blob URL anterior.
- **Leyenda** con números (min/max de la vista). Cargar la skill `dataviz` antes de elegir la rampa y la leyenda.
- **Móvil/táctil:** a 390 px, tocar deja un pin con elevación y coordenadas (la guía prohíbe depender del hover). El dato va con `aria-live="off"` como las coordenadas de ArMAPS.
- **Leaflet en pestaña oculta:** un mapa creado oculto mide 0×0 → `map.invalidateSize()` desde el `onChange` de `initTabs`. Si se dibuja en canvas/SVG, llevar el arreglo `max-width: none` (idealmente regla compartida `.leaflet-container canvas, .leaflet-container svg`).
- Verificar **píxeles** (color bajo el cursor + captura), no solo cajas.

## Fase 2: mandar a ArMAPS (capa WCS)

- Botón en el visor que abre ArMAPS con la capa del DEM (solo **bbox + cobertura**; ArMAPS la pide y la pinta con `core/dem.js`).
- ArMAPS: incluir el `<script>` de geotiff.js; registrar la capa con `kind: "dem"` y revisar cada rama `layersById`/`kind` (como con KMZ); mostrar la elevación en `#coordinates` mientras la capa está activa; reusar `revealBounds`.
- Handoff: por el mecanismo que indique el sondeo 5 (parámetro al iframe o almacenamiento de sesión del mismo origen).

## Fase 3: carta 5 m (LiDAR)

- La carta 5 m **no se ofrece en GeoTIFF**, solo BIL (`_b`), ASCII (`_as`) y GRID (`_gr`). Se lee **BIL** (compacto; usa `.hdr`) o ASCII; GRID (binario propietario) queda fuera.
- **Descarga:** si el sondeo 4 no halla CORS, ruta en JARVIS que haga **stream** del archivo (`StreamingResponse`, `MemoryMax` 300 MB) con allowlist del prefijo exacto `.../1_10_000/lidar/` y sufijo `.zip` (si no, es SSRF). También aceptar un `_b.zip` local del usuario vía `core/zip.js`.
- **CRS:** si el `.prj` dice UTM, un overlay alineado a ejes queda sesgado por convergencia de cuadrícula (~0.5° cerca de Chihuahua ⇒ decenas de metros). Muestrear con `geographicToUtm` en la zona correcta e invertir la deformación; si no se corrige, decirlo en el visor.
- **Caché IndexedDB** (decisión nueva respecto al "solo sesión" de KMZ): confirmar con el usuario y agregar "borrar caché".

## Fase 4: documentación y verificación

Capturas directo y en la shell, 1280 y 390 px, claro y oscuro; alineación a zoom amplio; hover vs punto (2229 m). `checklist-regresion.md`, `project-context.md`, `README.md`, y la tabla de endpoints de JARVIS si se agrega la ruta de descarga.

## Riesgos

- Reproyección 4326→3857: si GeoServer no reproyecta, hay que remapear en el navegador.
- Memoria (servidor 4 GB): topar el tamaño de petición y no cargar rasters enormes; el 5 m se lee por carta, no por mosaicos grandes.
- Tono vertical/datum: no afirmar nada sin leer los metadatos de la cobertura.
