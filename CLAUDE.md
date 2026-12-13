# SHParro

Herramientas web estáticas: HTML, CSS y módulos ES, sin compilación ni dependencias instaladas. Cada herramienta vive en `tools/<id>/` y se abre dentro de la shell (`index.html`, `#tool=<id>`).

## Antes de tocar código

- `docs/design-guide.md`: tokens, componentes y la sección "Gráficas". Cualquier interfaz nueva la sigue.
- `docs/plan-*.md`: planes en curso o terminados, con el detalle de cada cambio grande.
- Código compartido en `assets/js/core/`: `dom.js` (`html```, `render`, `on`), `format.js`, `io.js` (CSV/descargas), `geodesy.js`, `dem.js`, `bil.js`, `alignment.js`, `zip.js`, `kml.js`, `carta-cache.js`, `sheet.js` (`createSheet()`), `ui.js`, `icons.js`, `theme.js`. Revísalo antes de escribir un helper nuevo.

## Proyecto

- Se publica a través de JARVIS: Caddy lo sirve en `/shparro/`, solo por Tailscale. Sin JARVIS funciona con cualquier servidor HTTP, pero sin la API.
- `core/hub.js` detecta la API de JARVIS (`/api/salud`). Con ella, las consultas que INEGI bloquea por CORS pasan por `/api/inegi/...` y las Notas de campo se guardan en el servidor.
- Dependencias externas por CDN: Leaflet 1.9.4 (ArMAPS y el visor del CEM) y geotiff.js 2.1.3 (CEM y ArMAPS). pdf.js va incluido en `tools/table-extract/vendor/` y lo reutiliza el RPP. KMZ/KML se leen sin dependencias: `core/zip.js` (lector ZIP por EOCD con DecompressionStream) y `core/kml.js` (KML→GeoJSON).
- Relieve compartido por el CEM y ArMAPS: `core/dem.js` (WCS en EPSG:3857, lectura GeoTIFF, nodata=32767, rampa hipsométrica, muestreo) y `core/bil.js` (lee las cartas LiDAR 5 m en BIL y las remapea de UTM a 3857). El visor del CEM manda un relieve a ArMAPS por `sessionStorage` + `BroadcastChannel` (mismo origen).

## Shell

- `index.html` + `assets/js/shell.js` + `assets/css/shell.css`. Lee `tools.json`; si falla, usa el respaldo interno de `shell.js`, que debe mantenerse en sincronía.
- `#tool=<id>` abre una herramienta; sin hash, la portada. El botón Atrás funciona.
- Cada herramienta abierta conserva su iframe oculto y su estado al cambiar entre herramientas. "Recargar" reinicia solo la activa.
- `Ctrl K` / `⌘K` abre la paleta también con el foco dentro de una herramienta: la shell escucha el teclado del iframe, que es del mismo origen.
- Preferencias en `localStorage`: `shparro.theme` (`auto`, `light`, `dark`), `shparro.sidebar`, `shparro.recentTools`.
- En el iframe, las herramientas ocultan su encabezado y usan el mismo espaciado superior.

## Herramientas

