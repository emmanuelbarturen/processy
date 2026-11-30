# BPMN desde una descripción: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un archivo `bpmn` sin coordenadas se acomoda y se dibuja solo, la skill lo usa cuando le describen un proceso, y README y landing cuentan eso.

**Architecture:** Un paso nuevo, `layoutBpmn`, convierte un documento `bpmn` en modo `"layout": "auto"` (sin coordenadas) en uno con coordenadas que cumple el esquema de hoy; `compileBpmn` lo llama al entrar y no cambia nada más. El dibujante, el visor y el importador no se tocan.

**Tech Stack:** Node ≥ 18 sin dependencias, `node --test`, JSON Schema con validadores generados (`archify/scripts/generate-validators.mjs`). Sitio: Astro 7 + bun, Hallmark (tema Blueprint).

**Spec:** `docs/superpowers/specs/2026-11-30-bpmn-desde-descripcion-design.md`

## Global Constraints

- Un archivo con coordenadas no cambia un solo píxel: `pnpm run test:generated` y `test/bpmn-rendering.test.mjs` pasan sin tocar sus expectativas.
- Sin dependencias nuevas. Sigue siendo cierto «no hay nada que instalar».
- Mezclar modos es un error de validación con mensaje claro.
- Tamaño objetivo: hasta unos 20 pasos, dos o tres participantes, mensajes en ambos sentidos.
- Los hallazgos de acomodo son avisos; no bloquean la entrega.
- Fuera del modo auto: eventos de borde (`attachedTo`), subprocesos abiertos, `dataObject`, `dataStore`, `annotation`, `group`, `text`, `generic`, `milestones`, flechas `association` y `dataAssociation`. En modo auto son error de validación.
- Trabajo en el worktree `/Users/emmanuelbarturen/Sites/personal-projects/processy-identity`, rama `bpmn-auto-layout` (sale de `main`). No se toca el checkout principal.
- Subir a GitHub y `bun run deploy` se le confirman a Emmanuel en ese momento. Los textos de README y landing los ve antes de publicar.
- README y landing: créditos «Basado en» / «Based on» a Archify y BPMN 2.0, licencia y no afiliación, sin cifras ni testimonios inventados; el ejemplo mostrado salió de verdad de una descripción.

## Review Focus

1. Nodos sueltos o un solo nodo sin flechas: se colocan igual, sin error. → Tarea 2.
2. Compuerta con cuatro ramas que vuelven a unirse: ninguna caja se encima y el carril crece. → Tarea 2.
3. Dos mensajes entre el mismo par de participantes, uno en cada sentido: no se trazan uno encima del otro. → Tarea 3.
4. Ids duplicados o una flecha de un nodo a sí mismo: error con mensaje, nunca un cuelgue. → Tarea 1.
5. Etiquetas de 60 caracteres en tareas y flechas: se dibuja sin `NaN` y sin lanzar. → Tarea 4.

---

### Task 1: Formato sin coordenadas y sus errores

**Files:**
- Modify: `archify/schemas/bpmn.schema.json`
- Regenerate: `archify/renderers/shared/generated-validators.mjs` (`pnpm --dir archify run generate:validators`)
- Create: `archify/renderers/bpmn/bpmn-layout.mjs`
- Test: `test/bpmn-schema.test.mjs`, `test/bpmn-layout.test.mjs` (nuevo)
- Create: `test/fixtures/bpmn/auto/compra.bpmn.json`

**Interfaces:**
- Produces: campo raíz `layout: "auto"`; en nodos, `lane: <id de carril>` o `pool: <id de participante>`.
- Produces: `export function checkAutoBpmn(diagram): void` en `bpmn-layout.mjs`; lanza con `throwDiagnosticProblems('BPMN validation failed', problems, { code: 'bpmn/auto-layout', subject: { diagramType: 'bpmn' } })`.
- Produces: `compra.bpmn.json`: participante `empresa` con carriles `solicitante` y `compras`, participante `proveedor` sin nodos; nodos `inicio` (evento inicio), `registrar` (tarea user), `presupuesto` (compuerta exclusiva), `emitir` (tarea send), `rechazo` (tarea send), `fin` y `fin-rechazo` (eventos fin); flechas de secuencia con etiquetas `Sí` y `No` desde `presupuesto`; mensaje `Orden` de `emitir` a `proveedor`.

