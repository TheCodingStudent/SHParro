# Plan: replanteo

Herramienta nueva para preparar el marcaje de puntos por radiación: subes o dibujas puntos, eliges una línea base y obtienes ángulos y distancias. Después, el teléfono te guía caminando hacia cada punto.

**Estado:** propuesto, falta aprobarlo. Rama `replanteo` y un commit por fase. La fase 1 solo toca SHParro; la fase 3 también toca JARVIS. Es independiente de `plan-predios.md`: ninguno necesita al otro.

| Fase | Resultado | Tamaño |
|---|---|---|
| 1 | Puntos, línea base y hoja por radiación | Grande |
| 2 | Abrir DXF | Media |
| 3 | En campo: minimapa con brújula y distancia | Chica |
| 4 | Lotes, revisión de lo marcado y puntos calculados | Grande |

## Decisiones

Propuestas; corrige las que no te sirvan.

| Tema | Propuesta |
|---|---|
| Dónde vive | Herramienta nueva, "Replanteo", con un plano propio |
| Alcance | Dibujo básico de puntos y líneas. No es un CAD completo: sin cotas, bloques, capas propias ni exportar a DXF |
| Equipos | Solo estación total. Con RTK no se usa: la colectora ya trae su propia guía |
| Alturas | Solo planimétrico |
| Teléfono | Guía rápida para orientarse más o menos; el marcaje siempre lo guía la estación total |

## Fase 1: puntos y radiación

Herramienta nueva `tools/replanteo/`: subes o dibujas puntos, eliges una línea base y obtienes ángulos y distancias para la estación total.

- **Subir puntos:** por CSV o pegados desde Excel, con vista previa para decir qué columna es norte y cuál este. Pregunta si son UTM (con zona y datum) o locales, y avisa de nombres repetidos y puntos encimados.
- **Dibujar puntos:** con un clic, tecleando coordenadas, o por ángulo y distancia desde otro punto. El cursor se pega a los puntos y líneas que ya existen, y se puede forzar ángulo recto. Se numeran solos y se pueden mover, renombrar y borrar, con deshacer.
- **Exactitud al dibujar:** un clic libre queda donde cayó el cursor. Por eso cada punto muestra sus coordenadas y se pueden corregir tecleando.
- **Plano:** acercar, mover, seleccionar puntos, unirlos con líneas y medir entre ellos. Se puede empezar en blanco, con coordenadas locales.
- **Línea base:** punto ocupado y punto de referencia, con la referencia en 0°00'00" o en su azimut. Da el ángulo a la derecha y la distancia horizontal a cada punto.
- **Varias estaciones:** un trabajo admite varias bases, cada una con sus puntos, porque rara vez se ve todo desde un solo lugar.
- **Comprobar la base:** tecleas la distancia medida entre los dos puntos y la compara con la calculada, para detectar un punto equivocado o un problema de escala.
- **Terreno o UTM:** se indica en qué distancias está el diseño, y con UTM se muestran ambas. Si la estación ya tiene un factor de escala, la herramienta no debe aplicarlo otra vez.
- **Avisos:** puntos más lejanos que la referencia, donde crece el error de orientación.
- **Hoja de campo:** tabla y croquis para imprimir, en orden de ángulo o de número, con casilla de marcado y la distancia entre puntos seguidos para comprobar con cinta.
- **Guardado:** en el navegador hasta la fase 3.

**Lista cuando:** ángulos y distancias coinciden con un cálculo aparte en los cuatro cuadrantes, un punto dibujado por ángulo y distancia cae donde debe, y la hoja impresa se lee completa.

## Fase 2: abrir DXF

El dibujo entra como fondo, y de él tomas los puntos que vas a marcar.

