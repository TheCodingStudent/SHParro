# Contexto técnico de SHParro

Referencia breve para continuar el desarrollo sin reconstruir el estado del proyecto. Las reglas de interfaz están en [design-guide.md](design-guide.md).

## Proyecto

- Sitio estático: HTML, CSS y JavaScript con módulos ES, sin compilación ni dependencias instaladas.
- Se publica a través de JARVIS (Caddy lo sirve en `/shparro/`, solo por Tailscale). Para desarrollo también funciona con cualquier servidor HTTP (`python -m http.server 8080`), sin la API.
- `assets/js/core/hub.js` detecta la API de JARVIS (`/api/salud`). Con ella, las consultas que INEGI bloquea por CORS pasan por `/api/inegi/...` y las Notas de campo se guardan en el servidor.
- Dependencias externas por CDN: Leaflet 1.9.4 (ArMAPS) y geotiff.js 2.1.3 (CEM). pdf.js va incluido en `tools/table-extract/vendor/`.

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
| `armaps` | `tools/armaps/` | `main.js`, `layers.js` (catálogo y mapas base) | El catálogo es de datos: agregar una capa es agregar un objeto en `layers.js`. Mapa base en `shparro.armaps.basemap`. |
| `cem-elevation` | `tools/cem-elevation/` | `main.js` | WCS `cem30_workespace` y catálogo `getF10KDescarga.do`. |
| `field-notes` | `tools/field-notes/` | `main.js`, `db.js` | **No renombrar** IndexedDB `SHParroFieldNotes` v1, sus stores `projects`/`notes` ni `localStorage["shparro.activeFieldProject"]`: contienen los datos del usuario. |
| `table-extract` | `tools/table-extract/` | `main.js`, `vendor/pdf.*.mjs`, `templates.json` | Fase 1 de [table-extract.md](table-extract.md). |

## Comportamiento externo conocido

- Desde `localhost`, INEGI bloquea por CORS la descarga del ZIP de TRANITRF y el `GetCapabilities` del Mapa Digital v6.1. Las herramientas muestran el error de forma legible. TRANINV, el WCS del CEM y los WMS de INEGI sí responden.
- Nominatim (búsqueda de lugares en ArMAPS) sólo se consulta al enviar la búsqueda, respetando su política de uso.

## Decisiones de interfaz

- Paleta marfil, índigo y carbón con tema oscuro; contraste AA verificado.
- Navegación por barra lateral con categorías; en móvil es un cajón.
- En el iframe, las herramientas ocultan su encabezado y usan el mismo espaciado superior.
- ArMAPS: zonas fijas (búsqueda arriba a la izquierda, panel de capas a la izquierda o bottom sheet en móvil, controles a la derecha, coordenadas abajo a la derecha). El panel inicia cerrado.
- Conversor UTM: en móvil, las secciones individual y hoja van en pestañas y la ficha del datum se pliega.
- Las hojas de captura (TRAN-ALL, UTM, CEM) usan el mismo componente `createSheet()`.

## Validación

- Abre cada herramienta directamente (`/tools/<id>/`) y desde la shell (`/#tool=<id>`).
- Revisa 1280 px y 390 px, claro y oscuro, sin desbordamiento horizontal ni errores en consola.
- Sigue la [checklist de regresión](checklist-regresion.md).
- Ejecuta `git diff --check` antes de hacer commit.
