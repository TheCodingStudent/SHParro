# Plan: medir distancia y perfil de terreno en ArMAPS

Fecha: 2026-12-10 · Estado: **completado** (fases 1 a 6) · Rama: `armaps-perfil`

Dos herramientas de consulta nuevas en ArMAPS:

1. **Medir distancia**: trazar una polilínea y ver la distancia de cada tramo y la total.
2. **Perfil de terreno**: trazar un alineamiento horizontal (solo tangentes), verlo en planta con cadenamientos y abrir su perfil de terreno con cuadrícula y un *station tracker* tipo Civil 3D sincronizado entre planta y perfil.

Por ahora el perfil no se crea desde un KML/KMZ: solo desde un trazo hecho en el mapa.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Fuente de elevación | **La mejor disponible.** Si una carta LiDAR de 5 m cargada cubre toda la línea, se usa esa. Si no, se descarga el CEM por WCS a 15 m, solo del corredor de la línea. La fuente y la resolución se muestran junto al perfil. |
| Intervalo de cadenamientos | Serie 10, 20, 50, 100, 200, 500, 1000 m. **Automático + manual.** En planta depende del zoom (etiquetas a ≥ ~70 px); en el perfil depende del largo (≈ 6–12 divisiones). Un selector "Auto / 10 / 20 / … / 1000" lo fija a mano en los dos. |
| Formato de cadenamiento | `0+000` en las etiquetas y `0+347.25` en el tracker y el CSV (km + metros con 3 enteros). |
| Escala vertical | **Ajuste + selector.** Por defecto el perfil llena el panel y se rotula la exageración resultante (`V 12×`). Selector para fijarla en 1×, 2×, 5×, 10× o 20×. Con exageración fija el ancho siempre se ajusta: el rango vertical se centra en los datos y, si no cabe, se recorta y el perfil se desplaza en vertical. |
| Edición | **Los PI se arrastran** y el perfil se recalcula. Mientras se traza: deshacer el último punto; doble clic o "Terminar" cierra el trazo (con `doubleClickZoom` de Leaflet desactivado durante el trazo). |
| Distancias | **Alineamiento en cuadrícula UTM** (GRS80, con `geographicToUtm`/`utmToGeographic`), con la zona fijada por el primer PI y rotulada "cuadrícula UTM zona N", como en Civil 3D. Así el cadenamiento coincide con las E/N del CSV, y la proyección, el punto por cadenamiento y las marcas perpendiculares son geometría plana. **Medir** usa distancia geodésica (Vincenty). |
| Muestreo | Paso según la fuente: ~5 m con la carta y ~15 m con el WCS. Siempre se incluyen los PI y los cadenamientos rotulados. |
| Gráfica | SVG hecho a mano, siguiendo la sección "Gráficas" de `design-guide.md` (una serie y un eje, rejilla `--hairline`, tooltip `role="status"`, `viewBox`). No hace falta cargar `/dataviz`. |

## Diseño

**Barra de herramientas.** Dos botones nuevos en `am-controls`: "Medir" (regla) y "Perfil" (montaña con línea). Solo una herramienta activa a la vez; `Esc` la cancela. Mientras hay una herramienta activa, los clics del mapa no abren popups de capas ni estaciones.

**Medir.** Clic agrega vértices. Cada tramo lleva una etiqueta con su distancia y el último punto la acumulada. Una tarjeta flotante muestra el total (m / km), el número de tramos y los botones Deshacer, Limpiar y Copiar. Sigue visible al cerrar la herramienta hasta que se limpia.

**Alineamiento en planta.**
- Línea del eje con los PI como manijas arrastrables. Inicio `0+000` y final con su cadenamiento exacto.
- Marcas perpendiculares cada intervalo, con etiqueta `0+100`, orientada a lo largo del eje y legible (nunca de cabeza).
- Marca mayor rotulada y marca menor sin texto (p. ej. mayor 100, menor 20), como en Civil 3D.
- Se redibuja al hacer zoom: el intervalo automático cambia.

**Panel del perfil.** Panel inferior en escritorio (ancho del mapa, ~260 px de alto, plegable) y hoja inferior en móvil.
- En escritorio, mientras está abierto suben las coordenadas, la leyenda RGNA y la escala/atribución de Leaflet. `revealBounds` agrega margen inferior para que el alineamiento no quede debajo del panel.
- En móvil, abrir el perfil cierra la hoja de capas y la de estación (`setPanel(false)`, `stationPanel.close()`), y abrir cualquiera de las dos cierra el perfil.

