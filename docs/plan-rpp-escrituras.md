# Plan: visor de escrituras del RPP de Chihuahua en SHParro

Fecha: 2026-12-07 · Estado: **en curso**. Fases 1 y 2 hechas; falta verificación en vivo (RPP migrando).

Herramienta de SHParro para consultar un predio en el Registro Público de la Propiedad de Chihuahua por folio real, ver sus datos y ver/descargar sus escrituras (PDF del agregado y de la inscripción). Porta a JARVIS el flujo que ya funciona en el prototipo `Projects/RPPDownloader` (`RPP Downloader.py`, `web/`) y le pone la interfaz de SHParro.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Dónde vive | Herramienta de SHParro `tools/rpp/` (id `rpp`), categoría "Campo y documentos". Backend en JARVIS (`/api/rpp/...`). |
| Alcance | Un predio a la vez: login → buscar por folio real → datos del inmueble → ver/descargar agregado e inscripción. Todo **imita `RPP Downloader.py`** (la versión con interfaz). **`main.py` queda fuera**: era una prueba de barrido (recorre 100 M de folios; satura el servidor del gobierno) y no se usa ninguna de sus variantes. |
| Credenciales | **Se escriben en la herramienta** (usuario y contraseña). No se guardan: JARVIS solo conserva la cookie de sesión del RPP en memoria. No van a git ni a `.env`. |
| PDF | **Visor en la página con pdf.js** (el que ya trae el Extractor de tablas) más botón de descarga. |
| Búsqueda | **Solo folio real** (numérico), como el prototipo. |
| Dónde corre | **Solo dentro de JARVIS**: el servicio del RPP necesita sesión con cookies y (muy probable) bloquea CORS. Abierta por separado, la herramienta avisa que requiere JARVIS. |

## Servicio del RPP (verificado en el prototipo que ya funciona)

Base: `https://srppn.chihuahua.gob.mx/rpp/WebAPI/Servicios`

| Paso | Llamada | Notas |
|---|---|---|
| Login | `POST /AdmonUsuarios/Autentifica` | Cuerpo JSON: `userName`, `password` (los escribe el usuario) + `passwordCifrada`, `keyCifrada`, `iv`, `origen` fijos, **los de `RPP Downloader.py`** (`passwordCifrada "/kmAIQrxUiWFtYFP3MV7sw=="`, `iv "Pkb2wx0Ci7MC8fWoWiSKEQ=="`; coinciden con `web/app.js`). No se usan los de `main.py`, que son otros. Deja cookie de sesión. |
| Buscar inmueble | `GET /ConsultaAvanzada/consultaInmuebles?FOLIOREAL=<folio>&BUSCAR=F&VIGENTE=S&limit=5&...` | Muchos parámetros vacíos (ver prototipo). Devuelve `{ Datos: [ {...} ], success, IsError }`. Sin resultados → `Datos` vacío. |
| PDF agregado | `GET /CopiasCertificadas/ObtenerAgregadoPorPartida?partida=<PARTIDA>` | PDF. `PARTIDA` sale de `Datos[0].PARTIDA`. Solo si `Datos[0].TIENE_AGREGADO == "S"`. |
| Buscar inscripción | `POST /Reportes/obtenerInscripcionesPart` `{PARTIDA}` | Cuerpo solo `{PARTIDA}`, como `RPP Downloader.py` (no los campos extra de `main.py`). Devuelve `Datos[0].DOC_TRAMITE_ID`. |
| PDF inscripción | `GET /Reportes/ObtenerDocumentoPorId?DOC_TRAMITE_ID=<id>` | PDF. |

Campos útiles de `Datos[0]`: `FOLIO_REAL`, `DOMICILIO`, `COLONIA`, `MUNLOC`, `LOCALIDAD`, `DISTRITO`, `MANZANA`, `LOTE`, `SUP_REST` + `UNIDAD_MEDIDA` (superficie), `INSCRIPCION`, `FOLIO`, `LIBRO`, `SECCION`, `PARTIDA`, `VIGENTE`, `VENDIDO`, `TIENE_AGREGADO`, `LATITUD`/`LONGITUD` (casi siempre nulas; `GEO="N"`). `UNIDAD_MEDIDA` llega con mojibake (`" M²"` roto): el servicio manda Latin-1 declarado como UTF-8; se normaliza en el backend.

## Backend (JARVIS, `api/app.py`)

