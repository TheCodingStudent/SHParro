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
    core/                  # módulos compartidos (dom, ui, io, format, geodesy, sheet, theme, icons)
    shell.js               # registro, sidebar, catálogo, paleta Ctrl+K, rutas #tool=
tools/<id>/                # una carpeta por herramienta, con el mismo nombre que su id
  index.html  <id>.css  main.js  (+ módulos propios)
docs/
```

Cada herramienta carga `tokens + base + components + su propia hoja` y sus módulos JS (`type="module"`). Desaparecen `Web/`, `css/shparro.css`, `js/shparro.js` y los `styles.css` vacíos.

## Estado: todas las fases completadas

Fase 0 completada: capturas de referencia tomadas e inventario en [checklist-regresion.md](checklist-regresion.md).
Fase 1 completada: tokens claro/oscuro con contraste AA verificado, componentes `sp-*`, sprite de iconos y núcleo JS (`dom`, `ui`, `io`, `format`, `geodesy`, `sheet`, `theme`, `icons`); catálogo vivo en [componentes.html](componentes.html).
Fase 2 completada: shell con sidebar por categorías (colapsable; drawer en móvil), portada-catálogo con recientes, paleta `Ctrl K`, selector de tema, iframes persistentes por herramienta e iconos SVG.
Fase 4 completada: Conversor UTM, TRAN-ALL y CEM migrados al núcleo compartido (hoja editable común, servicios INEGI separados de la vista, errores por fila, progreso visible). Probado en vivo: TRANINV y CEM WCS responden; la descarga del ZIP de TRANITRF está bloqueada por CORS desde localhost (comportamiento previo, sin cambios).
Fase 5 completada: Notas de campo (IndexedDB en `db.js` con los mismos nombres, diálogos nativos, zona de carga, miniaturas, ubicación reintentable) y Extractor de tablas (tres paneles, visor con zona de arrastre, miniaturas con estado de plantilla, corrección del estado vacío sobre el canvas).
Fase 6 completada: ArMAPS con catálogo de capas como datos (`layers.js`), zonas independientes (búsqueda, panel/bottom sheet, controles, coordenadas), búsqueda de capas disponible en móvil, lista de capas activas con opacidad, buscador de lugares con varios resultados y vistas previas reales de mapas base. Se eliminó `css/shparro.css` (4,986 líneas).
Fase 3 completada dentro de las fases 4–6: ninguna herramienta duplica utilidades y todo HTML con datos usa `html``.
Fase 7 completada: README, guía de diseño, contexto técnico, guía de integración y registro de mejoras actualizados; validación final de las 6 herramientas en la shell a 1280 y 390 px, claro y oscuro, sin desbordamiento ni errores de consola.

## Por verificar fuera de localhost

- Desde la URL publicada en GitHub Pages: descarga del ZIP de TRANITRF y catálogo del Mapa Digital v6.1 (INEGI los bloquea por CORS desde `localhost`).
- En un teléfono real: GPS de Notas de campo y ArMAPS, cámara al adjuntar fotos y bottom sheet de ArMAPS.
- Los datos existentes de Notas de campo en el navegador habitual (mismos nombres de IndexedDB).
