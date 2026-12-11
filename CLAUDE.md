# SHParro

Herramientas web estáticas: HTML, CSS y módulos ES, sin compilación ni dependencias instaladas. Cada herramienta vive en `tools/<id>/` y se abre dentro de la shell (`index.html`, `#tool=<id>`).

## Antes de tocar código

- `docs/project-context.md`: módulos, decisiones y comportamiento conocido de INEGI y de los demás servicios. Léelo primero.
- `docs/design-guide.md`: tokens, componentes y la sección "Gráficas". Cualquier interfaz nueva la sigue.
- `docs/plan-*.md`: planes en curso, si los hay.
- Código compartido en `assets/js/core/`: `dom.js` (`html```, `render`, `on`), `format.js`, `io.js` (CSV/descargas), `geodesy.js`, `dem.js`, `bil.js`, `alignment.js`. Revísalo antes de escribir un helper nuevo.

## Probar

- **Unitarias:** `node --test tests/`.
- **Servidor:** `python -m http.server 8765 --bind 127.0.0.1` desde esta carpeta, y abre `http://127.0.0.1:8765/tools/<id>/`. No uses 8080 ni 8000. Si JARVIS ya corre en local, también sirve `http://127.0.0.1:8080/shparro/`, que incluye la API.
- **Navegador:** solo hay Edge, en `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`. El modo `--screenshot` del CLI no baja de ~500 px, y `puppeteer.launch()` falla con Edge 158. Lo que funciona:
  1. Instala `puppeteer-core` en el scratchpad de la sesión.
  2. Arranca Edge desde PowerShell: `Start-Process msedge.exe -ArgumentList "--headless=new","--no-first-run","--remote-debugging-port=9333","--user-data-dir=<scratchpad>\prof"`.
  3. Conéctate con `puppeteer.connect({ browserURL: "http://127.0.0.1:9333" })` y usa `page.setCacheEnabled(false)`.
  4. Al terminar, cierra solo ese Edge: el proceso cuya línea de comandos tiene `remote-debugging-port=9333`.
- **Detalles del navegador:**
  - El doble clic va con `page.mouse.click(x, y, { count: 2 })`; `clickCount` no dispara `dblclick`.
  - Para rótulos ocultos del mapa usa `textContent`, no `innerText`.
  - Para ubicar el iframe de una herramienta, busca `/tools/<id>`: la URL de la shell también contiene el id.
- **Tamaños:** revisa 1280 y 390 px. Las capturas sirven para verificar algo, no para documentar.
- **Errores de consola esperados en ArMAPS** (no son fallas): CORS en el GetCapabilities del MDM61 y un 404.
- Las pruebas en teléfono las hace el dueño: tienen baja prioridad y no se proponen como siguiente paso.

## Al terminar un cambio

- Ejecuta `git diff --check`.
- Actualiza `docs/checklist-regresion.md` con lo que hay que volver a probar y `docs/project-context.md` si cambian módulos o decisiones. Actualiza `README.md` si cambia lo que hace una herramienta.
- Lo que no se pudo probar (p. ej. por falta de JARVIS real) va a las pruebas manuales de `../PENDING.md`.
- Para agregar una herramienta, regístrala en `tools.json` y en el respaldo de `assets/js/shell.js`.
