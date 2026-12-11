# Contexto técnico de SHParro

Referencia breve para continuar el desarrollo sin reconstruir el estado del proyecto. Las reglas de interfaz están en [design-guide.md](design-guide.md).

## Proyecto

- Sitio estático: HTML, CSS y JavaScript con módulos ES, sin compilación ni dependencias instaladas.
- Se publica a través de JARVIS (Caddy lo sirve en `/shparro/`, solo por Tailscale). Para desarrollo también funciona con cualquier servidor HTTP (`python -m http.server 8080`), sin la API.
- `assets/js/core/hub.js` detecta la API de JARVIS (`/api/salud`). Con ella, las consultas que INEGI bloquea por CORS pasan por `/api/inegi/...` y las Notas de campo se guardan en el servidor.
- Dependencias externas por CDN: Leaflet 1.9.4 (ArMAPS y el visor del CEM) y geotiff.js 2.1.3 (CEM y ArMAPS). pdf.js va incluido en `tools/table-extract/vendor/` y lo reutiliza el visor del RPP (`tools/rpp/`). KMZ/KML se leen sin dependencias: `core/zip.js` (lector ZIP por EOCD con DecompressionStream) y `core/kml.js` (KML→GeoJSON).
- Relieve del CEM compartido por el CEM y ArMAPS: `core/dem.js` (WCS en EPSG:3857, lectura GeoTIFF, nodata=32767, rampa hipsométrica, muestreo; constantes del handoff) y `core/bil.js` (lee las cartas LiDAR 5 m en BIL y las remapea de UTM a 3857). El visor del CEM manda un relieve a ArMAPS por `sessionStorage` + `BroadcastChannel` (mismo origen).

## Shell

- `index.html` + `assets/js/shell.js` + `assets/css/shell.css`.
- Lee `tools.json` (si falla usa el respaldo interno en `shell.js`, que debe mantenerse en sincronía).
- Rutas: `#tool=<id>` abre una herramienta; sin hash, la portada. El botón Atrás del navegador funciona.
- Cada herramienta abierta conserva su iframe oculto, por lo que mantiene su estado al cambiar entre herramientas. "Recargar" reinicia sólo la activa.
- `Ctrl K` / `⌘K` abre la paleta también con el foco dentro de una herramienta (la shell escucha el teclado del iframe, que es del mismo origen).
- Preferencias en `localStorage`: `shparro.theme` (`auto`, `light`, `dark`), `shparro.sidebar`, `shparro.recentTools`.

## Herramientas

| ID | Carpeta | Módulos | Notas |
|---|---|---|---|
| `tran-all` | `tools/tran-all/` | `main.js` (vista), `inegi.js` (TRANINV, TRANITRF, ZIP), `report.js` | Ver `tools/tran-all/README.md` para los formatos verificados de INEGI. |
| `utm-converter` | `tools/utm-converter/` | `main.js` | Elipsoide según datum: WGS84, Clarke 1866 (NAD27) o GRS80 (ITRF). La zona puede calcularse automáticamente en geográficas → UTM. |
| `gnss-sky` | `tools/gnss-sky/` | `main.js`, `orbits.js` (SGP4, DOP), `forecast-worker.js`, `globe.js`, `charts.js`, `systems.js`, `vendor/` (globe.gl, satellite.js) | Cielo GNSS. Usa la ubicación del dispositivo (respaldo: Chihuahua). Siempre oscura, estilo visionOS. Datos por `/api/espacio/...`; fuera de JARVIS usa CelesTrak y NOAA directo, sin avisos ni PRN de Galileo y GLONASS. |
| `armaps` | `tools/armaps/` | `main.js`, `layers.js`, `rgna.js`, `station-panel.js`, `rgna-snapshot.json`, `files.js` (KMZ/KML → capas) | El catálogo es de datos: agregar una capa es agregar un objeto en `layers.js`. Mapa base en `shparro.armaps.basemap`. RGNA en ITRF2008 época 2010.0. Carga de KMZ/KML en el pane `userFiles` (sobre los WMS), vectores solo; GroundOverlay/NetworkLink se avisan; la opacidad global no afecta a los archivos. Ver [plan-armaps-kmz.md](plan-armaps-kmz.md). Recibe relieve del CEM como capa `kind:"dem"` (pane propio, elevación bajo el cursor). Herramientas de consulta en el pane `tools` (620): `measure.js` (distancia geodésica) y `profile.js` + `profile-chart.js` + `terrain.js` (alineamiento en UTM con `core/alignment.js`, perfil desde una carta 5 m que cubra la línea o el CEM WCS por corredor); `draw.js` es el trazo compartido. Ver [plan-armaps-perfil.md](plan-armaps-perfil.md). |
| `cem-elevation` | `tools/cem-elevation/` | `main.js`, `viewer.js` (visor Leaflet; usa `core/dem.js` y `core/bil.js`) | WCS `cem30_workespace` y catálogo `getF10KDescarga.do`. Visor de relieve (mapa de color + elevación al pasar el mouse), carta LiDAR 5 m (BIL por `/api/inegi/cem/lidar`, guardada en IndexedDB `SHParroCartas` por `core/carta-cache.js`, compartida con ArMAPS; tope 400 MB, desaloja la menos usada), "Mi ubicación" y "Mandar a ArMAPS". |
| `field-notes` | `tools/field-notes/` | `main.js`, `store.js` (servidor o local), `db.js` (IndexedDB) | Dentro de JARVIS guarda en `/api/campo/...`; sin conexión deja las notas como pendientes en IndexedDB y las sube al volver la señal; ofrece subir las notas que sólo estaban en el dispositivo. **No renombrar** IndexedDB `SHParroFieldNotes` v1, sus stores `projects`/`notes` ni `localStorage["shparro.activeFieldProject"]`: contienen los datos del usuario. |
| `table-extract` | `tools/table-extract/` | `main.js`, `vendor/pdf.*.mjs`, `templates.json` | Fase 1 de [table-extract.md](table-extract.md). |
| `rpp` | `tools/rpp/` | `main.js` (login, búsqueda, visor) | Visor de escrituras del RPP de Chihuahua. Solo dentro de JARVIS (`/api/rpp/...`): el RPP pide sesión con cookies. Reutiliza el pdf.js del Extractor. Plan: [plan-rpp-escrituras.md](plan-rpp-escrituras.md). |

