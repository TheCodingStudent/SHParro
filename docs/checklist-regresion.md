# Checklist de regresión funcional

Inventario de lo que cada herramienta debe seguir haciendo después de cualquier cambio de interfaz. Prueba cada punto abriendo la herramienta directamente (`/tools/<id>/`) y desde la shell (`/#tool=<id>`). Prueba también dentro de JARVIS (`/shparro/`), donde las herramientas usan su API.

## Shell

- [ ] Carga el registro desde `tools.json`; si falla, usa el respaldo interno y avisa.
- [ ] `#tool=<id>` abre la herramienta al cargar la página; un id inexistente muestra un error.
- [ ] Búsqueda de herramientas con `Ctrl+K` / `⌘K` y cierre con `Escape`.
- [ ] Indicador de conexión online/offline que cambia en vivo.
- [ ] Abrir la herramienta en una pestaña nueva.
- [ ] Dentro de JARVIS aparece "Volver a JARVIS" en la barra lateral; fuera de JARVIS, no.
- [ ] El monitor del cuarto de JARVIS lista todas las herramientas con su icono SVG.

## Transformación INEGI (`tran-all`)

- [ ] Configuración obligatoria: marco origen, marco destino, zona UTM (11–16) y tipo de Z.
- [ ] Tabla editable ID / Este / Norte / Z: agregar fila, eliminar fila, limpiar, intercambiar Este/Norte.
- [ ] Pegar desde Excel varias filas y columnas a partir de la celda activa; detecta y omite encabezados.
- [ ] Números con coma o punto decimal y separadores de miles (`2,345,678.12`, `2.345.678,12`).
- [ ] El botón Transformar se habilita sólo con configuración completa y al menos un punto válido.
- [ ] Rutas: marcos iguales (sin consulta); NAD27↔ITRF92 (TRANINV por punto); ITRF92↔ITRF2008 (TRANITRF por lote + ZIP); NAD27↔ITRF2008 (encadenado).
- [ ] Dentro de JARVIS, el ZIP de TRANITRF se descarga por `/api/inegi/tranitrf/descarga`.
- [ ] TRANITRF exige altura elipsoidal; con otro tipo de Z muestra el error.
- [ ] Reintento único de TRANINV y tiempo máximo de 30 s por solicitud.
- [ ] Resultados con estado y advertencia por punto; mensajes del proceso.
- [ ] Copiar resultados para Excel (con encabezados) y generar reporte HTML en una pestaña nueva (al imprimir o guardar como PDF: hoja horizontal, sin botón, con las 9 columnas completas y los encabezados en cada página).

## Conversor UTM (`utm-converter`)

- [ ] Modos UTM → geográficas y geográficas → UTM.
- [ ] Datum de origen WGS84, NAD27 (Clarke 1866), ITRF92, ITRF2008, ITRF2014 con ficha descriptiva.
- [ ] Conversión individual con 6 decimales y salida DMS; zona y hemisferio.
- [ ] Formatos geográficos DD, DMS y DMM.
- [ ] Validaciones: zona 1–60, latitud −80°–84°, longitud dentro de la zona.
- [ ] Hoja de coordenadas: pegar desde Excel, intercambiar columnas, limpiar, convertir hoja.
- [ ] Copiar resultados (TSV) y descargar CSV con BOM.

## Consulta CEM (`cem-elevation`)

