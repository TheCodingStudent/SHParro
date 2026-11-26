# Guía de diseño visual e interacción de SHParro

Fuente canónica para implementar, revisar y continuar el diseño visual de SHParro. Las decisiones aquí descritas priorizan la homogeneidad entre la shell y todas las herramientas.

## Inicio rápido para futuras sesiones

Antes de cambiar la interfaz:

1. Lee esta guía y luego inspecciona la sección pertinente de [css/shparro.css](../css/shparro.css).
2. Identifica la clase del `body` y el HTML de la pantalla en `index.html`; las herramientas se ejecutan como páginas independientes y también dentro de un iframe.
3. Reutiliza un widget existente. No agregues otro componente compartido si el catálogo cubre el caso.
4. Mantén en `css/shparro.css` todo estilo visual. Los `Web/*/styles.css` existen por compatibilidad y deben permanecer vacíos.
5. Valida la herramienta directamente y desde la shell, en escritorio y alrededor de 390 px de ancho.

Si una regla nueva parece contradecir esta guía, inspecciona primero los patrones actuales y sus excepciones. No dupliques ni migres masivamente componentes sin necesidad para el cambio solicitado.

## 1. Filosofía de producto

SHParro es una herramienta geoespacial técnica, clara y tranquila: precisa sin parecer industrial, visualmente ligera y directa en cada tarea.

- **Comprensión:** se entiende qué se ve, qué está activo y qué ocurrirá después.
- **Continuidad:** navegación con contexto y sin saltos innecesarios.
- **Eficiencia:** acciones frecuentes, próximas y con nombres claros.
- **Confianza:** estados, errores y límites expresados con texto, no sólo con color.
- **Calma:** movimiento y profundidad sólo cuando ayudan a entender la interfaz.

## 2. Arquitectura de la experiencia y estilos

La shell principal de [index.html](../index.html) ofrece inicio, búsqueda, menús, estado de conexión y carga de herramientas mediante iframe. Las herramientas se registran en [tools.json](../tools.json) y sus páginas están en [Web/](../Web/).

### Fuente única de estilos

- [css/shparro.css](../css/shparro.css) es la fuente de verdad para tokens, shell, widgets y estilos específicos de cada herramienta.
- La shell carga `./css/shparro.css`; cada herramienta carga `../../css/shparro.css`.
- Cada documento tiene una clase en `body`: `shell-app`, `tool-armaps`, `tool-cem`, `tool-notes`, `tool-table-extract`, `tool-tran-all` o `tool-utilities`.
- El CSS de la shell no se hereda en un iframe. Cada HTML de herramienta debe enlazar el archivo compartido directamente, para funcionar tanto integrada como independiente.
- Los selectores de layout y comportamiento visual específicos deben estar bajo `body.tool-*`. No escribas reglas nuevas en los CSS locales vacíos ni añadas selectores globales que alcancen páginas de herramientas.
- Dentro del CSS central, conserva las secciones existentes: base/tokens, shell, layouts de herramienta con scope y biblioteca compartida. Antes de insertar reglas, comprueba el orden de cascada y las reglas compartidas para evitar overrides accidentales.

La shell conserva navegación/rutas `#tool=<id>` y los iframes montados cuando sea posible. Los menús Archivo y Herramientas se cierran al seleccionar fuera, incluso dentro del iframe, y con `Escape`.

## 3. Lenguaje visual

### Tono y paleta

La interfaz actual combina canvas marfil, superficies claras, texto carbón e índigo. Mantén este lenguaje existente; evita introducir un azul alternativo o una nueva paleta por herramienta.

| Token CSS | Uso | Valor actual |
|---|---|---|
| `--canvas` | Fondo general | `#ebe5dc` |
| `--surface`, `--surface-solid` | Tarjetas y superficies | blanco translúcido / `#fffdf9` |
| `--surface-raised` | Controles elevados | `#f5f1eb` |
| `--ink` | Texto principal | `#2d2d2d` |
| `--muted`, `--quiet` | Texto secundario | `#6f6f6f`, `#929292` |
| `--line` | Bordes y separadores | `rgba(45,45,45,.16)` |
| `--accent` | Acción, selección y foco | `#414b99` |
| `--success` | Estado satisfactorio | `#366b50` |
| `--warning` | Alerta/error | `#ff4b48` |
| `--radius-card`, `--radius-control` | Radios compartidos | `16px`, `10px` |

Usa tokens existentes en lugar de copiar valores. El color no debe ser el único indicador de estado. No introduzcas blur o sombras si no mejoran la separación; contraste primero.

### Tipografía y materiales

- Interfaz: `"Segoe UI Variable"`, `"Segoe UI"`, Inter, sans-serif.
- Coordenadas y valores técnicos: Consolas/monospace.
- Canvas claro; tarjetas con borde fino, radio generoso y sombra moderada.
- Toolbar y menús pueden usar translucidez/blur con contraste suficiente.
- En el conversor UTM, la superficie del datum permanece sin sombra.

## 4. Catálogo de widgets compartidos

Las clases `sp-*` son la API para markup nuevo. Sus estilos viven en la sección **Shared widget library** de `css/shparro.css`.