Un `httpx.AsyncClient` propio del RPP con su cookie jar, en una variable de módulo (JARVIS es de un solo usuario; una sola sesión del RPP a la vez). Las claves `passwordCifrada`/`keyCifrada`/`iv` son constantes del módulo (no son secretos: son las mismas del prototipo público).

- `POST /api/rpp/login` `{usuario, password}` → abre sesión; `{ok: true}` o 401/502 con mensaje. No guarda la contraseña.
- `GET /api/rpp/inmueble?folio=<n>` → `Datos[0]` normalizado, o 404 si no hay; 401 si no hay sesión.
- `GET /api/rpp/agregado?partida=<n>` → PDF (stream).
- `GET /api/rpp/inscripcion?partida=<n>` → encadena `obtenerInscripcionesPart` + `ObtenerDocumentoPorId` y devuelve el PDF; 404 si la partida no tiene inscripción.

Validación: `folio` y `partida` solo dígitos. En 401 del RPP (sesión caduca) las rutas responden 401 para que la herramienta pida volver a entrar. Timeout amplio (los PDF tardan). Sin autenticación propia: la protección es que solo se llega por Tailscale, como el resto de JARVIS.

## Interfaz (SHParro, `tools/rpp/`)

Componentes `sp-*` y guía de diseño. Dos estados:

1. **Sin sesión:** tarjeta con usuario y contraseña y botón "Conectar". Fuera de JARVIS, aviso de que la herramienta requiere JARVIS (como hacen las demás con `hubAvailable()`).
2. **Con sesión:** campo de folio real + "Buscar". Al encontrar:
   - Ficha con los datos del inmueble (`sp-kv`/`sp-result`), superficie y ubicación registral (inscripción, libro, sección, partida), con estado "vigente/vendido".
   - Botones "Ver agregado" y "Ver inscripción"; cada uno trae el PDF por el backend y lo muestra en un visor pdf.js embebido (navegar páginas, zoom) con botón de descarga. Si el predio no tiene agregado (`TIENE_AGREGADO != "S"`) el botón se desactiva con su motivo.
   - "Cerrar sesión" limpia la sesión en el backend y la vista.

pdf.js: se reutiliza el de `tools/table-extract/vendor/` (importándolo desde ahí) para no duplicar 1.7 MB; se anota la dependencia entre herramientas.

## Fases

### Fase 1: backend en JARVIS
Rutas de login, inmueble, agregado e inscripción con la sesión en memoria y la normalización de texto. Prueba de extremo a extremo con un folio (el de muestra, 1370356): login, datos y cabeceras de los PDF. Commit en el repo de JARVIS.

### Fase 2: completada (2026-12-07)
Herramienta `tools/rpp/` (index.html, main.js, rpp.css) en "Campo y documentos": estado sin sesión (login), con sesión (buscar folio, ficha del inmueble con campos destacados + "ver todos", botones de agregado e inscripción) y visor pdf.js embebido (páginas, zoom, descargar, cerrar). Reutiliza el pdf.js de `tools/table-extract/vendor/`. Aviso cuando no hay JARVIS. Probada con backend simulado: login, búsqueda, visor (varias páginas, zoom), móvil 390 px oscuro, sin JARVIS, dentro de la shell y error de login. Falta la prueba contra el RPP real (servicio migrando a /pruebas).

### Fase 3: documentación y verificación
Capturas directo y en la shell, 1280 y 390 px, claro y oscuro (login, resultado, visor, errores, sin JARVIS). `checklist-regresion.md`, `project-context.md`, `README.md`, y la tabla de endpoints de `CLAUDE.md` de JARVIS.

## Riesgos y privacidad

- Las escrituras traen datos personales (nombres, a veces CURP/RFC en el documento). Todo queda dentro de JARVIS (privado, solo por Tailscale) y nada se guarda en disco salvo que el usuario descargue un PDF. El backend no registra las credenciales ni el contenido.
- El RPP puede cambiar rutas o el formato de login sin aviso; la herramienta muestra el error de forma legible.
- Las claves `cifrada` del prototipo podrían estar atadas a una contraseña concreta. Si el login falla con otra cuenta, se revisa en la fase 1.
- Solo consultas individuales: nada de descargas en lote. Si en el futuro se quiere bajar varios folios, se define primero un ritmo respetuoso y se consulta si el uso lo permite.
