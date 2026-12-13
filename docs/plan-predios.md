# Plan: de la escritura al campo

Conecta RPP, ArMAPS y Notas de campo alrededor de un predio: leer la escritura, dibujarla, guardarla en un proyecto y salir a buscar sus mojoneras.

**Estado:** propuesto, falta aprobarlo. Toca los repos SHParro y JARVIS, con una rama `predios` en cada uno y un commit por fase.

| Fase | Resultado | Tamaño |
|---|---|---|
| 0 | Ejidos en ArMAPS | Hecha |
| 1 | Cálculo del predio: rumbos y distancias → polígono, cierre y área | Chica |
| 2 | Escritura y ArMAPS lado a lado | Grande |
| 3 | Respaldo de los datos de JARVIS | Chica |
| 4 | Mojoneras e "Ir a" en ArMAPS | Media |
| 5 | Proyecto común | Grande |

La escritura va antes que el proyecto porque ya es útil sola: mientras tanto, el trabajo se conserva como borrador en el navegador. El respaldo va antes de las mojoneras y del proyecto, que es cuando el servidor empieza a concentrar trabajo difícil de rehacer.

## Decisiones

Propuestas; corrige las que no te sirvan.

| Tema | Propuesta |
|---|---|
| Dónde vive la captura | En la herramienta del RPP, con un botón "Dibujar en el mapa". No es una herramienta nueva. |
| El mapa | ArMAPS completo dentro de un marco, con sus capas, KMZ y medición. No se hace un segundo mapa. |
| Lectura del PDF | Se teclea. No hay lectura automática: muchas escrituras son escaneos y un número mal leído pasa inadvertido. |
| Formas de captura | Cuatro, porque las escrituras traen de todo: coordenadas, rumbo y distancia, ángulo y distancia con una base, o a mano sobre el mapa. |
| Abrir otros PDF | Sí, también un PDF del equipo. Sirve para planos y para trabajar sin sesión del RPP. |
| PDF en el proyecto | No se guarda solo. Se guardan folio, partida y cuadro capturado; el PDF se vuelve a pedir al RPP. |
| Error de cierre | Se muestra y no se reparte: el polígono queda como dice la escritura. |
| Proyectos | Se amplían los de Notas de campo. Los que ya existen se conservan. |

**Por responder:** ¿a dónde va el respaldo: disco USB, otra PC de la red o una descarga manual?

## Fase 0: ejidos en ArMAPS (hecha)

Capa "Ejidos y comunidades certificados (2021)", en Divisiones. Sale del WMS de CONAFOR con datos del RAN, con contorno naranja y el nombre de cada núcleo desde zoom 12.

- Aparece desde zoom 8. Antes, la lista dice "Acércate": una imagen de todo el país no respondió en 60 s.
- Solo incluye núcleos certificados. Es una referencia, no un límite legal.
- La ficha al tocar un ejido (tipo, municipio, folio matriz) queda para la fase 4: CONAFOR bloquea esa consulta por CORS y tiene que pasar por JARVIS.

## Fase 1: cálculo del predio

Módulo `assets/js/core/traverse.js`, sin interfaz y con pruebas en `tests/`.

- **Coordenadas:** lista de vértices X/Y. Si además se teclean las distancias del cuadro, las compara con las calculadas y marca el lado que no coincide; casi siempre es un error de dedo.
- **Rumbo y distancia:** rumbo (`N 45°30'20" E`, con las variantes usuales al teclear) o azimut, más la distancia.
- **Ángulo y distancia:** ángulo interior en cada vértice, más una base que orienta todo: un lado con rumbo conocido o dos puntos con coordenadas. Se indica si el recorrido va a la derecha o a la izquierda, y se muestra también el cierre angular contra (n − 2) × 180°.
- **Salida:** vértices en UTM, error de cierre (en metros y como 1:N), perímetro, área plana, factor terreno/plano UTM y aviso si los lados se cruzan.
- **Lados curvos:** un lado puede ser un arco (radio y sentido), y el área lo toma en cuenta.
- **Comparación:** diferencia contra la superficie de la escritura, en m² y en porcentaje. Acepta m², hectáreas y la forma `12-34-56.78` (hectáreas-áreas-centiáreas).
- **Pruebas:** un cuadrado exacto, un predio irregular calculado aparte, uno que no cierra, rumbos en los cuatro cuadrantes, el mismo predio capturado de las tres formas con igual resultado, superficies en las tres formas y textos mal escritos.

