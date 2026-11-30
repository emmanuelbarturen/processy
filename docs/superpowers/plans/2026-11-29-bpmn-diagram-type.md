# Tipo de diagrama BPMN e importación de Bizagi — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Processy dibuja procesos BPMN 2.0 con el aspecto de Archify, importa `.bpmn` y `.bpm` de Bizagi conservando la disposición original, y `workflow` gana rombos de decisión y círculos de inicio/fin.

**Architecture:** Un tipo de diagrama nuevo `bpmn` (esquema JSON + compilador puro a SVG + entrada CLI) que dibuja con coordenadas absolutas dadas. Un módulo `modules/bpmn-import` con dos lectores (BPMN 2.0 XML y XPDL 2.2 dentro del zip de Bizagi) que producen ese JSON. Las funciones de forma se comparten con `workflow` mediante un campo opcional `shape`.

**Tech Stack:** Node ≥ 18 ESM, sin dependencias nuevas. XML con el `DOMParser` (xmldom) ya empaquetado en `archify/modules/code-analysis/vendor/deps.cjs`. Zip con un lector propio sobre `node:zlib`. Pruebas con `node:test`. Validador generado con `ajv` (devDependency existente).

**Spec:** `docs/superpowers/specs/2026-11-29-bpmn-design.md` — léelo entero antes de empezar cualquier tarea.

## Global Constraints

- Sin dependencias nuevas en tiempo de ejecución ni de desarrollo.
- Las salidas de los 10 tipos existentes no cambian ni un byte: `node test/golden.mjs` debe pasar sin regenerar nada ajeno a `bpmn`.
- Los estilos BPMN viven en el renderer `bpmn` (un `<style>` dentro del SVG); `archify/assets/template.html` no se toca.
- Colores solo mediante las variables CSS y clases de tono que la plantilla ya define; nunca colores literales ni los del archivo de origen.
- Todo texto que venga de un archivo importado se escapa con `esc` de `renderers/shared/utils.mjs` antes de entrar a SVG/HTML.
- El tamaño de la caja de un elemento importado nunca cambia.
- Un elemento no reconocido nunca se descarta en silencio: caja genérica y aviso.
- Seguir `CONTRIBUTING.md` y `AGENTS.md`. En el ciclo de edición usar `pnpm run test:focus <archivo>`.
- Rama `bpmn-diagram-type`. No hacer `git push`. Cada commit termina con `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- "Listo" = registro del tipo + `SKILL.md` + `pnpm run test:full` sin fallos nuevos respecto de la línea base de la Tarea 1. No incluye READMEs traducidos, sitio web, galería, guía ni `llms.txt`.
- Fixtures de terceros: solo de `talitadalbosco/Public-Works-Macroprocess` (CC BY 4.0). No copiar nada de `alvarezayelen11/BPM_Procesos_Modelados_en_Bizagi`.

## Review Focus

Entradas que el spec implica y que más probablemente muerdan; cada una tiene su prueba en la tarea indicada:

1. `.bpmn` válido sin sección `BPMNDiagram` (sin coordenadas): error claro "no trae geometría", no un diagrama vacío ni una excepción cruda. → Tarea 5.
2. Flecha con menos de 2 puntos o que apunta a un elemento inexistente: se dibuja recta entre centros si ambos extremos existen, si no se omite, y en ambos casos se avisa. → Tarea 3.
3. Dos diagramas con el mismo nombre, o nombres con `/`, acentos o solo símbolos: archivos de salida distintos y válidos, sin sobrescribirse. → Tarea 7.
4. Etiqueta vacía, de 300 caracteres, o en CJK: nunca texto fuera de la caja, nunca `NaN` en el SVG. → Tarea 2.
5. Zip dañado, truncado, cifrado o que no es zip (p. ej. un `.bpm` que en realidad es XML): error legible que nombra el archivo, salida con código distinto de 0, ningún archivo parcial escrito. → Tareas 4 y 7.

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `archify/schemas/bpmn.schema.json` | Contrato del JSON `bpmn` |
| `archify/examples/all-elements.bpmn.json` | Ejemplo a mano con todos los elementos |
| `archify/renderers/bpmn/bpmn-shapes.mjs` | Funciones puras que devuelven SVG de cada forma, y recorte de extremos al contorno |
| `archify/renderers/bpmn/bpmn-text.mjs` | Ajuste de texto a una caja fija |
| `archify/renderers/bpmn/bpmn-compiler.mjs` | `compileBpmn`: documento → SVG + recibo + avisos |
| `archify/renderers/bpmn/render-bpmn.mjs` | Entrada CLI, igual que los otros `render-*.mjs` |
| `archify/renderers/bpmn/README.md` | Documentación del tipo |
| `archify/modules/bpmn-import/zip.mjs` | Lector de zip en memoria con límites |
| `archify/modules/bpmn-import/xml.mjs` | Parseo XML seguro y utilidades de recorrido |
| `archify/modules/bpmn-import/from-bpmn-xml.mjs` | BPMN 2.0 XML → documentos `bpmn` |
| `archify/modules/bpmn-import/from-xpdl.mjs` | XPDL 2.2 de Bizagi → documento `bpmn` |
| `archify/modules/bpmn-import/from-bizagi-bpm.mjs` | Abre el `.bpm` y delega en `from-xpdl` |
| `archify/modules/bpmn-import/import.mjs` | Orquesta: nombres, enlaces a subprocesos, resumen, render |
| `test/fixtures/bpmn/` | Fixtures propios y de Public-Works |

Tipos compartidos (JSDoc en `import.mjs`):

```js
/** @typedef {{code:'unknown-element'|'missing-geometry'|'unresolved-subprocess'|'explanation-truncated'|'label-truncated'|'bad-edge', message:string, diagram?:string, elementId?:string}} ImportWarning */
/** @typedef {{name:string, processIds:string[], calls:Record<string,string>, document:object}} ImportedDiagram  // calls: nodeId → id del proceso llamado; document aún sin meta.output */
/** @typedef {{diagrams:ImportedDiagram[], warnings:ImportWarning[]}} ImportResult */
```

Los ids de elementos se normalizan quitando el prefijo `Id_` que Bizagi añade al exportar `.bpmn`, para que coincidan con los del `.bpm`.

---

### Task 1: Línea base, esquema `bpmn` y ejemplo completo

**Files:**
- Create: `archify/schemas/bpmn.schema.json`, `archify/examples/all-elements.bpmn.json`, `test/bpmn-schema.test.mjs`, `docs/superpowers/plans/baseline-2026-11-29.txt`
- Modify: `archify/scripts/generate-validators.mjs:13` (añadir `'bpmn'` a `diagramTypes`), `archify/schemas/common.schema.json` (`$defs.diagramTypeName.enum` += `"bpmn"`), `archify/renderers/shared/generated-validators.mjs` (regenerado)

**Interfaces:**
- Produces: `validateSchema('bpmn', doc)` de `archify/renderers/shared/validator.mjs` acepta/rechaza según el esquema; `archify/examples/all-elements.bpmn.json` como entrada de referencia para las tareas 2, 3 y 9.

Campos exactos del esquema (`additionalProperties: false` en todos los objetos; `$id` siguiendo el patrón de `waterfall.schema.json`):

- raíz: requeridos `schema_version` (const 1), `diagram_type` (const `"bpmn"`), `meta`, `nodes`; opcionales `pools`, `lanes`, `milestones`, `edges`, `cards` (`common#/$defs/cards`).
- `meta`: requerido `title`; opcionales `subtitle`, `output`, `locale`, `translations`, `visual_preset`, `feedback_links` (mismas `$ref` que waterfall), `source` = `{format: "bpmn-xml"|"bizagi-bpm", file: string, diagram: string}`.
- caja (`$defs.box`): `x`, `y` números; `width`, `height` números > 0.
- `pools[]`: `id`, `label`, caja, `collapsed` (bool). `lanes[]`: `id`, `pool`, `label`, caja. `milestones[]`: `id`, `label`, caja.
- `nodes[]`: requeridos `id`, `kind`, caja. Opcionales `label` (≤ 400), `explanation` (≤ 1200), `drilldowns` (`common#/$defs/drilldowns`), `labelBox` (caja).
  - `kind`: `event` | `task` | `subprocess` | `gateway` | `dataObject` | `dataStore` | `annotation` | `group` | `text` | `generic`.
  - solo `event`: `position` (`start`|`intermediate`|`end`, requerido), `trigger` (`none`|`message`|`timer`|`link`|`terminate`|`error`|`signal`|`conditional`|`escalation`|`compensation`|`cancel`|`multiple`, por defecto `none`), `throwing` (bool), `attachedTo` (id), `interrupting` (bool).
  - solo `task`: `taskType` (`none`|`user`|`manual`|`service`|`send`|`receive`|`script`|`businessRule`), `loop` (`none`|`standard`|`multiParallel`|`multiSequential`).
  - solo `subprocess`: `collapsed` (bool, por defecto true), `loop`.
  - solo `gateway`: `gatewayType` (`exclusive`|`parallel`|`inclusive`|`eventBased`|`complex`, requerido).
  - Usar `oneOf`/`if-then` por `kind` para que un campo de otro `kind` sea error.
