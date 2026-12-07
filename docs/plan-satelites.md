# Plan: herramienta "Cielo GNSS" (dashboard de satélites)

Fecha: 2026-12-06 · Estado: **implementado** (fases 1–5). Quedan verificaciones manuales, marcadas como pendientes.

Dashboard para planear y entender el trabajo GNSS en campo: un globo 3D de la Tierra al centro, rodeado de paneles flotantes con la estética de **visionOS** (Apple Vision Pro).

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Dónde vive | Herramienta de SHParro: `tools/gnss-sky/` (id `gnss-sky`), categoría "Geodesia y coordenadas". |
| Enfoque | GNSS y topografía. |
| Sistemas | Solo los 4 principales: **GPS, GLONASS, Galileo y BeiDou**. Sin QZSS ni SBAS. |
| Ubicación | **La del dispositivo que abre la herramienta** (GPS del teléfono o la computadora). Si no la comparte: Chihuahua, Chihuahua (28.6353, -106.0889). |
| Vista del servidor | Un apartado adicional calcula lo mismo para la ubicación de JARVIS (la ciudad configurada en el pizarrón), para comparar. |
| Máscara de elevación | 15° por defecto (ajustable a 10° o 20°). |
| Imágenes de satélite | Solo como textura del globo (mosaico diario de NASA GIBS). Sin panel de imágenes. |
| Diseño | Inspirado en visionOS: ventanas de vidrio flotando sobre una escena, no estética holográfica. |
| Excluido | Catálogo y metadatos, lanzamientos, fuentes que piden clave y datos de la futura estación CORS. |

## Qué responde la herramienta

1. **¿Dónde están ahora los satélites?** En el globo, en tiempo real, con los 4 sistemas visualmente distintos.
2. **¿Cuántos veo desde aquí y con qué geometría?** La vista del cielo (*sky plot*) y el DOP actual (GDOP, PDOP, HDOP y VDOP).
3. **¿A qué hora conviene medir?** El pronóstico de 24 h de satélites visibles y de PDOP por sistema, con ventanas buenas, aceptables y malas.
4. **¿Hay satélites fuera de servicio?** Los avisos vigentes (NANU de GPS). Los satélites afectados se excluyen del DOP.
5. **¿El clima espacial afectará mi RTK?** Kp observado y pronosticado, viento solar y escalas de NOAA, resumidos en un indicador de riesgo.
6. **¿Y desde JARVIS?** Lo mismo calculado para la ubicación del servidor.

## Cómo distinguir los sistemas

Cada sistema tiene **color, forma y prefijo**. Así no se depende solo del color, cosa importante para quien distingue mal los colores, y se reconocen igual en el globo, en el cielo y en las gráficas.

| Sistema | Prefijo (RINEX) | Forma | Color (por validar en la fase 4) |
|---|---|---|---|
| GPS | G | círculo ● | azul |
| GLONASS | R | triángulo ▲ | rojo |
| Galileo | E | rombo ◆ | ámbar |
| BeiDou | C | cuadrado ■ | verde azulado |

Los satélites fuera de servicio se dibujan huecos o tachados y con texto "fuera de servicio" en su ficha.

## Fuentes de datos (todas públicas y sin clave)

| Dato | Fuente | Caché en JARVIS |
|---|---|---|
| Elementos orbitales GP (JSON) | CelesTrak `gp.php?GROUP=gps-ops`, `glo-ops`, `galileo`, `beidou` | 6 h (política de uso de CelesTrak); si la fuente falla se sirve la última copia |
| NANU y estado de GPS | NAVCEN (USCG) | 1 h |
| Kp, viento solar, escalas y alertas | NOAA SWPC (`services.swpc.noaa.gov/products/...`, JSON) | 10 min |
| Ubicación del servidor | Ajustes de JARVIS (la ciudad del pizarrón) | — |
| Textura del globo | NASA GIBS: imagen global diaria (WMS, EPSG:4326) | Caché del navegador |

Todo se consulta a través de JARVIS en `/api/espacio/...`, con el mismo patrón que `/api/inegi/...`. Así se evitan los problemas de CORS, se respetan los límites de cada fuente y el teléfono descarga lo mínimo. Fuera de JARVIS la herramienta funciona con lo que las fuentes permitan directamente.

## Cálculo en el dispositivo

- **SGP4** con `satellite.js`: posición de cada satélite (unos 120) en cada cuadro.
- **Azimut y elevación** desde la ubicación del dispositivo, con la máscara de elevación aplicada.
- **DOP** con la matriz de geometría de los satélites visibles y saludables. Se puede filtrar por sistema (por ejemplo, solo GPS + GLONASS, si el receptor no rastrea Galileo).
- **Pronóstico:** muestreo cada 5 min durante 24 h, en segundo plano para no trabar la interfaz.
- **Validación:** comparar con Trimble GNSS Planning Online para el mismo punto y fecha. Con TLE se esperan diferencias pequeñas; la herramienta aclara que sirve para planear, no para posicionar.