El panel contiene:
- La gráfica: terreno como línea de `--accent` con relleno tenue debajo. Eje X en cadenamientos `0+000` con la misma rejilla del intervalo; eje Y en elevación (m) con rejilla de números redondos. Huecos donde no hay dato (mar, nodata), sin interpolar.
- Encabezado: longitud, elevación mín./máx., desnivel, ascenso y descenso acumulados, pendiente máxima (%), fuente y resolución, exageración `V n×`.
- Controles: intervalo, exageración, exportar CSV (`cadenamiento, este/norte UTM, lat, lon, elevación`), cerrar.
- Tabla `visually-hidden` con los datos, `aria-label` con la conclusión (p. ej. "Perfil de 2.4 km, de 2,180 a 2,315 m").

**Station tracker.**
- En planta: con el puntero a ≤ 24 px del eje, se proyecta sobre él. Se dibuja una línea perpendicular del eje al puntero, un punto resaltado en el eje y una etiqueta: `Est. 0+347.25 · Desv. 12.3 m Der. · Elev. 2,231.4 m`.
- En el perfil: cursor vertical en ese cadenamiento, con un punto sobre el terreno y la misma lectura.
- Va en las dos direcciones: pasar por el perfil mueve el punto en planta y viceversa. En móvil funciona tocando y arrastrando sobre el perfil.

## Módulos

| Archivo | Qué hace |
|---|---|
| `assets/js/core/alignment.js` (nuevo, puro, sin DOM) | Distancia geodésica (para Medir), alineamiento en UTM: cadenamiento acumulado por PI, punto en un cadenamiento, proyección de un punto sobre el eje (estación + desviación con signo), muestreo a paso fijo, elección del intervalo, `formatStation()`, estadísticas del perfil. Se prueba con Node. |
| `tools/armaps/draw.js` (nuevo) | Trazo de polilíneas con Leaflet compartido por las dos herramientas: clics, línea elástica, deshacer, terminar, manijas arrastrables. |
| `tools/armaps/measure.js` (nuevo) | Herramienta Medir (etiquetas y tarjeta). |
| `tools/armaps/profile.js` (nuevo) | Herramienta Perfil: alineamiento en planta, cadenamientos, obtención de elevaciones, tracker en planta. |
| `tools/armaps/profile-chart.js` (nuevo) | SVG del perfil, rejillas, tracker en la gráfica, tabla oculta. |
| `assets/js/core/dem.js` | Función para pedir el DEM de un corredor en tramos (ver riesgos), reutilizando `fetchDem`. |
| `tools/armaps/main.js` | Solo cableado: botones, exclusión entre herramientas y paneles, y la lista de DEM activos. Para elegir la carta de 5 m se recorren **todos** los `kind:"dem"` con `dem.sample` y se toma uno que cubra todas las muestras (no `latestDem()`, que solo da el último). |
| `armaps.css`, `index.html`, `assets/icons.svg` | Botones, panel, etiquetas y los iconos regla y perfil. |

## Fases (un commit por fase)

### Fase 1: completada (2026-12-10)
`assets/js/core/alignment.js`: `formatStation`, Vincenty (`geodesicDistance`, `polylineLength`), `createAlignment` en UTM (zona del primer PI, `crossesZone`), `pointAtStation`, `projectToAlignment` (desviación + a la derecha), `intervalForScale`/`intervalForLength`, `MINOR_INTERVAL`, `stationsEvery`, `sampleStations`, `profileStats` (huecos cortan ascenso/pendiente), `niceStep`. Pruebas en `tests/alignment.test.mjs` (`node --test tests/`): 11 pasan, incluido el caso Flinders Peak→Buninyong (54 972.271 m).

### Fase 2: completada (2026-12-10)
`tools/armaps/draw.js` (trazo compartido: clic agrega, manijas arrastrables, línea elástica solo con puntero fino, `doubleClickZoom` apagado al trazar, doble clic termina solo sobre el último vértice para que dos toques rápidos no cierren) y `tools/armaps/measure.js` (etiquetas por tramo, etiqueta en vivo, tarjeta con total, Deshacer/Terminar/Nueva/Continuar/Copiar/Borrar). Pane `tools` (z 620). Botón "Medir" en un grupo "Herramientas de consulta". Esc termina el trazo y, si ya terminó, cierra la tarjeta (la medición queda en el mapa). En móvil, la tarjeta es hoja inferior y se excluye con la de capas y la de estación. Mientras se traza, `.am-drawing .leaflet-interactive:not(.leaflet-tools-pane *)` apaga los clics de las demás capas.

Probado con puppeteer a 1280 y 390 px: los tramos coinciden con Vincenty calculado aparte desde las coordenadas del puntero (1 029.398 / 748.12 km), con doble clic en escritorio y «Terminar» en móvil, y Esc.

