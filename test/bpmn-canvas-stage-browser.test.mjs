import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ChromeVisualBrowser, findChrome } from '../archify/bin/visual-check.mjs';

// A delivered BPMN page opens as a canvas: a stage of about 80% of the window
// height where the reader drags the drawing and zooms at the pointer. Other
// diagram types and narrow windows keep the ordinary page.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.ARCHIFY_CHROME ? findChrome() : null;

test('a BPMN page opens as a canvas the reader can drag and zoom', {
  skip: chrome ? false : 'Set ARCHIFY_CHROME to run real-browser canvas checks.',
}, async (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-canvas-stage-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const browser = new ChromeVisualBrowser(chrome);
  t.after(() => browser.close());
  const session = await browser.sessionPromise;
  const send = (method, params = {}) => browser.cdp.send(method, params, session);
  async function run(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.exception?.description);
    return result.result?.value;
  }
  async function viewport(width, height) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }
  async function settle() {
    await run(`(async () => {
      if (window.Archify && Archify.layoutStability) await Archify.layoutStability.whenStable();
      for (let i = 0; i < 4; i += 1) await new Promise((done) => requestAnimationFrame(done));
      await new Promise((done) => setTimeout(done, 220));
    })()`);
  }
  async function load(file) {
    const loaded = browser.cdp.waitFor('Page.loadEventFired', session);
    await send('Page.navigate', { url: pathToFileURL(file).href + '?theme=light' });
    await loaded;
    await settle();
  }
  function render(renderer, input, name) {
    const page = path.join(scratch, name);
    execFileSync(process.execPath, [path.join(root, 'archify/renderers', renderer), path.join(root, input), page]);
    return page;
  }
  const stage = () => run(`(() => {
    const container = document.querySelector('.diagram-container');
    const box = container.getBoundingClientRect();
    return {
      on: document.documentElement.getAttribute('data-canvas-stage'),
      height: box.height,
      width: box.width,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      pannable: container.classList.contains('is-pannable'),
      view: Archify.view.state(),
      selected: Archify.focus.active(),
      pageZoom: window.visualViewport ? window.visualViewport.scale : 1,
    };
  })()`);
  const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  // A step that is really under the pointer, away from the stage's edges and controls.
  const stepUnderPointer = () => run(`(() => {
    const frame = document.querySelector('.diagram-container').getBoundingClientRect();
    for (const node of document.querySelectorAll('[data-node-id]')) {
      const box = node.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (x < frame.left + 160 || x > frame.right - 160 || y < frame.top + 40 || y > frame.bottom - 120) continue;
      const hit = document.elementFromPoint(x, y);
      if (hit && hit.closest('[data-node-id]') === node) return { id: node.getAttribute('data-node-id'), x, y };
    }
    return null;
  })()`);

  await viewport(1440, 900);
  await load(render('bpmn/render-bpmn.mjs', 'archify/examples/seo.bpmn.json', 'process.html'));

  const opened = await stage();
  assert.equal(opened.on, 'true', 'a BPMN page is marked as a canvas stage');
  assert.ok(opened.height >= 320 && opened.height <= opened.windowHeight * 0.8 + 1,
    `the stage takes at most 80% of the window height (got ${opened.height} of ${opened.windowHeight})`);
  assert.ok(opened.width >= opened.windowWidth * 0.85,
    `the stage takes the width of the window (got ${opened.width} of ${opened.windowWidth})`);
  assert.ok(opened.view.scale >= 1, 'the reading view is never smaller than the whole drawing fitted in the stage');

  // Ctrl + wheel (how a browser reports a pinch) zooms the drawing, not the page.
  const centre = { x: Math.round(opened.windowWidth / 2), y: 420 };
  for (let i = 0; i < 4; i += 1) {
    await mouse('mouseWheel', centre.x, centre.y, { deltaX: 0, deltaY: -120, modifiers: 2 });
  }
  await settle();
  const zoomed = await stage();
  assert.ok(zoomed.view.scale > opened.view.scale + 0.2,
    `Ctrl + wheel zooms in (from ${opened.view.scale} to ${zoomed.view.scale})`);
  assert.equal(zoomed.pageZoom, 1, 'the page itself is not zoomed');
  assert.equal(zoomed.pannable, true, 'a drawing larger than the stage can be moved');

  // The hand drags from a step, and a drag is not a click.
  const held = await stepUnderPointer();
  assert.ok(held, 'a step is under the pointer inside the stage');
  await mouse('mousePressed', held.x, held.y, { button: 'left', buttons: 1, clickCount: 1 });
  for (let step = 1; step <= 6; step += 1) {
    await mouse('mouseMoved', held.x - step * 20, held.y, { button: 'left', buttons: 1 });
  }
  await mouse('mouseReleased', held.x - 120, held.y, { button: 'left', buttons: 0, clickCount: 1 });
  await settle();
  const dragged = await stage();
  assert.ok(dragged.view.x < zoomed.view.x - 40,
    `dragging from a step moves the drawing (x from ${zoomed.view.x} to ${dragged.view.x})`);
  assert.equal(dragged.selected, null, 'a drag does not choose the step it started on');
  assert.ok(Math.abs(dragged.view.scale - zoomed.view.scale) < 0.001, 'a drag keeps the zoom');

  // A press that does not travel is still a click, and choosing a step keeps the reader's zoom.
  const clicked = await stepUnderPointer();
  assert.ok(clicked, 'a step is under the pointer after the drag');
  await mouse('mousePressed', clicked.x, clicked.y, { button: 'left', buttons: 1, clickCount: 1 });
  await mouse('mouseReleased', clicked.x, clicked.y, { button: 'left', buttons: 0, clickCount: 1 });
  await settle();
  const chosen = await stage();
  assert.equal(chosen.selected, clicked.id, 'a press that does not travel chooses the step');
  assert.ok(chosen.view.scale <= dragged.view.scale + 0.001 && chosen.view.scale >= 1,
    `choosing a step does not zoom in (from ${dragged.view.scale} to ${chosen.view.scale})`);

  // Up to 720 px wide the page keeps its ordinary flow.
  await viewport(700, 900);
  await settle();
  const narrow = await stage();
  assert.equal(narrow.on, null, 'a narrow window leaves the canvas stage');
  assert.equal(narrow.view.scale, 1, 'leaving the stage returns to the fitted drawing');
  await viewport(1440, 900);
  await settle();
  assert.equal((await stage()).on, 'true', 'a wide window enters the canvas stage again');

  // Other diagram types are unchanged.
  await load(render('workflow/render-workflow.mjs', 'archify/examples/purchase-approval.workflow.json', 'workflow.html'));
  const workflow = await stage();
  assert.equal(workflow.on, null, 'a workflow page is not a canvas stage');
  assert.equal(workflow.view.scale, 1, 'a workflow page opens on its whole drawing');
});
