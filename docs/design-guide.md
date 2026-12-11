# Guía de diseño de SHParro

Fuente canónica para diseñar, implementar y revisar cualquier pantalla de SHParro: la shell y todas las herramientas.

## Antes de cambiar la interfaz

1. Lee esta guía y abre el [catálogo de componentes](componentes.html) en claro y en oscuro.
2. Usa un componente `sp-*` existente. Si ninguno sirve, revisa la regla para crear componentes (sección 4).
3. Escribe sólo layout en la hoja de la herramienta (`tools/<id>/<id>.css`); nunca colores ni tamaños sueltos.
4. Valida la herramienta abierta directamente y dentro de la shell, a 1280 px y a 390 px, en tema claro y oscuro.
5. Repasa la [checklist de regresión](checklist-regresion.md) de la herramienta que tocaste.

## 1. Principios

SHParro es una herramienta técnica, clara y tranquila: precisa sin parecer industrial.

- **Comprensión:** se entiende qué se ve, qué está activo y qué pasará después.
- **Continuidad:** las herramientas conservan su estado; la navegación no obliga a empezar de nuevo.
- **Eficiencia:** la acción principal está cerca del dato que la habilita.
- **Confianza:** estados y errores siempre con texto o icono, nunca sólo con color.
- **Calma:** movimiento sólo para orientar; contraste antes que decoración.

## 2. Arquitectura de estilos

Cada página carga, en este orden:

| Archivo | Contenido |
|---|---|
| `assets/js/boot.js` | Script bloqueante: aplica el tema guardado y marca `html[data-embedded]` si la página está en el iframe de la shell. |
| `assets/css/tokens.css` | Todos los valores: color (claro y oscuro), tipografía, espaciado, radios, sombras, capas y movimiento. |
| `assets/css/base.css` | Reset, tipografía base, foco visible, `[hidden]`, scrollbars y `prefers-reduced-motion`. |
| `assets/css/components.css` | Biblioteca `sp-*`. |
| `assets/css/shell.css` *o* `tools/<id>/<id>.css` | Layout propio de la shell o de la herramienta. |

Reglas:

- Ningún color, sombra o radio fuera de `tokens.css`. Las hojas de herramienta sólo usan `var(--…)`.
- Las clases propias de una herramienta llevan un prefijo corto (`am-` ArMAPS, `cem-`, `te-`, `utm-`, `notes-`, `tran-`) para no chocar con otras.
- Dentro de la shell (`html[data-embedded]`), `.sp-page-header` se oculta: la barra superior de la shell ya nombra la herramienta y el espaciado superior es uniforme.

## 3. Lenguaje visual

### Color

| Token | Uso | Claro | Oscuro |
|---|---|---|---|
| `--bg`, `--bg-subtle` | Fondo de página, barra lateral | `#f3efe8`, `#ebe5dc` | `#141519`, `#1a1b20` |
| `--surface`, `--surface-2`, `--surface-3` | Tarjetas, superficies secundarias, controles hundidos | `#fffdf9`, `#f8f4ee`, `#efe9e0` | `#1f2026`, `#25262d`, `#2d2e36` |
| `--text`, `--text-2`, `--text-3` | Texto principal, secundario, terciario | `#22242a`, `#4f525a`, `#62656d` | `#edece8`, `#c2c1bb`, `#9e9d98` |
| `--border`, `--border-strong` | Separadores, bordes de control | `#e0d8cc`, `#c9bfb1` | `#32333b`, `#464751` |
| `--accent`, `--accent-soft`, `--accent-text` | Acción principal, selección, foco | `#3f4aa0`, `#e8eaf7`, `#36408f` | `#8e98ea`, `#272a46`, `#aeb5f4` |
| `--success`, `--warning`, `--danger` (+ `-soft`) | Estados | `#2c6a48`, `#855700`, `#b42a22` | `#74c79a`, `#e6b65c`, `#f2948b` |

Todas las combinaciones de texto sobre fondo usadas por los componentes superan 4.5:1 (WCAG AA) en ambos temas. Si agregas un token, verifica su contraste con los fondos donde aparecerá.

### Tipografía

- Interfaz: `--font-sans` (Segoe UI Variable, Inter, sistema). Títulos: `--font-display`.
- Coordenadas, números y claves: `--font-mono` con `font-variant-numeric: tabular-nums`.
- Escala: `--fs-2xs` 11 px · `--fs-xs` 12 · `--fs-sm` 13 · `--fs-md` 14 (base) · `--fs-lg` 16 · `--fs-xl` 20 · `--fs-2xl` 26 · `--fs-3xl` fluida.

### Espacio, forma y profundidad

