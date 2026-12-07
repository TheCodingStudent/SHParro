# Plan: herramienta "Cielo GNSS" (dashboard de satélites)

Fecha: 2026-12-06 · Estado: **propuesta, pendiente de aprobación**

Dashboard de satélites para planear y entender el trabajo GNSS en campo. Un globo 3D holográfico al centro, rodeado de paneles de datos al estilo JARVIS.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Dónde vive | Herramienta de SHParro: `tools/gnss-sky/` (id `gnss-sky`), categoría "Geodesia y coordenadas". |
| Enfoque | GNSS y topografía. |
| Vista | Globo 3D como pieza central, rodeado de paneles, con estética holográfica. |
| Datos incluidos | Órbitas y posición en tiempo real; estado de las constelaciones GNSS; clima espacial (solo fuentes sin clave); imágenes de satélite. |
| Datos excluidos | Catálogo y metadatos de satélites, lanzamientos, fuentes que piden clave (como NASA DONKI) y cualquier dato de la futura estación CORS propia. |

## Qué responde la herramienta

1. **¿Dónde están ahora los satélites GNSS?** El globo muestra GPS, GLONASS, Galileo y BeiDou en tiempo real; QZSS y SBAS son opcionales.
2. **¿Cuántos veré desde mi punto, y con qué geometría?** La vista del cielo (*sky plot*) y el DOP actual para la ubicación del levantamiento.
3. **¿A qué hora conviene medir?** El pronóstico de 24 h de satélites visibles y de PDOP, con las ventanas buenas y malas marcadas.
4. **¿Hay satélites fuera de servicio?** Los avisos vigentes (NANU de GPS) y los satélites marcados como no saludables.
5. **¿El clima espacial afectará mi RTK?** Índice Kp observado y pronosticado, viento solar y alertas, resumidos en un indicador de riesgo.
6. **¿Cómo se ve la Tierra hoy?** Imagen reciente del satélite GOES sobre México y la Tierra completa de NASA EPIC.

## Fuentes de datos (todas públicas y sin clave)

| Dato | Fuente | Frecuencia y caché en JARVIS |
|---|---|---|
| Elementos orbitales GP de las constelaciones GNSS (JSON) | CelesTrak `gp.php?GROUP=gps-ops`, `glo-ops`, `galileo`, `beidou`, `sbas`, `qzss` | Caché de 4–6 h, conforme a la política de uso de CelesTrak |
| Estado de GPS y NANU vigentes | NAVCEN (USCG): avisos y archivo de satélites fuera de servicio | Caché de 1 h |
| Avisos de Galileo (NAGU) y estado de GLONASS y BeiDou | GSC Europa, IAC, CSNO | Por verificar en la fase 1; se incluyen si tienen un formato legible por máquina |
| Kp observado y pronosticado, viento solar, flujo F10.7, escalas y alertas NOAA | NOAA SWPC (`services.swpc.noaa.gov/products/...`, JSON) | Caché de 5–15 min |
| Imagen GOES-East (GOES-19) de México | NOAA (imágenes CDN) | Caché de 10 min |
| Tierra completa del día | NASA EPIC (`epic.gsfc.nasa.gov/api`, sin clave) | Caché de 6 h |
| Textura del globo | NASA GIBS (mosaico diario, ya lo usa ArMAPS) | Teselas en caché del navegador |

- **Proxy y caché en JARVIS:** `/api/espacio/...`, con el mismo patrón que `/api/inegi/...`. Evita problemas de CORS, respeta los límites de las fuentes y hace que el iPhone descargue lo mínimo.
- **Fuera de JARVIS:** la herramienta intenta las fuentes directo. Las que no permitan CORS se marcan como no disponibles.
- **Pendiente de verificar en la fase 1:** el formato exacto de cada fuente y si permite CORS. Las búsquedas encontraron las rutas, pero no confirmaron sus esquemas.

## Cálculo en el navegador

Para no cargar la laptop JARVIS (4 GB), todo el cálculo se hace en el dispositivo:

- **Propagación SGP4** con `satellite.js`: posición de cada satélite, unos 120 en total, cada segundo.
- **Azimut y elevación** desde la ubicación del usuario, con una máscara de elevación configurable (10°, 15° o 20°).
- **DOP (GDOP, PDOP, HDOP y VDOP)** a partir de la geometría de los satélites visibles; solo los saludables según los avisos.
- **Pronóstico de 24 h:** muestreo cada 5 min de satélites visibles y PDOP, por constelación. Las ventanas se marcan buenas con PDOP menor que 2, aceptables entre 2 y 4, y malas por encima.
- **Validación:** comparar el número de visibles y el DOP con una herramienta de referencia (por ejemplo, Trimble GNSS Planning Online) para el mismo punto y fecha. Diferencias pequeñas son normales: el TLE es menos preciso que las efemérides.

## Diseño

### Estructura (escritorio)

