# Plan: cargar KMZ/KML en ArMAPS

Fecha: 2026-12-07 · Estado: **en curso**. Fases 1 y 2 completadas.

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

## Fase 2: completada (2026-12-07)
`tools/armaps/files.js` (decide KMZ vs KML y arma el GeoJSON) y la integración en `main.js`: zona de arrastre + input (con MIME `vnd.google-earth.*`), pane `userFiles` en z-460 (sobre los WMS a 450), dibujo con `L.geoJSON` usando los estilos del KML, popups con nombre + descripción **neutralizada** (DOMParser text/html → textContent, inerte) + ExtendedData como `sp-kv` escapado, registro en `layersById`/`active` con `kind:"file"`, lista de activas con "ir a" y quitar, y `fitBounds` al cargar. GroundOverlay y NetworkLink se avisan con toast, no se dibujan.

Probado en el navegador: KMZ (con binario de firma PK falsa) y KML; z-order correcto sobre MODIS; el punto de `point-col2.kml` cae exacto sobre el marcador RGNA COL2 (lon/lat sin invertir); popups con ExtendedData; `malicious.kml` no ejecuta nada; varios archivos, quitar y recargar. La opacidad global no afecta a los archivos (vectores); se nota en la doc.

## Fase 3: documentación y verificación

- `checklist-regresion.md` (sección ArMAPS: carga de archivos), `project-context.md` (zip.js/kml.js, pane userFiles, nota de seguridad), `README.md`.
- **Pendiente manual:** selector de archivos en iOS Safari puede atenuar los KMZ si falta el MIME; probarlo en el iPhone (puppeteer no lo cubre), como la nota de RINEX.

## Riesgos

- KML tiene muchas variantes; el parser cubre lo común (vectores + estilos básicos). Lo no soportado se avisa, no se dibuja mal.
- Archivos enormes (miles de features) pueden pesar; renderer de canvas si hace falta.
- La seguridad de la descripción es la parte crítica: probar el fixture malicioso antes de dar por hecha la fase 1.

## Revisión del asesor (2026-12-07)
Corregido: encuadre que respeta el panel (cierra la hoja en móvil, margen en escritorio) para `fitBounds` e "ir a"; carga de varios archivos a la vez (se copia la FileList antes de limpiar el input); `gx:Track`/MultiTrack se cuentan y se avisan como "recorrido GPS" sin dejar capa vacía; README no marca la herramienta como offline. Verificado en el navegador: el rectángulo de Chihuahua contiene el marcador RGNA ICHI; multi-archivo; móvil cierra la hoja; track avisa sin capa. **Pendientes manuales:** arrastrar-soltar real (puppeteer no lo cubre) y el selector de KMZ en iOS.