## Fase 2: escritura y mapa lado a lado

### Pantalla

- **Computadora:** escritura a la izquierda; a la derecha, ArMAPS arriba y el cuadro de captura abajo. La división se puede mover.
- **Teléfono:** tres pestañas (Escritura, Cuadro, Mapa). Sirve para consultar; capturar es cómodo en computadora.

### Captura

1. Eliges cómo empezar, según lo que traiga la escritura:

   | La escritura trae | Empiezas con |
   |---|---|
   | Cuadro de construcción con coordenadas | Coordenadas |
   | Rumbos o azimuts con distancias | Rumbo y distancia |
   | Ángulos, distancias y una base | Ángulo y distancia |
   | Solo medidas y colindancias, o nada | A mano |

2. Tecleas en la misma hoja que ya usan TRAN-ALL y UTM (`createSheet`), con una columna de colindancia. También puedes pegar desde Excel.
3. El polígono se dibuja mientras escribes, y el lado de la fila activa se resalta en el mapa.
4. Una barra muestra cierre, área y diferencia contra la escritura. La superficie se propone con la del RPP (`SUP_REST`), y puedes cambiarla.

### Ubicarlo en el mapa

- **Con coordenadas:** indicas zona UTM y datum. ITRF92, ITRF2008 y WGS84 se dibujan directo: entre ellos la diferencia es de decímetros. NAD27 se transforma antes con TRANINV, como en TRAN-ALL.
- **Con rumbos o ángulos:** hace falta un punto de partida, que tecleas o marcas en el mapa. Después puedes mover y girar el polígono, porque el norte de la escritura puede ser magnético o astronómico. El giro aplicado siempre queda a la vista.

### A mano

Trazas el predio sobre el satélite con el mismo trazo de Medir. Para apoyarte en las medidas de la escritura:

- Tecleas la longitud de un lado y el siguiente vértice queda a esa distancia, en la dirección del cursor.
- Puedes forzar ángulo recto con el lado anterior.
- Cada lado muestra su longitud, para compararla con la escritura, y los vértices se pueden arrastrar.

El predio queda marcado como **aproximado** en la ficha y en el mapa: con solo medidas y sin ángulos, la forma la decides tú, no la escritura.

### Cómo se conecta

ArMAPS se abre dentro de la herramienta en modo compacto y recibe el polígono por `postMessage`, solo del mismo origen. Cuidado: esta segunda copia de ArMAPS no debe quedarse con el relieve que el CEM manda a la principal.

### Límites

- Las distancias se toman como de plano UTM, sin factor de escala ni de altura. La pantalla lo indica. Para ubicar el predio en el mapa basta, pero no para replantear: en la ciudad de Chihuahua (unos 1,400 m de altura) la diferencia entre terreno y plano UTM ronda 5 cm por cada 100 m.
- El borrador vive en el navegador (uno por folio) hasta la fase 5.

**Lista cuando:** un mismo predio, capturado por coordenadas, por rumbos y por ángulos, da el área y el cierre calculados aparte, cae donde debe en el mapa y sobrevive a recargar la página.

## Fase 3: respaldo

Hoy el repo no tiene ningún respaldo de `data/jarvis.db` ni de las fotos en `data/campo/`.

- Un script en JARVIS hace una copia consistente de la base (API de respaldo de SQLite, sin detener el servicio) y copia las fotos nuevas. Conserva las últimas 14 bases.
- Un temporizador de systemd lo corre cada noche. El dueño lo instala.
- La portada de JARVIS muestra la fecha del último respaldo y avisa si tiene más de 3 días.