- `edges[]`: requeridos `id`, `from`, `to`, `kind` (`sequence`|`message`|`association`|`dataAssociation`). Opcionales `label`, `labelAt` (`[x,y]`), `waypoints` (array de `[x,y]`, minItems 2), `default` (bool), `conditional` (bool).

- [ ] **Step 1: Capturar la línea base antes de tocar nada**

Run: `pnpm install && pnpm run test:full 2>&1 | tail -60 > docs/superpowers/plans/baseline-2026-11-29.txt; echo "exit=$?" >> docs/superpowers/plans/baseline-2026-11-29.txt`
Expected: el archivo existe. Añade a mano al final la versión de Node (`node -v`) y la lista de pruebas que ya fallan (puede haberlas: el repo exige Node 22 para `archify.zip`).

- [ ] **Step 2: Escribir la prueba que falla**

```js
// test/bpmn-schema.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateSchema } from '../archify/renderers/shared/validator.mjs';

const example = JSON.parse(fs.readFileSync(new URL('../archify/examples/all-elements.bpmn.json', import.meta.url), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));

test('bpmn schema: the all-elements example is valid and covers every kind', () => {
  assert.doesNotThrow(() => validateSchema('bpmn', example));
  const kinds = new Set(example.nodes.map((n) => n.kind));
  for (const k of ['event', 'task', 'subprocess', 'gateway', 'dataObject', 'dataStore', 'annotation', 'group', 'text', 'generic']) assert.ok(kinds.has(k), k);
  assert.deepEqual(new Set(example.edges.map((e) => e.kind)), new Set(['sequence', 'message', 'association', 'dataAssociation']));
  assert.ok(example.pools.length >= 2 && example.pools.some((p) => p.collapsed));
  assert.ok(example.lanes.length >= 2 && example.milestones.length >= 2);
  assert.ok(example.nodes.some((n) => n.kind === 'event' && n.attachedTo));
  const gateways = new Set(example.nodes.filter((n) => n.kind === 'gateway').map((n) => n.gatewayType));
  assert.equal(gateways.size, 5);
});

test('bpmn schema: rejects a gateway without type, a zero-size box and a foreign field', () => {
  const noType = clone(example); delete noType.nodes.find((n) => n.kind === 'gateway').gatewayType;
  assert.throws(() => validateSchema('bpmn', noType));
  const flat = clone(example); flat.nodes[0].width = 0;
  assert.throws(() => validateSchema('bpmn', flat));
  const foreign = clone(example); foreign.nodes.find((n) => n.kind === 'task').gatewayType = 'parallel';
  assert.throws(() => validateSchema('bpmn', foreign));
});
```

- [ ] **Step 3: Verificar que falla**

Run: `pnpm run test:focus test/bpmn-schema.test.mjs`
Expected: FAIL (no existe el ejemplo / tipo `bpmn` desconocido).

- [ ] **Step 4: Escribir el esquema, el ejemplo y regenerar el validador**

El ejemplo es un proceso pequeño y coherente ("Solicitud de compra"): un pool con 2 carriles y 2 fases, un pool colapsado "Proveedor", inicio → tarea de usuario → compuerta exclusiva (ramas "Sí"/"No") → subproceso colapsado → fin; las 5 compuertas, un evento de temporizador pegado al borde de una tarea, un evento intermedio de mensaje, un flujo de mensaje al pool colapsado, objeto de datos, almacén, anotación, grupo, bloque de texto y un `generic`. Coordenadas a mano en una rejilla de 20.

Run: `pnpm --dir archify run generate:validators`

- [ ] **Step 5: Verificar que pasa y que nada existente se movió**

Run: `pnpm run test:focus test/bpmn-schema.test.mjs && pnpm --dir archify run check:validators`
Expected: PASS ambos.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(bpmn): schema, validator and all-elements example"`

---

### Task 2: Formas BPMN y ajuste de texto

**Files:**
- Create: `archify/renderers/bpmn/bpmn-shapes.mjs`, `archify/renderers/bpmn/bpmn-text.mjs`, `test/bpmn-shapes.test.mjs`

**Interfaces:**
- Produces (todas puras, devuelven cadenas SVG sin `<svg>` envolvente; `box` = `{x,y,width,height}`):
  - `eventShape(box, {position, trigger, throwing, interrupting}) → string`
  - `gatewayShape(box, gatewayType) → string`
  - `taskShape(box, {taskType, loop}) → string`
  - `subprocessShape(box, {collapsed, loop}) → string`
  - `dataObjectShape(box)`, `dataStoreShape(box)`, `annotationShape(box)`, `groupShape(box)`, `genericShape(box)` → `string`
  - `outlineKind(node) → 'ellipse'|'diamond'|'rect'` (`event`→ellipse, `gateway`→diamond, resto rect)
  - `clipToOutline(kind, box, inside, outside) → [x, y]`: punto donde el segmento `inside→outside` corta el contorno; si `inside` ya está sobre el contorno o fuera, devuelve el punto del contorno más cercano en esa dirección.
  - `fitLabel({text, width, height, preferred = 11, minimum = 8, lineHeight = 1.25}) → {lines: string[], fontSize: number, truncated: boolean}` en `bpmn-text.mjs`.

Decisiones:
- Clases de tono (son las de la plantilla; confirmar que existen en `archify/assets/template.html` antes de usarlas): tarea y subproceso `c-frontend`, compuerta `c-cloud`, evento inicio `c-backend`, fin `c-security`, intermedio `c-messagebus`, datos `c-database`, anotación/grupo/texto/genérico `c-external`. Si al renderizar el ejemplo el tono no corresponde a lo que dice el spec (tareas neutro-azulado, compuertas ámbar, inicio verde, fin rosa), cambia la clase aquí y solo aquí.
- Grosor de trazo del evento: inicio 1.25, intermedio doble anillo (separación 3), fin 3. Evento de borde no interruptor: anillos punteados.
- Marcadores interiores de compuerta: exclusiva `×`, paralela `+`, inclusiva `○`, basada en eventos pentágono dentro de doble círculo, compleja `✱`; todos como `<path>`, no como texto.
- `fitLabel` mide con `textUnits` de `renderers/shared/utils.mjs` y `nodeTextFit.widthFactor` de `renderers/shared/text-fit.mjs`. Parte por espacios; una palabra más ancha que la caja se parte por caracteres. Baja de `preferred` a `minimum` en pasos de 0.5 hasta que quepa en alto; si a `minimum` no cabe, corta en la última línea que cabe y termina en `…` con `truncated: true`. Texto vacío → `{lines: [], fontSize: preferred, truncated: false}`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
// test/bpmn-shapes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as shapes from '../archify/renderers/bpmn/bpmn-shapes.mjs';
import { fitLabel } from '../archify/renderers/bpmn/bpmn-text.mjs';
import { textUnits } from '../archify/renderers/shared/utils.mjs';
import { nodeTextFit } from '../archify/renderers/shared/text-fit.mjs';

const box = { x: 100, y: 200, width: 40, height: 40 };
const clean = (svg) => { assert.doesNotMatch(svg, /NaN|undefined|Infinity/); return svg; };

test('shapes: every shape is finite SVG that stays inside its box', () => {
  const all = [
    ...['start', 'intermediate', 'end'].flatMap((position) => ['none', 'message', 'timer', 'link', 'terminate', 'error', 'signal', 'conditional', 'escalation', 'compensation', 'cancel', 'multiple'].map((trigger) => shapes.eventShape(box, { position, trigger }))),
    ...['exclusive', 'parallel', 'inclusive', 'eventBased', 'complex'].map((t) => shapes.gatewayShape(box, t)),
    ...['none', 'user', 'manual', 'service', 'send', 'receive', 'script', 'businessRule'].map((taskType) => shapes.taskShape({ ...box, width: 100, height: 60 }, { taskType })),
    shapes.subprocessShape({ ...box, width: 100, height: 60 }, { collapsed: true }),
    shapes.dataObjectShape(box), shapes.dataStoreShape(box), shapes.annotationShape(box), shapes.groupShape(box), shapes.genericShape(box),
  ];
  for (const svg of all) {
    clean(svg);
    for (const [, n] of svg.matchAll(/\b(?:x|cx|x1|x2)="(-?[\d.]+)"/g)) assert.ok(+n >= 99 && +n <= 201, svg);
  }
});

