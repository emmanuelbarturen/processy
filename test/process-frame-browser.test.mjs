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
  const writeHost = (name, opts, doc = example, size = 'width:900px;height:300px') => {
    const file = path.join(scratch, name);
    const srcdoc = JSON.stringify(renderProcessEmbed(doc, opts)).replace(/</g, '\\u003c');
    fs.writeFileSync(file, `<!doctype html><html><body style="margin:0"><script>
window.got = [];
addEventListener('message', (e) => { if (e.source === document.querySelector('iframe').contentWindow) got.push(e.data); });
const iframe = document.createElement('iframe');
iframe.style.cssText = '${size};border:0';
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
    small: writeHost('small.html', { preset: 'signal-flow', motion: 'live', theme: 'light' }, {
      ...example,
      nodes: example.nodes.map((n) => (n.id === 'registrar' ? { ...n, explanation: Array.from({ length: 40 }, (_, i) => `Frase ${i + 1} del texto.`).join(' ') } : n)),
    }, 'width:600px;height:200px'),
    tall: writeHost('tall.html', { preset: 'signal-flow', motion: 'live', theme: 'light' }, example, 'width:600px;height:600px'),
    drill1: writeHost('drill1.html', { preset: 'signal-flow', motion: 'live', theme: 'light' }, {
      ...example,
      nodes: example.nodes.map((n) => (n.id === 'registrar' ? { ...n, drilldowns: [{ href: 'child-a.html', label: 'Hijo A' }] } : n)),
    }),
    drill: writeHost('drill.html', { preset: 'signal-flow', motion: 'live', theme: 'light' }, {
      ...example,
      nodes: example.nodes.map((n) => (n.id === 'registrar' ? { ...n, drilldowns: [{ href: 'child-a.html', label: 'Hijo A' }, { href: 'child-b.html', label: 'Hijo B' }] } : n)),
    }),
    live: write('live.html', { preset: 'signal-flow', motion: 'live', theme: 'light' }),
    still: write('still.html', { preset: 'signal-flow', motion: 'still', theme: 'light' }),
    biz: write('biz.html', { preset: 'biz', motion: 'still', theme: 'light' }),
    classic: write('classic.html', { preset: 'classic', motion: 'still', theme: 'light' }),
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
    return { hidden: ['.toolbar', '.header', '.reader-rail', '.page-feedback', '#focus-chip', '.overview-map', '.pulse-dot'].filter(vis),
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
  // Its keyboard shortcuts still work.
  const theme = await run(`document.documentElement.dataset.theme`);
  await run(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'T', bubbles: true, cancelable: true }))`);
  assert.notEqual(await run(`document.documentElement.dataset.theme`), theme);
});