## Comportamiento externo conocido

- INEGI bloquea por CORS tres servicios: la descarga del ZIP de TRANITRF, el catálogo de MDE por carta (`getF10KDescarga.do`) y el `GetCapabilities` del Mapa Digital v6.1. Dentro de JARVIS pasan por `/api/inegi/...`; abierto por separado, las herramientas muestran el error de forma legible. TRANINV, la subida a TRANITRF, el WCS del CEM y los WMS de INEGI sí permiten CORS.
- Cada registro del catálogo de cartas trae `url_descarga` (base) y `archivo` con las variantes (`|_b.zip,4.65 MB|_as.zip,…`); cada archivo es base + sufijo. Las claves 1:10,000 tienen 8 caracteres (`E14A39F2`).
- Nominatim (búsqueda de lugares en ArMAPS) sólo se consulta al enviar la búsqueda, respetando su política de uso.
- RPP de Chihuahua (`tools/rpp/`): el servicio pide sesión con cookies y bloquea CORS, así que todo pasa por JARVIS (`/api/rpp/...`), que guarda la sesión en memoria. El usuario escribe sus credenciales; no se guardan. Solo consultas de un predio a la vez (nunca en lote). El RPP migró de `/rpp/` a `/pruebas/` (dic-2026); la base se cambia con `RPP_BASE` en `api/.env` sin tocar código.
- KMZ/KML: las descripciones de KML suelen traer HTML; como JARVIS expone `/api` sin login en el mismo origen, la descripción se muestra solo como texto (DOMParser text/html → textContent, inerte) y ExtendedData como lista escapada, para evitar XSS.
- RGNA de INEGI: el servicio de coordenadas (`coordenadasGeoRGNA/InfoC.do`), las fotos y los logs IGS permiten CORS. El portal RINEX (`rgna/start.do?llam=FechasEst`) exige la cookie de sesión de `llam=init`, así que solo se consulta por JARVIS (`/api/inegi/rgna/estacion/{codigo}`). INEGI declara UTF-8 en el portal y en algunos logs, pero los envía en Latin-1.
- Para actualizar la copia local de la RGNA: guardar la respuesta de `POST https://www.inegi.org.mx/app/geo2/coordenadasGeoRGNA/InfoC.do` con `accion=MuestraTodo` en `estaciones` de `tools/armaps/rgna-snapshot.json` y cambiar `consultado` y `actualizacion` (la de `accion=ultimaActualizacion`). Las históricas y los avisos fijos viven en `rgna.js` (salen del PDF de coordenadas).

## Decisiones de interfaz

- Paleta marfil, índigo y carbón con tema oscuro; contraste AA verificado.
- Navegación por barra lateral con categorías; en móvil es un cajón.
- En el iframe, las herramientas ocultan su encabezado y usan el mismo espaciado superior.
- ArMAPS: zonas fijas (búsqueda arriba a la izquierda, panel de capas a la izquierda o bottom sheet en móvil, controles a la derecha, coordenadas abajo a la derecha, leyenda RGNA abajo a la izquierda). El panel inicia cerrado. La ficha de una estación RGNA va junto a los controles (hoja inferior en móvil). Las tarjetas de Medir/Perfil van abajo al centro (hoja inferior en móvil); el panel del perfil ocupa el borde inferior (260 px, plegable) y entonces la tarjeta sube a la derecha y lo demás se acomoda con `--am-profile-space`.
- Conversor UTM: en móvil, las secciones individual y hoja van en pestañas y la ficha del datum se pliega.
- Las hojas de captura (TRAN-ALL, UTM, CEM) usan el mismo componente `createSheet()`.

## Validación

- Abre cada herramienta directamente (`/tools/<id>/`) y desde la shell (`/#tool=<id>`).
- Revisa 1280 px y 390 px, claro y oscuro, sin desbordamiento horizontal ni errores en consola.
- Sigue la [checklist de regresión](checklist-regresion.md).
- Ejecuta `git diff --check` antes de hacer commit.