test('shapes: gateway is a diamond through the four side midpoints', () => {
  const svg = shapes.gatewayShape(box, 'exclusive');
  for (const p of ['120,200', '140,220', '120,240', '100,220']) assert.ok(svg.replace(/\s+/g, ' ').includes(p.replace(',', ' ')) || svg.includes(p), p);
});

test('clipToOutline: off-centre endpoints land on the real outline', () => {
  // diamond: |dx|/20 + |dy|/20 = 1 around centre (120,220)
  const [x, y] = shapes.clipToOutline('diamond', box, [130, 200], [130, 150]);
  assert.ok(Math.abs(Math.abs(x - 120) / 20 + Math.abs(y - 220) / 20 - 1) < 1e-6);
  assert.equal(x, 130);
  const [ex, ey] = shapes.clipToOutline('ellipse', box, [130, 200], [130, 150]);
  assert.ok(Math.abs(((ex - 120) / 20) ** 2 + ((ey - 220) / 20) ** 2 - 1) < 1e-6);
  assert.deepEqual(shapes.clipToOutline('rect', box, [120, 220], [120, 100]), [120, 200]);
});

test('fitLabel: never overflows the box, for empty, long and CJK text', () => {
  const width = 90, height = 50;
  for (const text of ['', 'Check', 'Recepciona según PROCESO DE ADMISIÓN DE PACIENTES', 'x'.repeat(300), '春节拼假调休会过期早点提交审批'.repeat(6)]) {
    const fit = fitLabel({ text, width, height });
    assert.ok(fit.fontSize >= 8 && fit.fontSize <= 11);
    assert.ok(fit.lines.length * fit.fontSize * 1.25 <= height + 1e-6, text.slice(0, 20));
    for (const line of fit.lines) assert.ok(textUnits(line) * fit.fontSize * nodeTextFit.widthFactor <= width + 1e-6, line);
  }
  assert.deepEqual(fitLabel({ text: '', width, height }).lines, []);
  const long = fitLabel({ text: 'x'.repeat(300), width, height });
  assert.equal(long.truncated, true);
  assert.ok(long.lines.at(-1).endsWith('…'));
  assert.equal(fitLabel({ text: 'Check', width, height }).truncated, false);
});
```

- [ ] **Step 2: Verificar que fallan** — Run: `pnpm run test:focus test/bpmn-shapes.test.mjs` · Expected: FAIL (módulos inexistentes).
- [ ] **Step 3: Implementar `bpmn-shapes.mjs` y `bpmn-text.mjs`** con las firmas y decisiones de arriba.
- [ ] **Step 4: Verificar que pasan** — mismo comando · Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -am "feat(bpmn): shape and label-fit primitives"` (añade los archivos nuevos).

---

### Task 3: Compilador y renderer `bpmn`

**Files:**
- Create: `archify/renderers/bpmn/bpmn-compiler.mjs`, `archify/renderers/bpmn/render-bpmn.mjs`, `test/bpmn-rendering.test.mjs`
- Modify (añadir `'bpmn'` a cada enumeración): `archify/renderers/shared/cli.mjs:114` (`START_TYPES`) y `:315` (`SEMANTIC_COLLECTIONS.bpmn = 'nodes'`), `archify/bin/archify.mjs:12` (`TYPES`), `:2244` (texto de ayuda) y `:6313` (ejemplo por defecto `all-elements.bpmn.json`), `archify/bin/preview.mjs:29`, `archify/renderers/shared/svg-export.mjs:11`, `archify/scripts/render-examples.mjs` (fila `['bpmn', 'all-elements.bpmn.json', 'bpmn-all-elements-rendered.html']`), `test/golden.mjs:90` (misma fila), `test/core-smoke.test.mjs:23` (`['bpmn', 'all-elements.bpmn.json', 'nodes']`), `scripts/run-affected-tests.mjs:11` (regex += `bpmn`)
- Create (generado): `examples/bpmn-all-elements-rendered.html`

**Interfaces:**
- Consumes: Task 1 (`validateSchema('bpmn')`, el ejemplo), Task 2 (formas, `clipToOutline`, `outlineKind`, `fitLabel`).
- Produces:
  - `compileBpmn({ diagram }) → { ok: true, svg: string, receipt: { viewBox: [x,y,w,h], nodes: [{id,kind,x,y,width,height}], edges: [{id,kind,points:[[x,y],…]}] }, warnings: [{code,message,elementId}] }`. Función pura; lanza con `throwDiagnosticProblems` solo por referencias rotas no recuperables (`lane.pool` o `attachedTo` inexistente).
  - CLI: `node archify/renderers/bpmn/render-bpmn.mjs in.bpmn.json out.html [--layout-json]`; con `--layout-json` imprime `{ok, diagram_type:'bpmn', ...receipt, warnings}` y no escribe HTML. Los avisos van a stderr, uno por línea, con prefijo `bpmn warning:`.

Decisiones:
- Sin transformaciones: las coordenadas del SVG son las del documento. `viewBox` = límites de todo (pools, carriles, fases, nodos, `labelBox`, puntos de flechas) con margen 24.
- Orden de pintado: fases → pools → carriles → grupos → flechas → nodos → eventos de borde → etiquetas de flecha.
- Cada nodo: `<g ${focusNodeAttrs(id, label, {kind})} data-bpmn-kind="…">` con `focusNodeTitle`; `drilldowns` vía `wrapSingleChildAnchor`/`renderDrilldownMark` como hace `render-waterfall.mjs`. `explanation` no entra al SVG: lo recoge `collectExplanations` gracias a `SEMANTIC_COLLECTIONS`.
- Cada flecha: `<g ${focusEdgeAttrs(from, to, label, index, id)} data-bpmn-edge="kind">`. Recorrido por `waypoints` con esquinas redondeadas de radio 6 (reducido a la mitad del tramo más corto). Primer y último punto se ajustan con `clipToOutline` al contorno del nodo de cada extremo. Sin `waypoints` válidos: recta entre centros recortada a los contornos, y aviso `bad-edge`. Extremo inexistente: no se dibuja, aviso `bad-edge`.
- Estilos: secuencia continua con punta rellena (usar `arrowheadTriangle` de `shared/arrowhead.mjs`); `default` añade la barra diagonal al inicio; `conditional` un rombo pequeño al inicio; mensaje `stroke-dasharray: 6 4`, círculo hueco al inicio y punta hueca; asociación `2 3` sin punta; `dataAssociation` `2 3` con punta abierta.
- Etiqueta interior (tarea, subproceso, anotación, texto, genérico): `fitLabel` sobre la caja menos un margen de 6 (y menos 16 arriba a la izquierda si hay ícono de tipo). Si `truncated`, aviso `label-truncated`. Etiqueta exterior (evento, compuerta, datos): en `labelBox` si existe; si no, centrada debajo, ancho 90.
- Pool y carril: banda de título de 30 a la izquierda con texto girado −90°; pool colapsado: título horizontal centrado. Fase: columna con título arriba, trazo `c-lane`.
- Atributos raíz con `svgRootAttrs(meta)` y `svgAccessibleText(meta, 'bpmn')`; `<defs>` con `renderDefinitions()`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
// test/bpmn-rendering.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createScratchDirectory } from './helpers/scratch-directory.mjs';
import { compileBpmn } from '../archify/renderers/bpmn/bpmn-compiler.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'archify');
const renderer = path.join(root, 'renderers', 'bpmn', 'render-bpmn.mjs');
const checker = path.join(root, 'scripts', 'check-render-output.mjs');
const example = JSON.parse(fs.readFileSync(path.join(root, 'examples', 'all-elements.bpmn.json'), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));

test('bpmn: every node keeps its source box and every edge its interior waypoints', () => {
  const { ok, svg, receipt } = compileBpmn({ diagram: example });
  assert.equal(ok, true);
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  assert.equal(receipt.nodes.length, example.nodes.length);
  for (const node of example.nodes) {
    const got = receipt.nodes.find((n) => n.id === node.id);
    assert.deepEqual([got.x, got.y, got.width, got.height], [node.x, node.y, node.width, node.height], node.id);
    assert.ok(svg.includes(`data-node-id="${node.id}"`), node.id);
  }
  for (const edge of example.edges.filter((e) => e.waypoints?.length > 2)) {
    const got = receipt.edges.find((e) => e.id === edge.id);
    assert.deepEqual(got.points.slice(1, -1), edge.waypoints.slice(1, -1), edge.id);
  }
});

test('bpmn: tasks are drawn as a rect with exactly the source geometry', () => {
  const task = example.nodes.find((n) => n.kind === 'task');
  const { svg } = compileBpmn({ diagram: example });
  const group = svg.slice(svg.indexOf(`data-node-id="${task.id}"`));
  assert.match(group.slice(0, group.indexOf('</g>')), new RegExp(`<rect[^>]* x="${task.x}"[^>]* y="${task.y}"[^>]* width="${task.width}"[^>]* height="${task.height}"`));
});