- [ ] **Step 1: Tests de esquema que fallan** en `test/bpmn-schema.test.mjs`:

```js
const auto = JSON.parse(fs.readFileSync(new URL('./fixtures/bpmn/auto/compra.bpmn.json', import.meta.url), 'utf8'));
test('bpmn schema: an auto-layout document is valid without coordinates', () => {
  assert.doesNotThrow(() => validateSchema('bpmn', auto));
});
test('bpmn schema: auto layout rejects coordinates, waypoints and unsupported kinds', () => {
  const withBox = clone(auto); Object.assign(withBox.nodes[0], { x: 0, y: 0, width: 36, height: 36 });
  assert.throws(() => validateSchema('bpmn', withBox));
  const withWay = clone(auto); withWay.edges[0].waypoints = [[0, 0], [1, 1]];
  assert.throws(() => validateSchema('bpmn', withWay));
  const data = clone(auto); data.nodes.push({ id: 'd', kind: 'dataObject', lane: 'compras' });
  assert.throws(() => validateSchema('bpmn', data));
});
test('bpmn schema: without layout auto, coordinates stay required and lane is refused', () => {
  const noBox = clone(example); delete noBox.nodes[0].x;
  assert.throws(() => validateSchema('bpmn', noBox));
  const lane = clone(example); lane.nodes[0].lane = 'x';
  assert.throws(() => validateSchema('bpmn', lane));
});
```

- [ ] **Step 2:** `node --test test/bpmn-schema.test.mjs` → Expected: FAIL (el fixture no valida).
- [ ] **Step 3: Esquema.** Añadir `layout` (`enum: ["auto"]`), `lane` y `pool` en nodos. Con un `if`/`then`/`else` en la raíz sobre `layout`: en `then`, pools, carriles y nodos no llevan `x`, `y`, `width`, `height` ni `labelBox`; las flechas no llevan `waypoints` ni `labelAt`; `kind` de nodo ∈ `event`, `task`, `subprocess`, `gateway`; `kind` de flecha ∈ `sequence`, `message`; sin `attachedTo` ni `milestones`. En `else`, lo de hoy: caja obligatoria y sin `lane`/`pool` en nodos. Regenerar validadores.
- [ ] **Step 4:** `node --test test/bpmn-schema.test.mjs && pnpm --dir archify run check:validators` → Expected: PASS.
- [ ] **Step 5: Tests de referencias que fallan** en `test/bpmn-layout.test.mjs`: `checkAutoBpmn(auto)` no lanza; lanza con mensaje que nombra el id para cada caso: nodo sin `lane` ni `pool` habiendo participantes; `lane` inexistente; nodo con `pool` de un participante que tiene carriles; id duplicado; flecha con extremo inexistente; flecha de un nodo a sí mismo; `sequence` entre participantes distintos; `message` dentro del mismo participante; `sequence` hacia un participante. Sin `pools`, nodos sin `lane` ni `pool` no lanzan.
- [ ] **Step 6:** `node --test test/bpmn-layout.test.mjs` → FAIL (`checkAutoBpmn` no existe). Implementar. → PASS.
- [ ] **Step 7: Commit** `feat(bpmn): coordinate-free format and its validation`.

### Task 2: Acomodo de cajas

**Files:**
- Modify: `archify/renderers/bpmn/bpmn-layout.mjs`
- Test: `test/bpmn-layout.test.mjs`
- Create: `test/fixtures/bpmn/auto/ramas.bpmn.json` (sin participantes; compuerta paralela con cuatro ramas que se unen, una compuerta anidada), `test/fixtures/bpmn/auto/ciclo.bpmn.json` (un carril; una flecha `No` que vuelve a una tarea anterior)

**Interfaces:**
- Consumes: `checkAutoBpmn`.
- Produces: `export function placeBpmn(diagram): { pools, lanes, nodes, back: Set<edgeId> }`, cada elemento con `x`, `y`, `width`, `height`; `back` son las flechas de secuencia que vuelven atrás.

Enfoque: quitar las flechas de vuelta con un recorrido en profundidad; columna de cada nodo = camino más largo desde un origen sobre las flechas de secuencia restantes; un mensaje de nodo a nodo obliga a que el destino no quede en una columna anterior al origen. Las columnas son comunes a todos los participantes. Dentro de un carril, los nodos de la misma columna ocupan filas distintas. Medidas: tarea y subproceso 100×60, evento 36×36, compuerta 40×40, paso de columna 160, paso de fila 90, banda de título 30, participante cerrado de 60 de alto, 40 de separación entre participantes.