const post = (m) => page.run('Archify.processFrame.receive(' + JSON.stringify({ channel: 'processy-frame', ...m }) + ')');
// Loads the host page and waits until the frame inside it has announced itself.
async function openHost(which = 'host') {
  const { run, load } = await open();
  await load(page[which]);
  await run(`new Promise((resolve) => { const t = setInterval(() => { if (window.got.length) { clearInterval(t); resolve(); } }, 20); })`);
  return { run, frame: (expression) => run(`Promise.resolve(document.querySelector('iframe').contentWindow.eval(${JSON.stringify(expression)}))`) };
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

test('frame: in biz a symbol wears its type colour, follows the state tone, and text is sans', options, async () => {
  const { run, load, biz, classic } = await open();
  const look = () => run(`(() => { const g = (id) => document.querySelector('g[data-node-id="' + id + '"]');
    const stroke = (e) => getComputedStyle(e).stroke;
    const rings = g('timer').querySelectorAll('ellipse');
    return { glyph: stroke(g('${A}').querySelector('.bpmn-glyph')), box: stroke(g('${A}').querySelector('[class*="c-"]:not(.c-mask)')),
      font: getComputedStyle(g('${A}').querySelector('text')).fontFamily, rings: [stroke(rings[0]), stroke(rings[1])] }; })()`);
  await load(biz);
  const plain = await look();
  assert.equal(plain.glyph, 'rgb(47, 103, 177)');
  assert.match(plain.font, /^-apple-system/);
  assert.equal(plain.rings[1], plain.rings[0], 'the inner ring of an intermediate event wears the outer ring colour');
  await post({ type: 'state', nodes: { [A]: { tone: 'done' }, timer: { tone: 'done' } } });
  const done = await look();
  assert.equal(done.glyph, done.box);
  assert.notEqual(done.glyph, plain.glyph);
  assert.equal(done.rings[1], done.rings[0]);
  assert.notEqual(done.rings[0], plain.rings[0]);
  await load(classic);
  assert.match((await look()).font, /^"?JetBrains Mono/);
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
  assert.equal(widths[0].authored, 2.5);
  for (const w of widths) {
    assert.ok(w.min >= w.authored, JSON.stringify(w));
    assert.ok(w.max > w.authored, JSON.stringify(w));
  }
});

test('frame: listener and emit errors are reported without stopping the repaint or later listeners', options, async () => {
  // Inside a host page: a frame opened on its own posts nothing.
  const { frame } = await openHost();
  const seen = await frame(`new Promise((resolve) => {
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

// The step card. T: a task with an explanation; G: a gateway without one, its label above the shape; D: a data object.
const [T, G, D] = ['registrar', 'gw-excl', 'doc'];
const nodeOf = (id) => example.nodes.find((n) => n.id === id);
const labelOf = (id) => nodeOf(id).label;
const explanationOf = (id) => nodeOf(id).explanation;
const laneLabelOf = (id) => {
  const n = nodeOf(id);
  const [x, y] = [n.x + n.width / 2, n.y + n.height / 2];
  return example.lanes.find((l) => x >= l.x && x <= l.x + l.width && y >= l.y && y <= l.y + l.height).label;
};
let ctx; // { run, frame } of the page under test
const host = (e) => ctx.run(e);
const frame = (e) => ctx.frame(e);
const tell = (m) => frame('Archify.processFrame.receive(' + JSON.stringify({ channel: 'processy-frame', ...m }) + ')');
// Posted messages arrive asynchronously, so each gesture waits a moment before the host is checked.
const wait = () => host(`new Promise((r) => setTimeout(r, 50))`);
const key = (k) => frame(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true }))`).then(wait);
// A real mouse click at a page point; inside the iframe when there is one.
async function mouseAt(expression) {
  const [x, y] = await host(`(() => { const f = document.querySelector('iframe'); const o = f ? f.getBoundingClientRect() : { left: 0, top: 0 };
    const d = f ? f.contentDocument : document; const [x, y] = (${expression})(d); return [o.left + x, o.top + y]; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  await wait();
}
const click = (id) => mouseAt(`(d) => { const r = d.querySelector('g[data-node-id="${id}"] [class*="c-"]:not(.c-mask)').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }`);
const clickOutside = () => mouseAt(`(d) => { const r = d.querySelector('.diagram-container > svg').getBoundingClientRect(); return [r.left + 3, r.bottom - 3]; }`);
const isOpen = () => frame(`!document.getElementById('frame-card').hidden`);

test('frame: clicking a step opens the card with name, actor, state and description, and tells the host', options, async () => {
  ctx = await openHost();
  await tell({ type: 'state', nodes: { [T]: { tone: 'near_deadline', detail: 'Día 11 de 14', stateLabel: 'En curso, cerca del plazo', action: { label: 'Abrir autopilot' } } } });
  await click(T);
  const c = await frame(`(() => { const c = document.getElementById('frame-card'); return { open: !c.hidden,
    title: c.querySelector('#frame-card-title').textContent, actor: c.querySelector('.frame-card-actor').textContent,
    state: c.querySelector('.frame-card-state').textContent, text: c.querySelector('.frame-card-text').textContent,
    action: c.querySelector('.frame-card-action').textContent, selected: document.querySelector('[data-frame-selected]').dataset.nodeId,
    dimmed: [...document.querySelectorAll('g[data-node-id]')].filter((g) => getComputedStyle(g).opacity < 1 || getComputedStyle(g).fillOpacity < 1).length,
    role: c.getAttribute('role'), labelledby: c.getAttribute('aria-labelledby'), inside: !!c.closest('.diagram-container'),
    focus: Archify.focus.active(), focusActive: document.querySelector('.diagram-container > svg').hasAttribute('data-focus-active') }; })()`);
  assert.equal(c.open, true);
  assert.equal(c.title, labelOf(T));
  assert.equal(c.actor, laneLabelOf(T));
  assert.equal(c.state, 'En curso, cerca del plazo');
  assert.equal(c.text, explanationOf(T));
  assert.equal(c.action, 'Abrir autopilot');
  assert.equal(c.selected, T);
  assert.equal(c.dimmed, 0);
  assert.deepEqual([c.role, c.labelledby, c.inside], ['dialog', 'frame-card-title', true]);
  // The viewer's own focus handling does not run in the frame.
  assert.deepEqual([c.focus, c.focusActive], [null, false]);
  assert.deepEqual(await host(`got.at(-1)`), { channel: 'processy-frame', type: 'select', id: T });
  await frame(`document.querySelector('.frame-card-action').click()`);
  await wait();
  assert.deepEqual(await host(`got.at(-1)`), { channel: 'processy-frame', type: 'action', id: T });
});

test('frame: blocks without content are omitted; non-steps are not selectable', options, async () => {
  ctx = await openHost();
  await tell({ type: 'state', nodes: {} });
  await click(G);
  assert.deepEqual(await frame(`['.frame-card-state', '.frame-card-text', '.frame-card-action'].map((q) => !!document.querySelector('#frame-card ' + q))`), [false, false, false]);
  const pressed = `['${T}', '${G}'].map((id) => document.querySelector('g[data-node-id="' + id + '"]').getAttribute('aria-pressed'))`;
  assert.deepEqual(await frame(pressed), ['false', 'true']);
  await frame(`Archify.processFrame.select(null)`);
  assert.deepEqual(await frame(pressed), ['false', 'false']);
  await click(D);
  assert.equal(await frame(`document.getElementById('frame-card').hidden`), true);
  assert.equal(await frame(`Archify.processFrame.selected()`), null);
  // Non-steps leave the tab order and do not announce as buttons; steps stay buttons.
  assert.deepEqual(await frame(`['${D}', '${T}'].map((id) => { const g = document.querySelector('g[data-node-id="' + id + '"]'); return [g.getAttribute('tabindex'), g.getAttribute('role')]; })`),
    [[null, null], ['0', 'button']]);
});

test('frame: the card closes with Escape, the close button and an outside click, each announced', options, async () => {
  ctx = await openHost();
  const ways = {
    escape: () => key('Escape'),
    button: () => frame(`document.querySelector('#frame-card .frame-card-close').click()`).then(wait),
    outside: () => clickOutside(),
  };
  for (const [name, close] of Object.entries(ways)) {
    await click(T);
    assert.equal(await isOpen(), true, name);
    assert.equal(await frame(`document.querySelector('#frame-card .frame-card-close').getAttribute('aria-label')`), 'Close');
    await close();
    assert.equal(await isOpen(), false, name);
    assert.deepEqual(await host(`got.at(-1)`), { channel: 'processy-frame', type: 'select', id: null }, name);
    assert.equal(await frame(`document.activeElement.getAttribute('data-node-id')`), T, name);
    assert.equal(await frame(`document.querySelectorAll('[data-frame-selected]').length`), 0, name);
  }
});

test('frame: keyboard opens the card', options, async () => {
  ctx = await openHost();
  await frame(`document.querySelector('g[data-node-id="${T}"]').focus()`);
  await key('Enter');
  assert.equal(await isOpen(), true);
  assert.equal(await frame(`Archify.processFrame.selected()`), T);
  assert.deepEqual(await host(`got.at(-1)`), { channel: 'processy-frame', type: 'select', id: T });
  await key('Escape');
  assert.equal(await isOpen(), false);
  assert.equal(await frame(`document.activeElement.getAttribute('data-node-id')`), T);
  await key(' ');
  assert.equal(await isOpen(), true);
});

test('frame: a host select opens and closes the card without echoing', options, async () => {
  ctx = await openHost();
  const send = (m) => host(`document.querySelector('iframe').contentWindow.postMessage(${JSON.stringify({ channel: 'processy-frame', ...m })}, '*')`).then(wait);
  const before = await host(`got.length`);
  await send({ type: 'select', id: T });
  assert.equal(await frame(`Archify.processFrame.selected()`), T);
  assert.equal(await isOpen(), true);
  for (const id of [D, 'no-such-node', 5]) await send({ type: 'select', id });
  assert.equal(await frame(`Archify.processFrame.selected()`), T);
  await send({ type: 'select', id: null });
  assert.equal(await isOpen(), false);
  assert.equal(await host(`got.length`), before);
});

test('frame: a new state updates the open card in place', options, async () => {
  ctx = await openHost();
  await click(T);
  const at = await frame(`document.getElementById('frame-card').style.cssText`);
  await tell({ type: 'state', nodes: { [T]: { tone: 'overdue', stateLabel: 'Fuera de plazo', action: { label: 'Abrir' } } } });
  assert.equal(await frame(`document.querySelector('.frame-card-state').textContent`), 'Fuera de plazo');
  assert.equal(await frame(`document.querySelector('.frame-card-action').textContent`), 'Abrir');
  assert.equal(await frame(`document.getElementById('frame-card').hidden`), false);
  assert.equal(await frame(`document.getElementById('frame-card').style.cssText`), at);
  await tell({ type: 'state', nodes: {} });
  assert.deepEqual(await frame(`['.frame-card-state', '.frame-card-action'].map((q) => !!document.querySelector('#frame-card ' + q))`), [false, false]);
  assert.equal(await isOpen(), true);
});

test('frame: a marker is drawn on the node in its own tone and explained in the card', options, async () => {
  ctx = await openHost();
  await click(T);
  await tell({ type: 'state', nodes: { [T]: { tone: 'agent', stateLabel: 'En curso', marker: { icon: 'clock', tone: 'near_deadline', sign: 'alert', label: 'Cerca del plazo' } } } });
  const m = await frame(`(() => { const g = document.querySelector('g[data-node-id="${T}"]'); const glyph = g.querySelector('.frame-marker .frame-marker-glyph'); return {
    node: g.dataset.frameTone, glyph: glyph.dataset.frameTone, sign: !!glyph.querySelector('.frame-marker-sign'), aria: g.getAttribute('aria-label'),
    card: document.querySelector('#frame-card .frame-card-marker').textContent, cardGlyph: !!document.querySelector('#frame-card .frame-card-marker .frame-marker-glyph') }; })()`);
  assert.deepEqual([m.node, m.glyph, m.sign, m.card, m.cardGlyph], ['agent', 'near_deadline', true, 'Cerca del plazo', true]);
  assert.match(m.aria, /Cerca del plazo/);
  // Unknown icons and tones are dropped whole; a new state removes the old marker.
  await tell({ type: 'state', nodes: { [T]: { tone: 'done', marker: { icon: 'star', tone: 'done', label: 'x' } } } });
  assert.equal(await frame(`document.querySelectorAll('.frame-marker, .frame-card-marker').length`), 0);
});

test('frame: hovering a flow dims everything but it and the two steps it joins', options, async () => {
  ctx = await openHost();
  const r = await frame(`(() => { const svg = document.querySelector('.diagram-container > svg');
    const flow = svg.querySelector('g[data-bpmn-edge="sequence"][data-edge-to]');
    flow.querySelector('.frame-flow-hit').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    const lit = Array.from(svg.querySelectorAll('[data-frame-lit]'));
    const other = Array.from(svg.querySelectorAll('g[data-node-id]')).find((g) => !g.hasAttribute('data-frame-lit'));
    const out = { lit: lit.length, ends: [flow.getAttribute('data-edge-from'), flow.getAttribute('data-edge-to')].every((id) => lit.some((el) => el.getAttribute('data-node-id') === id)),
      dim: getComputedStyle(other).opacity, own: getComputedStyle(flow).opacity };
    svg.dispatchEvent(new PointerEvent('pointerleave'));
    out.after = [svg.hasAttribute('data-frame-flow'), svg.querySelectorAll('[data-frame-lit]').length];
    return out; })()`);
  assert.deepEqual([r.lit, r.ends, r.dim, r.own], [3, true, '0.3', '1']);
  assert.deepEqual(r.after, [false, 0]);
});

test('frame: a sideways wheel or Shift + wheel pans a zoomed-in diagram; a plain vertical wheel does not', options, async () => {
  ctx = await openHost();
  const wheel = (init) => frame(`(() => { const e = new WheelEvent('wheel', Object.assign({ bubbles: true, cancelable: true }, ${JSON.stringify(init)}));
    document.querySelector('.diagram-container').dispatchEvent(e); return [Archify.view.state().x, e.defaultPrevented]; })()`);
  assert.deepEqual(await wheel({ deltaX: 60 }), [0, false]); // not zoomed in: nowhere to go
  await frame(`Archify.view.zoomIn()`);
  await frame(`new Promise((resolve) => setTimeout(resolve, 500))`); // the zoom eases in; a pan samples the rendered position
  const [x0] = await wheel({ deltaY: 60 });
  assert.deepEqual(await wheel({ deltaY: 60 }), [x0, false]);
  assert.deepEqual(await wheel({ deltaX: 60 }), [x0 - 60, true]);
  assert.deepEqual(await wheel({ deltaY: -40, shiftKey: true }), [x0 - 20, true]);
});

test('frame: the close button works with the diagram zoomed in', options, async () => {
  ctx = await openHost();
  await click(T);
  await frame(`Archify.view.zoomIn()`);
  await frame(`Archify.processFrame.select(${JSON.stringify(T)})`);
  assert.equal(await isOpen(), true);
  await mouseAt(`(d) => { const r = d.querySelector('#frame-card .frame-card-close').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }`);
  assert.equal(await isOpen(), false);
});

test('frame: Ctrl + wheel zooms the diagram and a plain wheel does not', options, async () => {
  ctx = await openHost();
  const wheel = (deltaY, ctrlKey) => frame(`(() => { const e = new WheelEvent('wheel', { deltaY: ${deltaY}, ctrlKey: ${ctrlKey}, bubbles: true, cancelable: true });
    document.querySelector('.diagram-container').dispatchEvent(e); return [Archify.view.state().scale, e.defaultPrevented]; })()`);
  assert.deepEqual(await wheel(-100, false), [1, false]);
  assert.deepEqual(await wheel(-100, true), [1.25, true]);
  assert.deepEqual(await wheel(100, true), [1, true]);
});

test('frame: only the zoom stepper shows, and it follows the wheel', options, async () => {
  ctx = await openHost();
  assert.deepEqual(await frame(`[...document.querySelectorAll('.diagram-nav button')].filter((b) => b.offsetParent).map((b) => b.dataset.view)`), ['out', 'reset', 'in']);
  const percent = () => frame(`document.querySelector('[data-view-percent]').textContent`);
  await frame(`document.querySelector('.diagram-nav [data-view="in"]').click()`);
  assert.equal(await frame(`Archify.view.state().scale`), 1.25);
  await frame(`document.querySelector('.diagram-container').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }))`);
  assert.equal(await percent(), '150%');
  await frame(`document.querySelector('.diagram-nav [data-view="reset"]').click()`);
  assert.equal(await frame(`Archify.view.state().scale`), 1);
  assert.equal(await percent(), '100%');
});

test('frame: the card stays inside a 200px frame and scrolls a long description', options, async () => {
  ctx = await openHost('small');
  await click(T);
  const r = await frame(`(() => { const c = document.getElementById('frame-card').getBoundingClientRect(); const t = document.querySelector('.frame-card-text'); return { top: c.top, bottom: c.bottom, left: c.left, right: c.right, scrolls: t.scrollHeight > t.clientHeight, paragraphs: t.querySelectorAll('p').length }; })()`);
  assert.ok(r.top >= 8 && r.bottom <= 192 && r.left >= 8 && r.right <= 592, JSON.stringify(r));
  assert.equal(r.scrolls, true);
  assert.equal(r.paragraphs, 1);
});

test('frame: host text in the card is never markup', options, async () => {
  ctx = await openHost();
  await tell({ type: 'state', nodes: { [T]: { tone: 'done', stateLabel: '<img src=x onerror=window.pwned=1>', action: { label: '<b>go</b>' } } } });
  await click(T);
  assert.equal(await frame(`document.querySelector('.frame-card-state').textContent`), '<img src=x onerror=window.pwned=1>');
  assert.equal(await frame(`document.querySelectorAll('#frame-card img, #frame-card b').length + (window.pwned || 0)`), 0);
});

test('frame: the here pill never covers a label above the shape', options, async () => {
  ctx = await openHost();
  await tell({ type: 'state', nodes: { [G]: { tone: 'agent', here: 'Aquí está' } } });
  const [pill, label, shape] = await frame(`(() => { const g = document.querySelector('g[data-node-id="${G}"]');
    const b = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
    return [b(g.querySelector('.frame-here rect')), b(g.querySelector(':scope > text')), b(g.querySelector('[data-animate="node"]'))]; })()`);
  assert.ok(label[3] <= shape[1] + 1, 'the label sits above the shape');
  const apart = pill[2] <= label[0] || label[2] <= pill[0] || pill[3] <= label[1] || label[3] <= pill[1];
  assert.ok(apart, JSON.stringify({ pill, label }));
});

test('frame: global keyboard shortcuts do nothing inside the frame', options, async () => {
  ctx = await openHost();
  await frame(`document.querySelector('g[data-node-id="${T}"]').focus()`);
  const snapshot = `JSON.stringify({ preset: document.documentElement.dataset.preset, present: document.documentElement.dataset.present ?? null,
    theme: document.documentElement.dataset.theme, guide: document.documentElement.dataset.guideOpen ?? null,
    shown: [...document.querySelectorAll('body *')].filter((e) => !e.closest('svg') && e.getClientRects().length > 0).map((e) => e.tagName + '#' + e.id + '.' + e.className).join(' ') })`;
  const before = await frame(snapshot);
  for (const k of ['S', 'F', '/', '?']) await key(k);
  await wait();
  assert.equal(await frame(snapshot), before);
});

test('frame: opened on its own, a click opens the card and posts nothing to itself', options, async () => {
  const { run, load, live } = await open();
  await load(live);
  ctx = { run, frame: run };
  await run(`window.selfGot = []; addEventListener('message', (e) => selfGot.push(e.data))`);
  const before = await run(`JSON.stringify([document.documentElement.dataset.theme, document.documentElement.dataset.preset, Archify.processFrame.state()])`);
  await click(T);
  await wait();
  assert.equal(await isOpen(), true);
  assert.equal(await run(`Archify.processFrame.selected()`), T);
  assert.deepEqual(await run(`selfGot`), []);
  assert.equal(await run(`JSON.stringify([document.documentElement.dataset.theme, document.documentElement.dataset.preset, Archify.processFrame.state()])`), before);
});

test('frame: a state that makes the open card taller keeps it inside the frame and off its step', options, async () => {
  ctx = await openHost();
  const S = 'orden'; // a task in the lower lane
  await click(S);
  const box = `(() => { const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
    return { card: r(document.getElementById('frame-card')), node: r(document.querySelector('g[data-node-id="${S}"]')), h: innerHeight, w: innerWidth }; })()`;
  const before = await frame(box);
  await tell({ type: 'state', nodes: { [S]: { tone: 'near_deadline', stateLabel: 'En curso', action: { label: 'Abrir' } } } });
  const { card, node, h, w } = await frame(box);
  assert.ok(card[3] - card[1] > before.card[3] - before.card[1] + 20, JSON.stringify({ before: before.card, card }));
  assert.ok(card[1] >= 8 && card[3] <= h - 8 && card[0] >= 8 && card[2] <= w - 8, JSON.stringify({ card, h, w }));
  const apart = card[2] <= node[0] || node[2] <= card[0] || card[3] <= node[1] || node[3] <= card[1];
  assert.ok(apart, JSON.stringify({ card, node }));
});

test('frame: double-clicking a step with drilldowns stays in the frame', options, async () => {
  ctx = await openHost('drill');
  const [x, y] = await host(`(() => { const f = document.querySelector('iframe'); const o = f.getBoundingClientRect();
    const r = f.contentDocument.querySelector('g[data-node-id="${T}"] [class*="c-"]:not(.c-mask)').getBoundingClientRect();
    return [o.left + r.left + r.width / 2, o.top + r.top + r.height / 2]; })()`);
  for (const clickCount of [1, 2]) for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount });
  await host(`new Promise((r) => setTimeout(r, 300))`);
  assert.equal(await frame(`location.href`), 'about:srcdoc');
  assert.equal(await frame(`Archify.processFrame.selected()`), T);
});

test('frame: a step with one drilldown opens the card on click and Enter and never navigates', options, async () => {
  ctx = await openHost('drill1');
  assert.equal(await frame(`document.querySelectorAll('a[data-archify-drilldown]').length`), 1);
  await click(T);
  assert.equal(await frame(`location.href`), 'about:srcdoc');
  assert.equal(await frame(`Archify.processFrame.selected()`), T);
  await frame(`Archify.processFrame.select(null)`);
  // The anchor around the step is no tab stop of its own.
  assert.equal(await frame(`(() => { const a = document.querySelector('a[data-archify-drilldown]'); a.focus(); return document.activeElement === a; })()`), false);
  await frame(`document.querySelector('g[data-node-id="${T}"]').focus()`);
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
  await wait();
  assert.equal(await frame(`location.href`), 'about:srcdoc');
  assert.equal(await isOpen(), true);
});

test('demo: the host page drives the frame end to end with the browser bundle', options, async () => {
  const { run, load } = await open();
  await load(pathToFileURL(path.join(root, 'examples/process-frame-demo.html')).href);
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

test('frame: a state added to an open action-only card puts the chip before the action', options, async () => {
  ctx = await openHost();
  await click(G);
  await tell({ type: 'state', nodes: { [G]: { tone: 'agent', action: { label: 'Abrir' } } } });
  await tell({ type: 'state', nodes: { [G]: { tone: 'agent', stateLabel: 'En curso', action: { label: 'Abrir' } } } });
  const order = await frame(`[...document.getElementById('frame-card').children].map((c) => c.className)`);
  assert.ok(order.indexOf('frame-card-state') >= 0 && order.indexOf('frame-card-state') < order.indexOf('frame-card-action'), JSON.stringify(order));
});

test('frame: a lane title wrapped into several lines reads with single spaces in the card', options, async () => {
  ctx = await openHost();
  const actor = await frame(`(() => { const g = document.querySelector('g[data-node-id="${T}"]');
    const lane = [...document.querySelectorAll('g[data-bpmn-lane]')].find((l) => { const r = l.querySelector('rect').getBBox(), b = g.querySelector('[data-animate="node"]').getBBox();
      return b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width && b.y + b.height / 2 >= r.y && b.y + b.height / 2 <= r.y + r.height; });
    const t = lane.querySelector('text'); t.textContent = '';
    for (const w of ['Equipo de', 'operaciones']) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'tspan'); s.textContent = w; t.appendChild(s); }
    Archify.processFrame.receive({ channel: 'processy-frame', type: 'select', id: '${T}' });
    return document.querySelector('.frame-card-actor').textContent; })()`);
  assert.equal(actor, 'Equipo de operaciones');
});

test('frame: a state received while the iframe is hidden is placed when it is shown', options, async () => {
  ctx = await openHost();
  await wait(); // let the frame report its first size before it is hidden
  await host(`document.querySelector('iframe').style.display = 'none'`);
  await wait();
  await tell({ type: 'state', nodes: { [T]: { tone: 'agent', detail: '2 en curso', here: 'Aquí' } } });
  await host(`document.querySelector('iframe').style.display = ''`);
  await wait();
  await wait();
  const geo = await frame(`(() => { const g = document.querySelector('g[data-node-id="${T}"]');
    const b = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    return { shape: b(g.querySelector('[data-animate="node"]')), detail: b(g.querySelector('.frame-detail')), pill: b(g.querySelector('.frame-here rect')),
      pulses: document.querySelectorAll('.frame-pulse').length }; })()`);
  assert.ok(geo.detail.t >= geo.shape.b - 1 && geo.detail.t - geo.shape.b < 30, JSON.stringify(geo));
  assert.ok(geo.pill.b <= geo.shape.t + 1 && geo.shape.t - geo.pill.t < 30, JSON.stringify(geo));
  assert.ok(Math.abs((geo.pill.l + geo.pill.r) - (geo.shape.l + geo.shape.r)) < 2, 'the here pill is centred over the shape: ' + JSON.stringify(geo));
  assert.equal(geo.pulses, 1);
});

test('frame: a drawing wider than the frame opens zoomed to its height with its start in view, until the person zooms', options, async () => {
  const { run, frame } = await openHost('tall');
  const measure = `(() => {
    const svg = document.querySelector('.diagram-container > svg');
    const boxes = [...svg.children].filter((c) => !/^(defs|style|title|desc)$/i.test(c.tagName)).map((c) => c.getBoundingClientRect()).filter((r) => r.width || r.height);
    return { scale: Archify.view.state().scale, h: innerHeight, w: innerWidth,
      top: Math.min(...boxes.map((r) => r.top)), bottom: Math.max(...boxes.map((r) => r.bottom)),
      left: Math.min(...boxes.map((r) => r.left)), right: Math.max(...boxes.map((r) => r.right)),
      percent: document.querySelector('[data-view-percent]').textContent };
  })()`;
  const fitted = await frame(measure);
  assert.ok(fitted.scale > 1.5, JSON.stringify(fitted));
  assert.ok(fitted.top >= -1 && fitted.bottom <= fitted.h + 1 && fitted.bottom - fitted.top > fitted.h * 0.9, JSON.stringify(fitted));
  assert.ok(fitted.left >= -1 && fitted.left < 40 && fitted.right > fitted.w, JSON.stringify(fitted));
  assert.equal(fitted.percent, Math.round(fitted.scale * 100) + '%');
  // Once the person zooms, a resize keeps their camera.
  await frame(`Archify.view.zoomOut()`);
  const zoomed = (await frame(measure)).scale;
  await run(`document.querySelector('iframe').style.height = '500px'`);
  await frame(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  assert.equal((await frame(measure)).scale, zoomed);
});

test('frame: a host menu sits after the stepper and hands its box; zoom, fit and minimap messages drive the frame', options, async () => {
  ctx = await openHost();
  const fitted = await frame(`Archify.view.state().scale`);
  await tell({ type: 'menu', label: 'Opciones del mapa' });
  assert.deepEqual(await frame(`[...document.querySelectorAll('.diagram-nav button')].filter((b) => b.offsetParent).map((b) => b.dataset.view || b.id)`), ['out', 'reset', 'in', 'frame-menu']);
  assert.equal(await frame(`document.getElementById('frame-menu').getAttribute('aria-label')`), 'Opciones del mapa');
  const turned = () => frame(`[document.getElementById('frame-menu').getAttribute('aria-expanded'), getComputedStyle(document.querySelector('#frame-menu .chevron')).transform]`);
  assert.deepEqual(await turned(), ['false', 'none']);
  await tell({ type: 'menu', label: 'Opciones del mapa', open: true });
  await frame(`new Promise((r) => setTimeout(r, 200))`);
  assert.equal((await turned())[0], 'true');
  assert.notEqual((await turned())[1], 'none');
  await tell({ type: 'menu', label: 'Opciones del mapa' });
  await host(`window.got = []`);
  await frame(`document.getElementById('frame-menu').click()`);
  await wait();
  const menu = await host(`got.filter((m) => m.type === 'menu')`);
  assert.equal(menu.length, 1);
  assert.ok(menu[0].right > menu[0].left && menu[0].bottom > menu[0].top, JSON.stringify(menu));
  // A level asked for by name lands exactly, within the camera's range.
  await tell({ type: 'zoom', scale: 0.7 });
  assert.equal(await frame(`Archify.view.state().scale`), 0.7);
  assert.equal(await frame(`document.querySelector('[data-view-percent]').textContent`), '70%');
  await tell({ type: 'zoom', scale: 9 });
  assert.equal(await frame(`Archify.view.state().scale`), 3);
  await tell({ type: 'fit' });
  assert.equal(await frame(`Archify.view.state().scale`), fitted);
  await tell({ type: 'minimap', open: true });
  await wait();
  assert.equal(await frame(`document.querySelector('.overview-map').getClientRects().length > 0`), true);
  await tell({ type: 'minimap', open: false });
  await wait();
  assert.equal(await frame(`document.querySelector('.overview-map').getClientRects().length > 0`), false);
  assert.deepEqual(await host(`got.filter((m) => m.type === 'minimap').map((m) => m.open)`), [true, false]);
});
