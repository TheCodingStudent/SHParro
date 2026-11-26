# Mejoras visuales y de UX de SHParro

Este documento consolida los hallazgos de la revisión visual de la shell y sus herramientas. Se revisaron las pantallas iniciales en navegador, en escritorio y en una vista móvil de aproximadamente 390 px, además de las hojas de estilo y el comportamiento integrado mediante iframe.

> **Seguimiento:** este registro nació antes de centralizar los estilos. La migración corrigió el canvas oculto del Extractor, el indicador normal de guardado local y el acento activo del Conversor UTM. La normalización de contraste y la consolidación de reglas siguen siendo parciales; los demás hallazgos continúan pendientes.

## Prioridades

- **P1 — Alta:** afecta legibilidad, comprensión del estado o superposición de controles.
- **P2 — Media:** genera fricción, desperdicio de espacio o una inconsistencia clara.
- **P3 — Menor:** mejora de uniformidad y acabado.

## P1 — Alta

### 1. Recuperar el contraste de textos en CEM, TRAN-ALL y Conversor UTM

**Estado:** parcialmente mitigado al centralizar controles y tablas con tokens compartidos; aún falta medir los casos de texto sobre canvas y superficies para garantizar el umbral WCAG indicado.

**Dónde:** [css/shparro.css](../css/shparro.css), [CEM/index.html](../Web/CEM/index.html), [TRAN-ALL/index.html](../Web/TRAN-ALL/index.html), [Utilities/index.html](../Web/Utilities/index.html).

Algunos estilos conservan colores claros de la versión oscura de la interfaz, aunque ahora se aplican sobre superficies claras. En CEM y TRAN-ALL las etiquetas, las instrucciones, los encabezados de tabla y los mensajes se ven demasiado pálidos; las etiquetas de coordenadas del Conversor UTM también tienen poco contraste.

**Mejora propuesta**

- Usar los tokens de texto actuales (`--ink`, `--muted`, etc.) en vez de colores claros incrustados.
- Revisar por separado etiquetas, placeholders, ayudas, encabezados de tabla, mensajes y estados de error.
- Mantener una jerarquía entre texto principal y secundario sin sacrificar legibilidad.

**Criterios de aceptación**

- Los textos pequeños son legibles en los fondos claros, tanto en escritorio como en móvil.
- El texto normal alcanza una relación de contraste de al menos 4.5:1 cuando aplique.
- Los estados de error y advertencia se distinguen sin depender únicamente del color.

### 2. Ocultar el canvas vacío del Extractor de tablas

**Estado:** corregido por la regla global `[hidden] { display: none !important; }`; el estado inicial se verificó en el iframe.

**Dónde:** [css/shparro.css](../css/shparro.css), [TABLE-EXTRACT/index.html](../Web/TABLE-EXTRACT/index.html).

En el estado inicial, `#pageCanvas` está marcado como oculto, pero la regla `display: block` puede prevalecer sobre ese estado. Se muestra un rectángulo blanco vacío detrás del mensaje que invita a seleccionar un documento.

**Mejora propuesta**

- Asegurar que el canvas no se renderice mientras no exista una página que previsualizar.
- Mostrar el estado vacío como una sola superficie clara y coherente.

**Criterios de aceptación**

- Al abrir la herramienta sin documentos, no aparece ningún rectángulo blanco de página.
- Al seleccionar un PDF, el canvas aparece y muestra la página correctamente.
- Al volver a un estado sin página seleccionada, el estado vacío vuelve a ser inequívoco.

### 3. Evitar el solapamiento de controles en ArMAPS móvil

**Dónde:** [css/shparro.css](../css/shparro.css), [ArMAPS/index.html](../Web/ArMAPS/index.html).

Con el sidebar contraído, la píldora con coordenadas y EPSG ocupa la misma zona inferior que el dynamic island. En una vista de 390 px se superpone con el dock y puede tapar parte de sus controles.

**Mejora propuesta**

- Reservar zonas independientes para el dock, el estado de coordenadas y otros avisos.
- Reubicar el estado por encima del dock o integrarlo en una superficie que no cubra botones.
- Considerar el espacio seguro inferior en dispositivos móviles.

**Criterios de aceptación**

- El estado de coordenadas no tapa el buscador, zoom, mapa base ni ubicación.
- La disposición sigue funcionando con sidebar contraído y en anchos de 390 px o menores.