- [ ] **Step 1: Tests que fallan.** Un helper `assertPlaced(result)` en el archivo de test comprueba: ninguna pareja de nodos se solapa; cada nodo cae dentro de su carril (o participante); cada carril dentro de su participante, y los carriles de un participante no se solapan; los participantes no se solapan y van de arriba abajo en orden de declaración. Tests:
  - `compra`: `assertPlaced`; para cada flecha de secuencia fuera de `back`, centro x de origen < centro x de destino; `proveedor` sale con `collapsed: true` y tan ancho como `empresa`.
  - `ramas`: `assertPlaced`; las cuatro ramas tienen centros y distintos; `pools` y `lanes` vacíos.
  - `ciclo`: `assertPlaced`; `back` contiene exactamente la flecha de vuelta.
  - Un solo nodo sin flechas, y tres nodos sueltos: `assertPlaced`, sin lanzar.
- [ ] **Step 2:** `node --test test/bpmn-layout.test.mjs` → FAIL (`placeBpmn` no existe).
- [ ] **Step 3: Implementar `placeBpmn`.**
- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(bpmn): place pools, lanes and nodes without coordinates`.

### Task 3: Trazado de flechas

**Files:**
- Modify: `archify/renderers/bpmn/bpmn-layout.mjs`
- Test: `test/bpmn-layout.test.mjs`
- Create: `test/fixtures/bpmn/auto/mensajes.bpmn.json` (dos participantes abiertos; un mensaje de ida y uno de vuelta entre ellos; un tercero cerrado que recibe uno)

**Interfaces:**
- Consumes: `placeBpmn`.
- Produces: `export function layoutBpmn(diagram): diagram`: valida con `checkAutoBpmn`, coloca, traza y devuelve un documento nuevo sin `layout`, sin `lane`/`pool` en nodos, con cajas y con `waypoints` (y `labelAt` cuando la flecha lleva `label`) en cada flecha. El resultado pasa `validateSchema('bpmn', …)`. No modifica su argumento.

Reglas: todo tramo es horizontal o vertical. Una flecha de secuencia sale por la derecha y entra por la izquierda; la de vuelta rodea por encima o por debajo de las cajas. Un mensaje sale y entra por arriba o por abajo y cruza en vertical el hueco entre participantes; hacia un participante cerrado termina en su borde, en la x del nodo origen. Dos flechas no comparten tramo.

- [ ] **Step 1: Tests que fallan.** Helper `assertRouted(doc)`: `validateSchema('bpmn', doc)` no lanza; cada tramo es horizontal o vertical; ningún tramo cruza el interior de una caja de nodo que no sea su origen o destino; ningún par de flechas tiene un tramo colineal que se solape; cada `labelAt` queda fuera de toda caja de nodo. Tests:
  - `compra`, `ramas`, `ciclo`, `mensajes`: `assertPlaced` y `assertRouted` sobre `layoutBpmn(fixture)`.
  - `compra`: el primer y el último tramo del mensaje `Orden` son verticales y terminan en el borde de `proveedor`.
  - `mensajes`: los dos mensajes opuestos tienen x distintas en su tramo vertical.
  - `layoutBpmn` no modifica su argumento (`deepEqual` con una copia previa).
- [ ] **Step 2:** `node --test test/bpmn-layout.test.mjs` → FAIL (`layoutBpmn` no existe).
- [ ] **Step 3: Implementar el trazado y `layoutBpmn`.**
- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(bpmn): orthogonal routing for sequence and message flows`.

### Task 4: Enganche al dibujante y revisión en navegador

**Files:**
- Modify: `archify/renderers/bpmn/bpmn-compiler.mjs` (entrada de `compileBpmn`), `archify/renderers/bpmn/render-bpmn.mjs`
- Test: `test/bpmn-rendering.test.mjs`

**Interfaces:**
- Consumes: `layoutBpmn`.
- Produces: `compileBpmn({ diagram })` acepta ambos modos y devuelve además `diagram` (el acomodado, o el mismo si ya traía coordenadas); `render-bpmn.mjs` pasa ese `diagram` a `writeDiagram`.

