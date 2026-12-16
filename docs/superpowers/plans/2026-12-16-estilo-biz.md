# Estilo `biz` e íconos BPMN del builder: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Processy gana un quinto estilo, `biz`, y su juego de íconos BPMN pasa a ser el del builder en los cinco estilos.

**Architecture:** `biz` es un estilo más: un bloque de variables por tema en `viewer/viewer.css` y su entrada en cada lista de estilos. Los íconos se portan a `bpmn-shapes.mjs` como un grupo `<g class="bpmn-glyph">` escalado desde la cuadrícula de 24 del builder; su color sale de dos variables CSS (`--glyph`, `--glyph-bg`) que solo `biz` define, así que los otros cuatro estilos conservan el color de hoy. Lo propio de `biz` en un mapa BPMN (color del símbolo por tipo, franja del nombre, letra sans) son reglas del bloque `<style>` que el compilador BPMN ya incrusta en el SVG, acotadas con `svg[data-bpmn-ui][data-preset="biz"]`.

**Tech Stack:** Node 22, ESM sin compilar, `node:test`, SVG y CSS a mano, Playwright para las pruebas de navegador que ya existen.

**Spec:** `docs/superpowers/specs/2026-12-16-estilo-biz-design.md` y su anexo `docs/superpowers/specs/2026-12-16-estilo-biz-iconos.md` (la geometría de cada ícono). Quien ejecuta lee los dos.

## Global Constraints

- `classic` sigue siendo el estilo por defecto; ningún diagrama cambia de estilo solo.
- Las variables de color de `classic`, `signal-flow`, `blueprint` y `editorial` no cambian ni un valor.
- Un diagrama que no es BPMN se renderiza idéntico en los cuatro estilos existentes: sus goldens no cambian.
- No cambian tamaños, posiciones ni rutas de ningún nodo; no se agregan tipos al esquema `bpmn`.
- El importador y el esquema siguen aceptando todos los elementos de hoy.
- Nada privado de la maqueta entra al repo: solo geometría de íconos y colores. Los fixtures usan nombres neutros.
- Textos: nombre «Biz»; pista «Business process colours» (en) y «Colores de proceso de negocio» (es). La palabra «Bizagi» no aparece en ningún texto nuevo.
- `biz` no se agrega a `archify/delta/architecture-delta.mjs`.
- Colores claros de tipo, exactos: tarea `#E6EFFB`/`#2F67B1`, inicio `#E4F2B2`/`#8DA62A`, compuerta `#FFFBC4`/`#B3A230`, intermedio `#FBF4D0`/`#A68B2C`, fin `#F4B3B3`/`#A3262B` (relleno/trazo).
- Código, identificadores, mensajes de commit y documentación del producto en inglés, como el resto del repo. Commits convencionales (`feat(viewer): …`).
- Las pruebas se corren de a una, nunca en paralelo. No se regenera `archify.zip` ni se cambia ninguna versión.
- Cada tarea deja verde `pnpm test` y `pnpm run test:generated`: regenera lo que su cambio deja viejo y nada más.

## Review Focus

- **Cambiar de estilo en vivo sobre un mapa BPMN** (de `biz` a otro y de vuelta): no quedan colores, letra ni franja de `biz` en otro estilo. Lo fija la prueba de marcado idéntico entre estilos (Tarea 3, paso 1).
- **Exportar a SVG o PNG un mapa BPMN en `biz`:** el archivo exportado lleva los colores de `biz` y los símbolos con su grosor, sin depender del CSS de la página. Lo fija la prueba de horneado (Tarea 3, paso 2).
- **Marco de proceso con tonos de estado en `biz`:** el símbolo de un nodo pintado «hecho» o «vencido» toma el tono de estado, no el azul o rojo del tipo. Lo fija la prueba del marco (Tarea 3, paso 3).
- **Nodos muy chicos o muy grandes de un archivo importado** (evento de 16 px, de 80 px, tarea angosta): el símbolo queda dentro de la caja y con trazo parejo. Lo fija la prueba de tamaños (Tarea 2, paso 1).
- **Un diagrama que no es BPMN en `biz`** con texto en color de tipo: se lee (4,5:1 o más). Lo fija la prueba de contraste (Tarea 1, paso 2).

---

## Archivos