test('bpmn: bad edges are reported, never thrown and never dropped silently', () => {
  const d = clone(example);
  const [a, b] = d.nodes;
  d.edges = [
    { id: 'short', from: a.id, to: b.id, kind: 'sequence' },
    { id: 'ghost', from: a.id, to: 'does-not-exist', kind: 'sequence', waypoints: [[0, 0], [10, 10]] },
  ];
  const { ok, receipt, warnings } = compileBpmn({ diagram: d });
  assert.equal(ok, true);
  assert.equal(receipt.edges.find((e) => e.id === 'short').points.length, 2);
  assert.equal(receipt.edges.some((e) => e.id === 'ghost'), false);
  assert.deepEqual(warnings.filter((w) => w.code === 'bad-edge').map((w) => w.elementId).sort(), ['ghost', 'short']);
});

test('bpmn: source text is escaped and a truncated label warns', () => {
  const d = clone(example);
  const task = d.nodes.find((n) => n.kind === 'task');
  task.label = '<script>alert(1)</script> ' + 'palabra '.repeat(80);
  const { svg, warnings } = compileBpmn({ diagram: d });
  assert.doesNotMatch(svg, /<script>/);
  assert.ok(warnings.some((w) => w.code === 'label-truncated' && w.elementId === task.id));
});

test('bpmn: the CLI renders the example and it passes the artifact checker', () => {
  const dir = createScratchDirectory(path.join(os.tmpdir(), 'archify-bpmn-'));
  const input = path.join(dir, 'a.bpmn.json'); const output = path.join(dir, 'a.html');
  fs.writeFileSync(input, JSON.stringify(example));
  const run = spawnSync(process.execPath, [renderer, input, output], { cwd: dir, encoding: 'utf8', timeout: 20000 });
  assert.equal(run.status, 0, run.stderr);
  assert.match(fs.readFileSync(output, 'utf8'), /data-bpmn-kind="gateway"/);
  const check = spawnSync(process.execPath, [checker, output], { encoding: 'utf8', timeout: 20000 });
  assert.equal(check.status, 0, check.stdout + check.stderr);
  const layout = spawnSync(process.execPath, [renderer, input, output, '--layout-json'], { cwd: dir, encoding: 'utf8' });
  assert.equal(JSON.parse(layout.stdout).diagram_type, 'bpmn');
});
```

- [ ] **Step 2: Verificar que fallan** — Run: `pnpm run test:focus test/bpmn-rendering.test.mjs` · Expected: FAIL.
- [ ] **Step 3: Implementar `compileBpmn` y `render-bpmn.mjs`** (este último calca la estructura de `renderers/workflow/render-workflow.mjs` usando `loadDiagram`/`writeDiagram`).
- [ ] **Step 4: Registrar el tipo** en los archivos de "Modify". Si `check-render-output.mjs` marca como error una regla de trazado pensada para geometría automática (diagonales de dos puntos, flecha sobre leyenda), hazla aviso solo cuando `diagram_type === 'bpmn'`; no la relajes para otros tipos.
- [ ] **Step 5: Generar el ejemplo dorado** — Run: `pnpm --dir archify run render:examples` · Expected: aparece `examples/bpmn-all-elements-rendered.html` y `git status` no muestra cambios en ningún otro archivo de `examples/`.
- [ ] **Step 6: Verificar** — Run: `pnpm run test:focus test/bpmn-rendering.test.mjs && node test/golden.mjs && pnpm run test:core` · Expected: PASS.
- [ ] **Step 7: Mirarlo** — abre `examples/bpmn-all-elements-rendered.html` en el navegador en tema claro y oscuro y con los 4 presets. Confirma: formas BPMN reconocibles, tonos según el spec, nada de texto fuera de caja, clic en un nodo abre su detalle. Corrige clases de tono en `bpmn-shapes.mjs` si hace falta y repite 5–6.
- [ ] **Step 8: Commit** — `git add -A && git commit -m "feat(bpmn): compiler, renderer and type registration"`

---

### Task 4: Lectores seguros de zip y XML

**Files:**
- Create: `archify/modules/bpmn-import/zip.mjs`, `archify/modules/bpmn-import/xml.mjs`, `test/bpmn-import-readers.test.mjs`, `test/fixtures/bpmn/public-works/FNDE Public Works Macroprocess - AS-IS.bpm`, `test/fixtures/bpmn/public-works/ATTRIBUTION.md`
- Modify: `THIRD_PARTY_NOTICES.md` (entrada de Public-Works: autora, URL, DOI `10.5281/zenodo.21673019`, CC BY 4.0, "fixtures de prueba sin modificar")

**Interfaces:**
- Produces:
  - `readZip(buffer, { maxEntries = 2000, maxEntryBytes = 20 * 2 ** 20, maxTotalBytes = 200 * 2 ** 20 } = {}) → Map<string, Buffer>`; lanza `ImportError`.
  - `class ImportError extends Error { code }` exportada desde `zip.mjs`; códigos `not-a-zip`, `zip-encrypted`, `zip-unsupported`, `zip-too-large`, `zip-corrupt`, `xml-invalid`, `xml-doctype`, `no-geometry`, `unsupported-format`.
  - `parseXml(text) → Document`; `children(el, localName) → Element[]`, `child(el, localName) → Element|null`, `attr(el, name) → string|undefined`, `num(el, name) → number|undefined`, `htmlToText(html) → string` en `xml.mjs`.

Decisiones:
- `readZip` lee el directorio central (firma `PK\x05\x06` buscada desde el final), soporta métodos 0 y 8 con `zlib.inflateRawSync(data, { maxOutputLength: maxEntryBytes })`. Bit 0 de flags → `zip-encrypted`. ZIP64 u otro método → `zip-unsupported`. Los nombres de entrada solo se usan como claves del `Map`; nunca se escribe a disco. Entradas de directorio (terminan en `/`) se omiten. Se comprueba el tamaño declarado antes de inflar y el acumulado después.
- `parseXml` rechaza con `xml-doctype` cualquier texto que contenga `<!DOCTYPE` (sin distinguir mayúsculas) antes de parsear; quita el BOM; usa `DOMParser` de `../code-analysis/vendor/deps.cjs` con `onError` que lanza `xml-invalid` (mismo uso que `modules/code-analysis/extract/java/projects.mjs:88`).
- Los helpers comparan por `localName`, ignorando prefijos de espacio de nombres.
- `htmlToText`: `</p>` y `<br>` → salto de línea, quita el resto de etiquetas, decodifica `&lt; &gt; &amp; &quot; &#39; &nbsp;` y entidades numéricas, colapsa espacios, recorta.

- [ ] **Step 1: Copiar el fixture** — descarga de `https://github.com/talitadalbosco/Public-Works-Macroprocess` el archivo `source_Nativo Bizagi/FNDE Public Works Macroprocess - AS-IS.bpm` (≈865 KB) sin modificar, y escribe `ATTRIBUTION.md`.

- [ ] **Step 2: Escribir las pruebas que fallan**

```js
// test/bpmn-import-readers.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readZip, ImportError } from '../archify/modules/bpmn-import/zip.mjs';
import { parseXml, children, attr, htmlToText } from '../archify/modules/bpmn-import/xml.mjs';

const bpm = fs.readFileSync(new URL('./fixtures/bpmn/public-works/FNDE Public Works Macroprocess - AS-IS.bpm', import.meta.url));
const code = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof ImportError, String(e)); return e.code; } assert.fail('did not throw'); };

test('zip: reads a real Bizagi file and its nested diagrams', () => {
  const outer = readZip(bpm);
  const diags = [...outer.keys()].filter((n) => n.endsWith('.diag'));
  assert.equal(diags.length, 31);
  const inner = readZip(outer.get(diags[0]));
  assert.match(inner.get('Diagram.xml').toString('utf8', 0, 300), /XPDL2\.2/);
});

test('zip: refuses non-zips, truncated files and anything over the limits', () => {
  assert.equal(code(() => readZip(Buffer.from('<?xml version="1.0"?><x/>'))), 'not-a-zip');
  assert.equal(code(() => readZip(Buffer.alloc(0))), 'not-a-zip');
  assert.ok(['zip-corrupt', 'not-a-zip'].includes(code(() => readZip(bpm.subarray(0, bpm.length - 200)))));
  assert.equal(code(() => readZip(bpm, { maxEntries: 3 })), 'zip-too-large');
  assert.equal(code(() => readZip(bpm, { maxEntryBytes: 1000 })), 'zip-too-large');
  assert.equal(code(() => readZip(bpm, { maxTotalBytes: 5000 })), 'zip-too-large');
});

test('xml: parses namespaced documents by local name and refuses DOCTYPE', () => {
  const doc = parseXml('﻿<a:root xmlns:a="urn:x"><a:item Id="1"/><a:item Id="2"/></a:root>');
  assert.deepEqual(children(doc.documentElement, 'item').map((e) => attr(e, 'Id')), ['1', '2']);
  assert.equal(code(() => parseXml('<!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>')), 'xml-doctype');
  assert.equal(code(() => parseXml('<x><y></x>')), 'xml-invalid');
});

test('xml: Bizagi documentation HTML becomes plain text', () => {
  assert.equal(htmlToText('<p style="x"><span>El registro &lt;A&gt; &amp;&nbsp;B</span></p><p>Dos</p>'), 'El registro <A> & B\nDos');
  assert.equal(htmlToText(''), '');
});
```