- [ ] **Visor de relieve** (pestaña por defecto): mapa de color del CEM; al pasar el mouse (o tocar, en móvil) muestra elevación y coordenadas; leyenda con min/max de la vista y la resolución usada. En CDMX el valor bajo el cursor coincide con la consulta puntual (**2229 m**).
- [ ] El relieve calza con el mapa base a zoom amplio (p. ej. la costa del Golfo), no solo en CDMX; el agua queda transparente (sin dato).
- [ ] Dentro de JARVIS, el relieve llega por `/api/inegi/cem/relieve` con `Content-Encoding: gzip`, y reabrir la misma vista no lo descarga. Si esa ruta falla, se pide directo a INEGI y el mapa se ve igual. Aplica también a ArMAPS (relieve recibido y perfil).
- [ ] Selector de resolución (Auto/15…120) y opacidad; al mover/zoom se recarga (con "cargando" y cancelando la petición anterior).
- [ ] **Carta 5 m**: en Cartas, "Ver esta carta de 5 m en el visor" (dentro de JARVIS) la pinta remapeada (envolvente con esquinas transparentes por el giro UTM); también se puede cargar un `_b.zip` local (solo BIL `_b`, no `_as`/`_gr`; sin JARVIS). "Volver al CEM nacional" regresa al WCS. Reabrir la misma carta no la vuelve a descargar. El modelo de terreno (MDT) también funciona. En iOS, el selector permite elegir el `.zip` (MIME en `accept`; probar en el iPhone).
- [ ] **Mandar a ArMAPS** manda la vista WCS (bbox) o la carta (clave) al visor de ArMAPS.
- [ ] **Mi ubicación**: pide permiso, centra el visor, deja el pin con elevación, coordenadas, UTM y "Mi ubicación · ±N m", y dibuja el círculo de precisión. Si hay una carta abierta y la ubicación cae fuera, vuelve al CEM nacional. Permiso denegado: mensaje legible.
- [ ] **Caché de cartas** (IndexedDB `SHParroCartas`): una carta ya descargada se abre sin pedirla a JARVIS, también tras recargar y en ArMAPS (aun sin JARVIS). "Borrar caché (N · X MB)" aparece solo si hay cartas y las borra.
- [ ] Cartas 1:10,000 (dentro de JARVIS): clave de 8 caracteres (`E14A39F2`), modelo (MDS/MDT), resolución (5 m / 1.5 m); lista de productos con un botón por formato (BIL, ASCII, GRID) que descarga el ZIP. Fuera de JARVIS: error legible y enlace al catálogo oficial.
- [ ] Consulta puntual WCS con resolución 15–120 m; valida cobertura de México; muestra elevación y enlace al raster. Un punto sobre el mar (nodata = 32767) dice "sin elevación válida", no reporta 32767 m.
- [ ] Consulta masiva: pegar lat/lon desde Excel, consultar (CEM 15 m), copiar resultados y descargar CSV.

## ArMAPS (`armaps`)

