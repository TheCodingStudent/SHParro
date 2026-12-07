# Plan: cargar KMZ/KML en ArMAPS

Fecha: 2026-12-07 · Estado: **en curso**. Fase 1 completada.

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

## Fase 1: completada (2026-12-07)
`assets/js/core/zip.js` (lector ZIP por EOCD, binario, infla stored/deflate con DecompressionStream) y `assets/js/core/kml.js` (KML→GeoJSON: Point/LineString/Polygon con huecos/MultiGeometry, estilos aabbggrr, StyleMap par normal, namespaces por nombre local, decodificación UTF-8→windows-1252). tran-all quedó intacto. Ejemplo para el usuario en `docs/ejemplos/chihuahua.kml` (rectángulo sobre la ciudad de Chihuahua).

Probado en el navegador (no en Node: el parser usa DOMParser y DecompressionStream, que son APIs del navegador): KMZ con binario de firma PK falsa (no se corrompe), punto COL2 sin invertir lon/lat, polígono con hueco, StyleMap, ExtendedData, prefijo `kml:`, Latin-1, y el fixture malicioso no ejecuta nada (la neutralización con DOMParser text/html → textContent deja solo texto).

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