- [ ] **Step 3: Verificar que fallan** — Run: `pnpm run test:focus test/bpmn-import-readers.test.mjs` · Expected: FAIL.
- [ ] **Step 4: Implementar `zip.mjs` y `xml.mjs`.**
- [ ] **Step 5: Verificar que pasan** — mismo comando · Expected: PASS.
- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(bpmn-import): bounded zip reader and safe XML helpers"`

---

### Task 5: Importador BPMN 2.0 XML

**Files:**
- Create: `archify/modules/bpmn-import/from-bpmn-xml.mjs`, `test/bpmn-import-xml.test.mjs`, `test/fixtures/bpmn/own/camunda-style.bpmn`, `test/fixtures/bpmn/own/no-di.bpmn`, `test/fixtures/bpmn/public-works/P00_Macroprocess for Public Works FNDE and Municipalities - AS IS.bpmn`, `test/fixtures/bpmn/public-works/P15. Submission of Proposals.bpmn`

**Interfaces:**
- Consumes: Task 4 (`parseXml`, helpers, `htmlToText`, `ImportError`), Task 1 (`validateSchema`).
- Produces: `importBpmnXml(text, { fileName }) → ImportResult` (tipos en la cabecera del plan). Un `ImportedDiagram` por `BPMNDiagram`. `name`: atributo `name` del diagrama, si no el del `collaboration`/primer `process`, si no `fileName` sin extensión. Cada `document` pasa `validateSchema('bpmn')` salvo por `meta.output`, que no se pone.

Decisiones:
- Mapeo de elementos: `startEvent`/`endEvent`/`intermediateCatchEvent`/`intermediateThrowEvent`/`boundaryEvent` → `event` (`trigger` por el hijo `*EventDefinition`; más de uno → `multiple`; `boundaryEvent` → `position: intermediate`, `attachedTo: attachedToRef`, `interrupting: cancelActivity !== 'false'`); `task`, `userTask`, `manualTask`, `serviceTask`, `sendTask`, `receiveTask`, `scriptTask`, `businessRuleTask` → `task`; `subProcess`, `callActivity`, `transaction`, `adHocSubProcess` → `subprocess` (`collapsed` = `BPMNShape@isExpanded !== 'true'`; `callActivity@calledElement` → `calls[nodeId]`); `*Gateway` → `gateway`; `dataObjectReference`/`dataObject` → `dataObject`; `dataStoreReference` → `dataStore`; `textAnnotation` (texto del hijo `text`) → `annotation`; `group` → `group`; `participant` → pool (`collapsed` si no tiene `processRef` o `isExpanded="false"`); `lane` → carril (anidados se aplanan); `sequenceFlow`, `messageFlow`, `association`, `dataInputAssociation`/`dataOutputAssociation` → flechas. `loop` por `standardLoopCharacteristics` / `multiInstanceLoopCharacteristics@isSequential`.
- Geometría solo de `BPMNShape/Bounds` y `BPMNEdge/waypoint`; `BPMNLabel/Bounds` → `labelBox` (nodos) o su centro → `labelAt` (flechas).
- Cualquier elemento de flujo con `BPMNShape` cuyo tipo no esté en la lista → `kind: 'generic'` + aviso `unknown-element`. Elemento de la lista sin `BPMNShape` → se omite + aviso `missing-geometry` (los `dataObject` sin referencia dibujada son el caso normal: sin aviso).
- `documentation` → `explanation` vía `htmlToText`, recortada a 1200 con aviso `explanation-truncated`.
- Etiquetas recortadas (`trim`) y con espacios colapsados. Ids sin el prefijo `Id_`.
- Sin ningún `BPMNShape` en todo el archivo → `ImportError('no-geometry')` con mensaje "el archivo no trae la disposición del diagrama (BPMNDiagram)".
- **Correcciones Bizagi** (solo si la raíz declara un espacio de nombres que contiene `bizagi.com`): (1) un pool de 700×350 cuyo proceso no tiene elementos dibujados y que no contiene a ningún otro shape, llamado "Main Process"/"Processo principal"/"Proceso principal" o sin carriles, se omite sin aviso; (2) carriles: `lane.x += pool.x` cuando `lane.x + lane.width` así calculado queda dentro del pool y el valor literal no. Para archivos no Bizagi no se corrige nada.
- `meta`: `title` = nombre del diagrama; `source` = `{format: 'bpmn-xml', file: fileName, diagram: name}`.

- [ ] **Step 1: Preparar fixtures** — copia los dos `.bpmn` de `bpmn/AS-IS_EN/` del repo Public-Works sin modificar. Escribe a mano `camunda-style.bpmn` (sin espacio de nombres Bizagi; un `participant` en x=100 con dos `lane` de coordenadas absolutas x=130; inicio → `userTask` con `boundaryEvent` de temporizador no interruptor → `exclusiveGateway` → `callActivity calledElement="Process_child"` → fin; un `messageFlow`; un `bpmn:choreographyTask` con shape, para el caso desconocido) y `no-di.bpmn` (mismo proceso sin `BPMNDiagram`).

- [ ] **Step 2: Escribir las pruebas que fallan**

```js
// test/bpmn-import-xml.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { importBpmnXml } from '../archify/modules/bpmn-import/from-bpmn-xml.mjs';
import { ImportError } from '../archify/modules/bpmn-import/zip.mjs';
import { validateSchema } from '../archify/renderers/shared/validator.mjs';

const read = (p) => fs.readFileSync(new URL(`./fixtures/bpmn/${p}`, import.meta.url), 'utf8');
const P00 = 'public-works/P00_Macroprocess for Public Works FNDE and Municipalities - AS IS.bpmn';
const valid = (doc) => validateSchema('bpmn', { ...doc, meta: { ...doc.meta, output: 'x.html' } });

test('bpmn-xml: standard file maps every element and keeps literal geometry', () => {
  const { diagrams, warnings } = importBpmnXml(read('own/camunda-style.bpmn'), { fileName: 'camunda-style.bpmn' });
  assert.equal(diagrams.length, 1);
  const { document: d, calls } = diagrams[0];
  valid(d);
  assert.equal(d.meta.source.format, 'bpmn-xml');
  const by = (k) => d.nodes.filter((n) => n.kind === k);
  assert.equal(by('task')[0].taskType, 'user');
  const boundary = by('event').find((e) => e.attachedTo);
  assert.deepEqual([boundary.position, boundary.trigger, boundary.interrupting], ['intermediate', 'timer', false]);
  assert.equal(by('gateway')[0].gatewayType, 'exclusive');
  assert.deepEqual(Object.values(calls), ['Process_child']);
  assert.ok(d.edges.some((e) => e.kind === 'message'));
  assert.ok(d.lanes.every((l) => l.x === 130));           // not Bizagi: no lane correction
  assert.equal(by('generic').length, 1);
  assert.deepEqual(warnings.map((w) => w.code), ['unknown-element']);
});

test('bpmn-xml: a file without diagram interchange is refused with a clear error', () => {
  assert.throws(() => importBpmnXml(read('own/no-di.bpmn'), { fileName: 'no-di.bpmn' }),
    (e) => e instanceof ImportError && e.code === 'no-geometry');
});

test('bpmn-xml: Bizagi export of P00 is corrected to what Bizagi draws', () => {
  const { diagrams } = importBpmnXml(read(P00), { fileName: 'P00.bpmn' });
  const d = diagrams[0].document;
  valid(d);
  assert.equal(d.pools.length, 1);                         // hidden default pool dropped
  assert.equal(d.pools[0].label, 'Public Works Macroprocess - FNDE and Municipalities');
  assert.equal(d.lanes.length, 6);
  const pool = d.pools[0];
  for (const lane of d.lanes) {
    assert.ok(lane.x >= pool.x && lane.x + lane.width <= pool.x + pool.width + 0.5, lane.label);
  }
  assert.equal(d.nodes.filter((n) => n.kind === 'gateway').length, 15);
  assert.equal(d.nodes.filter((n) => n.kind === 'subprocess').length, 27);
  assert.equal(d.edges.filter((e) => e.kind === 'sequence').length, 57);
  assert.ok(d.nodes.every((n) => !n.id.startsWith('Id_')));
  assert.ok(d.nodes.every((n) => !/<\w+[^>]*>/.test(n.explanation ?? '')));
});
```