- [ ] Mapa Leaflet centrado en México (centro distinto en móvil) con escala métrica.
- [ ] Mapas base: calles, claro, oscuro, satélite, topográfico, relieve.
- [ ] Capas WMS de INEGI, CONABIO, NASA GIBS (WMS con fecha de ayer) y terrestris; capa WMTS de GIBS.
- [ ] **Ejidos y comunidades** (Divisiones): por debajo de zoom 8 dice "Acércate" y no pide imágenes; desde zoom 8 se ve el contorno naranja y desde zoom 12 el nombre del núcleo.
- [ ] Catálogo dinámico de Mapa Digital v6.1 desde GetCapabilities (por `/api/inegi/mdm61/capacidades` dentro de JARVIS), con estado del servicio. Reabrir ArMAPS antes de 6 h no lo descarga otra vez.
- [ ] Estado por capa: cargando / visible / sin respuesta (reintento a los 15 s).
- [ ] Búsqueda de capas por nombre, fuente, grupo, tipo de servicio y palabras clave (sin acentos).
- [ ] Búsqueda de lugares con Nominatim (México) y vuelo al resultado.
- [ ] Zoom, ubicación GPS con círculo de precisión y mensajes de error de permisos.
- [ ] Coordenadas del cursor (lat/lon) en EPSG:4326.
- [ ] Geodesia → RGNA · INEGI: 31 estaciones vigentes (28 INEGI + 3 cooperativas: IIEG, IMIP, IMIE) y 2 históricas (ICMX, CULC), con forma distinta para cada tipo y código visible desde el zoom 7.
- [ ] La leyenda dice **ITRF2008 · época 2010.0** y si los datos vienen de INEGI en vivo o de la copia local (`rgna-snapshot.json`, se usa si INEGI no responde).
- [ ] Buscar "COL2" o "colima" en el buscador de capas lista la estación; al elegirla enciende la capa, vuela a ella y abre la ficha.
- [ ] Ficha: marco y época en el bloque de coordenadas, copia con marco y época, avisos (COL2 y MEXI: sismo; IGDL: reubicación de ICMX), equipo, dos fotos, log IGS con historial y XYZ aproximada rotulada como no oficial, fuentes.
- [ ] Dentro de JARVIS la ficha muestra la ventana de días RINEX del portal y sus avisos (UQRO); fuera de JARVIS explica que hace falta JARVIS y deja el enlace al portal. **Pendiente:** probarlo con JARVIS real (Caddy + uvicorn), no solo con la respuesta simulada.
- [ ] La estación seleccionada no queda tapada por la ficha (derecha en escritorio, hoja inferior en móvil); `Escape` la cierra.
- [ ] Mis archivos: cargar KMZ o KML (arrastrar o elegir) dibuja puntos/líneas/polígonos con sus colores, sobre los WMS (p. ej. encima de MODIS), y encuadra el mapa al dato.
- [ ] Un KML con un punto en las coordenadas de COL2 cae sobre el marcador RGNA COL2 (sin invertir lon/lat).
- [ ] El archivo aparece en "Activas" con "ir a" (vuela a sus límites) y quitar; al quitarlo desaparece del mapa.
- [ ] Popup con nombre, descripción (solo texto, sin HTML) y ExtendedData; un KMZ con `<description>` que traiga `<script>`/`onerror` **no** ejecuta nada.
- [ ] El popup se lee en los dos temas y no queda bajo la barra de búsqueda.
- [ ] KMZ con GroundOverlay o NetworkLink: aviso de que no se dibuja, sin romper el resto.
- [ ] En iOS, el selector permite elegir KMZ (requiere los MIME en `accept`; probar en el iPhone).
- [ ] **Relieve del CEM** mandado desde la herramienta CEM: aparece como capa "Relieve/Carta CEM" en pane propio (bajo los WMS y los archivos), con elevación bajo el cursor en la barra de coordenadas; "ir a", quitar y opacidad funcionan aun mientras carga (no rompe).
- [ ] **Medir** (regla), modo Distancia: clic/toque pone vértices, doble clic sobre el último o «Terminar» cierra; rótulo por tramo y total geodésico GRS80 (m o km); Deshacer, Continuar, Copiar (TSV por tramo), borrar. `Escape` termina y luego cierra; la línea queda en el mapa. Medir y Perfil se excluyen entre sí.
- [ ] **Medir**, modo Área: con 3 o más vértices da el área geodésica GRS80 (m² bajo 1 ha, ha hasta 10,000 ha, luego km²), los m² completos y el perímetro. Se cierra con clic en el primer vértice, doble clic o «Terminar»; con 2 vértices el doble clic no borra nada. Cambiar entre Distancia y Área conserva los vértices. Si el contorno se cruza, avisa y no da área. Copiar da lados, perímetro y área en m² y ha.
- [ ] **Perfil de terreno**: el alineamiento (solo tangentes, cuadrícula UTM de la zona del primer PI) muestra cadenamientos `0+000` perpendiculares al eje, nunca de cabeza, con intervalo automático por zoom (10, 20, 50, 100, 200, 500, 1000 m) o fijo; el final lleva su cadenamiento exacto (`2+617.37`). Aviso si sale de la zona UTM.
- [ ] Al terminar el trazo aparece el panel inferior con la fuente ("Carta LiDAR 5 m" si una carta cargada cubre toda la línea; si no, "CEM 15 m (WCS INEGI)", o 30/60 m con aviso en líneas muy largas), estadísticas (longitud, mín./máx., desnivel, ascenso/descenso, pendiente máx.), rejilla, cadenamientos del eje X (el intervalo fijo de la planta, o en Auto uno según la longitud), PI rayados y `V n×`.
- [ ] Exageración Auto (ajusta el relieve) o 1/2/5/10/20× (si no cabe, la gráfica crece y se desplaza en vertical). CSV con cadenamiento, distancia, E/N, zona, lat/lon y elevación. Plegar el panel baja coordenadas, leyenda y escala con él.
- [ ] Station tracker: cerca del eje en planta (≤ 24 px) muestra `Est. · Desv. Der./Izq. · Elev.` y mueve el cursor del perfil; sobre el perfil mueve el punto en planta. En táctil, tocar o arrastrar en horizontal sobre el perfil lo mueve.
- [ ] Arrastrar un PI recalcula longitud, cadenamientos y perfil al soltar; cargar o quitar una carta 5 m vuelve a pedir el perfil. Sin datos (fuera del CEM) muestra huecos y el aviso.

## Notas de campo (`field-notes`)

