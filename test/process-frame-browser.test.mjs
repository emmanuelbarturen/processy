import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ChromeVisualBrowser, findChrome } from '../archify/bin/visual-check.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.ARCHIFY_CHROME ? findChrome() : null;
const options = { skip: chrome ? false : 'Set ARCHIFY_CHROME to run real-browser process frame checks.' };
const example = JSON.parse(fs.readFileSync(path.join(root, 'archify/examples/all-elements.bpmn.json'), 'utf8'));

let page;
let cleanup = () => {};
after(() => cleanup());
async function open() {
  if (page) return page;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-process-frame-'));
  const { renderProcessEmbed } = await import('../archify/embed/index.mjs');
  const write = (name, opts) => {
    const file = path.join(scratch, name);
    fs.writeFileSync(file, renderProcessEmbed(example, opts));
    return pathToFileURL(file).href;
  };
  const browser = new ChromeVisualBrowser(chrome);
  cleanup = () => {
    browser.close();
    fs.rmSync(scratch, { recursive: true, force: true });
  };
  const session = await browser.sessionPromise;
  const send = (method, params = {}) => browser.cdp.send(method, params, session);
  async function run(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.exception?.description);
    return result.result?.value;
  }
  async function load(url, method = 'Page.navigate') {
    const loaded = browser.cdp.waitFor('Page.loadEventFired', session);
    await send(method, method === 'Page.navigate' ? { url } : {});
    await loaded;
    await run('document.fonts.ready');
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 320, deviceScaleFactor: 1, mobile: false });
  page = {
    run,
    load,
    live: write('live.html', { preset: 'signal-flow', motion: 'live', theme: 'light' }),
    still: write('still.html', { preset: 'signal-flow', motion: 'still', theme: 'light' }),
  };
  return page;
}

test('frame: shows only the diagram, fitted, with fixed style, motion and theme', options, async () => {
  const { run, load, live } = await open();
  await load(live);
  await run('localStorage.clear()');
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
  assert.ok(s.svgInside && s.scroll, JSON.stringify(s));
  assert.deepEqual([s.preset, s.theme, s.mode, s.ambient], ['signal-flow', 'light', 'live', 'running']);
  assert.equal(s.stored, 0);
  assert.ok(s.button);
  assert.equal(await run(`Archify.processFrame.active`), true);
  // Ambient flow really animates: the embed rules that stop motion skip the frame.
  assert.ok(await run(`document.querySelector('.diagram-container svg').getAnimations({ subtree: true }).length > 0`));
});

test('frame: the theme button toggles the theme and stores nothing', options, async () => {
  const { run } = await open();
  assert.equal(await run(`document.getElementById('frame-theme').getAttribute('aria-label')`), 'Switch light or dark theme');
  await run(`document.getElementById('frame-theme').click()`);
  assert.equal(await run(`document.documentElement.dataset.theme`), 'dark');
  await run(`document.getElementById('frame-theme').click()`);
  assert.equal(await run(`document.documentElement.dataset.theme`), 'light');
  assert.equal(await run(`Object.keys(localStorage).length`), 0);
});

test('frame: motion still starts still; saved preferences are ignored', options, async () => {
  const { run, load, still } = await open();
  await load(still);
  await run(`localStorage.setItem('archify-motion', 'live'); localStorage.setItem('archify-theme', 'dark')`);
  await load(null, 'Page.reload');
  assert.equal(await run(`Archify.motionGovernor.mode()`), 'still');
  assert.equal(await run(`document.documentElement.dataset.theme`), 'light');
  await run(`Archify.motionGovernor.presetChanged('classic'); document.getElementById('frame-theme').click()`);
  assert.equal(await run(`Archify.motionGovernor.mode()`), 'still');
  assert.equal(await run(`JSON.stringify([localStorage.getItem('archify-motion'), localStorage.getItem('archify-theme')])`), '["live","dark"]');
  await run('localStorage.clear()');
});

test('frame: the static embed is unchanged', options, async () => {
  const { run, load } = await open();
  await load(`${pathToFileURL(path.join(root, 'examples/bpmn-all-elements-rendered.html')).href}?embed=1`);
  assert.equal(await run(`Archify.processFrame.active`), false);
  assert.equal(await run(`document.getElementById('frame-theme')`), null);
  assert.notEqual(await run(`document.documentElement.dataset.ambientMotion`), 'running');
});