- [ ] **Step 3: Verificar que fallan** — Run: `pnpm run test:focus test/bpmn-import-xml.test.mjs` · Expected: FAIL.
- [ ] **Step 4: Implementar `importBpmnXml`.** Si algún número de P00 no coincide, abre el fixture y comprueba cuál es el dato real antes de tocar la aserción; anota la discrepancia en el mensaje de commit.
- [ ] **Step 5: Verificar que pasan** — mismo comando · Expected: PASS.
- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(bpmn-import): BPMN 2.0 XML importer with Bizagi corrections"`

---

### Task 6: Importador Bizagi `.bpm` y paridad entre formatos

**Files:**
- Create: `archify/modules/bpmn-import/from-xpdl.mjs`, `archify/modules/bpmn-import/from-bizagi-bpm.mjs`, `test/bpmn-import-bizagi.test.mjs`, `test/fixtures/bpmn/own/small.xpdl`

**Interfaces:**
- Consumes: Task 4, Task 5 (para la prueba de paridad).
- Produces:
  - `importXpdl(text, { fileName }) → ImportResult` (siempre un diagrama).
  - `importBizagiBpm(buffer, { fileName }) → ImportResult`: un diagrama por `.diag`, en orden alfabético de `name`; avisos concatenados con `diagram` relleno.

Decisiones (XPDL 2.2 tal como lo escribe Bizagi; verifica cada nombre contra el fixture real):
- `Package@Name` → nombre del diagrama. `WorkflowProcess@Id` → `processIds`.
- `Pool`: `BoundaryVisible="false"` → se omite (sus elementos sí se dibujan). `Lane` (`@ParentPool`), `Milestone` (`@ParentPool`) → `milestones`.
- `Activity` por hijo: `Route` → `gateway` (`@GatewayType`: ausente/`Exclusive`/`XOR` → `exclusive`; `Parallel`/`AND` → `parallel`; `Inclusive`/`OR` → `inclusive`; `Complex` → `complex`; `EventBased*` o `@ExclusiveType="Event"` → `eventBased`); `Event/StartEvent|IntermediateEvent|EndEvent` → `event` (`@Trigger`/`@Result`: `None`, `Message`, `Timer`, `Link`, `Terminate`, `Error`, `Signal`, `Conditional`/`Rule`, `Escalation`, `Compensation`, `Cancel`, `Multiple`; `IntermediateEvent@Target` → `attachedTo`; hijo `TriggerResultMessage@CatchThrow="THROW"` → `throwing`); `Implementation/SubFlow` → `subprocess` colapsado, `SubFlow@Id` → `calls`; `BlockActivity` → `subprocess` expandido; `Implementation/Task` → `task` (`TaskUser`, `TaskManual`, `TaskService`, `TaskSend`, `TaskReceive`, `TaskScript`, `TaskBusinessRule`); `Loop@LoopType` → `loop`.
- `Transition` → `sequence` (etiqueta `@Name`; `Condition@Type="OTHERWISE"` → `default`, `"CONDITION"` → `conditional`). `MessageFlow` → `message`. `Association` → `association`. `DataAssociation` → `dataAssociation`.
- `DataObject` y `DataStoreReference` (nombre desde el `DataStore` referenciado) → nodos. `Artifact`: `@ArtifactType="Annotation"` → `annotation`; `"Group"` → `group`; `@BizAgiArtifactType="FormattedText"` y `"Header"` → `text` con `label = htmlToText(@TextAnnotation)`; cualquier otro → `generic` + aviso.
- Geometría: primer `NodeGraphicsInfo` (`@Width`, `@Height`, hijo `Coordinates@XCoordinate/@YCoordinate`); flechas: lista de `Coordinates` del `ConnectorGraphicsInfo`. Las coordenadas de carriles y actividades se convierten a absolutas si el fixture demuestra que son relativas a su contenedor: la prueba de paridad es el árbitro.
- `Description`/`Documentation` → `explanation` vía `htmlToText`, tope 1200 con aviso.
- `importBizagiBpm`: `readZip` del `.bpm`; por cada entrada `*.diag`, `readZip` y `importXpdl(Diagram.xml)`. Si el buffer empieza por `<` → `ImportError('unsupported-format')` con mensaje "parece XML, no un .bpm de Bizagi; ¿es un .bpmn?". Sin entradas `.diag` → `unsupported-format`.
- `meta.source` = `{format: 'bizagi-bpm', file, diagram}`.

- [ ] **Step 1: Escribir `small.xpdl`** a mano: un pool visible con 2 carriles y 1 fase, un pool oculto, inicio → `TaskUser` con evento de temporizador de borde → `Route` paralela → `SubFlow` → fin; un `MessageFlow`, un `DataStoreReference` con asociación, un `Artifact` `FormattedText` con HTML y un `Artifact` de tipo inventado.

- [ ] **Step 2: Escribir las pruebas que fallan**

```js
// test/bpmn-import-bizagi.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { importXpdl } from '../archify/modules/bpmn-import/from-xpdl.mjs';
import { importBizagiBpm } from '../archify/modules/bpmn-import/from-bizagi-bpm.mjs';
import { importBpmnXml } from '../archify/modules/bpmn-import/from-bpmn-xml.mjs';
import { ImportError } from '../archify/modules/bpmn-import/zip.mjs';
import { validateSchema } from '../archify/renderers/shared/validator.mjs';

const fx = (p) => new URL(`./fixtures/bpmn/${p}`, import.meta.url);
const valid = (doc) => validateSchema('bpmn', { ...doc, meta: { ...doc.meta, output: 'x.html' } });
const P00 = 'P00_Macroprocess for Public Works FNDE and Municipalities - AS IS';
const bpm = importBizagiBpm(fs.readFileSync(fx('public-works/FNDE Public Works Macroprocess - AS-IS.bpm')), { fileName: 'AS-IS.bpm' });

test('xpdl: small file maps every element kind', () => {
  const { diagrams, warnings } = importXpdl(fs.readFileSync(fx('own/small.xpdl'), 'utf8'), { fileName: 'small.xpdl' });
  const { document: d, calls } = diagrams[0];
  valid(d);
  assert.equal(d.pools.length, 1);
  assert.deepEqual([d.lanes.length, d.milestones.length], [2, 1]);
  const kinds = d.nodes.map((n) => n.kind);
  for (const k of ['event', 'task', 'gateway', 'subprocess', 'dataStore', 'text', 'generic']) assert.ok(kinds.includes(k), k);
  assert.equal(d.nodes.find((n) => n.kind === 'task').taskType, 'user');
  assert.equal(d.nodes.find((n) => n.kind === 'gateway').gatewayType, 'parallel');
  assert.ok(d.nodes.find((n) => n.kind === 'event' && n.attachedTo && n.trigger === 'timer'));
  assert.doesNotMatch(d.nodes.find((n) => n.kind === 'text').label, /<|&lt;/);
  assert.equal(Object.keys(calls).length, 1);
  assert.ok(d.edges.some((e) => e.kind === 'message') && d.edges.some((e) => e.kind === 'association'));
  assert.deepEqual(warnings.map((w) => w.code), ['unknown-element']);
});

test('bizagi: real file yields 31 valid diagrams with phases', () => {
  assert.equal(bpm.diagrams.length, 31);
  for (const { document } of bpm.diagrams) valid(document);
  const d = bpm.diagrams.find((x) => x.name === P00).document;
  assert.equal(d.milestones.length, 6);
  assert.equal(d.milestones[0].label, 'S1. Conception and Planning');
  assert.deepEqual([d.pools.length, d.lanes.length], [1, 6]);
  assert.ok(d.nodes.filter((n) => n.kind === 'text').length >= 2);   // Header + FormattedText
  assert.equal(bpm.warnings.filter((w) => w.code === 'unknown-element').length, 0);
});

test('bizagi: the .bpm and its exported .bpmn agree on shared geometry', () => {
  const a = bpm.diagrams.find((x) => x.name === P00).document;
  const b = importBpmnXml(fs.readFileSync(fx(`public-works/${P00}.bpmn`), 'utf8'), { fileName: 'P00.bpmn' }).diagrams[0].document;
  const box = (n) => [n.x, n.y, n.width, n.height].map((v) => Math.round(v));
  const shared = (ka) => (ka === 'text' ? false : true);
  for (const key of ['pools', 'lanes']) {
    assert.deepEqual(Object.fromEntries(a[key].map((n) => [n.id, box(n)])), Object.fromEntries(b[key].map((n) => [n.id, box(n)])), key);
  }
  const bNodes = new Map(b.nodes.map((n) => [n.id, n]));
  let compared = 0;
  for (const n of a.nodes.filter((x) => shared(x.kind))) {
    const other = bNodes.get(n.id);
    if (!other) continue;                                   // only elements both formats carry
    assert.deepEqual([n.kind, ...box(n)], [other.kind, ...box(other)], n.id);
    compared += 1;
  }
  assert.ok(compared >= 60, `only ${compared} nodes compared`);
  const bEdges = new Map(b.edges.map((e) => [e.id, e]));
  for (const e of a.edges.filter((x) => x.kind === 'sequence')) {
    assert.deepEqual(e.waypoints.map((p) => p.map(Math.round)), bEdges.get(e.id).waypoints.map((p) => p.map(Math.round)), e.id);
  }
});

test('bizagi: an XML file handed in as .bpm is refused with a helpful error', () => {
  assert.throws(() => importBizagiBpm(Buffer.from('<?xml version="1.0"?><definitions/>'), { fileName: 'x.bpm' }),
    (e) => e instanceof ImportError && e.code === 'unsupported-format' && /bpmn/i.test(e.message));
});
```