- [ ] Datos en IndexedDB `SHParroFieldNotes` v1 (stores `projects` y `notes`) y proyecto activo en `localStorage["shparro.activeFieldProject"]`. **No cambiar estos nombres**: conservan los datos existentes.
- [ ] Proyecto por defecto "Proyecto de campo"; crear, renombrar (2–80 caracteres) y eliminar proyecto con sus notas.
- [ ] Sin IndexedDB: modo de sesión con aviso de error.
- [ ] Nota: título obligatorio, categoría, descripción, al menos una imagen.
- [ ] Al adjuntar imágenes se pide la ubicación una vez por sesión; si falla, permite continuar sin coordenadas o cancelar.
- [ ] Imágenes: vista previa, coordenadas y precisión, reordenar (botones y arrastre) y eliminar.
- [ ] Editar, cancelar edición y eliminar nota con confirmación.
- [ ] Dentro de JARVIS: el estado dice "Guardado en JARVIS" y las notas aparecen en otro dispositivo.
- [ ] Sin conexión: la nota se guarda como "Pendiente de subir a JARVIS" y se sube sola al volver la señal.
- [ ] Notas creadas antes en el dispositivo: aparece el aviso "Subir a JARVIS" y, al usarlo, pasan con su proyecto y fotos.

## Extractor de tablas (`table-extract`)

- [ ] Añadir PDFs y carpetas; omite duplicados (nombre + tamaño + fecha) y marca los PDFs ilegibles.
- [ ] Lista de documentos y miniaturas de páginas; seleccionar documento y página.
- [ ] Visor con página anterior/siguiente y zoom 50 %–250 %.
- [ ] Plantillas: carga inicial de `templates.json`, importar JSON (arreglo o `{plantillas: []}`), descargar JSON, asignar plantilla a la página activa.
- [ ] Estado de página: sin plantilla / plantilla asignada.

## Cielo GNSS (`gnss-sky`)

- [ ] Pide la ubicación del dispositivo; con permiso muestra "Mi ubicación (±N m)". Sin permiso usa Chihuahua, Chihuahua y lo indica con el borde ámbar y el texto de "Sistemas".
- [ ] El menú de ubicación cambia a "JARVIS (servidor)" (solo dentro de JARVIS) o a un punto tocado en el globo.
- [ ] Los 4 sistemas se distinguen por forma, color y prefijo (● G, ▲ R, ◆ E, ■ C) en el globo, el cielo, los chips y las gráficas.
- [ ] Dentro de JARVIS, las imágenes de la Tierra llegan por `/api/espacio/tierra/...` y no se descargan al reabrir; fuera de JARVIS llegan directo de la NASA.
- [ ] Los filtros de sistema cambian el globo, el cielo, el DOP y el pronóstico.
- [ ] La máscara (10°, 15° o 20°) cambia los visibles, el DOP y el pronóstico.
- [ ] El deslizador mueve el globo, el cielo, el DOP y el cursor de las gráficas; "Ahora" vuelve al tiempo real.
- [ ] Tocar un satélite abre su ficha y dibuja su órbita; Esc la cierra.
- [ ] Avisos GPS: muestra los PRN fuera de servicio y los excluye del DOP.
- [ ] Clima espacial: riesgo RTK, gráfica de Kp con el pronóstico rayado.
- [ ] "Desde JARVIS" compara el PDOP del servidor con el tuyo.
- [ ] Fuera de JARVIS: carga las órbitas de CelesTrak y el Kp de NOAA directo, y explica que no hay avisos.
- [ ] **Pendiente:** el PDOP y los visibles coinciden con Trimble GNSS Planning Online para el mismo punto y fecha.
- [ ] **Pendiente:** en el iPhone, el globo se mueve con fluidez y el permiso de ubicación funciona en Safari dentro de la shell.

## Visor de escrituras RPP (`rpp`)

- [ ] Fuera de JARVIS: muestra el aviso "necesita JARVIS" y oculta el login.
- [ ] Dentro de JARVIS: login con usuario y contraseña; error del RPP legible y permanece en la pantalla de acceso; "Sesión iniciada" al entrar.
- [ ] Búsqueda por folio real (solo numérico); 404 → "No se encontró el folio real N".
- [ ] Ficha del inmueble: campos destacados (domicilio, superficie con unidad, inscripción, libro, sección, partida, vigente/vendido/tiene agregado) y "Ver todos los campos". `M²` se ve bien (no mojibake).
- [ ] "Ver agregado" se desactiva si el predio no tiene agregado (`TIENE_AGREGADO != "S"`).
- [ ] Visor pdf.js: agregado e inscripción con páginas (anterior/siguiente), zoom, descargar y cerrar.
- [ ] Si la sesión del RPP caduca (401), vuelve al login con aviso.
- [ ] Solo un predio a la vez: no hay descarga en lote (no se replica `main.py`).