| ID | Módulos | Notas |
|---|---|---|
| `tran-all` | `main.js` (vista), `inegi.js` (TRANINV, TRANITRF, ZIP), `report.js` | Formatos verificados de INEGI en `tools/tran-all/README.md`. |
| `utm-converter` | `main.js` | Elipsoide según datum: WGS84, Clarke 1866 (NAD27) o GRS80 (ITRF). La zona puede calcularse sola en geográficas → UTM. En móvil, individual y hoja van en pestañas y la ficha del datum se pliega. |
| `gnss-sky` | `main.js`, `orbits.js` (SGP4, DOP), `forecast-worker.js`, `globe.js`, `charts.js`, `systems.js`, `vendor/` (globe.gl, satellite.js) | Cielo GNSS. Usa la ubicación del dispositivo (respaldo: Chihuahua). Siempre oscura, estilo visionOS. Datos por `/api/espacio/...`; fuera de JARVIS usa CelesTrak y NOAA directo, sin avisos ni PRN de Galileo y GLONASS. |
| `armaps` | `main.js`, `layers.js`, `rgna.js`, `station-panel.js`, `rgna-snapshot.json`, `files.js`, `draw.js`, `measure.js`, `profile.js`, `profile-chart.js`, `terrain.js` | Ver abajo. |
| `cem-elevation` | `main.js`, `viewer.js` (visor Leaflet con `core/dem.js` y `core/bil.js`) | WCS `cem30_workespace` y catálogo `getF10KDescarga.do`. Visor de relieve (color + elevación bajo el mouse), carta LiDAR 5 m (BIL por `/api/inegi/cem/lidar`, guardada en IndexedDB `SHParroCartas` por `core/carta-cache.js`, compartida con ArMAPS; tope 400 MB, desaloja la menos usada), "Mi ubicación" y "Mandar a ArMAPS". |
| `field-notes` | `main.js`, `store.js` (servidor o local), `db.js` (IndexedDB) | En JARVIS guarda en `/api/campo/...`; sin conexión deja las notas pendientes en IndexedDB y las sube al volver la señal; ofrece subir las que solo estaban en el dispositivo. **No renombrar** IndexedDB `SHParroFieldNotes` v1, sus stores `projects`/`notes` ni `localStorage["shparro.activeFieldProject"]`: contienen datos del usuario. |
| `table-extract` | `main.js`, `vendor/pdf.*.mjs`, `templates.json` | Solo la fase 1; lo pendiente está en `../PENDING.md`. |
| `rpp` | `main.js` (login, búsqueda, visor) | Escrituras del RPP de Chihuahua. Solo dentro de JARVIS (`/api/rpp/...`). Plan: `docs/plan-rpp-escrituras.md`. |

Las hojas de captura (TRAN-ALL, UTM, CEM) usan el mismo componente `createSheet()`.

### ArMAPS

- El catálogo es de datos: agregar una capa es agregar un objeto en `layers.js`. Con `minZoom`, la capa no pide nada debajo de ese zoom y su estado dice "Acércate"; con `sld`, se manda un estilo propio al WMS (solo GeoServer). Mapa base en `shparro.armaps.basemap`. RGNA en ITRF2008 época 2010.0.
- KMZ/KML (`files.js`) van en el pane `userFiles`, sobre los WMS. Solo vectores; GroundOverlay y NetworkLink se avisan. La opacidad global no los afecta, y solo duran la sesión: al recargar hay que volver a abrirlos.
- Recibe relieve del CEM como capa `kind:"dem"`, con pane propio y elevación bajo el cursor.
- Medir y Perfil van en el pane `tools` (620), con `draw.js` como trazo compartido. `measure.js` da distancia y área geodésicas (modos del mismo trazo; `polygonArea` en `core/alignment.js`). El perfil (`profile.js`, `profile-chart.js`, `terrain.js`) hace el alineamiento en UTM con `core/alignment.js` y toma las elevaciones de una carta 5 m que cubra la línea o del WCS del CEM por corredor. Plan: `docs/plan-armaps-perfil.md`.
- Zonas fijas: búsqueda arriba a la izquierda; panel de capas a la izquierda (hoja inferior en móvil), cerrado al iniciar; controles a la derecha; coordenadas abajo a la derecha; leyenda RGNA abajo a la izquierda. La ficha de una estación va junto a los controles (hoja inferior en móvil).
- Las tarjetas de Medir y Perfil van abajo al centro (hoja inferior en móvil). El panel del perfil ocupa el borde inferior (260 px, plegable); entonces la tarjeta sube a la derecha y lo demás se acomoda con `--am-profile-space`.

## Datos móviles

El dueño consulta desde el teléfono, así que se cuida lo que se descarga. Lo propio casi no pesa: Caddy comprime el texto y el navegador lo guarda. El gasto está en los datos de terceros:

- **Relieve del CEM:** `fetchDem()` lo pide por `/api/inegi/cem/relieve`, comprimido y guardado 7 días (vista inicial a 390 px: de 1162 a 91 KB). Cada vista nueva del mapa sí se descarga.
- **Globo de Cielo GNSS:** sus dos imágenes (unos 800 KB) van por `/api/espacio/tierra/...`: la base se baja una vez y la diaria, una vez al día. La fecha cambia a las 06 UTC para no guardar un mosaico incompleto.
- **Catálogo MDM61:** comprimido (8 KB) y guardado 6 h.
- Sin JARVIS, o si el proxy del relieve o de las imágenes falla, se piden directo a la fuente.
- Si agregas un servicio externo pesado, revisa si comprime y si deja guardar (`Cache-Control`); si no, pásalo por JARVIS.

## Comportamiento externo conocido

- CelesTrak bloquea por un rato la IP (403) si se piden las mismas órbitas varias veces en 2 h. JARVIS guarda las órbitas en disco 6 h y espera tras un fallo; al probar Cielo GNSS sin JARVIS no recargues muchas veces.
- INEGI bloquea por CORS tres servicios: la descarga del ZIP de TRANITRF, el catálogo de MDE por carta (`getF10KDescarga.do`) y el `GetCapabilities` del Mapa Digital v6.1. En JARVIS pasan por `/api/inegi/...`; fuera de él, las herramientas muestran el error de forma legible. TRANINV, la subida a TRANITRF, el WCS del CEM y los WMS de INEGI sí permiten CORS.
- Cada registro del catálogo de cartas trae `url_descarga` (base) y `archivo` con las variantes (`|_b.zip,4.65 MB|_as.zip,…`); cada archivo es base + sufijo. Las claves 1:10,000 tienen 8 caracteres (`E14A39F2`).
- Ejidos (RAN 2021, certificados): WMS `geonode:nuc_agra_wgs84` de CONAFOR (`idefor.cnf.gob.mx`). Pedir todo el país en una imagen no responde en 60 s, por eso el zoom mínimo 8. Su GetFeatureInfo y su WFS no permiten CORS. El servicio es lento por ratos.
- Nominatim (búsqueda de lugares en ArMAPS) solo se consulta al enviar la búsqueda, por su política de uso.
- RPP de Chihuahua: pide sesión con cookies y bloquea CORS, así que todo pasa por JARVIS, que guarda la sesión en memoria. El usuario escribe sus credenciales y no se guardan. Solo consultas de un predio a la vez, nunca en lote. El RPP migró de `/rpp/` a `/pruebas/` (dic-2026); la base se cambia con `RPP_BASE` en `api/.env` de JARVIS, sin tocar código.
- KMZ/KML: las descripciones suelen traer HTML. Como JARVIS expone `/api` sin login en el mismo origen, se muestran solo como texto (DOMParser text/html → textContent) y ExtendedData como lista escapada, para evitar XSS.
- RGNA: el servicio de coordenadas (`coordenadasGeoRGNA/InfoC.do`), las fotos y los logs IGS permiten CORS. El portal RINEX (`rgna/start.do?llam=FechasEst`) exige la cookie de sesión de `llam=init`, así que solo se consulta por JARVIS (`/api/inegi/rgna/estacion/{codigo}`). INEGI declara UTF-8 en el portal y en algunos logs, pero los envía en Latin-1.
- Para actualizar la copia local de la RGNA: guarda la respuesta de `POST https://www.inegi.org.mx/app/geo2/coordenadasGeoRGNA/InfoC.do` con `accion=MuestraTodo` en `estaciones` de `tools/armaps/rgna-snapshot.json`, y cambia `consultado` y `actualizacion` (la de `accion=ultimaActualizacion`). Las estaciones históricas y los avisos fijos viven en `rgna.js` (salen del PDF de coordenadas).

## Probar