- [ ] **Step 3: Verificar que fallan** — Run: `pnpm run test:focus test/bpmn-import-bizagi.test.mjs` · Expected: FAIL.
- [ ] **Step 4: Implementar `importXpdl` e `importBizagiBpm`.** La prueba de paridad manda: si falla por un desajuste sistemático, corrige el importador que se aleje de lo que Bizagi dibuja (compara con `Thumbnail.png` dentro del `.diag`), no la prueba.
- [ ] **Step 5: Verificar que pasan** — Run: `pnpm run test:focus test/bpmn-import-bizagi.test.mjs test/bpmn-import-xml.test.mjs` · Expected: PASS.
- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(bpmn-import): Bizagi .bpm importer and format parity"`

---

### Task 7: Comando `archify import bpmn`

**Files:**
- Create: `archify/modules/bpmn-import/import.mjs`, `test/bpmn-import-cli.test.mjs`
- Modify: `archify/bin/archify.mjs` (`case 'import':` junto a `case 'migrate':` en ~7440; línea de uso en el mapa de ~2224: `import: 'bpmn <file.bpmn|file.bpm|dir> <out-dir> [--no-render] [--json]'`)

**Interfaces:**
- Consumes: `importBpmnXml`, `importBizagiBpm`, `ImportError`, y el renderer por subproceso (`rendererPath('bpmn')`).
- Produces:
  - `slugify(name) → string`: minúsculas, NFKD sin diacríticos, todo lo que no sea `[a-z0-9]` → `-`, sin guiones repetidos ni en los extremos, máximo 80 caracteres; vacío → `diagram`.
  - `planOutputs(result: ImportResult) → [{diagram: ImportedDiagram, base: string}]`: `base` único; colisiones reciben `-2`, `-3`… en orden.
  - `runImport({ input, outDir, render = true }) → { files: [{json, html?}], warnings: ImportWarning[] }`.
  - CLI: código 0 si se escribió todo; 1 con mensaje en stderr `import failed: <archivo>: <mensaje>` ante `ImportError`. `--json` imprime `{ok, files, warnings}`.

Decisiones:
- Entrada: extensión `.bpmn` → `importBpmnXml`; `.bpm` → `importBizagiBpm`; directorio → todos los `.bpmn` y `.bpm` directos (no recursivo), en orden alfabético, como un solo `ImportResult`; otra cosa → `ImportError('unsupported-format')`.
- Atomicidad: se importan y planifican **todos** los diagramas en memoria antes de escribir nada; un error en cualquiera no deja archivos.
- Enlaces: mapa `processId → base` con todos los diagramas del lote; por cada `calls[nodeId]` resuelto, `node.drilldowns = [{ href: '<base>.html', label: <nombre del diagrama destino recortado a 80>, diagram_type: 'bpmn' }]`; no resuelto → aviso `unresolved-subprocess`. Nunca enlazar un diagrama consigo mismo.
- Escribe `<outDir>/<base>.bpmn.json` (2 espacios, `meta.output = '<base>.html'`) y, salvo `--no-render`, ejecuta el renderer para producir `<outDir>/<base>.html`. Los avisos `label-truncated` del renderer se suman al resumen.
- Resumen en stdout: `imported N diagram(s) → <outDir>` y una línea por código de aviso con su cuenta y hasta 5 ejemplos (`diagrama: elemento`).

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
// test/bpmn-import-cli.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createScratchDirectory } from './helpers/scratch-directory.mjs';
import { slugify, planOutputs } from '../archify/modules/bpmn-import/import.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, '..', 'archify', 'bin', 'archify.mjs');
const fx = (p) => path.join(here, 'fixtures', 'bpmn', p);
const run = (...args) => spawnSync(process.execPath, [cli, 'import', 'bpmn', ...args], { encoding: 'utf8', timeout: 120000 });
const out = () => createScratchDirectory(path.join(os.tmpdir(), 'archify-bpmn-import-'));

test('import: names are safe, readable and never collide', () => {
  assert.equal(slugify('P15. Submission of Proposals'), 'p15-submission-of-proposals');
  assert.equal(slugify('Proceso de atención / consultorio'), 'proceso-de-atencion-consultorio');
  assert.equal(slugify('¿¡!?'), 'diagram');
  assert.ok(slugify('x'.repeat(200)).length <= 80);
  const d = (name) => ({ name, processIds: [], calls: {}, document: {} });
  assert.deepEqual(planOutputs({ diagrams: [d('A b'), d('a-b'), d('A/B')], warnings: [] }).map((p) => p.base), ['a-b', 'a-b-2', 'a-b-3']);
});

test('import: a Bizagi file becomes linked JSON + HTML per diagram', () => {
  const dir = out();
  const r = run(fx('public-works/FNDE Public Works Macroprocess - AS-IS.bpm'), dir, '--json');
  assert.equal(r.status, 0, r.stderr);
  const report = JSON.parse(r.stdout);
  assert.equal(report.files.length, 31);
  for (const f of report.files) { assert.ok(fs.existsSync(f.json)); assert.ok(fs.existsSync(f.html)); }
  const p00 = JSON.parse(fs.readFileSync(report.files.find((f) => path.basename(f.json).startsWith('p00')).json, 'utf8'));
  const linked = p00.nodes.filter((n) => n.drilldowns);
  assert.ok(linked.length >= 20, `only ${linked.length} sub-processes linked`);
  for (const n of linked) assert.ok(fs.existsSync(path.join(dir, n.drilldowns[0].href)), n.drilldowns[0].href);
});