- [ ] **Step 1: Tests que fallan** en `test/bpmn-rendering.test.mjs`:
  - `bpmn: an auto-layout document compiles like any other`: para cada fixture de `test/fixtures/bpmn/auto/`, `compileBpmn` da `ok: true`, sin `NaN|undefined|Infinity` en el SVG, un `data-node-id` por nodo y ningún aviso `bad-edge`.
  - `bpmn: auto layout renders through the CLI and passes the output checker`: `render-bpmn.mjs compra.bpmn.json <scratch>/compra.html` y luego `check-render-output.mjs` salen con código 0.
  - `bpmn: long labels do not break auto layout`: `compra` con etiquetas de 60 caracteres en una tarea y en una flecha compila sin `NaN` y sin lanzar.
- [ ] **Step 2:** `node --test test/bpmn-rendering.test.mjs` → FAIL en los tres nuevos; los existentes pasan.
- [ ] **Step 3: Implementar.** En `compileBpmn`: `if (diagram.layout === 'auto') diagram = layoutBpmn(diagram);` antes de leer nada.
- [ ] **Step 4:** `node --test test/bpmn-rendering.test.mjs test/bpmn-layout.test.mjs test/bpmn-schema.test.mjs test/bpmn-import-cli.test.mjs && pnpm run test:generated` → Expected: PASS y «all checks passed» (los ejemplos con coordenadas no cambiaron).
- [ ] **Step 5: Revisión a ojo.** Renderizar los cuatro fixtures a una carpeta temporal y capturarlos con Chrome sin cabeza (1440×900, tema claro y oscuro). Mirar cada captura: sin cajas encimadas, sin flechas atravesando cajas, etiquetas legibles. Abrir `compra.html#focus=presupuesto` y comprobar que la tarjeta del paso aparece. Corregir medidas en `bpmn-layout.mjs` si algo se ve mal, y volver al paso 4.
- [ ] **Step 6: Commit** `feat(bpmn): render coordinate-free documents`.

### Task 5: La skill

**Files:**
- Modify: `archify/SKILL.md` (paso 1 de la elección de tipo), `archify/renderers/bpmn/README.md`
- Regenerate: `archify.zip` (`scripts/build-zip.sh`; si rechaza el zlib local, la misma copia temporal sin ese chequeo que se usó en el commit 43ae8d7, y se anota)
- Test: `test/processy-identity.test.mjs`

- [ ] **Step 1: Test que falla** en `test/processy-identity.test.mjs`:

```js
test('the skill sends a described business process to bpmn auto layout', () => {
  const skill = fs.readFileSync(new URL('../archify/SKILL.md', import.meta.url), 'utf8');
  const readme = fs.readFileSync(new URL('../archify/renderers/bpmn/README.md', import.meta.url), 'utf8');
  assert.match(skill, /"layout": "auto"/);
  assert.doesNotMatch(skill, /is not written by hand/);
  assert.match(readme, /"layout": "auto"/);
  assert.doesNotMatch(readme, /Do not write a `bpmn` file by hand/);
});
```

- [ ] **Step 2:** `node --test test/processy-identity.test.mjs` → FAIL.
- [ ] **Step 3: Textos.** `SKILL.md`: proceso de negocio descrito con palabras → `bpmn` con `"layout": "auto"`, sin coordenadas, cada nodo con su `lane` o `pool`; un cliente o proveedor del que no se conocen los pasos es un participante sin nodos; archivo `.bpmn`/`.bpm` → importador, como hoy; `workflow` queda para flujos técnicos. `renderers/bpmn/README.md`: sección «Auto layout» con las reglas del formato, lo que no admite y un ejemplo mínimo completo (dos participantes, una compuerta, un mensaje); se quita la frase que lo prohíbe. La descripción de la skill sigue en ≤ 1024 bytes.
- [ ] **Step 4:** `node --test test/processy-identity.test.mjs test/skill-metadata.test.mjs` → PASS. Regenerar `archify.zip`.
- [ ] **Step 5: Prueba con un agente.** Sin instalar nada: lanzar un subagente nuevo con solo esta instrucción: seguir `archify/SKILL.md` del worktree para diagramar «Un solicitante registra una solicitud de compra. Compras revisa si hay presupuesto. Si hay, emite la orden y se la envía al proveedor. Si no, notifica el rechazo al solicitante.» y dejar el HTML en la carpeta temporal. Expected: el JSON que escribió es `bpmn` con `"layout": "auto"` y sin ningún `x`; el HTML existe y pasa `check-render-output.mjs`. Si eligió otro tipo o escribió coordenadas, ajustar el texto de `SKILL.md` y repetir una vez.
- [ ] **Step 6: Commit** `feat(skill): describe a business process, get BPMN`.

