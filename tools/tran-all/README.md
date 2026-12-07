# Transformación de coordenadas INEGI (TRAN-ALL)

Herramienta estática (HTML, CSS y módulos JavaScript) de SHParro. No usa backend: el navegador consulta directamente los servicios de INEGI.

## Ejecución

Sirve la raíz de SHParro con un servidor HTTP (por ejemplo `python -m http.server 8080`) y abre `http://localhost:8080/tools/tran-all/` o `http://localhost:8080/#tool=tran-all`. Los módulos ES no cargan con `file://`.

## Uso

Seleccione los marcos, zona y tipo de Z. TRAN-ALL trabaja con hemisferio norte, correspondiente a México, y envia cada punto por separado al servicio oficial:

- TRANINV: `https://www.inegi.org.mx/app/geo2/traninv/api/utm`
- El campo `datum=nad27` transforma desde NAD27 hacia ITRF92.
- El campo `datum=itrf92` transforma desde ITRF92 hacia NAD27.

Las respuestas se registran en el reporte detallado. Z nunca se interpreta como altura transformada; se conserva y se identifica como dato original.

## Estructura

- `main.js`: interfaz (configuración, hoja de puntos, resultados).
- `inegi.js`: rutas de transformación y llamadas a TRANINV y TRANITRF, incluida la lectura del ZIP.
- `report.js`: reporte HTML imprimible.
- Usa los componentes y el núcleo compartido de SHParro (`assets/`); ver `docs/design-guide.md`.

Desde `localhost`, INEGI bloquea por CORS la descarga del ZIP de TRANITRF; la herramienta lo informa como error de conexión.

- NAD27 <-> ITRF92: verificado por llamadas individuales contra TRANINV.
- ITRF92 <-> ITRF2008: verificado desde navegador con `POST multipart/form-data` contra TRANITRF y descarga ZIP por `GET`.
- Rutas que combinan TRANINV con TRANITRF: encadenadas mediante ITRF92.

### Formato comprobado de TRANITRF

El formulario usa:

- `POST https://www.inegi.org.mx/app/geo2/tranitrf/recibe.do`
- Campos `todo=upload`, `de_a=de92a00` o `de00a92`, `select=1` o `2` y archivo `tyfile`.
- Descarga con `GET https://www.inegi.org.mx/app/geo2/tranitrf/download.do?file=<archivo.zip>`.

La aplicacion procesa el TXT por lotes, extrae en memoria `CALCULOS.txt` y registra la respuesta JSON y ZIP. Requiere altura elipsoidal confirmada para estas rutas.

La precision cartografica y las limitaciones de TRANINV deben contrastarse con la documentacion oficial de INEGI antes de uso operativo.