- Espaciado en múltiplos de 4 px (`--sp-1` … `--sp-12`).
- Radios: `--r-sm` 6 · `--r-md` 10 (controles) · `--r-lg` 14 (tarjetas) · `--r-xl` 20 (diálogos, paneles).
- Sombras: `--shadow-sm` en tarjetas, `--shadow-md` en elementos flotantes, `--shadow-lg` en diálogos y toasts.
- Translucidez sólo sobre el mapa (`--glass` en ArMAPS).

### Iconos

Sprite en `assets/icons.svg` (trazo de 2 px, cuadrícula de 24). En HTML: `<svg class="sp-icon" aria-hidden="true"><use href="../../assets/icons.svg#i-nombre"/></svg>`. En JS: `icon("nombre")` de `core/icons.js`. Un botón sólo con icono necesita `aria-label`.

### Gráficas

Reglas ya decididas (salieron de la skill `/dataviz` al hacer Cielo GNSS). Sigue esto sin volver a cargar la skill; cárgala solo para un tipo de gráfica o una paleta nueva, y anota aquí lo que decidas.

- **SVG hecho a mano** con `html```, sin librerías de gráficas. Referencia: `tools/gnss-sky/charts.js`.
- **Un eje por gráfica.** Dos magnitudes distintas (p. ej. PDOP y número de satélites) van en gráficas separadas, nunca con doble eje.
- Marcas delgadas, rejilla discreta (`--hairline`), texto con las tintas de texto, no con el color de la serie.
- **Bandas de estado siempre rotuladas** con texto (Buena/Aceptable/Mala; Tranquilo/Activo/Tormenta), no solo con color. Colores de estado: `--good`, `--fair`, `--bad`.
- **Observado contra pronóstico:** sólido el observado, rayado (patrón a 45°) el pronóstico, con la etiqueta "Pronóstico →".
- **Categorías nunca solo por color:** color + forma + etiqueta. Sistemas GNSS (`tools/gnss-sky/systems.js`): GPS `#338ced` círculo G, GLONASS `#ef5a72` triángulo R, Galileo `#d28e05` rombo E, BeiDou `#00a888` cuadrado C. Validados sobre `#0b1020`: ΔE ≥ 17 con visión normal y 6.1 con daltonismo, aceptable porque la forma también los distingue. No hace falta volver a validarlos.
- **Interacción:** tooltip compartido al pasar el mouse o tocar (`role="status"`); un cursor vertical sigue al deslizador de tiempo.
- **Accesibilidad:** el `<svg>` lleva `role="img"` y un `aria-label` con la conclusión; los datos van además en una `<table class="visually-hidden">`.
- Ancho por `viewBox`, para que la gráfica se adapte a 390 px sin otro código.
- **Excepción, perfil de terreno** (`tools/armaps/profile-chart.js`): el `viewBox` usa los píxeles reales del contenedor y se redibuja con `ResizeObserver`, porque la exageración vertical tiene que ser verdadera. Línea de terreno en `--accent` con relleno tenue (14 %), rejilla mayor/menor (menor punteada), PI como líneas rayadas rotuladas, huecos donde no hay dato y rótulo `V n×` siempre visible. El cursor vertical del perfil y el punto en el mapa se mueven juntos (tracker en los dos sentidos).

## 4. Componentes

Ejemplos vivos en [componentes.html](componentes.html).

| Componente | Clases | Uso |
|---|---|---|
| Página | `.sp-page` (`--wide`), `.sp-page-header`, `.sp-eyebrow`, `.sp-lead` | Contenedor y encabezado de cada herramienta. |
| Layout | `.sp-stack`, `.sp-cluster`, `.sp-grid` (`--sp-min`, `--sp-gap`), `.sp-spacer` | Pilas, filas que se ajustan y grillas fluidas. |
| Tarjeta | `.sp-card` (`--muted`, `--flush`), `__header`, `__heading`, `__title`, `__subtitle`, `__footer` | Agrupar contenido; el pie lleva el estado y la acción principal. |
| Botón | `.sp-btn` + `--primary`, `--ghost`, `--danger`, `--destructive`, `--sm`, `--lg`, `--icon`, `--block` | Una sola acción primaria por zona. `aria-pressed="true"` para alternar. |
| Campo | `.sp-field` con `.sp-input`, `.sp-select`, `.sp-textarea`; `__hint`, `__error`; `.sp-search` | Etiqueta visible siempre. Error con `aria-invalid` y texto. |
| Pestañas y segmentado | `.sp-tabs` (`--fill`) + `.sp-tab` | `role="tab"` + `aria-selected` con `initTabs()`; o `aria-pressed` como control segmentado. |
| Pasos | `.sp-steps` > `.sp-step[data-state="done\|current"]` | Flujos de varias etapas (TRAN-ALL). |
| Estado | `.sp-badge` (`--accent`, `--success`, `--warning`, `--danger`, `--dot`), `.sp-count`, `.sp-status[data-tone]`, `.sp-notice` (`--success`, `--warning`, `--danger`) | `setStatus()` y `notice()` de `core/ui.js` añaden el icono. |
| Vacío | `.sp-empty` | Explica por qué no hay contenido y cómo empezar. |
| Tabla | `.sp-table-wrap` (`--table-max-h`) > `.sp-table`; celdas `.is-num`, `.is-index`, `.is-action`, `.is-wrap` | Desplazamiento interno; encabezado fijo. |
| Hoja editable | `createSheet()` de `core/sheet.js` | Captura y pegado desde Excel. |
| Resultado | `.sp-result`, `.sp-result__grid`, `.sp-metric` (`--hero`), `.sp-kv` | Valores calculados o consultados. |
| Carga de archivos | `.sp-dropzone`, `.sp-file` | Zona de arrastre o botón con `input[type=file]`. |
| Despliegue | `.sp-disclosure` con `.sp-disclosure__chevron` | `<details>` con estilo. |
| Diálogo | `confirmDialog()`, `promptDialog()` | `<dialog>` nativo con foco atrapado y `Escape`. |
| Aviso temporal | `toast()` | Confirmaciones breves; los errores también se anuncian. No lo uses para algo que el usuario deba leer con calma. |