- **Unitarias:** `node --test tests/`.
- **Servidor:** `python -m http.server 8765 --bind 127.0.0.1` desde esta carpeta. No uses 8080 ni 8000. Si JARVIS ya corre en local, también sirve `http://127.0.0.1:8080/shparro/`, que incluye la API.
- **Qué revisar:** cada herramienta directo (`/tools/<id>/`) y desde la shell (`/#tool=<id>`), a 1280 y 390 px, en claro y oscuro, sin desbordamiento horizontal ni errores en consola. Sigue `docs/checklist-regresion.md`. Las capturas sirven para verificar algo, no para documentar.
- **Navegador:** solo hay Edge, en `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`. El modo `--screenshot` del CLI no baja de ~500 px, y `puppeteer.launch()` falla con Edge 158. Lo que funciona:
  1. Instala `puppeteer-core` en el scratchpad de la sesión.
  2. Arranca Edge desde PowerShell: `Start-Process msedge.exe -ArgumentList "--headless=new","--no-first-run","--remote-debugging-port=9333","--user-data-dir=<scratchpad>\prof"`.
  3. Conéctate con `puppeteer.connect({ browserURL: "http://127.0.0.1:9333" })` y usa `page.setCacheEnabled(false)`.
  4. Al terminar, cierra solo ese Edge: el proceso cuya línea de comandos tiene `remote-debugging-port=9333`.
- **Detalles del navegador:**
  - El doble clic va con `page.mouse.click(x, y, { count: 2 })`; `clickCount` no dispara `dblclick`.
  - Para rótulos ocultos del mapa usa `textContent`, no `innerText`.
  - Para ubicar el iframe de una herramienta, busca `/tools/<id>`: la URL de la shell también contiene el id.
- **Errores de consola esperados en ArMAPS** (no son fallas): CORS en el GetCapabilities del MDM61 y un 404.
- Las pruebas en teléfono las hace el dueño: tienen baja prioridad y no se proponen como siguiente paso.

## Al terminar un cambio

- Ejecuta `git diff --check`.
- Actualiza `docs/checklist-regresion.md` con lo que hay que volver a probar, y este archivo si cambian módulos, decisiones o el comportamiento de un servicio. Actualiza `README.md` si cambia lo que hace una herramienta.
- Lo que no se pudo probar (p. ej. por falta de JARVIS real) va a las pruebas manuales de `../PENDING.md`.

## Agregar una herramienta

- Carpeta `tools/<id>/` con `index.html`, `<id>.css` (solo layout, con prefijo propio, p. ej. `.mh-`) y `main.js` (módulo ES; los servicios van en módulos aparte). Copia el `index.html` de una herramienta existente.
- El `<head>` carga, en este orden: `../../assets/js/boot.js`, `tokens.css`, `base.css`, `components.css`, el CSS propio y `main.js`. El `<body>` es un `main.sp-page` con un `header.sp-page-header` (eyebrow, `h1`, `sp-lead`), que se oculta solo dentro de la shell.
- `main.js` llama a `initTheme()` para seguir el tema de la shell.
- Si un servicio bloquea CORS o hay que guardar datos en el servidor, agrega un endpoint en la API de JARVIS y úsalo con `core/hub.js`.
- Regístrala en `tools.json` y en `FALLBACK_TOOLS` de `assets/js/shell.js`. Campos:
  - `id`: nombre de la carpeta y ruta `#tool=<id>`.
  - `name`: nombre en la barra lateral, la tarjeta y la barra superior.
  - `shortName`: etiqueta corta de la tarjeta.
  - `description`: resumen en la tarjeta y la barra superior.
  - `category`: grupo en la barra lateral y la portada; reutiliza una existente si encaja.
  - `path`: `./tools/<id>/`.
  - `status`: `"available"`. Todas lo llevan, aunque hoy nada lo lee.
  - `offline`: `true` si funciona sin internet; se muestra en la tarjeta.
  - `icon`: símbolo de `assets/icons.svg` sin el prefijo `i-`.
  - `keywords`: opcional; términos extra para la búsqueda de `Ctrl K`.
