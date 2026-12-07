# Plan: cargar KMZ/KML en ArMAPS

Fecha: 2026-12-07 · Estado: **planeado**, sin fases ejecutadas.

Permitir cargar archivos KMZ y KML del usuario en ArMAPS y verlos sobre las capas de INEGI. Todo en el navegador, sin subir nada ni depender de JARVIS.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Formatos | **KMZ y KML**. (KML sale gratis: un KMZ es un ZIP con un KML dentro.) GeoJSON/GPX quedan fuera por ahora. |
| Qué se dibuja | **Solo vectores**: puntos, líneas y polígonos, con los estilos de color del KML. GroundOverlay (imágenes) y gx:Track quedan para otra fase; por ahora se avisan, no se dibujan. |
| Persistencia | **Solo la sesión**: los archivos se vuelven a arrastrar si se recarga. Sin IndexedDB. |
| Dónde vive | Dentro de ArMAPS (`tools/armaps/`). Lector ZIP y parser KML en `assets/js/core/` para poder reusarlos. |
| Seguridad | Las descripciones KML (HTML en CDATA) **nunca** se inyectan crudas: se escapan o se sanitizan con lista blanca. Ver sección de seguridad. |

## Seguridad (lo más importante)

SHParro corre en el origen de JARVIS, y ese origen tiene `/api` **sin autenticación** (pendientes, notas, fotos de campo, sesión del RPP en memoria). Un KMZ de un tercero con `<description>` que contenga `<img onerror=...>`, `<script>` o `javascript:` sería XSS real contra esos datos.

- La `<description>` no se inserta como HTML crudo. Opción elegida: **texto escapado** por defecto; si se quiere HTML, pasa por un sanitizador de lista blanca (sin `on*`, sin `javascript:`, sin `<script>/<iframe>/<style>`).
- `ExtendedData`/`SchemaData` se muestran como lista `sp-kv` **escapada** (es lo más útil de los export de ArcGIS/Civil3D).
- Fixture malicioso en las pruebas (CDATA con `onerror` y `<script>`), verificando que no se ejecuta.

## Fase 1: lector ZIP y parser KML (núcleo)

**`assets/js/core/zip.js`** — lector por EOCD, binario, sin dependencias. **No** reusar `unzipTextFiles` de tran-all (escanea `PK\x01\x02` por todo el archivo → falsos positivos dentro de PNG/JPEG; indexa por nombre base; decodifica todo como texto → corrompe binarios).
- Buscar `PK\x05\x06` (EOCD) desde el final; leer offset y número de entradas del directorio central.
- Recorrer el directorio central; inflar method 0 (stored) y 8 (deflate, con `DecompressionStream("deflate-raw")`).
- Devolver `{ rutaCompleta: Uint8Array }`. El texto se decodifica aparte, a demanda.
- tran-all queda intacto.

**`assets/js/core/kml.js`** — KML (texto) → GeoJSON `FeatureCollection`.
- **Namespaces:** buscar por nombre local con `getElementsByTagNameNS("*", ...)` (cubre `kml/2.2`, el viejo `earth.google.com` y archivos con prefijo `kml:`).
- **Coordenadas:** las tuplas KML son `lon,lat[,alt]`; GeoJSON conserva ese orden (solo las llamadas a mano de Leaflet invierten).
- **Geometría:** Point, LineString, Polygon (anillo externo + huecos) y MultiGeometry anidado.
- **Estilos:** resolver `styleUrl` → StyleMap (par `normal`) → Style; un Style en línea gana. Color KML es `aabbggrr` → `#rrggbb` + opacidad. Respetar `PolyStyle fill/outline = 0`.
- **Codificación:** UTF-8 estricto y, si falla, windows-1252 (reusar el patrón de `decodeLog` en `rgna.js`).
- **Descripción/ExtendedData:** devolver el texto sin convertir a HTML; el saneado/escape se hace en la vista.
- Para el KMZ: elegir `doc.kml` de la raíz si existe; si no, el primer `.kml` en orden del directorio central.

**Pruebas (node, con fixtures):** punto en COL2 (19.24444, -103.70188) que debe caer sobre el marcador RGNA COL2 (atrapa inversión lon/lat); polígono con hueco; StyleMap; ExtendedData; descripción maliciosa; variante Latin-1; archivo con prefijo `kml:`.

## Fase 2: integración en ArMAPS

- **Carga:** zona de arrastre + `input[type=file]` (`accept` con extensiones **y** MIME `application/vnd.google-earth.kmz` / `...kml+xml`) usando `sp-dropzone`/`sp-file`. Acepta varios archivos.
- **Registro:** cada archivo cargado se registra en `layersById` con `kind: "file"`. Si no, `renderActive`, `renderLegend` y `disableLayer` (que hacen `layersById.get(id).title`/`.kind`) truenan. Revisar cada punto de uso.
- **Dibujo:** `L.geoJSON` con `style`/`pointToLayer` (usando los estilos del KML, con respaldo al acento de SHParro) y `onEachFeature` para el popup (nombre + descripción **escapada** + ExtendedData como `sp-kv`).
- **Pane:** crear un pane `userFiles` en z-index ~460 (por encima de `overlays` a 450) y pasar `pane` a las geometrías; si no, los polígonos quedan bajo los WMS opacos (p. ej. MODIS). Para archivos con miles de features, renderer de canvas.
- **Mapa:** al cargar, `fitBounds` a los datos. Botón "ir a" por archivo en la lista de activas.
- **Limpieza:** al quitar un archivo, revocar sus blob URLs y quitar el pane/las capas.
- **Avisos:** GroundOverlay → aviso "no se dibuja en esta versión"; NetworkLink → aviso y **no** se descarga; iconos con href `http://` → subir a `https://` o icono por defecto (mixed content bajo HTTPS de Tailscale).

**Pruebas en navegador (puppeteer + Edge):** cargar los fixtures; el punto COL2 encima del marcador RGNA; z-order con MODIS encendido; quitar y volver a cargar; 390 px y dentro de la shell; el fixture malicioso no ejecuta nada.

## Fase 3: documentación y verificación

- `checklist-regresion.md` (sección ArMAPS: carga de archivos), `project-context.md` (zip.js/kml.js, pane userFiles, nota de seguridad), `README.md`.
- **Pendiente manual:** selector de archivos en iOS Safari puede atenuar los KMZ si falta el MIME; probarlo en el iPhone (puppeteer no lo cubre), como la nota de RINEX.

## Riesgos

- KML tiene muchas variantes; el parser cubre lo común (vectores + estilos básicos). Lo no soportado se avisa, no se dibuja mal.
- Archivos enormes (miles de features) pueden pesar; renderer de canvas si hace falta.
- La seguridad de la descripción es la parte crítica: probar el fixture malicioso antes de dar por hecha la fase 1.