| Archivo | Qué cambia |
| --- | --- |
| `viewer/viewer.css` | Bloques de variables de `biz` (claro y oscuro), muestra del menú, texto de tipo más oscuro en `biz` claro, símbolo según tono de estado en el marco |
| `viewer/template.source.html` | Opción del menú, lista `PRESETS`, etiqueta |
| `archify/schemas/common.schema.json`, `archify/schemas/workflow.schema.json` | `biz` en el enum de `visual_preset` |
| `archify/embed/index.mjs`, `archify/renderers/shared/svg-bake.mjs`, `archify/renderers/shared/node-card-style.mjs` | `biz` en sus listas de estilos |
| `archify/locales/*.json` (7 lenguas) | `viewer.preset.biz`, `viewer.preset.biz.hint` |
| `archify/renderers/bpmn/bpmn-shapes.mjs` | Juego de íconos nuevo |
| `archify/renderers/bpmn/bpmn-compiler.mjs` | Usa los marcadores nuevos, dibuja la franja del nombre, reglas CSS del símbolo y de `biz` |
| `archify/renderers/workflow/workflow-compiler.mjs` | Pasa los grosores de aro de hoy, para no cambiar |
| `test/fixtures/bpmn/auto/revision.bpmn.json` | Mapa neutro de aceptación |
| Documentación | `archify/renderers/bpmn/README.md`, `archify/schemas/README.md`, `archify/references/authoring-contract.md`, `archify/SKILL.md`, `CHANGELOG.md` |
| Generados | `archify/assets/template.html`, `archify/renderers/shared/generated-validators.mjs`, `archify/dist/`, `examples/` |

---

### Task 1: El estilo `biz` existe y se puede elegir

**Files:**
- Modify: `viewer/viewer.css` (bloques nuevos tras el de `editorial`, hacia la línea 305; muestra junto a `.preset-option-swatch.editorial`; reglas `.t-*` junto a las de la línea 4989)
- Modify: `viewer/template.source.html:205-230` (menú), `:996-1002` (`PRESETS`, `LABELS`, y el comentario «four bundled presets»)
- Modify: `archify/schemas/common.schema.json:25`, `archify/schemas/workflow.schema.json:60-65`
- Modify: `archify/embed/index.mjs:11`, `archify/renderers/shared/svg-bake.mjs:11`, `archify/renderers/shared/node-card-style.mjs:10`
- Modify: `archify/locales/{en,es,ar,ko,ru,zh-CN,zh-TW}.json`
- Test: `test/preset-tryon.test.mjs`, `test/reader-text-contrast.test.mjs`, `test/edge-label-color.test.mjs`, `test/svg-bake.test.mjs`, `test/guide.test.mjs`, `test/process-frame-graph.test.mjs`

**Interfaces:**
- Produces: el valor `'biz'` aceptado por el esquema, por `renderProcessEmbed(diagram, { preset: 'biz' })`, por `BAKE_PRESETS` y por el menú del visor; los selectores `[data-preset="biz"][data-theme="light"]` y `[data-preset="biz"][data-theme="dark"]` con el mismo conjunto de variables que `editorial`.

- [ ] **Step 1: Pruebas de registro (fallan).** En cada prueba que hoy enumera `['classic', 'signal-flow', 'blueprint', 'editorial']` se agrega `'biz'` al final: `test/preset-tryon.test.mjs:49,60,106,107`, `test/edge-label-color.test.mjs:14`, `test/svg-bake.test.mjs:124`, `test/guide.test.mjs:22`. Además:

```js
// test/preset-tryon.test.mjs
assert.match(html, /\.preset-option-swatch\.biz/);
assert.match(html, /data-preset-value="biz"/);

// test/process-frame-graph.test.mjs
assert.match(renderProcessEmbed(example, { preset: 'biz' }), /<html lang="en" data-theme="light" data-preset="biz" /);
assert.throws(() => renderProcessEmbed(example, { preset: 'bizagi' }), TypeError);

// test/preset-tryon.test.mjs — el estilo nuevo está completo y los viejos intactos
test('biz defines the same variables as editorial, in both themes', () => {
  for (const theme of ['light', 'dark']) {
    assert.deepEqual(variableNames(`[data-preset="biz"][data-theme="${theme}"]`), variableNames(`[data-preset="editorial"][data-theme="${theme}"]`));
  }
});
```

`variableNames(selector)` devuelve, ordenados, los nombres `--x` del bloque de `viewer/viewer.css` con ese selector; si `test/reader-text-contrast.test.mjs` ya tiene `blockDeclarations`, se reutiliza moviéndola a un módulo de ayuda compartido en `test/`.

- [ ] **Step 2: Pruebas de contraste (fallan).** En `test/reader-text-contrast.test.mjs` se agrega `{ name: 'biz', block: '[data-preset="biz"][data-theme="light"]' }` a `PRESETS` y `biz: [255, 255, 255]` a `OUTLINE_BG`. Y una prueba nueva:

```js
test('biz light: type-coloured text reaches 4.5:1 on the canvas, and BPMN strokes keep the reference colours', () => {
  const block = blockDeclarations('[data-preset="biz"][data-theme="light"]');
  assert.deepEqual(
    ['frontend', 'backend', 'cloud', 'messagebus', 'security'].map((t) => [token(block, `${t}-fill`), token(block, `${t}-stroke`)].join('/').toUpperCase()),
    ['#E6EFFB/#2F67B1', '#E4F2B2/#8DA62A', '#FFFBC4/#B3A230', '#FBF4D0/#A68B2C', '#F4B3B3/#A3262B'],
  );
  for (const tone of ['frontend', 'backend', 'database', 'cloud', 'security', 'messagebus', 'external']) {
    assert.ok(contrast(textToneColor('biz', 'light', tone), [1, 1, 1]) >= 4.5, tone);
  }
});
```

`textToneColor(preset, theme, tone)` lee el color que la regla `.t-<tone>` da en ese estilo y tema (la regla acotada a `biz` si existe; si no, `--<tone>-stroke`).

- [ ] **Step 3: Correr y ver que fallan.** Una por una: `node scripts/run-tests.mjs test/preset-tryon.test.mjs`, luego `test/reader-text-contrast.test.mjs`, `test/process-frame-graph.test.mjs`. Esperado: fallan por `biz` desconocido o bloque ausente.

- [ ] **Step 4: Registrar `biz`.** Se agrega `'biz'` al final de cada lista: los dos esquemas, `CHOICES.preset` en `archify/embed/index.mjs`, `BAKE_PRESETS`, la lista `solid` de `node-card-style.mjs` (tarjetas limpias, como `classic`), `PRESETS` y `LABELS` del visor (`biz: viewerText('viewer.preset.biz')`) y un `<button class="preset-option" data-preset-value="biz">` calcado del de `editorial`, sin insignia. Se regeneran los validadores: `pnpm --dir archify run generate:validators`. Después se recorre `grep -rn "'editorial'" archify viewer scripts` y se agrega `biz` solo donde la lista es de estilos visuales (el `style` de `explainer` es otra cosa y no se toca).

- [ ] **Step 5: Textos.** En las siete lenguas: `"viewer.preset.biz": "Biz"` y `"viewer.preset.biz.hint"` con «Business process colours» (en), «Colores de proceso de negocio» (es) y su traducción en las demás.

- [ ] **Step 6: Paleta clara.** Bloque `[data-preset="biz"][data-theme="light"]` con las mismas variables que el de `editorial`. Valores fijados por el diseño:

```css
--bg: #ffffff; --mask: #ffffff; --grid: #e2e7ec; --canvas-dot: #e2e7ec;
--panel: #ffffff; --panel-border: #e4e4df;
--text: #0e1116; --text-muted: #6b6f76; --text-faint: #6b6f76;
--lane-fill: rgba(14, 17, 22, 0.035); --lane-stroke: #2a2e35;
--arrow: #2a2e35; --arrow-emphasis: #6c3df4; --edge-label: var(--text-muted);
--arrow-security: var(--security-stroke); --arrow-dashed: var(--database-stroke);
--frontend-fill: #e6effb; --frontend-stroke: #2f67b1;
--backend-fill: #e4f2b2; --backend-stroke: #8da62a;
--cloud-fill: #fffbc4; --cloud-stroke: #b3a230;
--messagebus-fill: #fbf4d0; --messagebus-stroke: #a68b2c;
--security-fill: #f4b3b3; --security-stroke: #a3262b;
--database-fill: #efeafb; --database-stroke: #6b55b0;
--external-fill: #f1f1ee; --external-stroke: #6b6f76;
```

Las que faltan (`--text-dim`, barra de herramientas y cualquier otra del bloque de `editorial`) se derivan de estos neutros. El lienzo lleva el campo de puntos de `classic` claro: se agrega `biz` al selector de esa regla (cerca de `viewer.css:5010`). Sin placa, insignia ni brillo: `biz` no entra en ninguna regla decorativa de `signal-flow`, `blueprint` o `editorial`.

- [ ] **Step 7: Texto de tipo en `biz` claro.** Junto a las reglas `.t-*`:

```css
[data-preset="biz"][data-theme="light"] .t-backend { fill: #5e7019; }
[data-preset="biz"][data-theme="light"] .t-cloud { fill: #756a14; }
[data-preset="biz"][data-theme="light"] .t-messagebus { fill: #7a6519; }
```

Si otra prueba de contraste que recorre los estilos (`edge-label-contrast`, `sequence-segment-contrast`, `workflow-edge-label-contrast`, `lifecycle-note-contrast`) falla para `biz`, se corrige con otra regla acotada a `biz`, nunca cambiando las diez variables de tipo fijadas arriba.

