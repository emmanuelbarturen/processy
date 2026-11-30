# Embedded Process Map (processy side) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Archify viewer an interactive "process frame" mode for `bpmn` diagrams (diagram only, host-driven live state, a description card) and a browser package that builds that HTML without Node.

**Architecture:** The frame mode is the existing embed mode (`html[data-embed="true"]`, which already hides the chrome and disables camera, focus, finder, lens and route) plus a new marker `data-frame="process"` that re-enables motion and loads one new viewer fragment, `viewer/process-frame.js`. That fragment owns the theme button, the `postMessage` channel, state painting and the card. `renderProcessEmbed()` builds the HTML from a bpmn document; an esbuild bundle of it, with locale, notice and template files inlined, is the browser package.

**Tech Stack:** Node ≥ 22 ESM, plain browser JS (ES5 style, like the other `viewer/*.js` fragments), `node:test`, the repo's CDP browser harness (`ChromeVisualBrowser`), esbuild (new devDependency, build time only).

**Spec:** `docs/superpowers/specs/2026-11-30-embedded-process-map-design.md`, Part 1. Part 2 (Compas) gets its own plan in the Compas repo.

## Global Constraints

- Scope is spec Part 1 only. Do not touch the Compas repository.
- The normal viewer and every other diagram type must behave exactly as before. The existing static embed (`?embed=1`, `data-embed="true"` without `data-frame`) must behave exactly as before.
- Frame marker: `<html data-embed="true" data-frame="process">`. Channel marker on every message, both directions: `channel: 'processy-frame'`.
- Message types, host → frame: `state`, `theme`, `motion`, `select`. Frame → host: `ready`, `select`, `action`.
- `tone` values: `neutral`, `agent`, `human`, `done`, `done_late`, `near_deadline`, `overdue`, `pending`, `external`. Unknown → `neutral`.
- Text from the host is inserted with `textContent` or SVG text nodes only, never as markup. Cap: 80 characters for `detail`, `here`, `stateLabel` and `action.label`.
- The frame never reads or writes `localStorage`.
- `viewer/*.js` and `viewer/template.source.html` are sources; `archify/assets/template.html` and `archify/story/native-motion.js` are generated. After any viewer change run, in this order:
  1. `pnpm --dir archify run generate:viewer`
  2. `pnpm --dir archify run render:examples`
  3. `node scripts/build-gallery.mjs`
  4. `node archify/bin/archify.mjs compare architecture archify/examples/checkout-platform.base.architecture.json archify/examples/checkout-platform.head.architecture.json examples/checkout-platform-delta.html --receipt examples/checkout-platform-delta.receipt.json --quality showcase --json`
  5. Apply the same script/style text change by hand to `examples/web-app.html` (it is derived by hand; `node test/golden.mjs` reports "generated from a stale template" until it matches).
  Then `pnpm run test:generated` must print `all checks passed`.
- New browser test files must be added to `browserTestFiles` in `scripts/browser-test-inventory.mjs`.
- Browser tests run with `node scripts/run-browser-tests.mjs <file>`; node tests with `node --test <file>`.
- Known pre-existing failures to ignore: the three `Cloudflare output …` tests.
- Commit after each task. Commit trailer: `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. A host message with a wrong shape (`nodes` an array, a number as `detail`, an unknown id, a missing `channel`) → ignored, nothing throws, painted state unchanged. *(Task 3)*
2. Host text containing markup (`<img onerror=…>`) in `detail`, `here`, `stateLabel`, `action.label` → shown literally. *(Tasks 3, 4)*
3. A `state` arriving while the card is open → the card's state line updates; the card stays open and in place. *(Task 4)*
4. A frame 200 px high with a long description → the card stays inside the frame and scrolls internally. *(Task 4)*
5. `prefers-reduced-motion: reduce` with `motion: 'live'` and a `here` node → no ambient flow, no heartbeat, the `here` label still shown. *(Task 3)*

---

### Task 1: Browser-safe SVG helpers

The bpmn compiler imports pure helpers from `renderers/shared/cli.mjs`, which also imports `node:fs`, `node:path` and `node:crypto`. Move the pure helpers out so the compiler's import graph has no `cli.mjs`.

**Files:**
- Create: `archify/renderers/shared/svg-attrs.mjs`
- Modify: `archify/renderers/shared/cli.mjs` (re-export from the new module; delete the moved bodies)
- Modify: `archify/renderers/bpmn/bpmn-compiler.mjs` (import from `../shared/svg-attrs.mjs`)
- Test: `test/process-frame-graph.test.mjs`

**Interfaces:**
- Produces: `svg-attrs.mjs` exporting, unchanged in name and behaviour: `animateAttr`, `focusEdgeAttrs`, `focusNodeAttrs`, `focusNodeTitle`, `renderDrilldownMark`, `resolveNodeDrilldowns`, `svgAccessibleText`, `svgRootAttrs`, `wrapSingleChildAnchor`, `collectExplanations`, `isSiblingHtmlHref`, plus any private helper they need.
- `svgRootAttrs` reads `process.env.ARCHIFY_QUALITY_PROFILE`; in the new module read it as `globalThis.process?.env?.ARCHIFY_QUALITY_PROFILE`.

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Every module reachable from `entry` through relative static imports.
export function importGraph(entry) {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = fs.readFileSync(file, 'utf8');
    for (const m of source.matchAll(/^\s*(?:import|export)\b[^'"]*?from\s*['"](\.[^'"]+)['"]/gm)) walk(path.resolve(path.dirname(file), m[1]));
  };
  walk(path.join(root, entry));
  return [...seen].map((f) => path.relative(root, f));
}

test('frame: the bpmn compiler does not reach the Node-only CLI module', () => {
  const graph = importGraph('archify/renderers/bpmn/bpmn-compiler.mjs');
  assert.ok(!graph.includes('archify/renderers/shared/cli.mjs'), graph.join('\n'));
  assert.ok(graph.includes('archify/renderers/shared/svg-attrs.mjs'));
});
```