## Diseño: inspiración visionOS

- **Escena:** fondo espacial oscuro con la Tierra al centro (textura GIBS del día, terminador día/noche y atmósfera suave).
- **Ventanas de vidrio:** paneles translúcidos con desenfoque del fondo (`backdrop-filter`), bordes con un brillo sutil arriba, esquinas muy redondeadas (unos 24–32 px) y sombra suave que da profundidad.
- **Ornamentos:** barras flotantes en forma de píldora bajo o al lado de las ventanas (selector de sistemas, máscara y deslizador de tiempo), como los controles de visionOS.
- **Tipografía:** la del sistema (SF Pro en Apple, Segoe en Windows) en pesos medios, con jerarquía clara y números tabulares para los datos.
- **Interacción:** al pasar el puntero o tocar, la ventana se aclara y se eleva un poco. Las transiciones son de escala y opacidad.
- **Accesibilidad:** el texto esencial se dibuja sobre vidrio con suficiente opacidad para superar 4.5:1. `prefers-reduced-motion` detiene la rotación automática y las animaciones. Todos los estados llevan texto.
- **Tema:** la escena es oscura siempre (es "el espacio"); el vidrio se adapta al tema de SHParro solo en tonos y acentos.
- **Gráficas:** se diseñan siguiendo la skill de visualización de datos.

### Estructura

```
Escritorio                                                    Móvil
┌──────────────────────────────────────────────────────────┐  ┌───────────────┐
│ ( Cielo GNSS · 📍 Mi ubicación ▾ · ±15° )   ← ornamento   │  │ ( ornamento ) │
│ ┌─────────────┐                          ┌─────────────┐ │  │               │
│ │ Sistemas    │                          │ Cielo       │ │  │    🌍 globo    │
│ │ Avisos      │        🌍 Tierra 3D       │ DOP actual  │ │  │               │
│ └─────────────┘   (satélites y órbitas)  └─────────────┘ │  ├───────────────┤
│ ┌─────────────┐                          ┌─────────────┐ │  │ Cielo · DOP   │
│ │ Clima esp.  │                          │ Pronóstico  │ │  │ Pronóstico    │
│ └─────────────┘                          │ 24 h        │ │  │ Sistemas      │
│                                          └─────────────┘ │  │ Avisos        │
│        ( ●G ▲R ◆E ■C · ⏵ ahora ━━━━━○━━━ +24 h )          │  │ Clima         │
└──────────────────────────────────────────────────────────┘  │ Servidor      │
                                                              └───────────────┘
```

- **Selector de ubicación** (ornamento superior): "Mi ubicación" (GPS), "JARVIS (servidor)" o un punto elegido tocando el globo.
- **Ficha de satélite:** al tocarlo se ve sistema, PRN, elevación, azimut, altitud y estado.

## Fases

### Fase 1: datos (JARVIS) ✅ completada

- [x] Verificación de fuentes (2026-12-06):
  - **CelesTrak, NOAA SWPC y NASA GIBS** responden con `Access-Control-Allow-Origin: *`. El navegador puede usarlos directo si JARVIS no está.
  - **NAVCEN** no permite CORS: solo por JARVIS. Se usa `current_opsadvisory.oa1`, un texto estable con los PRN activos y los avisos vigentes y pronosticados. También existen `current_nanu.nnu` y `current_sof.sof` (XML histórico).
  - **Textura:** `VIIRS_NOAA20_CorrectedReflectance_TrueColor` (WMS EPSG:4326, imagen global de 2048×1024). MODIS Terra llega vacía. En invierno el polo norte sale negro por la noche polar; en la fase 3 se rellena con `BlueMarble_NextGeneration`.
  - **PRN:** los nombres de CelesTrak traen el PRN en GPS (`PRN 22`) y BeiDou (`C09`), pero no en Galileo (`GSAT0101`) ni en GLONASS (`COSMOS 2433 (720)`). La fase 2 necesita una tabla de correspondencia (número de catálogo NORAD → PRN o slot), tomada de una fuente oficial (GSC Europa e IAC) y verificada.
- [x] `GET /api/espacio/elementos`: 4 sistemas (GPS 32, GLONASS 28, Galileo 32, BeiDou 37), caché de 6 h y respaldo con la última copia.
- [x] `GET /api/espacio/avisos`: PRN activos, avisos (NANU, PRN, tipo, inicio, fin y sección) y lista de PRN fuera de servicio en este momento. Caché de 1 h.
- [x] `GET /api/espacio/clima`: Kp de las últimas 72 h, pronóstico, escalas R/S/G, viento solar, alertas de 24 h y `riesgo_rtk` (bajo, moderado, medio o alto, según el Kp máximo de las próximas 24 h). Caché de 10 min.
- [x] `GET /api/ajustes/ubicacion`: ubicación del servidor.
- [x] Pruebas de los endpoints (la segunda llamada, ya en caché, tarda unos 80 ms) y documentación en `CLAUDE.md` de JARVIS.

