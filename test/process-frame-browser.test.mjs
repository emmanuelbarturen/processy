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
// A task, a gateway and an event of all-elements.bpmn.json.
const [A, B, C] = ['registrar', 'gw-excl', 'end-a'];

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
  // A host page: it loads the frame in an <iframe srcdoc> and records every message it receives in window.got.
  const writeHost = (name, opts) => {
    const file = path.join(scratch, name);
    const srcdoc = JSON.stringify(renderProcessEmbed(example, opts)).replace(/</g, '\\u003c');
    fs.writeFileSync(file, `<!doctype html><html><body style="margin:0"><script>
window.got = [];
addEventListener('message', (e) => { if (e.source === document.querySelector('iframe').contentWindow) got.push(e.data); });
const iframe = document.createElement('iframe');
iframe.style.cssText = 'width:900px;height:300px;border:0';
iframe.srcdoc = ${srcdoc};
document.body.appendChild(iframe);
</script></body></html>`);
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
    send,
    host: writeHost('host.html', { preset: 'signal-flow', motion: 'live', theme: 'light' }),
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

const post = (m) => page.run('Archify.processFrame.receive(' + JSON.stringify({ channel: 'processy-frame', ...m }) + ')');
// Loads the host page and waits until the frame inside it has announced itself.
async function openHost() {
  const { run, load, host } = await open();
  await load(host);
  await run(`new Promise((resolve) => { const t = setInterval(() => { if (window.got.length) { clearInterval(t); resolve(); } }, 20); })`);
  return { run, frame: (expression) => run(`document.querySelector('iframe').contentWindow.eval(${JSON.stringify(expression)})`) };
}

test('frame: state paints tone, detail and here; a new state replaces the old one', options, async () => {
  const { run, load, live } = await open();
  await load(live);
  await post({ type: 'state', nodes: { [A]: { tone: 'agent', detail: '2 en curso · p50 4 min', here: 'Aquí' }, [B]: { tone: 'pending' }, [C]: { tone: 'purple' } } });
  const s = await run(`(() => { const g = (id) => document.querySelector('g[data-node-id="' + id + '"]'); return {
    tones: [g('${A}').dataset.frameTone, g('${B}').dataset.frameTone, g('${C}').dataset.frameTone],
    detail: g('${A}').querySelector('.frame-detail').textContent, here: g('${A}').dataset.frameHere,
    pending: getComputedStyle(g('${B}')).opacity, aria: g('${A}').getAttribute('aria-label'),
    pulses: document.querySelectorAll('g[data-edge-to="${A}"] .frame-pulse').length,
    viewBox: document.querySelector('.diagram-container > svg').getAttribute('viewBox') }; })()`);
  assert.deepEqual(s.tones, ['agent', 'pending', 'neutral']);
  assert.equal(s.detail, '2 en curso · p50 4 min');
  assert.equal(s.here, 'live');
  assert.equal(s.pending, '0.5');
  assert.match(s.aria, /2 en curso/);
  assert.equal(s.pulses, 1);
  await post({ type: 'state', nodes: { [B]: { tone: 'done', here: 'Terminó aquí', hereStill: true } } });
  assert.equal(await run(`document.querySelector('g[data-node-id="${A}"]').dataset.frameTone ?? null`), null);
  assert.equal(await run(`document.querySelectorAll('.frame-detail, .frame-pulse').length`), 0);
  assert.equal(await run(`document.querySelector('g[data-node-id="${A}"]').getAttribute('aria-label')`), 'Focus Registrar solicitud');
  assert.equal(await run(`document.querySelector('g[data-node-id="${B}"]').dataset.frameHere`), 'still');
  assert.equal(await run(`document.querySelector('.diagram-container > svg').getAttribute('viewBox')`), s.viewBox);
});

test('frame: malformed messages are ignored and host text is never markup', options, async () => {
  const { run } = await open();
  await post({ type: 'state', nodes: { [A]: { tone: 'done', detail: 'ok' } } });
  for (const bad of [{ type: 'state', nodes: [1] }, { type: 'state', nodes: null }, { type: 'state' }, { type: 'nope' }, { type: 'theme', theme: 'pink' }, { type: 'motion', motion: 3 }]) await post(bad);
  await run(`Archify.processFrame.receive({ type: 'state', nodes: {} })`); // no channel
  await run(`Archify.processFrame.receive(null)`);
  assert.equal(await run(`document.querySelector('g[data-node-id="${A}"] .frame-detail').textContent`), 'ok');
  await post({ type: 'state', nodes: { [A]: { tone: 'done', detail: '<img src=x onerror=window.pwned=1>', here: '<b>x</b>' }, 'no-such-node': { tone: 'done' } } });
  assert.equal(await run(`document.querySelector('g[data-node-id="${A}"] .frame-detail').textContent.startsWith('<img')`), true);
  assert.equal(await run(`document.querySelectorAll('.diagram-container img, .diagram-container b').length + (window.pwned || 0)`), 0);
  assert.deepEqual(await run(`Object.keys(Archify.processFrame.state().nodes)`), [A]);
  await post({ type: 'state', nodes: { [A]: { tone: 'done', detail: 'x'.repeat(200) } } });
  assert.equal(await run(`Archify.processFrame.stateOf('${A}').detail.length`), 80);
});

test('frame: tone colours reach 3:1 against the frame background in both themes', options, async () => {
  const { run } = await open();
  const tones = ['neutral', 'agent', 'human', 'done', 'done_late', 'near_deadline', 'overdue', 'pending', 'external'];
  const ratios = await run(`(() => {
    const rgb = (c) => c.match(/[\\d.]+/g).slice(0, 3).map(Number);
    const lum = (c) => { const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const out = [];
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset.theme = theme;
      const bg = getComputedStyle(document.body).backgroundColor;
      for (const tone of ${JSON.stringify(tones)}) {
        const probe = document.createElement('i');
        probe.dataset.frameTone = tone;
        probe.style.color = 'var(--frame-tone)';
        document.body.appendChild(probe);
        out.push([theme, tone, ratio(getComputedStyle(probe).color, bg), getComputedStyle(probe).getPropertyValue('--frame-tone').trim()]);
        probe.remove();
      }
    }
    document.documentElement.dataset.theme = 'light';
    return out;
  })()`);
  for (const [theme, tone, r, colour] of ratios) assert.ok(colour && r >= 3, `${theme} ${tone} ${colour}: ${r.toFixed(2)}`);
});

test('frame: theme and motion messages apply without storage; ready is announced', options, async () => {
  const { run, frame } = await openHost();
  assert.deepEqual(await run(`window.got[0]`), { channel: 'processy-frame', type: 'ready' });
  await frame(`localStorage.clear()`);
  // A message that does not come from the parent window is ignored.
  await frame(`window.postMessage({ channel: 'processy-frame', type: 'theme', theme: 'dark' }, '*')`);
  await run(`new Promise((r) => setTimeout(r, 50))`);
  assert.equal(await frame(`document.documentElement.dataset.theme`), 'light');
  await run(`document.querySelector('iframe').contentWindow.postMessage({ channel: 'processy-frame', type: 'theme', theme: 'dark' }, '*')`);
  await run(`document.querySelector('iframe').contentWindow.postMessage({ channel: 'processy-frame', type: 'motion', motion: 'still' }, '*')`);
  await run(`new Promise((r) => setTimeout(r, 50))`);
  assert.deepEqual(await frame(`[document.documentElement.dataset.theme, Archify.motionGovernor.mode(), Object.keys(localStorage).length]`), ['dark', 'still', 0]);
});

test('frame: reduced motion stops the flow and the heartbeat but keeps the here label', options, async () => {
  const { run, load, live, send } = await open();
  await load(live);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    await post({ type: 'state', nodes: { [A]: { tone: 'agent', here: 'Aquí' } } });
    const s = await run(`(() => { const g = document.querySelector('g[data-node-id="${A}"]');
      const pulses = [...document.querySelectorAll('.frame-pulse')];
      return {
      running: [g, ...pulses].flatMap((e) => e.getAnimations({ subtree: true })).filter((a) => a.playState === 'running').length,
      mode: Archify.motionGovernor.mode(), pill: !!g.querySelector('.frame-here') }; })()`);
    assert.deepEqual(s, { running: 0, mode: 'still', pill: true });
  } finally {
    await send('Emulation.setEmulatedMedia', { features: [] });
  }
});