- [ ] **Step 8: Paleta oscura.** Bloque `[data-preset="biz"][data-theme="dark"]`. Valores de partida, que Emmanuel aprueba con captura en la Tarea 5:

```css
--bg: #14161a; --mask: #1b1e24; --panel: #1b1e24; --panel-border: #2e333b;
--grid: rgba(226, 231, 236, 0.1); --canvas-dot: rgba(226, 231, 236, 0.1);
--text: #eceef1; --text-muted: #a3a8b0;
--lane-fill: rgba(255, 255, 255, 0.05); --lane-stroke: #aeb4bd; --arrow: #aeb4bd; --arrow-emphasis: #9b7bff;
--frontend-fill: #1c2b40; --frontend-stroke: #6fa3e8;
--backend-fill: #2a3312; --backend-stroke: #a9c545;
--cloud-fill: #353010; --cloud-stroke: #d4c24a;
--messagebus-fill: #332b10; --messagebus-stroke: #cdae4a;
--security-fill: #3d1719; --security-stroke: #e26a6f;
--database-fill: #261f3d; --database-stroke: #a08be0;
--external-fill: #24272c; --external-stroke: #9aa0a8;
```

- [ ] **Step 9: Muestra del menú.** `.preset-option-swatch.biz`: fondo blanco con un rectángulo azul (`#E6EFFB`, borde `#2F67B1`) y un punto verde (`#8DA62A`), con la misma estructura `::before`/`::after` que las otras muestras.

- [ ] **Step 10: Regenerar y verificar.** `pnpm --dir archify run generate:viewer` y `pnpm run build:embed`. Luego, una por una, las pruebas de los pasos 1 a 3 más `test/edge-label-color.test.mjs`, `test/svg-bake.test.mjs`, `test/guide.test.mjs`: pasan. `git diff origin/main -- viewer/viewer.css` no borra ni cambia ninguna línea existente salvo el selector del campo de puntos. `pnpm test` y `pnpm run test:generated`: pasan; se regenera solo lo que `test:generated` nombre como viejo.

- [ ] **Step 11: Commit.** `feat(viewer): add the biz visual style, in light and dark`.

---

### Task 2: El juego de íconos del builder en los cinco estilos

**Files:**
- Modify: `archify/renderers/bpmn/bpmn-shapes.mjs` (reemplaza `GLYPHS`, `TASK_ICONS`, `loopMark`, `fillGlyph` y los cuerpos de `eventShape`, `gatewayShape`, `taskShape`, `subprocessShape`)
- Modify: `archify/renderers/bpmn/bpmn-compiler.mjs:47-70` (`shapeFor`; se borra `multiMark`) y `:330-336` (bloque `<style>`)
- Modify: `archify/renderers/workflow/workflow-compiler.mjs:5730`
- Test: `test/bpmn-shapes.test.mjs`, `test/bpmn-rendering.test.mjs`

**Interfaces:**
- Produces, en `bpmn-shapes.mjs`:

```js
export const EVENT_RING = { start: 1.5, intermediate: 1.5, end: 2.5, gap: 2 / 24 }; // grosores en px; gap: fracción de la caja entre los dos aros del intermedio
// Un símbolo del builder dentro de una celda cuadrada de `cell` px centrada en (cx, cy).
export function glyph(name, cx, cy, cell, { solid = false, tone, rotate = 0 } = {}) // → '<g class="bpmn-glyph" data-tone="…" transform="…">…</g>'
export function eventShape(box, { position = 'start', trigger = 'none', throwing, interrupting = true, tone, ring = EVENT_RING } = {})
export function gatewayShape(box, gatewayType = 'exclusive', { marker = true, tone } = {})
export function taskShape(box, { taskType = 'none', loop = 'none' } = {})        // loop: 'none' | 'standard' | 'multiParallel' | 'multiSequential'
export function subprocessShape(box, { collapsed = true, loop = 'none' } = {})
```

- `name` es una clave de `GLYPH` del anexo. `tone` en `data-tone` es el nombre de la categoría sin `c-`: `backend` (inicio), `messagebus` (intermedio), `security` (fin), `cloud` (compuerta), `frontend` (tarea y subproceso).
- Dentro del grupo, los elementos de línea no llevan clase; los rellenos llevan `class="k"` y la línea sobre un relleno, `class="kl"`, como en el anexo.

- [ ] **Step 1: Pruebas (fallan).** En `test/bpmn-shapes.test.mjs`:

```js
test('glyphs: every trigger, task type, loop and gateway draws a bpmn-glyph group, except exclusive and untyped', () => {
  for (const trigger of ['message', 'timer', 'link', 'terminate', 'error', 'signal', 'conditional', 'escalation', 'compensation', 'cancel', 'multiple']) {
    assert.match(shapes.eventShape(box, { position: 'intermediate', trigger }), /<g class="bpmn-glyph" data-tone="messagebus"/, trigger);
  }
  for (const taskType of ['user', 'manual', 'service', 'send', 'receive', 'script', 'businessRule']) {
    assert.match(shapes.taskShape(taskBox, { taskType }), /<g class="bpmn-glyph" data-tone="frontend"/, taskType);
  }
  for (const loop of ['standard', 'multiParallel', 'multiSequential']) assert.match(shapes.taskShape(taskBox, { loop }), /bpmn-glyph/, loop);
  assert.notEqual(shapes.taskShape(taskBox, { loop: 'multiParallel' }), shapes.taskShape(taskBox, { loop: 'multiSequential' }));
  for (const type of ['parallel', 'inclusive', 'eventBased', 'complex']) assert.match(shapes.gatewayShape(box, type), /data-tone="cloud"/, type);
  assert.doesNotMatch(shapes.gatewayShape(box, 'exclusive'), /bpmn-glyph|<path/);            // vacía, como en el ejemplo
  assert.doesNotMatch(shapes.taskShape(taskBox, { taskType: 'none' }), /bpmn-glyph/);
  assert.doesNotMatch(shapes.eventShape(box, { position: 'start' }), /bpmn-glyph/);
});

test('glyphs: solid on end and throwing events, line on catching ones; terminate always solid; conditional never', () => {
  const solid = (o) => /class="k"/.test(shapes.eventShape(box, o));
  assert.equal(solid({ position: 'end', trigger: 'message' }), true);
  assert.equal(solid({ position: 'intermediate', trigger: 'message', throwing: true }), true);
  assert.equal(solid({ position: 'intermediate', trigger: 'message' }), false);
  assert.equal(solid({ position: 'start', trigger: 'timer' }), false);
  assert.equal(solid({ position: 'end', trigger: 'terminate' }), true);
  assert.equal(solid({ position: 'end', trigger: 'conditional' }), false);
});

test('glyphs: strokes render near 1.5px and stay inside the node, from 16px to 80px', () => {
  for (const size of [16, 36, 80]) {
    const b = { x: 100, y: 200, width: size, height: size };
    const svg = shapes.eventShape(b, { position: 'intermediate', trigger: 'timer' });
    const { scale, strokeWidth, cx, cy } = glyphTransform(svg);   // lee el primer translate, el scale y stroke-width del grupo
    assert.ok(Math.abs(scale * strokeWidth - 1.5) < 0.01, `stroke at ${size}`);
    assert.deepEqual([cx, cy], [b.x + size / 2, b.y + size / 2], `centred at ${size}`);
    assert.ok(scale * 5.5 <= size / 2, `inside at ${size}`);       // ningún símbolo pasa de 5,5 unidades desde el centro de su cuadrícula
  }
});

test('event rings: BPMN proportions by default, caller widths when given', () => {
  assert.match(shapes.eventShape(box, { position: 'start' }), /stroke-width="1\.5"/);
  assert.match(shapes.eventShape(box, { position: 'end' }), /stroke-width="2\.5"/);
  assert.match(shapes.eventShape(box, { position: 'end', ring: { start: 1.25, end: 3 } }), /stroke-width="3"/);
});
```

`taskBox` es `{ ...box, width: 100, height: 60 }`. Se actualizan las dos aserciones viejas: `test/bpmn-shapes.test.mjs:31` pasa a `doesNotMatch`, y la de la línea 60 (símbolo de cancelar relleno con trazo) pasa a comprobar `class="k"` dentro de un `bpmn-glyph`. La prueba «every shape … stays inside its box» ya existe: se adapta para no leer las coordenadas de dentro de un grupo `bpmn-glyph` (están en la cuadrícula de 24, no en la del diagrama) y sigue comprobando el resto.

- [ ] **Step 2: Correr y ver que fallan.** `node scripts/run-tests.mjs test/bpmn-shapes.test.mjs`. Esperado: fallan por `bpmn-glyph` ausente.

- [ ] **Step 3: Portar los símbolos.** `GLYPH` del anexo se copia tal cual (marcado SVG en cuadrícula de 24). `glyph()` envuelve el marcado en un grupo con `transform="translate(cx cy) scale(s) rotate(r) translate(-12 -12)"`, `s = cell / 24`, y `stroke-width="1.5 / s"`; los elementos que en el anexo traen su propio `stroke-width` (2 en cancelar y en el `+` de la paralela, 1,75 en la inclusiva y la compleja) lo llevan dividido por `s`. Sin `vector-effect`: el grosor tiene que sobrevivir a la exportación.