### Fase 2: motor de cálculo ✅ completada

- [x] `satellite.js` 7.2.0: copia local reducida en `vendor/satellite/` (solo SGP4 y transformaciones, sin el módulo WASM).
- [x] PRN de los 4 sistemas: JARVIS anota cada elemento con su PRN vigente, tomado de los metadatos de satélites del IGS (`igs_satellite_metadata.snx`, caché de 24 h). 128 de 129 satélites tienen PRN; el que no lo tiene se muestra como "sin PRN asignado" y no se usa en el DOP.
- [x] `orbits.js`: SGP4, azimut y elevación, DOP con un término de reloj por sistema, bandas de PDOP y pronóstico.
- [x] Pronóstico de 24 h cada 5 min en `forecast-worker.js` (unos 160 ms, fuera del hilo principal).
- [x] Prueba con los elementos reales: en Chihuahua y Ciudad Juárez, 7–8 satélites por sistema sobre 15°, PDOP ≈ 1.15 con los 4 sistemas y 3–5 solo con GPS; altitud de GPS ≈ 20 200 km.
- [ ] **Pendiente (manual):** comparar con Trimble GNSS Planning Online para el mismo punto y fecha.

### Fase 3: globo ✅ completada

- [x] `globe.gl` 2.46.2, copia local en `vendor/`. Satélites como elementos HTML con la forma y el color de su sistema; los que están detrás de la Tierra se atenúan.
- [x] Textura: VIIRS NOAA-20 del día anterior, con mezcla suave sobre Blue Marble (relieve y batimetría) donde VIIRS no tiene datos (noche polar o franjas sin pasada).
- [x] Ubicación con un anillo pulsante; órbita del satélite seleccionado; giro automático que se detiene al tocar el globo.
- [x] Pausa cuando la pestaña no está visible; `prefers-reduced-motion` desactiva el giro y los anillos.
- [ ] **No incluido:** el terminador día/noche (globe.gl no lo trae y requiere un shader propio). Queda como mejora opcional.

### Fase 4: paneles y ornamentos ✅ completada

- [x] Material de vidrio estilo visionOS (`gnss-sky.css`): ventanas translúcidas con desenfoque, borde iluminado arriba y esquinas de 28 px; ornamentos en forma de píldora.
- [x] Ventanas:
  - **Sistemas:** visibles por sistema y total activo.
  - **Avisos GPS:** NANU vigentes y PRN fuera de servicio, excluidos del DOP.
  - **Clima espacial:** riesgo RTK, gráfica de Kp observado y pronosticado, viento solar y escalas NOAA.
  - **Cielo:** gráfica polar, PDOP grande con su banda, y HDOP, VDOP y GDOP.
  - **Próximas 24 h:** resumen en texto, PDOP con bandas rotuladas y satélites por hora apilados por sistema.
  - **Desde JARVIS:** comparación del PDOP del servidor contra el tuyo.
- [x] Ornamentos:
  - selector de ubicación: GPS del dispositivo, ubicación de JARVIS o un punto tocado en el globo;
  - máscara de 10°, 15° o 20°;
  - filtros por sistema, que cambian el globo, el cielo, el DOP y el pronóstico;
  - deslizador de tiempo de 24 h y botón "Ahora".
- [x] Ficha del satélite al tocarlo en el globo o en el cielo.
- [x] Gráficas según la skill de visualización: un solo eje por gráfica (PDOP y conteos van separados), bandas con etiqueta, tooltips y una tabla oculta para lectores de pantalla. Colores de los sistemas validados con el script de la skill (ΔE normal ≥ 17; daltonismo 6.1, permitido gracias a la forma).

### Fase 5: cierre ✅ completada

- [x] Versión móvil: globo arriba (52 % de la pantalla), ventanas apiladas debajo y ornamento inferior en un solo renglón.
- [x] Registro en `tools.json` y en el respaldo de `shell.js`; icono `satellite` en el sprite.
- [x] Documentación (`README.md`, `project-context.md`, `checklist-regresion.md`) y capturas de validación en escritorio y móvil.
- [ ] **Pendiente (manual):** probar el rendimiento del globo en el iPhone y el permiso de ubicación desde Safari dentro de la shell.
## Riesgos

- **Rendimiento del globo en el iPhone:** se limita el número de órbitas y se pausa la animación cuando la pestaña no está visible.
- **Precisión del TLE:** basta para planear, no para posicionar. La herramienta lo aclara.
- **Formatos de NAVCEN poco estables:** si la lectura falla, el panel lo dice en lugar de mostrar datos dudosos.
- **Indicador de riesgo RTK:** orientativo, basado en las escalas de NOAA (G1–G5).
- **Permiso de ubicación:** si el usuario lo niega, se usa Chihuahua y se indica claramente que no es su posición.
