# Plan: estaciones de la RGNA de INEGI en ArMAPS

Fecha: 2026-12-07 · Estado: **implementado** (fases 1–4). Queda una verificación manual, marcada como pendiente.

Capa con las estaciones de la Red Geodésica Nacional Activa (RGNA) de INEGI en ArMAPS. Al tocar una estación se abre una ficha con toda la información que INEGI publica de ella, con el marco y la época de las coordenadas siempre a la vista.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Fuente | Servicios públicos de INEGI consultados en vivo desde el navegador (permiten CORS). Copia local fechada como respaldo si INEGI no responde. |
| Estaciones | Las 31 vigentes del servicio de coordenadas + las **históricas** (retiradas o reubicadas) en un grupo aparte, en gris. |
| Disponibilidad RINEX | **Vía la API de JARVIS** (INEGI exige cookie de sesión). Fuera de JARVIS la ficha muestra solo el enlace al portal. |
| Época | Se muestra **en la capa, en la ficha y junto a cada coordenada copiada**: ITRF2008, época 2010.0, elipsoide GRS80. |

## Fuentes oficiales comprobadas (2026-12-07)

| Qué | Dónde | Notas |
|---|---|---|
| Coordenadas de todas las estaciones | `POST https://www.inegi.org.mx/app/geo2/coordenadasGeoRGNA/InfoC.do` con `accion=MuestraTodo` | JSON, 31 estaciones. CORS `*`. Campos: `idEstacion`, `nombre_est`, `descripcion_est`, `latitud_norte` y `longitud_oeste` (texto GMS), `altura_geodesica`, `altura_vertical_antena`, `receptor`, `antena_fabricante`, `antena_national`, `ftp_geodesia` (nombre del log), `tamanio`. |
| Fecha de actualización | mismo URL, `accion=ultimaActualizacion` | Hoy: "De los archivos Log al 15 de octubre de 2024". |
| Fotos de la estación (2) | `GET .../coordenadasGeoRGNA/muestraImagen.do?idEstacion=<id>&noimagen=1|2` | JPEG ~280 KB, CORS `*`. |
| Log IGS de la estación | `GET .../coordenadasGeoRGNA/InfoC.do?idEstacion=<id>&accion=descargaTXT` | Texto *Site Information Form* del IGS: DOMES, fecha de instalación, placa tectónica, posición aproximada XYZ, historial de receptores y antenas, contactos. IIEG no tiene log en INEGI. |
| Lista de estaciones del portal RINEX | `GET https://www.inegi.org.mx/app/geo2/rgna/start.do?llam=init` | CORS `*`. Trae también los datos del SFTP público (`geodesia2.inegi.org.mx`, puerto 22, usuario y contraseña publicados en el propio portal). |
| Días con RINEX por estación | `GET .../rgna/start.do?llam=FechasEst&est=<código>` | **Requiere la cookie que deja `llam=init`**: no funciona desde el navegador (CORS `*` no admite credenciales). Hoy COL2 tiene del 2026-03-12 al 2026-12-07 (272 días). |
| Documento de coordenadas | `https://www.inegi.org.mx/contenidos/temas/geodesia_activa/doc/cale2026_itrf2008.pdf` | Calendario GPS 2026 y tabla. Encabezado: "Actualización: 13 de enero de 2026". Trae las estaciones retiradas ICMX y CULC con coordenadas, notas de reubicaciones, estaciones cooperativas y advertencias sísmicas. **No trae IGDL** (la nueva de Guadalajara); el servicio sí. |
| Portal RINEX | `https://www.inegi.org.mx/app/geo2/rgna/` | Avisos de operación en texto libre (p. ej. UQRO sin datos desde el 24-nov-2026). |

No hay servicio WMS/WFS de la RGNA: la capa se dibuja en el navegador a partir del JSON.

## Época: corroborada

Las coordenadas oficiales de la RGNA están en **ITRF2008, época 2010.0** (elipsoide GRS80). Fuentes que coinciden:

1. Pie del servicio de coordenadas de INEGI: "Coordenadas ITRF 2008 época 2010.0".
2. Título del documento oficial (actualizado al 13-ene-2026): "Coordenadas geodésicas de las estaciones de la RGNA (ITRF2008, época 2010.0)".
3. Norma Técnica para el Sistema Geodésico Nacional (diciembre de 2010): México pasó de ITRF92 época 1988.0 a ITRF2008 época 2010.0.