- [ ] **Step 2: Run it** — `node --test test/process-frame-graph.test.mjs` → FAIL (graph includes `cli.mjs`).
- [ ] **Step 3: Create `svg-attrs.mjs`, move the listed functions, re-export them from `cli.mjs` with `export { … } from './svg-attrs.mjs'`, and switch the bpmn compiler's import.** Other renderers keep importing from `cli.mjs`.
- [ ] **Step 4: Run** `node --test test/process-frame-graph.test.mjs test/bpmn-rendering.test.mjs` → PASS, and `pnpm run test:generated` → `all checks passed` (output is byte-identical, so no example changes).
- [ ] **Step 5: Commit** — `refactor(shared): move pure SVG attribute helpers out of the CLI module`

---

### Task 2: Frame mode shell and `renderProcessEmbed`

**Files:**
- Create: `archify/embed/index.mjs`
- Create: `viewer/process-frame.js`
- Modify: `viewer/template.source.html` (marker `/* ARCHIFY:PROCESS_FRAME */` in its own `<script>` after the motion governor's; the pre-paint theme script; no change to existing markup)
- Modify: `scripts/generate-viewer.mjs` (add `['/* ARCHIFY:PROCESS_FRAME */', 'process-frame.js']` to `fragments`)
- Modify: `viewer/viewer.css` (frame rules)
- Modify: `viewer/motion-governor.js` (frame keeps motion; no storage)
- Modify: `archify/renderers/shared/utils.mjs` (`applyTemplate` gains `frame`)
- Modify: `scripts/browser-test-inventory.mjs`
- Test: `test/process-frame-browser.test.mjs`, `test/process-frame-graph.test.mjs`

**Interfaces:**
- Consumes: `compileBpmn({ diagram })`, `validateSchema('bpmn', diagram)`, `applyTemplate`, `collectExplanations`, `softwareNoticesHtml`.
- Produces:
  - `applyTemplate(template, { …, frame })` where `frame` is `null` (default, output unchanged) or `{ motion: 'live'|'still', theme: 'light'|'dark' }`. With `frame`, the `<html>` tag becomes `<html lang="…" data-theme="<theme>" data-preset="<preset>" data-embed="true" data-frame="process" data-frame-motion="<motion>">`.
  - `renderProcessEmbed(diagram, { preset = 'classic', motion = 'live', theme = 'light', locale, template } = {}) → string` in `archify/embed/index.mjs`. Validates with the bpmn schema (throws the validator's error), compiles, and returns the frame HTML. `preset` overrides `meta.visual_preset`, `locale` overrides `meta.locale`. An invalid `preset`, `motion` or `theme` throws `TypeError` naming the option. `template` defaults to the bundled template with software notices; `index.mjs` loads it through a small `./assets.mjs` module (`export const template`) that reads `../assets/template.html` and appends notices exactly as `loadDiagram` does, so Task 5 can replace that one module in the bundle.
  - `Archify.processFrame = { active: boolean }` from `viewer/process-frame.js`; `active` is true only when `html[data-frame="process"]`. When inactive the fragment does nothing else.

**Behaviour (spec 1.1, 1.2):**
- Only `.diagram-container` is visible, filling the frame: no border, shadow, padding beyond 6px, or page scroll. The SVG scales to fit whole and centred (`width:100%; height:100%`, default `preserveAspectRatio`).
- Motion: `html[data-frame]` is excluded from every `data-embed` rule that stops animation (the CSS groups around `html[data-embed="true"] svg[data-animation="trace"] …` and `.pulse-dot`, and `renderAmbient(... || html.hasAttribute('data-embed') …)` in the governor). The pulse dot stays hidden.
- In frame mode the governor starts from `data-frame-motion`, never reads or writes storage, and `presetChanged` does nothing.
- Theme: the pre-paint script and `Archify.theme` use the authored `data-theme` and skip URL, storage and system preference when `data-frame` is present.
- Theme button: `<button id="frame-theme">` appended to `.diagram-container`, top right, 26px circle, opacity 0.45 at rest and 1 on hover or `:focus-visible`, `aria-label` from a new locale key `viewer.frame.theme` (add to every catalog in `archify/locales/`; English "Switch light or dark theme", Spanish "Cambiar entre tema claro y oscuro"). Click toggles `data-theme` on `<html>`; nothing is stored.
- Hover never dims: `svg[data-intent-trace-active]` and `svg[data-focus-active]` dimming rules do not apply under `html[data-frame]`.

- [ ] **Step 1: Write the failing tests**

`test/process-frame-browser.test.mjs` (scaffold copied from `test/edge-label-contrast-browser.test.mjs`: `ChromeVisualBrowser`, `send`, `run`, skip without `ARCHIFY_CHROME`). Fixture: `archify/examples/all-elements.bpmn.json` through `renderProcessEmbed(doc, { preset: 'signal-flow', motion: 'live', theme: 'light' })`, written to a scratch file, loaded at 900×320.

```js
test('frame: shows only the diagram, fitted, with fixed style, motion and theme', async () => {
  const s = await run(`(() => {
    const vis = (q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length > 0);
    const box = document.querySelector('.diagram-container').getBoundingClientRect();
    const svg = document.querySelector('.diagram-container > svg').getBoundingClientRect();
    return { hidden: ['.toolbar', '.header', '.diagram-nav', '.reader-rail', '.page-feedback', '#focus-chip', '.overview-map', '.pulse-dot'].filter(vis),
      box: [box.width, box.height], svgInside: svg.width <= box.width + 1 && svg.height <= box.height + 1,
      scroll: document.documentElement.scrollHeight <= innerHeight,
      preset: document.documentElement.dataset.preset, theme: document.documentElement.dataset.theme,
      mode: Archify.motionGovernor.mode(), ambient: document.documentElement.dataset.ambientMotion,
      stored: Object.keys(localStorage).length, button: !!document.querySelector('#frame-theme[aria-label]') };
  })()`);
  assert.deepEqual(s.hidden, []);
  assert.deepEqual(s.box, [900, 320]);
  assert.ok(s.svgInside && s.scroll);
  assert.deepEqual([s.preset, s.theme, s.mode, s.ambient], ['signal-flow', 'light', 'live', 'running']);
  assert.equal(s.stored, 0);
  assert.ok(s.button);
});

test('frame: the theme button toggles the theme and stores nothing', async () => {
  await run(`document.getElementById('frame-theme').click()`);
  assert.equal(await run(`document.documentElement.dataset.theme`), 'dark');
  assert.equal(await run(`Object.keys(localStorage).length`), 0);
});

test('frame: motion still starts still; saved preferences are ignored', async () => {
  // render with { motion: 'still', preset: 'signal-flow' }; before load set localStorage archify-motion=live, archify-theme=dark
  assert.equal(await run(`Archify.motionGovernor.mode()`), 'still');
  assert.equal(await run(`document.documentElement.dataset.theme`), 'light');
});

test('frame: the static embed is unchanged', async () => {
  // examples/bpmn-all-elements-rendered.html?embed=1
  assert.equal(await run(`Archify.processFrame.active`), false);
  assert.equal(await run(`document.getElementById('frame-theme')`), null);
  assert.notEqual(await run(`document.documentElement.dataset.ambientMotion`), 'running');
});
```

Add to `test/process-frame-graph.test.mjs`:

```js
import { renderProcessEmbed } from '../archify/embed/index.mjs';
const example = JSON.parse(fs.readFileSync(path.join(root, 'archify/examples/all-elements.bpmn.json'), 'utf8'));

test('frame: renderProcessEmbed marks the page and rejects bad input', () => {
  const html = renderProcessEmbed(example, { preset: 'blueprint', motion: 'still', theme: 'dark' });
  assert.match(html, /<html lang="es" data-theme="dark" data-preset="blueprint" data-embed="true" data-frame="process" data-frame-motion="still">/);
  assert.match(html, /<svg [^>]*data-preset="blueprint"/);
  assert.throws(() => renderProcessEmbed(example, { motion: 'fast' }), TypeError);
  assert.throws(() => renderProcessEmbed({ ...example, nodes: 'x' }));
});

test('frame: applyTemplate without frame is unchanged', () => {
  // render the example through the normal renderer path and assert no data-frame attribute appears
});
```

- [ ] **Step 2: Run** — both files FAIL (`archify/embed/index.mjs` missing).
- [ ] **Step 3: Implement** `applyTemplate`'s `frame`, `archify/embed/index.mjs` + `assets.mjs`, the fragment, CSS and governor changes as described above.
- [ ] **Step 4: Regenerate** (Global Constraints list) and run `node --test test/process-frame-graph.test.mjs`, `node scripts/run-browser-tests.mjs test/process-frame-browser.test.mjs test/motion-governor-browser.test.mjs`, `pnpm run test:generated` → all PASS.
- [ ] **Step 5: Commit** — `feat(viewer): interactive process frame mode and renderProcessEmbed`

---

### Task 3: Message channel and live state

**Files:**
- Modify: `viewer/process-frame.js`, `viewer/viewer.css`, `viewer/motion-governor.js` (only if `setMode` needs a frame path)
- Test: `test/process-frame-browser.test.mjs`

**Interfaces:**
- Consumes: `Archify.motionGovernor.setMode(mode, { persist: false })`, the frame shell from Task 2.
- Produces, on `Archify.processFrame`: `receive(message)` (the single entry the `message` listener calls, also callable from tests), `state()` → the current sanitized state object, `emit` behaviour below. Task 4 calls `Archify.processFrame.onState(fn)` to be told after each repaint, and `stateOf(id)`.

**Protocol (spec 1.3):**
- The listener accepts a message only if `event.source === window.parent` and `event.data.channel === 'processy-frame'`. `receive` validates shape and ignores anything else silently.
- Outgoing messages go to `window.parent.postMessage({ channel: 'processy-frame', type, … }, '*')`.
- `ready` is sent once, after the fragment has initialised.
- `state`: `nodes` must be a plain object. Per entry keep only: `tone` (enum, else `neutral`), `detail`, `stateLabel`, `here` (strings, trimmed, capped at 80), `hereStill` (boolean), `action` (`{ label }` string capped at 80). Entries whose id is not a `g[data-node-id]` in the SVG are dropped. The new state replaces the old one entirely.
- `theme`: `light` or `dark` sets `data-theme`. `motion`: `live` or `still` calls the governor without persisting. `select` is handled in Task 4.

**Painting (spec 1.4):**
- On a node with state: `data-frame-tone="<tone>"` on its `g[data-node-id]`; CSS colours stroke and a soft fill of the node's shapes from a per-tone custom property. Define the nine tone colours as CSS variables for light and dark themes; each must reach 3:1 contrast against the frame background in both themes.
- `pending`: group opacity 0.5 and dashed stroke.
- `detail`: one SVG `<text class="frame-detail">` centred under the node's shape, tone-coloured with a background-coloured halo, truncated with `…` to the node's width plus 40px.
- `here`: a small pill with the text above the node's top right corner; `data-frame-here="live"` adds a heartbeat on the node and a travelling pulse on each sequence or message path whose `g[data-edge-to]` is this node. `hereStill` → `data-frame-here="still"`: pill only.
- Heartbeat and arrival pulse are independent of `live`/`still`; they stop only under `prefers-reduced-motion: reduce`.
- Everything painted is removed and redrawn on each `state`. Painting never changes node geometry or the SVG `viewBox`.
- Accessibility: a node with state gets its `aria-label` extended with `stateLabel || detail` and `here`; restored when the state is cleared.

- [ ] **Step 1: Write the failing tests** (same file and fixture as Task 2; `post = (m) => run('Archify.processFrame.receive(' + JSON.stringify({ channel: 'processy-frame', ...m }) + ')')`; node ids come from `all-elements.bpmn.json`, referred to below as `A`, `B`, `C`).

```js
test('frame: state paints tone, detail and here; a new state replaces the old one', async () => {
  await post({ type: 'state', nodes: { [A]: { tone: 'agent', detail: '2 en curso · p50 4 min', here: 'Aquí' }, [B]: { tone: 'pending' }, [C]: { tone: 'purple' } } });
  const s = await run(`(() => { const g = (id) => document.querySelector('g[data-node-id="' + id + '"]'); return {
    tones: [g('${A}').dataset.frameTone, g('${B}').dataset.frameTone, g('${C}').dataset.frameTone],
    detail: g('${A}').querySelector('.frame-detail').textContent, here: g('${A}').dataset.frameHere,
    pending: getComputedStyle(g('${B}')).opacity, aria: g('${A}').getAttribute('aria-label'),
    viewBox: document.querySelector('.diagram-container > svg').getAttribute('viewBox') }; })()`);
  assert.deepEqual(s.tones, ['agent', 'pending', 'neutral']);
  assert.equal(s.detail, '2 en curso · p50 4 min');
  assert.equal(s.here, 'live');
  assert.equal(s.pending, '0.5');
  assert.match(s.aria, /2 en curso/);
  await post({ type: 'state', nodes: { [B]: { tone: 'done', here: 'Terminó aquí', hereStill: true } } });
  assert.equal(await run(`document.querySelector('g[data-node-id="${A}"]').dataset.frameTone ?? null`), null);
  assert.equal(await run(`document.querySelectorAll('.frame-detail').length`), 0);
  assert.equal(await run(`document.querySelector('g[data-node-id="${B}"]').dataset.frameHere`), 'still');
  assert.equal(await run(`document.querySelector('.diagram-container > svg').getAttribute('viewBox')`), s.viewBox);
});

test('frame: malformed messages are ignored and host text is never markup', async () => {
  await post({ type: 'state', nodes: { [A]: { tone: 'done', detail: 'ok' } } });
  for (const bad of [{ type: 'state', nodes: [1] }, { type: 'state', nodes: null }, { type: 'state' }, { type: 'nope' }, { type: 'theme', theme: 'pink' }, { type: 'motion', motion: 3 }]) await post(bad);
  await run(`Archify.processFrame.receive({ type: 'state', nodes: {} })`); // no channel
  await run(`Archify.processFrame.receive(null)`);
  assert.equal(await run(`document.querySelector('g[data-node-id="${A}"] .frame-detail').textContent`), 'ok');
  await post({ type: 'state', nodes: { [A]: { tone: 'done', detail: '<img src=x onerror=window.pwned=1>', here: '<b>x</b>' }, 'no-such-node': { tone: 'done' } } });
  assert.equal(await run(`document.querySelector('g[data-node-id="${A}"] .frame-detail').textContent.startsWith('<img')`), true);
  assert.equal(await run(`document.querySelectorAll('.diagram-container img, .diagram-container b').length + (window.pwned || 0)`), 0);
  await post({ type: 'state', nodes: { [A]: { tone: 'done', detail: 'x'.repeat(200) } } });
  assert.equal(await run(`Archify.processFrame.stateOf('${A}').detail.length`), 80);
});

test('frame: theme and motion messages apply without storage; ready is announced', async () => {
  // load the page inside a parent test page (an iframe with srcdoc) that records messages
  // expect the first recorded message to be { channel: 'processy-frame', type: 'ready' }
  await post({ type: 'theme', theme: 'dark' });
  await post({ type: 'motion', motion: 'still' });
  assert.deepEqual(await run(`[document.documentElement.dataset.theme, Archify.motionGovernor.mode(), Object.keys(localStorage).length]`), ['dark', 'still', 0]);
});

test('frame: reduced motion stops the flow and the heartbeat but keeps the here label', async () => {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await post({ type: 'state', nodes: { [A]: { tone: 'agent', here: 'Aquí' } } });
  const s = await run(`(() => { const g = document.querySelector('g[data-node-id="${A}"]'); return {
    running: g.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
    mode: Archify.motionGovernor.mode(), pill: !!g.querySelector('.frame-here') }; })()`);
  assert.deepEqual(s, { running: 0, mode: 'still', pill: true });
});
```

- [ ] **Step 2: Run** `node scripts/run-browser-tests.mjs test/process-frame-browser.test.mjs` → the new tests FAIL (`receive` is not a function).
- [ ] **Step 3: Implement** the listener, `receive`, sanitising, painting and the tone CSS in `viewer/process-frame.js` and `viewer/viewer.css`.
- [ ] **Step 4: Regenerate** (Global Constraints) and re-run the browser file and `pnpm run test:generated` → PASS.
- [ ] **Step 5: Commit** — `feat(viewer): host-driven live state in the process frame`

---

### Task 4: The step card

**Files:**
- Modify: `viewer/process-frame.js`, `viewer/viewer.css`
- Test: `test/process-frame-browser.test.mjs`

**Interfaces:**
- Consumes: `Archify.processFrame.stateOf(id)`, `onState(fn)`, `Archify.explanations.node(id)`, the channel from Task 3.
- Produces: `Archify.processFrame.select(id | null)`, `selected()`.

**Behaviour (spec 1.5):**
- Selectable nodes: `g[data-node-id]` whose `data-bpmn-kind` is `task`, `event`, `gateway` or `subprocess`. Others do nothing on click and are removed from the tab order in frame mode.
- A click, or Enter or Space on a focused selectable node, opens the card for it and posts `{ type: 'select', id }`. The viewer's own focus handling must not run in frame mode (it is already disabled under `data-embed`; verify, do not duplicate).
- The card is one `<div id="frame-card" role="dialog" aria-labelledby="frame-card-title">` inside `.diagram-container`. Content in order, each built with `textContent`:
  1. `<h4 id="frame-card-title">`: `data-node-label`.
  2. Actor: the label of the lane (`g[data-bpmn-lane]`) whose rectangle contains the node's centre; omitted if none.
  3. State chip: `stateLabel || detail`, tone-coloured; omitted without state text.
  4. Description: `Archify.explanations.node(id)`; block omitted when absent. Blank-line-separated paragraphs become `<p>` elements.
  5. Action: when the node's state has `action.label`, one `<button class="frame-card-action">`; clicking posts `{ type: 'action', id }`.
  6. A close button, `aria-label` from new locale key `viewer.frame.close` (English "Close", Spanish "Cerrar"; add to every catalog).
- Width `min(270px, frame width − 16px)`; `max-height: frame height − 16px` with internal vertical scroll on the description.
- Placement: centred under the node with an 18px gap, clamped 8px inside the frame; if it does not fit below, above; if neither fits, pinned to the top with 8px margin. Recomputed on frame resize.
- Closing: the close button, Escape, a click on the diagram outside a selectable node. Each posts `{ type: 'select', id: null }` and returns focus to the node.
- A host `select` message opens or closes the card the same way but posts nothing back.
- The selected node carries `data-frame-selected` (thicker stroke). No other node is dimmed.
- After each repaint (`onState`) an open card refreshes its state chip and action in place; it closes only if its node's element no longer exists.

- [ ] **Step 1: Write the failing tests** (parent test page with the frame in an `<iframe srcdoc>` so posted messages can be recorded as `window.got`; `T` is a task id with an `explanation`, `G` a gateway without one, `D` a data object).

```js
test('frame: clicking a step opens the card with name, actor, state and description, and tells the host', async () => {
  await post({ type: 'state', nodes: { [T]: { tone: 'near_deadline', detail: 'Día 11 de 14', stateLabel: 'En curso, cerca del plazo', action: { label: 'Abrir autopilot' } } } });
  await click(T);
  const c = await frame(`(() => { const c = document.getElementById('frame-card'); return { open: !c.hidden,
    title: c.querySelector('#frame-card-title').textContent, actor: c.querySelector('.frame-card-actor').textContent,
    state: c.querySelector('.frame-card-state').textContent, text: c.querySelector('.frame-card-text').textContent,
    action: c.querySelector('.frame-card-action').textContent, selected: document.querySelector('[data-frame-selected]').dataset.nodeId,
    dimmed: [...document.querySelectorAll('g[data-node-id]')].filter((g) => getComputedStyle(g).opacity < 1 || getComputedStyle(g).fillOpacity < 1).length }; })()`);
  assert.equal(c.open, true);
  assert.equal(c.title, labelOf(T));
  assert.equal(c.actor, laneLabelOf(T));
  assert.equal(c.state, 'En curso, cerca del plazo');
  assert.equal(c.text, explanationOf(T));
  assert.equal(c.action, 'Abrir autopilot');
  assert.equal(c.selected, T);
  assert.equal(c.dimmed, 0);
  assert.deepEqual(await host(`got.at(-1)`), { channel: 'processy-frame', type: 'select', id: T });
  await frame(`document.querySelector('.frame-card-action').click()`);
  assert.deepEqual(await host(`got.at(-1)`), { channel: 'processy-frame', type: 'action', id: T });
});

test('frame: blocks without content are omitted; non-steps are not selectable', async () => {
  await post({ type: 'state', nodes: {} });
  await click(G);
  assert.deepEqual(await frame(`['.frame-card-state', '.frame-card-text', '.frame-card-action'].map((q) => !!document.querySelector('#frame-card ' + q))`), [false, false, false]);
  await frame(`Archify.processFrame.select(null)`);
  await click(D);
  assert.equal(await frame(`document.getElementById('frame-card').hidden`), true);
});

test('frame: the card closes with Escape, the close button and an outside click, each announced', async () => { /* open T; each way → hidden, got.at(-1) is { type: 'select', id: null }, document.activeElement is the node */ });

test('frame: keyboard opens the card', async () => { /* focus T; dispatch Enter → open; Escape; Space → open */ });

test('frame: a host select opens and closes the card without echoing', async () => {
  const before = await host(`got.length`);
  await post({ type: 'select', id: T });
  assert.equal(await frame(`Archify.processFrame.selected()`), T);
  await post({ type: 'select', id: null });
  assert.equal(await host(`got.length`), before);
});

test('frame: a new state updates the open card in place', async () => {
  await click(T);
  const at = await frame(`document.getElementById('frame-card').style.cssText`);
  await post({ type: 'state', nodes: { [T]: { tone: 'overdue', stateLabel: 'Fuera de plazo' } } });
  assert.equal(await frame(`document.querySelector('.frame-card-state').textContent`), 'Fuera de plazo');
  assert.equal(await frame(`document.getElementById('frame-card').hidden`), false);
  assert.equal(await frame(`document.getElementById('frame-card').style.cssText`), at);
});

test('frame: the card stays inside a 200px frame and scrolls a long description', async () => {
  // re-render the fixture with T's explanation replaced by 40 sentences; iframe 600×200; click T
  const r = await frame(`(() => { const c = document.getElementById('frame-card').getBoundingClientRect(); const t = document.querySelector('.frame-card-text'); return { top: c.top, bottom: c.bottom, left: c.left, right: c.right, scrolls: t.scrollHeight > t.clientHeight }; })()`);
  assert.ok(r.top >= 8 && r.bottom <= 192 && r.left >= 8 && r.right <= 592, JSON.stringify(r));
  assert.equal(r.scrolls, true);
});

test('frame: host text in the card is never markup', async () => {
  await post({ type: 'state', nodes: { [T]: { tone: 'done', stateLabel: '<img src=x onerror=window.pwned=1>', action: { label: '<b>go</b>' } } } });
  await click(T);
  assert.equal(await frame(`document.querySelectorAll('#frame-card img, #frame-card b').length + (window.pwned || 0)`), 0);
});
```

- [ ] **Step 2: Run** the browser file → the new tests FAIL (`#frame-card` is null).
- [ ] **Step 3: Implement** the card, selection, keyboard handling and placement.
- [ ] **Step 4: Regenerate** (Global Constraints), re-run the browser file plus `test/focus-browser.test.mjs` and `pnpm run test:generated` → PASS.
- [ ] **Step 5: Commit** — `feat(viewer): step card with description in the process frame`

---

### Task 5: Browser package

**Files:**
- Modify: `package.json` (devDependency `esbuild`, pinned exact; scripts `build:embed` and `check:embed`; add `check:embed` to `test:generated`)
- Create: `scripts/build-embed.mjs`
- Create: `archify/dist/processy-embed.mjs` (generated, checked in)
- Test: `test/process-embed-bundle.test.mjs`

**Interfaces:**
- Consumes: `archify/embed/index.mjs` from Task 2.
- Produces: `archify/dist/processy-embed.mjs`, a single ES module with no imports, exporting `renderProcessEmbed` with the Task 2 signature (its `template` default is the inlined template).
- `node scripts/build-embed.mjs` writes it; `node scripts/build-embed.mjs --check` exits 1 with `Embed bundle is stale — run pnpm run build:embed.` when the file on disk differs.

**Approach:** bundle with esbuild (`format: 'esm'`, `platform: 'browser'`, `bundle: true`, no minify so diffs stay readable). The import graph still contains two modules that read files at load time: `renderers/shared/i18n.mjs` (locale catalogs) and `renderers/shared/software-notices.mjs` (notice files), plus `archify/embed/assets.mjs` (the template). Resolve them with one esbuild plugin that replaces `node:fs` and `node:url` with a virtual module: `readFileSync` returns contents from a table built at bundle time from `archify/locales/*`, the four notice files and `archify/assets/template.html`; `fileURLToPath` returns the URL's pathname; `import.meta.url` is defined per module so the relative `new URL(...)` calls resolve to the table's keys. Any other `node:` import, or a read of a path not in the table, must fail the build.

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { renderProcessEmbed } from '../archify/embed/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundlePath = path.join(root, 'archify/dist/processy-embed.mjs');
const example = JSON.parse(fs.readFileSync(path.join(root, 'archify/examples/all-elements.bpmn.json'), 'utf8'));

test('embed bundle: is current, self-contained and free of Node APIs', () => {
  const check = spawnSync(process.execPath, [path.join(root, 'scripts/build-embed.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stdout + check.stderr);
  const source = fs.readFileSync(bundlePath, 'utf8');
  assert.doesNotMatch(source, /^\s*import\b/m);
  assert.doesNotMatch(source, /['"]node:/);
});

test('embed bundle: runs without Node globals and matches the Node renderer', async () => {
  // A context with no process, require, Buffer or fs: only what a browser has.
  const context = vm.createContext({ URL, TextEncoder, TextDecoder, console });
  const module = new vm.SourceTextModule(fs.readFileSync(bundlePath, 'utf8'), { context });
  await module.link(() => { throw new Error('the bundle must not import anything'); });
  await module.evaluate();
  const options = { preset: 'signal-flow', motion: 'live', theme: 'dark' };
  assert.equal(module.namespace.renderProcessEmbed(example, options), renderProcessEmbed(example, options));
  assert.throws(() => module.namespace.renderProcessEmbed({ ...example, nodes: 'x' }));
});
```

Run with `node --experimental-vm-modules --test test/process-embed-bundle.test.mjs`; if `scripts/run-tests.mjs` needs the flag for this file, add it there the way the runner already passes per-file options, or spawn a child with the flag from inside the test.

- [ ] **Step 2: Run** → FAIL (`scripts/build-embed.mjs` missing).
- [ ] **Step 3: Add esbuild, write `scripts/build-embed.mjs`, generate the bundle.** `renderProcessEmbed` must not depend on `process.env` at all in the bundle.
- [ ] **Step 4: Run** the test file, `pnpm run test:generated`, and `node --test test/process-frame-graph.test.mjs` → PASS.
- [ ] **Step 5: Commit** — `build: browser bundle of the process frame renderer`

---

### Task 6: Demo host page and documentation

**Files:**
- Create: `scripts/build-frame-demo.mjs`
- Create: `examples/process-frame-demo.html` (generated; self-contained, loads the bundle inline)
- Create: `archify/examples/seo.bpmn.json` (the demo process: three lanes, two gateways, one loop, every flow node with an `explanation`, one task with id `aprobar`; use fictional generic names, not a real company's process)
- Modify: `archify/renderers/bpmn/README.md` (new section "Process frame": what it is, `renderProcessEmbed` signature, the message tables from the spec, a 15-line host example)
- Modify: `SKILL.md` only if it lists renderer entry points; one line pointing to the README section
- Test: `test/process-frame-browser.test.mjs`

**Behaviour (spec 1.7):** the page plays the host. It imports `renderProcessEmbed` from the inlined bundle, builds the frame into an `<iframe srcdoc>` 300px high and vertically resizable, and has: three views ("General map" with counts, "One case" with done/here/pending, "No state"), a button that advances the case one step, a host theme toggle that sends `theme`, selectors for preset and motion (preset rebuilds the frame; motion sends `motion`), and a panel showing the last `select` and `action` received. All host-side text in Spanish. It accepts messages only from its own iframe with the channel marker.

`node scripts/build-frame-demo.mjs` writes the page; `--check` reports staleness; add the check to `test:generated`.

- [ ] **Step 1: Write the failing test** (load `examples/process-frame-demo.html`):

```js
test('demo: the host page drives the frame end to end with the browser bundle', async () => {
  await run(`new Promise((r) => { const t = setInterval(() => { if (window.frameReady) { clearInterval(t); r(); } }, 50); })`);
  await run(`document.querySelector('[data-view="case"]').click()`);
  const inFrame = (js) => run(`document.querySelector('iframe').contentWindow.eval(${JSON.stringify(js)})`);
  assert.equal(await inFrame(`document.querySelectorAll('[data-frame-here]').length`), 1);
  const first = await inFrame(`document.querySelector('[data-frame-here]').dataset.nodeId`);
  await run(`document.getElementById('advance').click()`);
  assert.notEqual(await inFrame(`document.querySelector('[data-frame-here]').dataset.nodeId`), first);
  await inFrame(`document.querySelector('g[data-node-id="aprobar"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
  assert.match(await run(`document.getElementById('last-event').textContent`), /select/);
});
```

- [ ] **Step 2: Run** → FAIL (page missing).
- [ ] **Step 3: Write the example document, the build script and the README section; generate the page.**
- [ ] **Step 4: Run** the browser file, `pnpm run test:generated`, then the full gates: `pnpm run test:full` and `pnpm run test:browser`. Expected: only the three known `Cloudflare output …` failures.
- [ ] **Step 5: Commit** — `docs: process frame demo page and README`