test('import: a single .bpmn works and --no-render writes only JSON', () => {
  const dir = out();
  const r = run(fx('own/camunda-style.bpmn'), dir, '--no-render', '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(dir), ['camunda-style.bpmn.json']);
  assert.ok(JSON.parse(r.stdout).warnings.some((w) => w.code === 'unresolved-subprocess'));
});

test('import: bad input fails loudly and leaves nothing behind', () => {
  for (const [name, bytes] of [['broken.bpm', Buffer.from('not a zip at all')], ['empty.bpmn', Buffer.from('')], ['notes.txt', Buffer.from('hi')]]) {
    const src = out(); const dir = out();
    const file = path.join(src, name); fs.writeFileSync(file, bytes);
    const r = run(file, dir);
    assert.notEqual(r.status, 0, name);
    assert.match(r.stderr, new RegExp(`import failed: .*${name.replace('.', '\\.')}`));
    assert.deepEqual(fs.readdirSync(dir), [], name);
  }
  const src = out(); const dir = out();
  fs.copyFileSync(fx('own/camunda-style.bpmn'), path.join(src, 'ok.bpmn'));
  fs.copyFileSync(fx('own/no-di.bpmn'), path.join(src, 'zz-bad.bpmn'));
  assert.notEqual(run(src, dir).status, 0);
  assert.deepEqual(fs.readdirSync(dir), []);                // all-or-nothing across a folder
});
```

- [ ] **Step 2: Verificar que fallan** — Run: `pnpm run test:focus test/bpmn-import-cli.test.mjs` · Expected: FAIL.
- [ ] **Step 3: Implementar `import.mjs` y el `case 'import'`** (el caso en `archify.mjs` solo parsea argumentos y delega; sigue el estilo de `runMigrate`).
- [ ] **Step 4: Verificar que pasan** — mismo comando · Expected: PASS.
- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(bpmn-import): archify import bpmn command with sub-process links"`

---

### Task 8: Formas de decisión, inicio y fin en `workflow`

**Files:**
- Modify: `archify/schemas/workflow.schema.json` (propiedad de nodo `shape`: enum `card`|`decision`|`start`|`end`), `archify/renderers/workflow/workflow-compiler.mjs` (`renderNode` ~5644, `renderEdgePath` ~5696, y donde se resuelven los tamaños por defecto del nodo), `archify/renderers/shared/generated-validators.mjs` (regenerado), `archify/renderers/workflow/README.md`
- Create: `archify/examples/purchase-approval.workflow.json`, `test/workflow-shapes.test.mjs`

**Interfaces:**
- Consumes: `gatewayShape`, `eventShape`, `clipToOutline` de `archify/renderers/bpmn/bpmn-shapes.mjs`.
- Produces: `shape` en nodos de `workflow` con `schema_version: 2`.

Decisiones:
- `shape` solo con `schema_version: 2`. En v1, un nodo con `shape` distinto de `card` es un error de diagnóstico ("usa schema_version 2 para formas"); v1 conserva su salida byte a byte.
- Tamaños por defecto cuando el nodo no trae `width`/`height`: `decision` 104×64, `start` y `end` 44×44. El motor de colocación recibe esos tamaños como si los hubiera escrito el autor; no se cambia nada más del motor.
- `renderNode`: para `decision` dibuja `gatewayShape(box, 'exclusive')` sin el marcador `×` (el rombo vacío es la decisión clásica) y la etiqueta dentro con `fitLabel` sobre el rectángulo inscrito (mitad de ancho y alto); `sublabel` y `tag` se omiten del dibujo y quedan en el detalle. `start`/`end`: `eventShape` con `position` correspondiente y la etiqueta debajo.
- `renderEdgePath`: tras calcular el recorrido, si el nodo de un extremo tiene forma no rectangular, sustituye ese extremo por `clipToOutline(kind, box, extremo, puntoVecino)`. Solo se mueve el punto final a lo largo de su último tramo; ningún otro punto cambia.
- Un nodo sin `shape` o con `shape: "card"` produce exactamente el mismo marcado que hoy.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
// test/workflow-shapes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compileWorkflow } from '../archify/renderers/workflow/workflow-compiler.mjs';

const load = (name) => JSON.parse(fs.readFileSync(new URL(`../archify/examples/${name}`, import.meta.url), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));
const compile = (workflow) => compileWorkflow({ workflow });

test('workflow shapes: the purchase example draws a diamond, a start and an end', () => {
  const result = compile(load('purchase-approval.workflow.json'));
  assert.equal(result.ok, true, result.error);
  assert.match(result.svg, /data-node-shape="decision"/);
  assert.match(result.svg, /data-node-shape="start"/);
  assert.match(result.svg, /data-node-shape="end"/);
  assert.doesNotMatch(result.svg, /NaN|undefined/);
});

test('workflow shapes: every arrow that touches a decision ends on the diamond outline', () => {
  const wf = load('purchase-approval.workflow.json');
  const result = compile(wf);
  const decision = wf.nodes.find((n) => n.shape === 'decision');
  const box = result.receipt.nodes.find((n) => n.id === decision.id);
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const onOutline = ([x, y]) => Math.abs(Math.abs(x - cx) / (box.width / 2) + Math.abs(y - cy) / (box.height / 2) - 1) < 0.02;
  const touching = result.receipt.edges.filter((e) => e.from === decision.id || e.to === decision.id);
  assert.ok(touching.length >= 3);
  for (const e of touching) assert.ok(onOutline(e.from === decision.id ? e.points[0] : e.points.at(-1)), `${e.from}→${e.to}`);
});

test('workflow shapes: documents without shape compile to identical SVG', () => {
  for (const name of ['agent-tool-call.workflow.json', 'release-delivery.workflow.json']) {
    const wf = load(name);
    const withCard = clone(wf); withCard.nodes.forEach((n) => { n.shape = 'card'; });
    if (wf.schema_version === 2) assert.equal(compile(withCard).svg, compile(wf).svg, name);
  }
});

test('workflow shapes: schema v1 refuses shapes instead of guessing', () => {
  const v1 = load('incident-response.workflow.json');
  assert.equal(v1.schema_version, 1);
  v1.nodes[0].shape = 'decision';
  let failed = false;
  try { failed = compile(v1).ok === false; } catch { failed = true; }
  assert.equal(failed, true);
});
```

Si el recibo de `compileWorkflow` no expone `nodes`/`edges` con esas claves, adapta en la prueba los nombres de acceso al recibo real (léelo con `--layout-json` sobre un ejemplo) sin debilitar las aserciones.

- [ ] **Step 2: Escribir el ejemplo** `purchase-approval.workflow.json` (v2): inicio → "Registrar solicitud" → decisión "¿Monto > 1000?" con ramas "Sí" → "Aprobación gerencia" y "No" → "Aprobación directa", ambas → "Emitir orden" → fin; una rama de rechazo desde la decisión de gerencia a un segundo fin. Dos carriles.
- [ ] **Step 3: Verificar que fallan** — Run: `pnpm run test:focus test/workflow-shapes.test.mjs` · Expected: FAIL.
- [ ] **Step 4: Implementar** el campo, los tamaños por defecto, el dibujo y el recorte; regenerar validadores (`pnpm --dir archify run generate:validators`).
- [ ] **Step 5: Verificar** — Run: `pnpm run test:focus test/workflow-shapes.test.mjs && node test/golden.mjs && pnpm run test:changed` · Expected: PASS; `git status` sin cambios en `examples/*.html` existentes.
- [ ] **Step 6: Mirarlo** — renderiza el ejemplo y confirma en el navegador que ninguna flecha flota ni atraviesa el rombo y que la pregunta se lee dentro.
- [ ] **Step 7: Commit** — `git add -A && git commit -m "feat(workflow): decision, start and end node shapes"`

---

### Task 9: Documentación, skill y cierre

**Files:**
- Create: `archify/renderers/bpmn/README.md`
- Modify: `archify/SKILL.md`, `archify/schemas/README.md`, `archify/references/authoring-contract.md`, `archify/package.json` (`description`), `README.md` (una sección corta "BPMN and Bizagi import"), `CHANGELOG.md`, y cualquier otro archivo que `pnpm run test:full` exija para quedar igual que la línea base

**Interfaces:**
- Consumes: todo lo anterior.

Contenido obligatorio:
- `renderers/bpmn/README.md`: cuándo usar `bpmn` (siempre con coordenadas; normalmente vía importación) frente a `workflow` con `shape` (proceso descrito de palabra); tabla de `kind` y campos; el comando `archify import bpmn` con sus opciones, códigos de aviso y límites de tamaño; las dos correcciones Bizagi; qué se pierde al importar (colores, fuentes, propiedades de Bizagi; fases y bloques de texto solo vienen en `.bpm`).
- `SKILL.md`: (1) si el usuario entrega un `.bpm` o `.bpmn`, ejecutar `archify import bpmn` y no reescribir el diagrama a mano; después se puede editar el `.bpmn.json` (etiquetas, `explanation`, `cards`) y volver a renderizar; (2) al describir un proceso sin archivo, usar `workflow` v2 con `shape: "decision"` en cada bifurcación y `start`/`end` en los extremos; (3) `bpmn` en la lista de tipos.
- `authoring-contract.md`: regla de `shape` y que `bpmn` no admite colocación automática.

- [ ] **Step 1: Escribir la documentación** de arriba.
- [ ] **Step 2: Suite completa** — Run: `pnpm run test:full 2>&1 | tail -60` · Expected: ningún fallo que no esté en `docs/superpowers/plans/baseline-2026-11-29.txt`. Si una prueba que enumera tipos (galería, guía, página de inicio, textos del sitio) falla por `bpmn`, haz el cambio mínimo que la satisface; no traduzcas READMEs ni regeneres el sitio. `archify.zip` solo se regenera si una prueba que antes pasaba ahora falla por él.
- [ ] **Step 3: Comprobación visual final** (requisito del spec)

Run: `node archify/bin/archify.mjs import bpmn "test/fixtures/bpmn/public-works/FNDE Public Works Macroprocess - AS-IS.bpm" /tmp/processy-check`
Abre `p00-…html` en tema claro y oscuro. Extrae `Thumbnail.png` del `.diag` de P00 y compáralo lado a lado: mismas posiciones de pools, carriles, fases, nodos y recorridos. Navega por un subproceso enlazado. Cuenta cuántos avisos `label-truncated` hay en P00 y anótalo en el mensaje de commit; si superan el 15 % de las etiquetas, detente y repórtalo en vez de ajustar por tu cuenta (es el riesgo principal del spec y la decisión es del usuario).
- [ ] **Step 4: Commit** — `git add -A && git commit -m "docs(bpmn): renderer README, skill guidance and changelog"`