```
┌───────────────────────────────────────────────────────────────────────────┐
│  CIELO GNSS · 📍 19.4326, -99.1332 · máscara 15° · 20:45 local      [⚙]  │
├────────────────┬──────────────────────────────────────┬───────────────────┤
│ CONSTELACIONES │                                      │ CIELO (sky plot)   │
│ GPS     31/32  │                                      │   ·  ✦   ·         │
│ GLONASS 22/24  │          🌐 GLOBO HOLOGRÁFICO        │ ✦   ⊕    ✦        │
│ Galileo 24/28  │   órbitas, satélites en vivo,       │   ✦   ·            │
│ BeiDou  44/48  │   tu ubicación y su horizonte       │ PDOP 1.4 · 27 sat  │
├────────────────┤                                      ├───────────────────┤
│ AVISOS (NANU)  │                                      │ VENTANAS 24 h      │
│ G14 fuera...   │                                      │ ▂▃▅▇█▇▅▃▂ PDOP     │
├────────────────┴───────────────────┬──────────────────┴───────────────────┤
│ CLIMA ESPACIAL  Kp ▁▂▃▅▃ · riesgo RTK: BAJO │ IMAGEN DEL DÍA (GOES / EPIC) │
└────────────────────────────────────────────┴───────────────────────────────┘
```

- **Móvil (iPhone):** el globo arriba, a media pantalla, y los paneles abajo como tarjetas apiladas: primero cielo y DOP, después ventanas, constelaciones, avisos, clima espacial e imagen.
- **Interacción:**
  - Tocar un satélite muestra su ficha: sistema, PRN, elevación, azimut y estado.
  - La ubicación se toma del GPS del dispositivo, se escribe a mano o se elige tocando el globo.
  - Hay botones para mostrar u ocultar cada constelación.
  - Un deslizador de tiempo recorre las próximas 24 h y mueve juntos el globo, el cielo y el DOP.

### Estética holográfica, dentro del sistema de SHParro

- **Siempre oscura:** el holograma necesita fondo oscuro. La herramienta usa su propia superficie oscura aunque SHParro esté en tema claro, y el tema claro solo cambia los bordes de la página.
- **Paleta:** cian y azul monocromo con núcleos blancos, como tokens propios con prefijo `--holo-*` en la hoja de la herramienta. El índigo de SHParro queda para acentos y foco.
- **Estilos:** paneles translúcidos con bordes luminosos (más brillantes en el borde que al centro) y líneas de escaneo sutiles en los fondos. El globo y las órbitas usan mezcla aditiva.
- **Accesibilidad:** la decoración es translúcida, pero el texto esencial se apoya sobre una base opaca y supera 4.5:1. Nada esencial parpadea; el parpadeo, si lo hay, queda solo en un detalle decorativo y se apaga con `prefers-reduced-motion`, igual que la rotación automática del globo. Los estados se expresan también con texto.
- **Gráficas** (Kp, ventanas de PDOP, barras por constelación): se harán siguiendo la skill de visualización de datos, con colores por constelación consistentes en globo, cielo y gráficas.

### Librerías

| Librería | Para qué | Notas |
|---|---|---|
| `globe.gl` (sobre three.js) | Globo 3D, puntos, órbitas, horizonte del usuario | Copia local en `vendor/` para no depender de un CDN; probar el rendimiento en el iPhone |
| `satellite.js` | SGP4 | Pequeña y sin dependencias |

## Fases

1. **Datos:** endpoints `/api/espacio/...` en JARVIS con caché. Verificar el formato y el CORS de cada fuente, y decidir sobre Galileo, GLONASS y BeiDou.
2. **Motor de cálculo:** módulo `orbits.js` con SGP4, azimut y elevación, DOP y pronóstico de 24 h, con pruebas contra valores de referencia.
3. **Globo holográfico:** textura, constelaciones, órbitas, ubicación con su horizonte, rendimiento y reducción de movimiento.
4. **Paneles:** constelaciones, cielo, ventanas de 24 h, avisos, clima espacial con su indicador de riesgo RTK, imagen del día y deslizador de tiempo.
5. **Cierre:** versión móvil, accesibilidad, registro en `tools.json`, documentación y checklist de regresión.

## Riesgos

- **Rendimiento del globo en el iPhone:** se limita el número de órbitas dibujadas y se pausa la animación cuando la pestaña no está visible.
- **Precisión del TLE para planear:** basta para planificar (visibles y DOP), no para posicionar. La herramienta lo aclara.
- **Fuentes de avisos sin formato estable**, sobre todo fuera de GPS: si alguna no es confiable, se omite en lugar de mostrar datos dudosos.
- **Indicador de riesgo RTK:** es orientativo y se basa en las escalas de NOAA (G1–G5). La interfaz lo presenta como guía, no como garantía.

## Por confirmar con el dueño

- [ ] ¿Se aprueba el plan para empezar la fase 1?
- [ ] ¿Se incluyen QZSS y SBAS (WAAS) además de GPS, GLONASS, Galileo y BeiDou?
- [ ] ¿Qué máscara de elevación usar por defecto (10° o 15°)?
- [ ] ¿Qué ubicación usar por defecto cuando el dispositivo no comparte su GPS (por ejemplo, Chihuahua)?