### Task 6: README

**Files:**
- Modify: `README.md`, `README.es.md`, `test/processy-readme.test.mjs`
- Replace: `docs/assets/processy-bpmn.png` (captura del HTML que produjo el agente en la Tarea 5)

- [ ] **Step 1: Tests que fallan** en `test/processy-readme.test.mjs`, para los dos idiomas: la instalación (`npx skills add emmanuelbarturen/processy --skill processy`) aparece antes que `import bpmn`; el texto nombra `Claude Code` y `Codex`; `Bizagi` aparece una sola vez; no aparece `git clone`; siguen la línea de créditos y la frase de no afiliación.
- [ ] **Step 2:** `node --test test/processy-readme.test.mjs` → FAIL.
- [ ] **Step 3: Escribir los README** en el orden del diseño (pieza 4). La frase de uso es la de la Tarea 5, en español en `README.es.md` y traducida en `README.md`. La línea de importación lleva el comando `node archify/bin/archify.mjs import bpmn <archivo> <salida>` y aclara que con la skill instalada el agente lo corre por ti.
- [ ] **Step 4:** mismo comando → PASS. `node scripts/run-tests.mjs` completo: solo los fallos de `docs/superpowers/plans/baseline-2026-11-29.txt`.
- [ ] **Step 5: Commit** `docs: README leads with describing a process`.
- [ ] **Step 6: Publicar (con el sí de Emmanuel).** Mostrarle los dos README. Con su sí: fusionar `bpmn-auto-layout` a `main` y `git push origin main`. Comprobar contra el repo público: `npx -y skills add emmanuelbarturen/processy --list` lista `processy`.

### Task 7: Landing

Repo `/Users/emmanuelbarturen/Sites/personal-projects/emmanuelbarturen-blog-astro`, rama nueva `landing-processy-descripcion` desde `main`.

**Files:**
- Modify: `src/data/processy.ts`, `src/components/processy/Landing.astro`, `src/styles/processy/page.css`
- Replace: `public/processy/demo.html` (el HTML de la Tarea 5)
- Replace: `src/assets/processy/proceso.png`, `decision.png` (capturas del ejemplo nuevo: entero, y con `#focus=presupuesto`)
- Delete: `src/assets/processy/bizagi.png`

- [ ] **Step 1: Textos en `processy.ts`**, en los dos idiomas: titular y frase sobre describir un proceso (titular ≤ 7 palabras, frase ≤ 12); fila «Entrada»: una descripción, o un archivo `.bpmn` o `.bpm`; la sección de Bizagi pasa a ser el ejemplo de uso (la frase de la Tarea 5 a la izquierda, la captura a la derecha, una línea que nombra Claude, Claude Code, Codex y Cursor); pasos: instalar la skill, describir el proceso, abrir el HTML; se quitan `bizagi*`, `sampleCredit`, `sampleAuthors`, `sample`, `sampleLicense` y el párrafo `data-credits`.
- [ ] **Step 2: Componente y estilos.** La sección del ejemplo conserva la composición de dos columnas; la frase va en un `blockquote` con el estilo de `.cmd`. Sin botón relleno nuevo (uno por página).
- [ ] **Step 3: Verificar.** `bunx astro dev --background`; `NODE_PATH=$(npm root -g) node ~/.claude/skills/hallmark/scripts/sloplint.mjs src/styles/processy --genre modern-minimal --render --url http://localhost:4321/processy/` y lo mismo con `/processy/en/` → Expected: `sloplint: clean`. Mirar las capturas de 1440 y 375 en `.hallmark/shots/`. `bun run build` → «analítica presente en las 7 páginas HTML». Parar el servidor.
- [ ] **Step 4: Commit** en la rama: «Landing de Processy: describir un proceso».
- [ ] **Step 5: Publicar (con el sí de Emmanuel).** Enviarle las capturas. Con su sí: fusionar a `main`, `git push origin main`, `bun run deploy`, y comprobar que `https://emmanuelbarturen.com/processy/` y `/processy/en/` responden 200 con el titular nuevo.