Para crear un componente nuevo:

1. Confirma que no existe en el catálogo.
2. Debe repetirse en al menos dos herramientas, o resolver una necesidad real de accesibilidad o de estado.
3. Va en `components.css`, se documenta aquí y en `componentes.html`.
4. Una diferencia de contenido no justifica un componente ni un modificador.

Lo que sólo usa una herramienta (controles del mapa, miniaturas de PDF) vive en su hoja con su prefijo.

## 5. JavaScript compartido

| Módulo | Para qué |
|---|---|
| `dom.js` | `$`, `$$`, `html` (plantillas que escapan los datos), `render`, `on` (delegación), `createId`, `plural`. |
| `ui.js` | `toast`, `setStatus`, `notice`, `setBusy`, `flashLabel`, `confirmDialog`, `promptDialog`, `initTabs`. |
| `io.js` | `copyText`, `downloadBlob`, `downloadCsv`, `downloadJson`, `toTsv`, `toCsv`, `parsePastedTable`. |
| `format.js` | `parseNumber` (coma o punto decimal), `formatNumber`, `fixed`, `normalizeText`, `matchesQuery`. |
| `geodesy.js` | Elipsoides, UTM ⇄ geográficas, zonas, DMS y lectura de ángulos. |
| `sheet.js` | Hoja editable con pegado de Excel, navegación y columnas de resultado. |
| `theme.js` | Preferencia de tema compartida entre la shell y las herramientas. |
| `icons.js` | `icon(nombre)`. |

Reglas:

- Todo texto que provenga del usuario o de un servicio se inserta con `html```.
- El JS selecciona elementos por `id` o `data-*`, no por clases de estilo.
- La lógica de servicios (INEGI, Nominatim, IndexedDB) va en un módulo aparte de la vista.

## 6. Interacción y accesibilidad

- Toda acción tiene un nombre visible o `aria-label`. El foco siempre es visible.
- Los resultados que aparecen solos usan `role="status"` o `aria-live`.
- Las acciones lentas muestran progreso (`setBusy`, `setStatus(…, "busy")`) y no bloquean la lectura.
- Los errores dicen qué pasó y qué hacer; en un lote, el error afecta a su fila, no a todo el lote.
- Las acciones destructivas piden confirmación con `confirmDialog({ tone: "danger" })`.
- No se depende del hover; las zonas táctiles miden al menos 40 px en móvil.
- Se respeta `prefers-reduced-motion`; el movimiento usa `transform` y `opacity`.
- No limites datos válidos (`maxlength`) para resolver un problema de ancho.

## 7. Responsive

- Punto de corte principal: `max-width: 760px`. Intermedios: 960 px (columnas laterales) y 1180 px (Extractor).
- En móvil: una columna, controles de 40 px (`--control-h`), la barra lateral de la shell como cajón y el panel de ArMAPS como bottom sheet.
- Nunca hay desbordamiento horizontal del documento; las tablas se desplazan dentro de `.sp-table-wrap`.

## 8. Checklist antes de terminar

- [ ] Usé componentes y tokens existentes; la hoja de la herramienta sólo tiene layout.
- [ ] Funciona directa y dentro de la shell, a 1280 px y 390 px, en claro y oscuro.
- [ ] Revisé estados vacío, cargando, éxito, error, foco y deshabilitado.
- [ ] Los estados se entienden sin color.
- [ ] Sin errores en la consola ni desbordamiento horizontal.
- [ ] Pasé la [checklist de regresión](checklist-regresion.md) de la herramienta.
- [ ] `git diff --check` sin errores.
