# SHParro

Portal personal de herramientas web geoespaciales y de campo. Es un sitio estático (HTML, CSS y JavaScript sin paso de compilación) que reúne varias herramientas independientes en una misma interfaz.

## Herramientas

| Herramienta | Qué hace | Sin conexión |
|---|---|---|
| Transformación de coordenadas INEGI (`tran-all`) | UTM entre NAD27, ITRF92 e ITRF2008 con TRANINV y TRANITRF; reporte imprimible | No |
| Conversor UTM (`utm-converter`) | UTM ⇄ geográficas por punto o por lote, cinco datums | Sí |
| ArMAPS (`armaps`) | Visor Leaflet con mapas base y capas WMS/WMTS de INEGI, CONABIO, NASA y terrestris | No |
| Consulta de elevaciones CEM (`cem-elevation`) | Elevación por punto o lote (WCS) y descarga de MDE por carta | No |
| Notas de campo (`field-notes`) | Notas con fotos geolocalizadas, por proyecto, guardadas en el navegador | Sí |
| Extractor de tablas (`table-extract`) | Visor local de PDFs y asignación de plantillas JSON | Sí |

## Ejecución local

Desde la raíz del proyecto:

```powershell
python -m http.server 8080
```

Abre <http://localhost:8080/>. Se necesita un servidor HTTP: los módulos JavaScript no funcionan con `file://`.

## Publicación en GitHub Pages

En **Settings → Pages** elige **Deploy from a branch**, la rama `master` y la carpeta `/ (root)`.

## Estructura

```text
SHParro/
├── index.html              Shell: barra lateral, catálogo, paleta Ctrl+K, iframe por herramienta
├── tools.json              Registro de herramientas
├── assets/
│   ├── icons.svg           Sprite de iconos
│   ├── css/                tokens.css · base.css · components.css · shell.css
│   └── js/
│       ├── boot.js         Tema e indicador de iframe antes del primer pintado
│       ├── shell.js        Lógica de la shell
│       └── core/           Módulos compartidos (dom, ui, io, format, geodesy, sheet, theme, icons)
├── tools/<id>/             Una carpeta por herramienta: index.html, <id>.css, main.js y módulos propios
└── docs/                   Guía de diseño, contexto técnico, integración y catálogo de componentes
```

## Shell

- Barra lateral agrupada por categoría, contraíble en escritorio y como cajón en móvil.
- Portada con catálogo, herramientas recientes y disponibilidad sin conexión.
- Búsqueda con `Ctrl K` / `⌘K`, incluso con el foco dentro de una herramienta.
- Tema claro, oscuro o del sistema; las herramientas lo siguen automáticamente.
- Enlaces directos con `#tool=<id>`; cada herramienta conserva su estado al cambiar entre ellas.

## Documentación

- [Guía de diseño](docs/design-guide.md) — tokens, componentes y reglas de interfaz.
- [Catálogo de componentes](docs/componentes.html) — ejemplos vivos de cada widget.
- [Integrar una herramienta](docs/integration.html) — plantilla y registro en `tools.json`.
- [Contexto técnico](docs/project-context.md) — decisiones y detalles a conservar.
- [Checklist de regresión](docs/checklist-regresion.md) — qué probar tras cada cambio.