Tamaño y lugar de la celda, con `d = min(width, height)`:

| Nodo | Celda | Centro |
| --- | --- | --- |
| Evento de inicio | `d × 24 / 18.5` | centro de la caja |
| Evento intermedio | `d × 24 / 18.5 × 0.78` | centro |
| Evento de fin | `d × 24 / 18.5 × 0.82` | centro |
| Compuerta | `d × 24 / 19` | centro |
| Tarea, símbolo del tipo | `30` (`31.5` en `service`, `send`, `receive`, `businessRule`) | `(x + 16, y + 16)` |
| Subproceso cerrado, el `+` | `40` | `(x + width / 2, y + height − 16)` |
| Marcador de bucle o multiinstancia | `26` | `(x + width / 2, y + height − 9)`; 18 px a la izquierda si el subproceso está cerrado, como hoy |

`multiSequential` es `GLYPH.multiInstance` con `rotate: 90`. La correspondencia `trigger`/`taskType`/`gatewayType` → símbolo es la tabla «Los íconos» del diseño; la regla de relleno es la de hoy (`trigger === 'terminate' || (throwing ?? position === 'end') && trigger !== 'conditional'`), y el relleno de `message` es `GLYPH.messageFilled`. Los aros usan `ring`: un aro de `ring.start` px en inicio, dos de `ring.intermediate` separados `ring.gap × d` en intermedio, uno de `ring.end` en fin; el punteado del que no interrumpe no cambia. `gatewayShape` no dibuja nada dentro de la exclusiva; `marker: false` sigue ocultando los demás.

- [ ] **Step 4: El compilador usa los marcadores nuevos.** En `shapeFor`, `taskShape` y `subprocessShape` reciben `loop: node.loop ?? 'none'` y se borra `multiMark`. Al bloque `<style>` se agregan, tal cual:

```css
svg[data-bpmn-ui] .bpmn-glyph { fill: none; stroke: var(--glyph, var(--arrow)); stroke-linecap: round; stroke-linejoin: round; }
svg[data-bpmn-ui] .bpmn-glyph .k { fill: var(--glyph, var(--text)); stroke: var(--glyph, var(--text)); }
svg[data-bpmn-ui] .bpmn-glyph .kl { stroke: var(--glyph-bg, var(--mask)); }
```

- [ ] **Step 5: `workflow` no cambia.** En `workflow-compiler.mjs:5730` la llamada pasa `ring: { start: 1.25, end: 3 }`. La llamada a `gatewayShape` con `marker: false` queda igual.

- [ ] **Step 6: Verificar.** `node scripts/run-tests.mjs test/bpmn-shapes.test.mjs` y luego `test/bpmn-rendering.test.mjs`, `test/bpmn-layout.test.mjs`: pasan (se corrige en ellas lo que asuma el marcado viejo del símbolo). `pnpm --dir archify run render:examples` y `git status --short examples`: de los goldens solo cambia `examples/bpmn-all-elements-rendered.html`; si cambia cualquier ejemplo de `workflow` u otro tipo, el paso 5 está mal y se corrige antes de seguir. Se abre el golden BPMN en el navegador, en `classic` claro y oscuro, y se mira cada símbolo contra el anexo. `pnpm run build:embed`, `node scripts/build-frame-demo.mjs`, `pnpm test`, `pnpm run test:generated`: pasan.

- [ ] **Step 7: Commit.** `feat(bpmn): draw the builder icon set in every style`.

---

### Task 3: Lo propio de `biz` en un mapa BPMN

**Files:**
- Create: `test/fixtures/bpmn/auto/revision.bpmn.json`
- Modify: `archify/renderers/bpmn/bpmn-compiler.mjs:149-157` (`renderContainer`) y `:330-336` (bloque `<style>`)
- Modify: `viewer/viewer.css` (junto a las reglas `html[data-frame] svg [data-frame-tone] …`)
- Test: `test/preset-tryon.test.mjs`, `test/svg-bake.test.mjs`, `test/bpmn-rendering.test.mjs`, `test/process-frame-browser.test.mjs`

**Interfaces:**
- Consumes: `.bpmn-glyph[data-tone]`, `--glyph`, `--glyph-bg` (Tarea 2); los bloques de `biz` (Tarea 1).
- Produces: la clase `bpmn-band-fill` en cada pool y carril; el fixture `revision.bpmn.json`.

