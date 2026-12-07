# Mejoras visuales y de UX de SHParro

Registro de los hallazgos de la revisión visual previa al rediseño total (rama `rediseno-total`, diciembre de 2026). **Todos están cerrados.** Las reglas que evitan que vuelvan a aparecer están en [design-guide.md](design-guide.md).

| # | Prioridad | Hallazgo | Estado | Cómo se resolvió |
|---|---|---|---|---|
| 1 | P1 | Contraste bajo en CEM, TRAN-ALL y Conversor UTM | Resuelto | Nuevos tokens de texto con contraste AA verificado en claro y oscuro; ninguna herramienta define colores propios. |
| 2 | P1 | Canvas vacío visible en el Extractor de tablas | Resuelto | El visor muestra una zona de arrastre o la página; el canvas sólo aparece tras renderizar y el estado vacío ya no queda encima. |
| 3 | P1 | Coordenadas encimadas sobre los controles de ArMAPS en móvil | Resuelto | Zonas independientes: búsqueda arriba, controles a la derecha, coordenadas abajo; se ocultan mientras el bottom sheet está abierto. |
| 4 | P1 | Búsqueda de capas inaccesible en ArMAPS móvil | Resuelto | El panel de capas, con su buscador, se abre como bottom sheet desde el botón Capas. La búsqueda de lugares está separada. |
| 5 | P2 | Espacio superior duplicado dentro de la shell | Resuelto | `boot.js` marca `html[data-embedded]`; en el iframe se oculta el encabezado de la herramienta y el padding es uniforme. |
| 6 | P2 | Botón de CEM desalineado en el formulario de cartas | Resuelto | Grilla de tres campos más acción en la misma fila; en pantallas angostas la acción ocupa la fila completa. |
| 7 | P2 | Indicador "Guardado local" con color de alerta | Resuelto | Estado con icono y tono de éxito; si no hay almacenamiento, aviso de error con texto explícito. |
| 8 | P2 | Recorrido largo hasta las entradas del Conversor UTM en móvil | Resuelto | Ficha del datum plegable, zona y hemisferio en una fila, modo como control segmentado y secciones en pestañas. |
| 9 | P2 | "Explorar herramientas" no mostraba el catálogo | Resuelto | La portada es el catálogo, con recientes y una búsqueda (`Ctrl K`); la barra lateral lista todas las herramientas. |
| 10 | P3 | Etiqueta de TRAN-ALL en inglés | Resuelto | Todos los metadatos visibles están en español. |
| 11 | P3 | Capas de tema y sobrescrituras CSS acumuladas | Resuelto | Se eliminó `css/shparro.css` (4,986 líneas). Ahora: tokens, base, componentes y una hoja de layout por herramienta. |