test('frame: the heartbeat and arrival pulse run in still mode too', options, async () => {
  const { run } = await open();
  await post({ type: 'motion', motion: 'still' });
  await post({ type: 'state', nodes: { [A]: { tone: 'agent', here: 'Aquí' } } });
  assert.equal(await run(`Archify.motionGovernor.mode()`), 'still');
  assert.ok(await run(`document.querySelector('g[data-node-id="${A}"]').getAnimations({ subtree: true }).length > 0`));
  assert.ok(await run(`document.querySelector('.frame-pulse').getAnimations().length > 0`));
});

test('frame: the heartbeat adds to each shape\'s own stroke width and never thins it', options, async () => {
  const { run } = await open();
  await post({ type: 'state', nodes: { [C]: { tone: 'done', here: 'Terminó' }, [A]: { tone: 'agent', here: 'Aquí' } } });
  const widths = await run(`[${JSON.stringify(C)}, ${JSON.stringify(A)}].map((id) => {
    const shape = document.querySelector('g[data-node-id="' + id + '"] [class*="c-"]:not(.c-mask)');
    const beat = shape.getAnimations().find((a) => a.animationName === 'frame-heartbeat');
    beat.pause();
    const seen = [0, 80, 160, 300, 400, 640, 900, 1200, 1599].map((t) => { beat.currentTime = t; return parseFloat(getComputedStyle(shape).strokeWidth); });
    beat.play();
    return { authored: parseFloat(shape.getAttribute('stroke-width')), min: Math.min(...seen), max: Math.max(...seen) };
  })`);
  assert.equal(widths[0].authored, 3);
  for (const w of widths) {
    assert.ok(w.min >= w.authored, JSON.stringify(w));
    assert.ok(w.max > w.authored, JSON.stringify(w));
  }
});

test('frame: listener and emit errors are reported without stopping the repaint or later listeners', options, async () => {
  const { run } = await open();
  const seen = await run(`new Promise((resolve) => {
    const seen = { errors: [], later: 0 };
    addEventListener('error', (e) => { seen.errors.push(e.message); e.preventDefault(); });
    let once = true;
    Archify.processFrame.onState(() => { if (once) { once = false; throw new Error('listener boom'); } });
    Archify.processFrame.onState(() => { seen.later += 1; });
    Archify.processFrame.receive({ channel: 'processy-frame', type: 'state', nodes: { ${JSON.stringify(A)}: { tone: 'overdue' } } });
    seen.tone = document.querySelector('g[data-node-id="${A}"]').dataset.frameTone;
    Archify.processFrame.emit('probe', { notCloneable: () => 1 });
    setTimeout(() => resolve(seen), 50);
  })`);
  assert.equal(seen.tone, 'overdue');
  assert.equal(seen.later, 1);
  assert.equal(seen.errors.length, 2, JSON.stringify(seen.errors));
  assert.match(seen.errors[0], /listener boom/);
  assert.match(seen.errors[1], /could not be cloned/);
});
