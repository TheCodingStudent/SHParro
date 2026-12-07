# Plan de rediseño total de SHParro

Rama: `rediseno-total` · Fecha: 2026-12-06

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Dirección visual | Evolucionar la paleta actual (marfil, índigo, carbón) con un sistema de tokens limpio, contraste WCAG AA y modo oscuro opcional. |
| Navegación | Sidebar de herramientas por categoría (colapsable; drawer en móvil) + portada con catálogo en tarjetas. Se elimina el menú "Archivo" sin funciones. |
| Alcance | Shell + 6 herramientas, incluida la refactorización de su lógica JS. |

## Diagnóstico

- `css/shparro.css` tiene 4,986 líneas, 74 colores hex, 52 `!important` y 39 `@media`. Contiene capas superpuestas ("light material system", "R2-D2 palette", "Final layout pass") repetidas por herramienta; ArMAPS ocupa ~2,600 líneas.
- La biblioteca `sp-*` existe pero ningún HTML de herramienta la usa.
- 9 de 11 hallazgos de [mejoras-ui-ux.md](mejoras-ui-ux.md) siguen abiertos (contraste, solapes ArMAPS móvil, padding superior duplicado, portada sin catálogo, idioma, etc.).
- El JS de cada herramienta duplica utilidades (toasts, escape HTML, portapapeles, descargas, formato numérico) y depende de clases CSS concretas (`.layer-row`, `.datum-sidebar`, `.image-item`…).
- Sin pruebas automatizadas: la validación es manual en navegador.

## Principios del rediseño

1. **Una sola fuente de verdad**: tokens → widgets `sp-*` → layout por herramienta. Nada de capas de override.
2. **Contraste primero**: texto normal ≥ 4.5:1, estados con texto/icono además de color.
3. **Modo integrado vs. independiente**: la herramienta detecta si corre en iframe (`html[data-embedded]`) y omite su propio encabezado/espaciado duplicado.
4. **JS separado de estilo**: el JS selecciona por `data-*`/`id`, nunca por clases visuales.
5. **Sin dependencias de build**: sigue siendo HTML/CSS/JS estático servible con `python -m http.server` y GitHub Pages.

## Arquitectura nueva

```text
index.html                 # shell
tools.json                 # registro de herramientas
assets/
  icons.svg                # sprite de iconos SVG (<use href="…#i-nombre">)
  css/
    tokens.css             # paleta, tipografía, espaciado, radios, sombras, tema claro/oscuro
    base.css               # reset, tipografía, foco, reduced-motion, [hidden]
    components.css         # widgets sp-*
    shell.css              # sidebar, portada-catálogo, iframe
  js/
    core/                  # módulos compartidos (dom, ui, io, format, geodesy, sheet, page, theme, icons)
    shell.js               # registro, sidebar, catálogo, paleta Ctrl+K, rutas #tool=
tools/<id>/                # una carpeta por herramienta, con el mismo nombre que su id
  index.html  <id>.css  main.js  (+ módulos propios)
docs/
```

Cada herramienta carga `tokens + base + components + su propia hoja` y sus módulos JS (`type="module"`). Desaparecen `Web/`, `css/shparro.css`, `js/shparro.js` y los `styles.css` vacíos.

Fase 0 completada: capturas de referencia tomadas e inventario en [checklist-regresion.md](checklist-regresion.md).

## Fases

### Fase 1 — Sistema de diseño
- Tokens: paleta marfil/índigo ajustada a AA, escala tipográfica, espaciado 4 px, radios, sombras, z-index; tema oscuro con `prefers-color-scheme` + selector manual.
- Componentes `sp-*` completos, incluidos los que faltan: diálogo, drawer, segmented control, file drop zone, progress steps.
- Página `docs/componentes.html` como catálogo vivo para revisar cada widget.

### Fase 2 — Shell
- Sidebar con categorías de `tools.json`, ítem activo, colapsable a iconos; drawer en móvil.
- Portada: catálogo en tarjetas con nombre, descripción, categoría y badge online/offline.
- Búsqueda Ctrl+K filtra sidebar y catálogo; navegación con teclado.
- Barra superior de herramienta: nombre, "abrir en pestaña nueva", recargar.
- Iconos SVG en lugar de caracteres Unicode (`◎ ↔ △`).
- Se conservan las rutas `#tool=<id>` y el registro `tools.json`.

### Fase 3 — Núcleo JS compartido
- Crear `js/core/*` y migrar las utilidades duplicadas de las 6 herramientas.
- Reemplazar `innerHTML` con datos del usuario por un renderizado seguro.

### Fase 4 — Herramientas de formulario (menor riesgo)
- **Conversor UTM**: datum colapsable en móvil, modos en segmented control, entradas antes en el recorrido.
- **TRAN-ALL**: pasos 1-2-3 con el widget de progreso, tabla editable con `sp-table`, etiqueta en español, mensajes con `sp-notice`.
- **CEM**: grilla del formulario de cartas con la acción alineada, resultados separados (consulta / estado / elevación / descargas).
- Refactor JS de cada una sobre `core/`, separando lógica (cálculo, llamadas a INEGI) de la vista.

### Fase 5 — Herramientas de documentos/campo
- **Notas de campo**: indicador de guardado con estados reales (guardado / error), galería con drop zone, diálogos con `sp-dialog`.
- **Extractor de tablas**: layout de tres paneles (documentos · página · plantillas), estados vacíos claros, canvas solo con página.

### Fase 6 — ArMAPS (la más grande)
- Reescribir los ~2,600 líneas de CSS como un layout de zonas independientes: panel de capas, dynamic island y estado de coordenadas sin solapes.
- Búsqueda de capas accesible en móvil desde el dynamic island, separada de la búsqueda de lugares.
- Refactor del JS: módulos de capas, basemap, búsqueda y GPS; selección por `data-*`.

### Fase 7 — Cierre
- Actualizar `design-guide.md`, `project-context.md`, `README.md` (el README dice `main` y la rama real es `master`) y cerrar los hallazgos de `mejoras-ui-ux.md`.
- Validación final con la checklist de la guía en 1280 px y 390 px, integrado e independiente, claro y oscuro.

## Validación por fase

- Servir con `python -m http.server 8080` y revisar cada herramienta directa y dentro de la shell.
- Checklist de regresión funcional de la Fase 0.
- `git diff --check` y un commit por fase para poder revertir por partes.

## Riesgos

- **ArMAPS** concentra la complejidad visual y el acoplamiento JS↔CSS: va al final, con el sistema ya probado.
- **Servicios INEGI** (TRAN-ALL, CEM, ArMAPS) no se pueden probar sin red; se conservan intactas las llamadas y solo se reorganiza su código.
- **ES modules** requieren servir por HTTP (no `file://`), algo que ya exige el proyecto.
