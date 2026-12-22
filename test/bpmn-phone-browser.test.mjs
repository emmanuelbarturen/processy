import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ChromeVisualBrowser, findChrome } from '../archify/bin/visual-check.mjs';

// A process on a phone opens whole instead of cut off after its first steps,
// its filter picks lanes as well as element types, and it downloads as .bpmn.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.ARCHIFY_CHROME ? findChrome() : null;

test('a process opens fitted to a phone and its filter picks lanes', {
  skip: chrome ? false : 'Set ARCHIFY_CHROME to run real-browser checks.',
}, async (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-bpmn-phone-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const page = path.join(scratch, 'compra.html');
  execFileSync(process.execPath, [path.join(root, 'archify/renderers/bpmn/render-bpmn.mjs'), path.join(root, 'test/fixtures/bpmn/auto/compra.bpmn.json'), page]);
  const browser = new ChromeVisualBrowser(chrome);
  t.after(() => browser.close());
  const session = await browser.sessionPromise;
  const send = (method, params = {}) => browser.cdp.send(method, params, session);
  async function run(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.exception?.description);
    return result.result?.value;
  }
  async function load({ width, height, mobile }) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
    const loaded = browser.cdp.waitFor('Page.loadEventFired', session);
    await send('Page.navigate', { url: pathToFileURL(page).href });
    await loaded;
    await run('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  }
  const view = () => run(`(() => {
    const container = document.querySelector('.diagram-container');
    const frame = container.getBoundingClientRect();
    const drawing = container.querySelector(':scope > svg').getBoundingClientRect();
    return {
      scale: Archify.view.state().scale,
      left: drawing.left - frame.left,
      right: frame.right - drawing.right,
      hint: !document.getElementById('diagram-touch-hint').hidden,
    };
  })()`);

  await load({ width: 390, height: 844, mobile: true });
  const phone = await view();
  assert.ok(phone.scale < 1, `the process opens smaller than reading size: ${phone.scale}`);
  assert.ok(phone.left >= 0 && phone.right >= 0, `the whole process is inside its frame: ${JSON.stringify(phone)}`);
  assert.ok(Math.abs(phone.left - phone.right) < 2, `and centred in it: ${JSON.stringify(phone)}`);
  assert.equal(phone.hint, true, 'the hint says how to look closer');
  await run('Archify.view.zoomIn()');
  assert.equal((await view()).hint, false, 'the hint goes once the reader zooms');

  await load({ width: 1440, height: 900, mobile: false });
  assert.deepEqual(await view().then(({ scale, hint }) => ({ scale, hint })), { scale: 1, hint: false });

  const file = await run(`(async () => {
    let blob, name;
    const create = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (value) => { blob = value; return create.call(URL, value); };
    HTMLAnchorElement.prototype.click = function () { name = this.download; };
    document.getElementById('btn-export').click();
    const item = document.querySelector('button[data-format="bpmn"]');
    const label = item.innerText.replace(/\\s+/g, ' ');
    item.click();
    URL.createObjectURL = create;
    HTMLAnchorElement.prototype.click = click;
    const xml = new DOMParser().parseFromString(await blob.text(), 'application/xml');
    return { label, name, root: xml.documentElement.localName, steps: xml.querySelectorAll('BPMNShape').length };
  })()`);
  assert.deepEqual(file, { label: 'BPMN 2.0 Beta .bpmn', name: file.name, root: 'definitions', steps: file.steps });
  assert.match(file.name, /\.bpmn$/);
  assert.ok(file.steps > 9, 'the file carries its drawing');

  const lens = await run(`(() => {
    const kinds = Archify.semanticLens.kinds().map((kind) => kind.id);
    document.getElementById('btn-semantic-lens').click();
    document.querySelector('[data-kind="lane:solicitante"]').click();
    const one = document.querySelectorAll('[data-node-id][data-lens-selected]').length;
    document.querySelector('[data-kind="lane:compras"]').click();
    const between = new Set(Array.from(document.querySelectorAll('[data-edge-from][data-lens-match]'), (edge) => edge.getAttribute('data-edge-from') + '>' + edge.getAttribute('data-edge-to')));
    return { kinds, one, between: Array.from(between), titles: Array.from(document.querySelectorAll('.semantic-lens-group'), (title) => title.textContent) };
  })()`);
  assert.deepEqual(lens.kinds.slice(0, 2), ['lane:solicitante', 'lane:compras'], 'lanes come first, in the order they are drawn');
  assert.equal(lens.one, 2, 'one lane selects its own steps');
  assert.deepEqual(lens.between, ['registrar>presupuesto'], 'two lanes show only the flows between them');
  assert.deepEqual(lens.titles, ['Lanes', 'Element types']);
});