| Widget | Clases | Uso |
|---|---|---|
| Botón | `.sp-button` + `--primary`, `--secondary`, `--quiet`, `--danger` o `--compact` | Acción etiquetada. Usa `.sp-button.sp-button--icon` sólo para iconos inequívocos con nombre accesible. |
| Campo | `.sp-field` con un control `.sp-control` | Etiqueta y control de formulario. |
| Superficie | `.sp-card`, `.sp-toolbar` | Contenido agrupado y barra de acciones. |
| Navegación | `.sp-tabs` con `.sp-tab` | Pestañas; refleja selección con `aria-selected="true"` o `aria-current="true"`. |
| Badge | `.sp-badge` con `--success`, `--warning` o `--error` | Estado compacto o metadato. |
| Aviso | `.sp-notice` con `--success`, `--warning` o `--error` | Mensaje con contexto; el texto explica el estado. |
| Estado | `.sp-status` con `--success`, `--warning` o `--error` | Resultado, disponibilidad o error en línea. |
| Estado vacío | `.sp-empty-state` | Explica por qué no hay contenido y cuál es el siguiente paso. |
| Tabla | `.sp-table-wrap` > `.sp-table`; `.sp-table-actions` | Tabla con scroll interno y grupo de acciones. |
| Toast | `.sp-toast-region` > `.sp-toast` | Confirmación temporal; errores con `.sp-toast--error`. `.toast-region` sigue disponible como alias. |

Los nombres antiguos de componentes siguen estilizados como aliases para no obligar a reescribir todo el markup en un solo cambio. Al modificar una pantalla existente, migra sólo los componentes que toques; no mantengas dos estilos nuevos paralelos para el mismo patrón.

### Regla estricta para crear widgets

1. Busca primero en este catálogo y en los aliases existentes.
2. Crea un widget compartido sólo si el patrón se repite en al menos dos herramientas/pantallas o si una necesidad real de accesibilidad/estado complejo lo justifica.
3. Una diferencia de contenido no justifica un nuevo widget ni un modificador. Añade variantes sólo si cambian comportamiento o significado visual de forma consistente.
4. Mantén patrones únicos como controles específicos del mapa de ArMAPS o diálogos dentro de sus reglas `body.tool-armaps ...`; centralizado no significa que todo sea un widget.
5. Reutiliza tokens y no cambies el layout de una herramienta como efecto colateral de un widget.

## 5. Reglas de interacción y accesibilidad

- Botones y controles deben nombrar su acción. Iconos solos necesitan `aria-label` o nombre accesible equivalente.
- Conserva foco de teclado claramente visible; las pestañas comunican su selección también semánticamente.
- Errores, advertencias, éxito y vacíos necesitan texto o semántica, no sólo color.
- Usa `aria-live` para resultados/errores que aparecen dinámicamente cuando sea apropiado.
- Mantén `prefers-reduced-motion`; nunca sacrifiques funcionalidad al reducir animaciones.
- Prefiere `transform` y `opacity` para movimiento. `will-change` sólo durante movimiento activo.
- No dependas de hover y no dispares acciones por arrastres accidentales.
- No limites datos válidos (`maxlength`) para resolver un problema de ancho; controla el ancho visual.

## 6. Patrones específicos de herramientas

Estas reglas son excepciones de layout, no widgets generales. Sus estilos continúan centralizados y scoped en `css/shparro.css`.

### ArMAPS

- Sidebar de capas colapsada por defecto en escritorio; en móvil desaparece con su botón lateral.
- Dynamic island móvil concentra búsqueda de lugares, zoom, basemap y ubicación; la búsqueda de capas permanece como patrón específico.
- Vista inicial móvil centrada en México; escritorio conserva su encuadre independiente.
- El selector de basemap se cierra al seleccionar fuera.
- Las capas tienen palabras clave útiles para fuente, tipo de servicio y temática.

### Conversor UTM

- Escritorio conserva tarjetas independientes para coordenadas individuales y hoja de coordenadas.
- En móvil ambas secciones viven en una tarjeta con pestañas.
- Orden móvil: título/subtítulo, datum, tipo de conversión y contenido.
- Datum sin sombra; pestañas y acciones compactas pero táctiles.

### Transformación INEGI

- La sección de puntos originales se titula “Datos de entrada”.
- La tabla móvil conserva formato tabular y desplazamiento horizontal interno.
- Columnas `ID`, `Este`, `Norte` y `Z` alineadas con ancho visual de hasta `12ch`; no limitar los valores editables.

### CEM

- Formularios, pestañas, superficies y acciones usan escala compartida.
- Resultados separan consulta, estado, elevación y descargas.

## 7. Responsive

- Breakpoint común: `max-width: 760px`; algunos detalles de tablas pueden usar `520px`.
- Escritorio: grillas fluidas, espacio suficiente y herramienta ocupando el área disponible de la shell.
- Móvil: una columna, acción principal accesible, controles táctiles normalmente de `36–40px`, textos de control de `10–12px`.
- Reduce padding/escala con criterio; no reduzcas el contraste ni vuelvas difícil tocar controles.
- No debe haber overflow horizontal del documento. Las tablas pueden desplazarse dentro de su propio contenedor.
- No dependas de hover. Valida especialmente en unos `390px` y en escritorio alrededor de `1280px`.

## 8. Checklist antes de terminar cambios visuales

- [ ] Reutilicé el widget y los tokens existentes; no dupliqué un patrón.
- [ ] Los estilos nuevos están en `css/shparro.css` y el layout específico está bajo el scope correcto.
- [ ] La página carga estilos de forma independiente y dentro del iframe.
- [ ] Revisé estados iniciales, activos, vacíos, error, foco y deshabilitados que correspondan.
- [ ] Comprobé escritorio y móvil; no hay overflow horizontal accidental.
- [ ] El contenido de estados sigue entendible sin depender sólo del color.
- [ ] Respeta `prefers-reduced-motion`.
- [ ] `git diff --check` no reporta errores.