### Fase 3: completada (2026-12-10)
`tools/armaps/profile.js`: botón "Perfil de terreno" (icono nuevo `i-profile`) y tarjeta con longitud en cuadrícula UTM, rango `0+000 a n+nnn.nn`, número de PI, zona y aviso si cruza de zona, y selector de intervalo "Auto (n m) / 10 … 1000". En planta: marcas perpendiculares calculadas en píxeles (mayor rotulada, intermedia y menor), rótulos perpendiculares al eje tipo Civil 3D que nunca quedan de cabeza, en píldora; final con su cadenamiento exacto. Con un intervalo fijo demasiado denso solo se rotulan sus múltiplos a ≥ 48 px y se omiten marcas a < 5 px. Tracker en planta (≤ 24 px del eje): punto en el eje, línea de desviación y `Est. 0+658.92 · Desv. 52.36 m Der.`. Medir y Perfil se excluyen entre sí.

Probado con puppeteer a 1280 y 390 px (zoom 15, ~2.6 km): rótulos 0+000…2+500 y 2+617.37; tracker a 12 px del eje → 52.36 m a la derecha (≈ 4.36 m/px).

### Fase 4: completada (2026-12-10)
`tools/armaps/terrain.js` (fuente: carta 5 m que cubra todas las muestras con dato, o CEM WCS 15 m por corredor con margen de 60 m, tramos ≤ 1000 px, ≤ 12 peticiones o baja a 30/60 m con aviso), `tools/armaps/profile-chart.js` (SVG con viewBox en píxeles reales, rejilla mayor/menor, cadenamientos 0+000 (intervalo fijo de la planta; en Auto, según la longitud), PI rayados, relleno tenue, huecos, rótulo `V n×`, exageración Auto o 1/2/5/10/20× con desplazamiento vertical, tracker con tooltip `role="status"`, tabla oculta) y panel inferior `#profilePanel` (260 px, plegable) con estadísticas, CSV y selector. La pendiente máxima se mide sobre una ventana de max(20 m, 3× resolución) para no inflarla con el escalonado del CEM entero. Con el panel abierto en escritorio la tarjeta pasa arriba a la derecha. El tracker ya va en los dos sentidos (planta ↔ perfil) y al soltar un PI se recalcula (espera 250 ms, cancela la petición anterior); cargar o quitar una carta 5 m también recalcula.

Probado con puppeteer a 1280 y 390 px: WCS en 1–2 s, ~2.6 km con 1,944–1,974 m, `V 11×` en Auto, 1× y 20× (la gráfica crece a 346 px y se desplaza); tracker sincronizado en ambos sentidos. Sin errores de JS.

### Fase 5: completada (2026-12-10)
Toque en el perfil: tocar o arrastrar en horizontal mueve el tracker (el desplazamiento vertical sigue libre con `touch-action: pan-y`) y se queda al levantar el dedo. El alto real del panel (plegado o no) se publica en `--am-profile-space` para subir coordenadas, leyenda, escala y la tarjeta en móvil. En móvil, con el panel abierto, la tarjeta queda compacta encima (sin longitud ni ayudas, que ya están en el panel). `revealBounds` reserva el alto del panel en escritorio. Con el perfil abierto, la ficha RGNA termina encima del panel y la tarjeta se oculta mientras la ficha está abierta.

Probado con puppeteer: arrastre táctil a 390 px (tracker en perfil y planta), plegado a 1280 (panel 58 px, la interfaz baja con él) y arrastre de un PI (2,617.37 → 2,142.81 m, se vuelve a pedir el perfil al soltar). Sin probar: carta 5 m (requiere JARVIS).

### Fase 6: completada (2026-12-10)
`checklist-regresion.md` (Medir y Perfil), `project-context.md` (módulos y zonas), `README.md` y la sección "Gráficas" de `design-guide.md` (excepción de viewBox en píxeles, relleno, `V n×`, tracker en dos sentidos).

## Riesgos

- **Tamaño del WCS.** `fetchDem` pide como máximo ~1000 px por lado. A 15 m eso son ~15 km. Una línea más larga o diagonal se pide **en tramos de corredor** (recuadros de ≤ 1000 px a lo largo de la línea, con un tope de ~12 peticiones). Si aun así no alcanza, se baja a 30/60 m y se avisa en el encabezado.
- **Cuadrícula contra geodésica.** Por eso Medir y el cadenamiento de un mismo trazo pueden diferir unos cm por cada 100 m (factor de escala UTM). Cada número dice qué distancia es.
- **Alineamientos que cruzan de zona UTM.** Se quedan en la zona del primer PI (con la deformación que eso implica a pocos km del borde); se avisa.
- **Carta de 5 m parcial.** Si la carta cubre solo parte de la línea, se usa el WCS completo: no se mezclan fuentes en un mismo perfil.
- **Clics del mapa.** Las capas WMS con `GetFeatureInfo`/popups y las estaciones RGNA no deben robar el clic mientras se traza.
- **Rendimiento.** Etiquetas de cadenamiento como `L.divIcon` limitadas a lo visible. A 10 m en un eje de 20 km serían 2000 marcas, así que el intervalo automático y un tope evitan dibujarlas todas.