### 4. Mantener disponible la búsqueda de capas en ArMAPS móvil

**Dónde:** [ArMAPS/index.html](../Web/ArMAPS/index.html), [css/shparro.css](../css/shparro.css), [ArMAPS/app.js](../Web/ArMAPS/app.js), [design-guide.md](./design-guide.md).

En móvil se ocultan el sidebar y su botón, pero el campo `#layerSearch` vive dentro del sidebar. El dock conserva un contenedor para resultados de capas, pero no ofrece un campo visible para iniciar esa búsqueda. Esto deja la interfaz implementada por debajo del patrón descrito en la guía visual.

**Mejora propuesta**

- Llevar el campo de búsqueda de capas al dynamic island o a una superficie móvil accesible desde él.
- Diferenciar claramente la búsqueda de lugares de la búsqueda de capas.
- Mantener las sugerencias cerca del campo que las genera.

**Criterios de aceptación**

- En móvil se puede encontrar y activar una capa sin abrir una vista que la guía define como oculta.
- El buscador de lugares y el de capas tienen etiquetas y estados distinguibles.
- Las sugerencias no se superponen con el mapa base, el zoom ni los resultados de lugares.

## P2 — Media

### 5. Unificar el espacio superior de las herramientas dentro de la shell

**Dónde:** [css/shparro.css](../css/shparro.css) y las páginas HTML de [Web/](../Web/), que enlazan la hoja centralizada.

La shell ya sitúa el iframe debajo de su barra superior. Varias herramientas añaden además padding superior propio: aproximadamente 65 px en CEM, TRAN-ALL y Conversor UTM, 38 px en Notas y 30 px en Extractor de tablas. En la vista integrada de TRAN-ALL, el encabezado comienza unos 123 px debajo del borde superior de la ventana.

**Mejora propuesta**

- Definir un único patrón para el espacio entre la barra de SHParro y el contenido de cada herramienta.
- Distinguir, si hace falta, el modo integrado del modo abierto directamente para conservar ambos usos.

**Criterios de aceptación**

- Las herramientas integradas comienzan a una distancia consistente de la barra superior.
- No se añade espacio duplicado al combinar el offset del iframe con el padding interno.
- Abrir una herramienta directamente sigue teniendo un encabezado bien espaciado.

### 6. Alinear el botón principal en el formulario de cartas de CEM

**Dónde:** [css/shparro.css](../css/shparro.css), [CEM/index.html](../Web/CEM/index.html).

El formulario de cartas tiene tres columnas y cuatro elementos: tres campos y el botón “Buscar descarga”. En escritorio, el botón baja a una segunda fila bajo el primer campo y deja un hueco visual bajo los otros dos.

**Mejora propuesta**

- Definir una grilla que contemple los cuatro elementos, o asignar deliberadamente el botón a una fila completa.
- Mantener una alineación consistente entre campos y acción.

**Criterios de aceptación**

- En escritorio, la acción queda alineada con los campos o ocupa una fila completa de forma intencional.
- En móvil, el botón permanece visible, cómodo de tocar y en el orden esperado.

### 7. Corregir el color del indicador “Guardado local”

**Estado:** corregido para el estado normal; el indicador usa el token de éxito. Falta validar que los errores de almacenamiento se reflejen como estado distinto en todas las rutas.

**Dónde:** [css/shparro.css](../css/shparro.css), [NOTES/app.js](../Web/NOTES/app.js).

El distintivo dice “Guardado local”, pero su punto usa coral —el color de alerta— incluso en el estado normal. El indicador puede sugerir un error cuando el almacenamiento funciona.

**Mejora propuesta**

- Usar un color neutro o de éxito para el estado normal.
- Reservar coral para estados de advertencia o error y reflejarlos también en el texto o semántica del estado.

**Criterios de aceptación**

- El indicador normal comunica persistencia exitosa.
- Un error de almacenamiento puede distinguirse claramente del estado normal.

### 8. Reducir la fricción inicial del Conversor UTM móvil

**Estado:** el estado activo usa ahora el índigo compartido; la altura de la tarjeta y el recorrido hasta las entradas siguen pendientes.

**Dónde:** [css/shparro.css](../css/shparro.css), [Utilities/index.html](../Web/Utilities/index.html).