- **Qué lee:** puntos, líneas, polilíneas, arcos, círculos, textos y el punto de inserción de los bloques. Lo que no entiende lo dice, con el nombre y la cantidad.
- **Zona UTM:** al abrir siempre la pregunta, junto con el datum, porque el DXF normalmente no la trae. Propone la del trabajo o la última usada, pero hay que confirmarla; también se puede elegir "coordenadas locales". Si los valores no parecen UTM, o la zona no es la del trabajo, avisa antes de cargar.
- **Capas:** al abrir eliges cuáles cargar, para no traer cotas, achurados ni el cuadro del plano.
- **Pasar a puntos:** con un clic en un vértice, en una polilínea completa o en toda una capa. Los vértices repetidos se unen en un solo punto.
- **Unidades:** muestra el tamaño del dibujo y una distancia de ejemplo para confirmar que está en metros.
- **Límites:** solo DXF de texto. El DWG hay que guardarlo como DXF.

**Por responder:** hace falta un DXF real tuyo para probar.

**Lista cuando:** las coordenadas tomadas de un DXF real coinciden con las del CAD.

## Fase 3: en campo

Guía rápida en el teléfono para saber hacia dónde caminar. Es una orientación aproximada: el punto lo da la estación total.

- **Llevar el trabajo al teléfono:** un botón lo guarda en JARVIS y se abre desde el teléfono.
- **Minimapa:** puntos, líneas, estación ocupada y tu posición con su círculo de precisión.
- **Imagen de fondo:** satélite opcional, con un interruptor que recuerda tu elección; empieza apagado para no gastar datos. Usa Leaflet y el mismo satélite de ArMAPS. Sin señal, o si la imagen no carga, los puntos siguen sobre fondo liso. La imagen puede estar corrida unos metros o ser anterior a la obra: es contexto, no referencia.
- **Guía:** tocas un punto y una flecha indica hacia dónde caminar, con la distancia aproximada, p. ej. "≈ 45 m". Si la distancia es menor que la precisión del GPS, dice "Ya estás en la zona".
- **Radiación a la mano:** ahí mismo se ven el ángulo y la distancia desde la estación, y el botón para darlo por marcado.
- **Brújula:** la del teléfono, corregida de norte magnético a norte del plano. Sin sensor o sin permiso, queda el minimapa con el norte arriba y el rumbo en texto.
- **Coordenadas:** solo trabajos en UTM con ITRF o WGS84. Con coordenadas locales o NAD27 no hay guía, y lo dice.
- **Sin señal:** sigue funcionando si el trabajo ya estaba abierto; lo marcado se guarda en el teléfono y se sube después.
- **Batería:** la pantalla se mantiene encendida mientras la guía está abierta; al cerrarla se apagan GPS y brújula.

**Fuera:** corregir el GPS con puntos conocidos, guiar por estacas vecinas, ubicar planos en coordenadas locales y abrir la herramienta desde cero sin señal.

**Lista cuando:** con ubicación y brújula simuladas, la flecha y la distancia coinciden con el cálculo, y un punto marcado sin conexión sube al volver. La prueba con sensores reales la hace el dueño.

## Fase 4: segunda etapa

- **Lotes:** cada polilínea cerrada puede ser un lote, con su número, superficie y medidas. Avisa de huecos y traslapes.
- **Revisión de lo marcado:** con el ángulo y la distancia medidos, dice cuánto mover la estaca adelante o atrás, y a la izquierda o derecha. Con tolerancia y reporte para imprimir.
- **Puntos calculados:** dividir una línea, intersecciones, paralelas, puntos sobre una curva y estacas testigo.
- **Ajuste a puntos conocidos:** mueve y gira el diseño sin deformarlo y muestra cuánto falla cada punto antes de aceptar.

**Lista cuando:** los lotes de un DXF real dan las mismas superficies que en CAD, y el movimiento de la estaca coincide con un cálculo aparte.

## En cada fase

- Pruebas unitarias, revisión a 1280 y 390 px en claro y oscuro, y `docs/checklist-regresion.md` al día.
- Al terminar, el texto de la fase se cambia por una nota corta de lo hecho.