- [ ] **Step 1: Fixture y prueba de marcado idéntico (falla).** `revision.bpmn.json`: `layout: "auto"`, sin `visual_preset`, un pool «Company» con los carriles «Agent» y «Reviewer»; nodos: inicio `timer`, dos tareas `service`, una `businessRule`, una `send`, una `user` en «Reviewer», dos compuertas `exclusive`, un fin simple y un fin `error`; solo flujos `sequence`, con «Yes»/«No» en las salidas de las compuertas. En `test/preset-tryon.test.mjs`, la prueba que compara el SVG entre estilos se repite para `bpmn` con este fixture:

```js
const bpmn = PRESETS.map((preset) => normalize(svgBlock(render('bpmn', preset, 'test/fixtures/bpmn/auto/revision.bpmn.json'))));
assert.equal(new Set(bpmn).size, 1, 'a BPMN map differs between styles only by data-preset');
```

- [ ] **Step 2: Prueba de horneado (falla).** En `test/svg-bake.test.mjs`, exportar el fixture con `preset: 'biz'`, `theme: 'light'` y comprobar sobre el SVG exportado:

```js
assert.equal(rootAttributes(svg)['data-preset'], 'biz');
assert.match(svg, /--frontend-stroke:\s*#2f67b1/i);
assert.match(svg, /\[data-preset="biz"\] \.bpmn-glyph\[data-tone="frontend"\]/);
assert.match(svg, /\[data-preset="biz"\] text \{ font-family: -apple-system/);
assert.doesNotMatch(svg, /vector-effect/);
```

- [ ] **Step 3: Pruebas de franja y de marco (fallan).** En `test/bpmn-rendering.test.mjs`: el SVG del fixture tiene un `<rect class="bpmn-band-fill"` dentro de cada `data-bpmn-pool` y cada `data-bpmn-lane`, de 30 de ancho y el alto del contenedor; un pool cerrado lo tiene del tamaño del pool. En `test/process-frame-browser.test.mjs`, con el marco en `biz` y un nodo en estado `done`: el `stroke` calculado de su `.bpmn-glyph` es igual al `stroke` calculado de su caja; y sin estado, el de una tarea es `rgb(47, 103, 177)` y su `font-family` calculada empieza por `-apple-system`; en `classic`, la `font-family` del mismo texto sigue siendo JetBrains Mono.

- [ ] **Step 4: Correr y ver que fallan.** Una por una: `test/preset-tryon.test.mjs`, `test/svg-bake.test.mjs`, `test/bpmn-rendering.test.mjs`.

- [ ] **Step 5: La franja del nombre.** `renderContainer` dibuja, después del rectángulo del contenedor y antes del divisor, `<rect class="bpmn-band-fill" …/>` con `x`, `y` del contenedor, ancho `band` y su alto; en un contenedor cerrado, del tamaño entero. Al bloque `<style>`:

```css
svg[data-bpmn-ui] .bpmn-band-fill { fill: none; stroke: none; }
svg[data-bpmn-ui][data-preset="biz"] .bpmn-pool { fill: none; }
svg[data-bpmn-ui][data-preset="biz"] .bpmn-band-fill { fill: var(--lane-fill); }
```

- [ ] **Step 6: Símbolo y letra de `biz`.** Al mismo bloque, una regla por tono (`frontend`, `backend`, `cloud`, `messagebus`, `security`) más la letra:

```css
svg[data-bpmn-ui][data-preset="biz"] .bpmn-glyph[data-tone="frontend"] { --glyph: var(--frontend-stroke); --glyph-bg: var(--frontend-fill); }
svg[data-bpmn-ui][data-preset="biz"] text { font-family: -apple-system, "Inter", "Segoe UI", sans-serif; }
svg[data-bpmn-ui][data-preset="biz"] [data-bpmn-pool] text { font-weight: 600; }
```

Si la regla de letra de `viewer/viewer.css:987` o la que hornea `svg-bake.mjs` (`FONT_FALLBACK`) o `viewer/export.js` le gana, se sube la especificidad de la regla de `biz`; no se toca la letra de los demás estilos ni tipos.

- [ ] **Step 7: Símbolo con tono de estado.** En `viewer/viewer.css`, junto a las reglas del marco:

```css
html[data-frame] svg[data-preset="biz"] [data-frame-tone] .bpmn-glyph { --glyph: var(--frame-tone); --glyph-bg: color-mix(in srgb, var(--frame-tone) 16%, var(--mask)); }
```