Lo que la interfaz debe dejar claro:
- **Es la posición de 2010.0, no la de hoy.** Las placas se mueven del orden de centímetros por año. Para trabajo de alta exactitud INEGI recomienda el procesamiento que considera la deformación del marco en el tiempo.
- **COL2 y MEXI** se desplazaron por sismos (≈1 dm COL2 el 19-sep-2022; ≈2 dm MEXI el 4-abr-2010). Ligarse a ellas después de esas fechas da precisión submétrica con procesamiento tradicional. Aviso visible en sus fichas.
- **ICMX e INAY**: coordenadas reajustadas en noviembre de 2023 por subsidencia.
- La "posición aproximada (ITRF)" del log IGS **no** es la coordenada oficial ni tiene época. Se mostrará aparte, rotulada así, o no se mostrará.
- Las coordenadas están referidas a la **placa**. La altura vertical de antena es de la placa a la base de la antena.

## Ficha de la estación (al hacer clic)

1. **Encabezado:** código, ciudad, estado (vigente, histórica o cooperativa) y la etiqueta fija **ITRF2008 · época 2010.0**.
2. **Coordenadas oficiales:** latitud y longitud en GMS (tal como las publica INEGI) y en decimales, altura geodésica (elipsoidal), altura vertical de antena. Botón para copiar, que copia también el marco y la época.
3. **Equipo:** receptor, antena según el fabricante, modelo de antena NGS/IGS.
4. **Fotos:** las dos fotos de INEGI, con carga diferida.
5. **Del log IGS:** número DOMES, fecha de instalación, placa tectónica, monumento, receptor y antena vigentes con su fecha de instalación, y enlace para descargar el log completo.
6. **Datos RINEX:** primer y último día disponibles y enlace al portal (con JARVIS); fuera de JARVIS, solo el enlace y los datos del SFTP.
7. **Avisos:** sismos (COL2, MEXI), reajustes (ICMX, INAY, IHER), reubicaciones (IGDL ← ICMX, CULN ← CULC, IHID ← IHGO, ICVT ← ICDV, IHER ← HER2) y estaciones cooperativas (IIEG descarga en iieg.gob.mx/antenas, IMIP, IMIE).
8. **Fuente y fecha:** "INEGI, servicio de coordenadas de la RGNA, consultado el …" o "copia local del …" si se usó el respaldo.

## Fases

### Fase 1: completada (2026-12-07)
Capa "Geodesia → RGNA · INEGI" con vigentes, cooperativas e históricas (`rgna.js`, `rgna-snapshot.json`), marcadores con forma distinta por estado, etiquetas desde el zoom 7, búsqueda de estaciones en el buscador de capas y leyenda con la época y el origen de los datos (INEGI en vivo o copia local). Probada en 1280 y 390 px, claro y oscuro, y con INEGI bloqueado.

### Fase 2: completada (2026-12-07)
Ficha (`station-panel.js`) a la derecha en escritorio y como hoja inferior en móvil: coordenadas oficiales en GMS (como las publica INEGI) y decimales, UTM calculada, bloque destacado con **ITRF2008 · época 2010.0** y la aclaración de que no es la posición de hoy, copia con marco y época, avisos, equipo, fotos, log IGS leído en el navegador (DOMES, monumento, equipo vigente, historial y XYZ aproximada rotulada como no oficial) y fuentes. El mapa se desplaza para que la estación no quede bajo la ficha. La sección RINEX muestra por ahora el enlace al portal.

### Fase 3: completada (2026-12-07)
JARVIS (rama `armaps-rgna`): `GET /api/inegi/rgna/estacion/{codigo}` abre la sesión del portal, pide `FechasEst`, descarta fechas inválidas (INEGI manda `2026-01-00`) y devuelve primer día, último día, total y los avisos del portal que nombran la estación (caché 1 h; última copia si INEGI falla). La ficha lo muestra como **ventana de consulta del portal**, no como días con archivo: UQRO aparece hasta hoy aunque INEGI avisa que no transmite desde el 24-nov-2026. Fuera de JARVIS, la ficha lo explica y deja el enlace al portal.

### Fase 4: completada (2026-12-07)
Probado con puppeteer + Edge: directo y dentro de la shell, 1280 y 390 px, claro y oscuro, con INEGI bloqueado (copia local) y con la respuesta de JARVIS simulada. Documentado en `checklist-regresion.md`, `project-context.md` (incluye cómo actualizar `rgna-snapshot.json`), `README.md` y `tools.json`.

**Pendiente:** probar la sección RINEX con JARVIS corriendo de verdad (Caddy + uvicorn) y, en el servidor, `git pull` de ambos repos y `systemctl --user restart jarvis-api`.

## Riesgos

- INEGI puede cambiar las rutas `.do` sin aviso: por eso existe el respaldo local y la ficha dice de dónde salió cada dato.
- La fecha del documento PDF y la del servicio no coinciden (13-ene-2026 contra "logs al 15-oct-2024"). La ficha muestra ambas, sin inventar una fecha única.
- Las fotos pesan ~280 KB cada una: solo se cargan al abrir la ficha.
