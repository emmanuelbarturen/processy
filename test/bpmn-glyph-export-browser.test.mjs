import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ChromeVisualBrowser, findChrome } from '../archify/bin/visual-check.mjs';

// BPMN symbols paint with var(--glyph, fallback). An export that writes the
// variable out empty breaks the fallback and the symbols disappear.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.ARCHIFY_CHROME ? findChrome() : null;
const fixture = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/bpmn/auto/revision.bpmn.json'), 'utf8'));

test('exported BPMN symbols keep their colours in classic and biz', {
  skip: chrome ? false : 'Set ARCHIFY_CHROME to run real-browser export checks.',
}, async (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-glyph-export-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const browser = new ChromeVisualBrowser(chrome);
  t.after(() => browser.close());
  const session = await browser.sessionPromise;
  const send = (method, params = {}) => browser.cdp.send(method, params, session);
  await browser.cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' });
  async function run(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.exception?.description);
    return result.result?.value;
  }
  async function load(url) {
    const loaded = browser.cdp.waitFor('Page.loadEventFired', session);
    await send('Page.navigate', { url });
    await loaded;
  }
  // Capture the download at the anchor; serialization stays production code.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.glyphDownloads=[];
    const create=URL.createObjectURL.bind(URL),blobs=new Map();
    URL.createObjectURL=blob=>{const url=create(blob);blobs.set(url,blob);return url;};
    const click=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){if(this.download){glyphDownloads.push(blobs.get(this.href));return;}return click.call(this);};
    window.glyphExport=async format=>{const count=glyphDownloads.length;await Archify.exportMenu.run(format);
      const start=performance.now();while(glyphDownloads.length===count){if(performance.now()-start>15000)throw new Error('export timed out');await new Promise(r=>setTimeout(r,20));}
      return glyphDownloads[glyphDownloads.length-1].text();};
  ` });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  const paint = () => run(`(() => {
    const css = getComputedStyle(document.documentElement);
    const line = document.querySelector('[data-node-id="collect"] .bpmn-glyph');
    const solid = document.querySelector('[data-node-id="notify"] .bpmn-glyph .k');
    return { stroke: getComputedStyle(line).stroke, solid: getComputedStyle(solid).fill };
  })()`);
  const isColour = (value) => /^(rgb|#|color\()/.test(value);

  for (const preset of ['classic', 'biz']) {
    const input = path.join(scratch, `${preset}.json`);
    const page = path.join(scratch, `${preset}.html`);
    fs.writeFileSync(input, JSON.stringify({ ...fixture, meta: { ...fixture.meta, visual_preset: preset } }));
    execFileSync(process.execPath, [path.join(root, 'archify/renderers/bpmn/render-bpmn.mjs'), input, page]);
    await load(pathToFileURL(page).href + '?theme=light');
    const onScreen = await paint();
    for (const format of ['svg-light', 'svg']) {
      const svg = await run(`glyphExport(${JSON.stringify(format)})`);
      const file = path.join(scratch, `${preset}-${format}.svg`);
      fs.writeFileSync(file, svg);
      await load(pathToFileURL(file).href);
      const exported = await paint();
      const where = `${preset} ${format}`;
      assert.ok(isColour(exported.stroke), `${where}: the task symbol keeps a stroke (got "${exported.stroke}")`);
      assert.ok(isColour(exported.solid), `${where}: the solid symbol keeps a fill (got "${exported.solid}")`);
      if (format === 'svg-light') {
        assert.equal(exported.stroke, onScreen.stroke, `${where}: the task symbol keeps its on-screen colour`);
        assert.equal(exported.solid, onScreen.solid, `${where}: the solid symbol keeps its on-screen colour`);
      }
      await load(pathToFileURL(page).href + '?theme=light');
    }
    if (preset === 'biz') {
      // A task symbol takes its type colour in biz.
      const probe = await run(`(() => { const d = document.createElement('div'); d.style.color = 'var(--frontend-stroke)';
        document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; })()`);
      assert.equal(onScreen.stroke, probe, 'biz: the task symbol is drawn in its type colour');
    }
  }
});