En móvil, la tarjeta de datum ocupa mucho espacio antes de las entradas y las opciones de modo se apilan verticalmente. En conjunto, el usuario debe desplazarse bastante antes de llegar al formulario de conversión.

Además, el estado activo de las pestañas internas conserva azul `#0071e3`, mientras la paleta final de la herramienta usa índigo `#414b99`.

**Mejora propuesta**

- Reducir o colapsar parte de la información secundaria del datum en móvil.
- Revisar si las opciones de modo pueden compartir fila sin perder legibilidad ni comodidad táctil.
- Usar el token de acento compartido en todos los estados seleccionados.

**Criterios de aceptación**

- Las entradas y la acción principal aparecen antes en el recorrido móvil.
- La información completa del datum sigue accesible.
- La selección activa usa la misma paleta que el resto de la herramienta.
- No hay desbordamiento horizontal ni controles difíciles de tocar.

### 9. Hacer que la acción de la portada lleve a las herramientas de forma directa

**Dónde:** [index.html](../index.html), [js/shparro.js](../js/shparro.js), [css/shparro.css](../css/shparro.css).

El botón central “Explorar herramientas” abre el menú de herramientas en la barra superior. La acción provoca un salto de atención desde el centro de la portada hasta el encabezado y no muestra directamente el catálogo.

**Mejora propuesta**

- Presentar una selección de herramientas o un catálogo en la zona principal; o
- hacer explícito que el botón abre el menú superior y conservar una transición visual clara.

**Criterios de aceptación**

- La respuesta a “Explorar herramientas” es evidente y cercana a la acción realizada.
- El usuario puede reconocer qué herramientas hay disponibles sin depender sólo de descubrir el menú superior.

## P3 — Menor

### 10. Unificar el idioma de la etiqueta de TRAN-ALL

**Dónde:** [TRAN-ALL/index.html](../Web/TRAN-ALL/index.html).

La etiqueta “GEODETIC / INEGI / MODULE 01” está en inglés, aunque el título, las instrucciones y el resto de la interfaz están en español.

**Mejora propuesta**

- Traducir la etiqueta o definir una convención de idioma deliberada para los metadatos de todas las herramientas.

**Criterios de aceptación**

- La etiqueta concuerda con el idioma de la interfaz y con la convención compartida.

### 11. Consolidar las capas de tema y las sobrescrituras CSS

**Estado:** los estilos ya están centralizados y scoped, pero aún hay reglas históricas superpuestas dentro del archivo central que requieren revisión visual antes de retirar duplicados.

**Dónde:** [css/shparro.css](../css/shparro.css); las hojas `Web/*/styles.css` permanecen vacías por diseño.

Varias hojas conservan reglas de temas anteriores y agregan al final nuevas definiciones de tokens y sobrescrituras. Esto deja valores directos fuera de los tokens y es una causa probable de diferencias entre módulos, como los tonos de contraste y los acentos azules que persisten en interfaces índigo.

**Mejora propuesta**

- Consolidar la paleta activa y retirar reglas obsoletas cuando se confirme que ya no se necesitan.
- Preferir tokens para texto, superficies, bordes, acentos y estados.
- Evitar que reglas generales de botones o etiquetas alteren componentes que requieren una disposición distinta.

**Criterios de aceptación**

- Cada herramienta usa la paleta vigente de forma consistente.
- Los estados activos, hover, foco, deshabilitado y error se revisan tras consolidar las reglas.
- No cambian accidentalmente los layouts de escritorio al ajustar los móviles, ni viceversa.

## Orden sugerido de trabajo

1. Resolver contraste y canvas vacío.
2. Corregir el solapamiento y la búsqueda móvil de ArMAPS.
3. Unificar el espacio superior de las herramientas integradas.
4. Ajustar formulario de CEM, indicador de guardado y recorrido móvil del Conversor UTM.
5. Mejorar la acción principal de la portada y armonizar idioma y hojas de estilo.

## Validación visual sugerida

- Revisar cada herramienta abierta directamente y también dentro del iframe de SHParro.
- Comparar escritorio alrededor de 1280 px y móvil alrededor de 390 px.
- Revisar los estados iniciales y los relevantes para estos hallazgos: sin documento en Extractor de tablas, búsqueda de capas en ArMAPS, campos y acción en CEM, y datum/modo en Conversor UTM.
- Confirmar contraste, ausencia de solapamientos, orden de lectura, foco visible y ausencia de overflow horizontal accidental.