- [ ] **Step 8: Verificar.** `pnpm --dir archify run generate:viewer`, `pnpm --dir archify run render:examples`, `pnpm run build:embed`, `node scripts/build-frame-demo.mjs`. Las tres pruebas del paso 4 pasan; luego `node scripts/run-browser-tests.mjs test/process-frame-browser.test.mjs`. De los goldens solo cambia el BPMN (gana la franja); `pnpm test` y `pnpm run test:generated` pasan.

- [ ] **Step 9: Commit.** `feat(bpmn): type-coloured icons, name bands and a sans face in the biz style`.

---

### Task 4: Guía de autoría y documentación

**Files:**
- Modify: `archify/renderers/bpmn/README.md`, `archify/schemas/README.md`, `archify/references/authoring-contract.md`, `archify/SKILL.md`, `CHANGELOG.md`
- Test: `test/processy-readme.test.mjs` y las pruebas de documentación que `pnpm run test:changed` seleccione

- [ ] **Step 1: El conjunto recomendado.** En `archify/renderers/bpmn/README.md`, bajo «Auto layout», una sección «Recommended elements» con la tabla del diseño («El conjunto recomendado») y dos frases: un proceso descrito con palabras se dibuja por defecto con esos elementos; los demás siguen siendo válidos cuando el proceso los necesita. La misma regla, en una línea que remite a esa sección, donde `archify/SKILL.md` y `archify/references/authoring-contract.md` explican cómo escribir un `bpmn`.

- [ ] **Step 2: `biz` en la documentación.** Donde se enumeran los estilos (`archify/renderers/bpmn/README.md` en «Process frame», `archify/schemas/README.md`, `authoring-contract.md`) se agrega `biz` con una frase: colores fijos por tipo de elemento BPMN, en claro y oscuro. En el README de BPMN se anota que la compuerta exclusiva se dibuja vacía y que en `biz` los mapas BPMN usan la letra sans del sistema, por lo que una exportación depende de las letras de la máquina. Los README de la raíz solo se tocan si enumeran los estilos.

- [ ] **Step 3: Registro de cambios.** En `CHANGELOG.md`, en la sección sin publicar: el estilo `biz`; el juego de íconos BPMN nuevo en todos los estilos, incluida la compuerta exclusiva vacía; el conjunto recomendado.

- [ ] **Step 4: Verificar y commit.** `pnpm run test:changed` pasa. `grep -rni "bizagi" archify/locales viewer CHANGELOG.md` no muestra ninguna línea nueva. Commit: `docs(bpmn): the biz style, the new icon set and the recommended elements`.

---

### Task 5: Verificación completa y capturas de aceptación

**Files:** ninguno nuevo en el repo; las capturas van a una carpeta temporal fuera de él.

- [ ] **Step 1: Suite completa, una vez.** `pnpm run test:full`. Si falla algo ajeno a esta rama, se comprueba contra `origin/main` antes de tocarlo y se informa.

- [ ] **Step 2: Los estilos viejos, intactos.** `git diff origin/main -- viewer/viewer.css` no cambia ninguna declaración dentro de los bloques de `classic`, `signal-flow`, `blueprint` y `editorial`. `git diff --stat origin/main -- examples docs` lista solo `examples/bpmn-all-elements-rendered.html`, `examples/process-frame-demo.html` y los archivos que incrustan la plantilla del visor.

- [ ] **Step 3: Capturas.** Con `test/fixtures/bpmn/auto/revision.bpmn.json`, capturas a 1440 × 900 de: `biz` claro, `biz` oscuro, `classic` claro, y el marco de proceso en `biz` con un nodo en cada tono de estado. Más una de un diagrama de arquitectura de `examples/` en `biz` claro.

- [ ] **Step 4: Aceptación de Emmanuel.** Se le muestran las capturas. Compara `biz` claro con el ejemplo de su maqueta y aprueba o corrige la paleta oscura. Lo que pida cambiar vuelve a la tarea que lo dibuja.

- [ ] **Step 5: Cierre.** Con las capturas aprobadas, la rama queda lista. No se fusiona ni se empuja hasta que Emmanuel lo pida.

---

### Task 6: Publicación (pedida por Emmanuel al aprobar el plan)

Se hace después de que Emmanuel acepte las capturas de la Tarea 5.

- [ ] **Step 1: GitHub.** `feat/biz-style` se fusiona en `main` de `emmanuelbarturen/processy` con un commit de merge, como las ramas anteriores, y se empuja `main`.
- [ ] **Step 2: La web.** La landing de Processy vive en otro repo (`emmanuelbarturen-blog-astro`, página `/processy/`). Se actualiza su demo con el `examples/bpmn-all-elements-rendered.html` nuevo y, si su texto enumera estilos o muestra capturas, se ponen al día. Se publica como ese repo publica siempre.