**Lista cuando:** se restaura una copia en una carpeta aparte y se leen las notas y las fotos.

## Fase 4: mojoneras en ArMAPS

Capa "Mojoneras" con una sola lista guardada en JARVIS: se preparan en la computadora y se buscan con el teléfono. Cada mojonera lleva desde el principio un campo de proyecto vacío, para asignarla en la fase 5 sin rehacer nada.

- **De dónde salen:** de los vértices de un predio capturado, con un botón en Escrituras que crea todas, o una por una con coordenadas, un clic en el mapa o tu ubicación.
- **Datos:** nombre, coordenadas, estado (por buscar, encontrada, no encontrada) y una observación. El estado cambia el color y el símbolo.
- **Ir a:** usa el mismo seguimiento del minimapa de replanteo (`plan-replanteo.md`, fase 3), o lo crea si aún no existe. Sigue tu ubicación en vivo, traza la línea a la mojonera y muestra distancia, dirección (p. ej. "38 m al noreste") y la precisión del teléfono.
- **Precisión:** un teléfono da metros. Si la distancia es menor que esa precisión, dice "Estás dentro del margen del GPS; busca alrededor". No sirve para replantear.
- **Sin señal:** con ArMAPS ya abierto se siguen viendo mojoneras y distancia, aunque sin mapa de fondo nuevo. Los cambios de estado se guardan y se suben después, como en Notas de campo. Abrir la herramienta desde cero sin señal no se cubre.
- **Batería:** el seguimiento se apaga al cerrar "Ir a".
- **Ficha del ejido:** al tocar un núcleo agrario, muestra nombre, tipo, municipio y folio matriz, por una ruta nueva de JARVIS.

**Lista cuando:** con una ubicación simulada, distancia y dirección coinciden con el cálculo geodésico, y un cambio hecho sin conexión sube al volver.

## Fase 5: proyecto común

Un proyecto es la carpeta de un trabajo. Hoy solo contiene notas con foto; aquí también guarda lo que haces en las demás herramientas.

| Se guarda | Desde |
|---|---|
| Predios (cuadro, ubicación, folio, superficie) | Escrituras |
| Mediciones de distancia y área | ArMAPS |
| Archivos KMZ/KML | ArMAPS |
| Mojoneras | ArMAPS; las de la fase 4 se asignan a un proyecto |
| Trabajos de replanteo | Replanteo, si ya existe (`plan-replanteo.md`) |
| Notas con foto | Notas de campo, como hoy |

- **JARVIS:** una tabla nueva `proyecto_elementos` (id, proyecto, tipo, nombre, datos en JSON, fechas), ligada a `campo_proyectos`, con rutas para listar, guardar y borrar. Valida tipo y tamaño. Los KMZ se guardan como archivo, igual que las fotos.
- **Proyecto activo:** se elige una vez y lo comparten las herramientas. ArMAPS muestra el grupo "Mi proyecto" en el panel de capas, con interruptor por elemento.
- **Notas en el mapa:** las que tienen foto con ubicación aparecen como puntos y abren su nota.
- **Guardar es explícito:** nada entra al proyecto sin un botón "Guardar en el proyecto".
- **Borrar un proyecto** borra también lo nuevo. La confirmación dice cuántos predios, archivos y notas se pierden.
- **Sin JARVIS:** las herramientas funcionan como hoy, sin proyecto.

**Lista cuando:** un predio y un KMZ guardados en la computadora aparecen en ArMAPS desde otro navegador, y los proyectos que ya existían siguen completos.

## Fuera de este plan

- **Replanteo:** tiene su propio plan, `plan-replanteo.md`.
- **A futuro** (en `PENDING.md`): alturas con geoide y exportar a KML, DXF y CSV.
- **Sin planes por ahora:** planeación de sesiones GNSS, curvas de nivel y volúmenes.

## En cada fase

- Pruebas unitarias, revisión a 1280 y 390 px en claro y oscuro, y `docs/checklist-regresion.md` al día.
- Al terminar, el texto de la fase se cambia por una nota corta de lo hecho.
