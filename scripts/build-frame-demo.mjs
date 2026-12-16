#!/usr/bin/env node
// Writes examples/process-frame-demo.html: a host page that plays the application around the
// process frame. The browser bundle and the example diagram are inlined in one module script,
// so the page works from file:// and from a static server with no build step and no imports.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'examples/process-frame-demo.html');
const safe = (text) => text.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');

const bundle = fs.readFileSync(path.join(root, 'archify/dist/processy-embed.mjs'), 'utf8');
const exportTail = /\nexport \{\s*renderProcessEmbed\s*\};?\s*$/;
if (!exportTail.test(bundle)) throw new Error('build-frame-demo: unexpected export shape in processy-embed.mjs');
const diagram = fs.readFileSync(path.join(root, 'archify/examples/seo.bpmn.json'), 'utf8');

const host = String.raw`
const diagram = JSON.parse(document.getElementById('diagram').textContent);
const $ = (id) => document.getElementById(id);
const path = ['inicio', 'redactar', 'gw-criterios', 'aprobar', 'optimizar', 'gw-urgente', 'publicar', 'fin'];
const counts = { redactar: 4, 'gw-criterios': 1, aprobar: 6, optimizar: 3, programar: 2, publicar: 1 };
let view = 'map';
let step = 1;
let theme = 'light';
let iframe;
window.frameReady = false;

function stateFor() {
  if (view === 'map') {
    return Object.fromEntries(Object.entries(counts).map(([id, n]) => [id, { tone: 'agent', detail: n + ' en curso' }]));
  }
  if (view === 'none') return {};
  return Object.fromEntries(path.map((id, i) => [id, i < step
    ? { tone: 'done', detail: 'Hecho' }
    : i === step
      ? { tone: 'human', here: 'Aquí', stateLabel: 'En curso', ...(id === 'aprobar' ? { action: { label: 'Aprobar ahora' } } : {}) }
      : { tone: 'pending' }]));
}
function send(message) {
  if (iframe && window.frameReady) iframe.contentWindow.postMessage({ channel: 'processy-frame', ...message }, '*');
}
function pushState() { send({ type: 'state', nodes: stateFor() }); }

function build() {
  window.frameReady = false;
  const next = document.createElement('iframe');
  next.title = 'Mapa del proceso';
  next.srcdoc = renderProcessEmbed(diagram, { preset: $('preset').value, motion: $('motion').value, theme });
  if (iframe) iframe.replaceWith(next); else $('stage').append(next);
  iframe = next;
}

addEventListener('message', (e) => {
  if (e.source !== iframe.contentWindow || !e.data || e.data.channel !== 'processy-frame') return;
  if (e.data.type === 'ready') { window.frameReady = true; pushState(); return; }
  const text = e.data.type + ' ' + JSON.stringify({ id: e.data.id ?? null });
  $('last-event').textContent = text;
  $(e.data.type === 'action' ? 'last-action' : 'last-select').textContent = text;
});

document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  view = b.dataset.view;
  document.querySelectorAll('[data-view]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  $('advance').disabled = view !== 'case';
  pushState();
}));
$('advance').addEventListener('click', () => { step = Math.min(step + 1, path.length - 1); pushState(); });
$('theme').addEventListener('click', () => {
  theme = theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.hostTheme = theme;
  send({ type: 'theme', theme });
});
$('preset').addEventListener('change', build);
$('motion').addEventListener('change', () => send({ type: 'motion', motion: $('motion').value }));
$('advance').disabled = true;
build();
`;

const html = `<!doctype html>
<html lang="es" data-host-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Marco de proceso: página anfitriona</title>
<style>
:root { --bg:#f6f7f9; --fg:#1b1f27; --card:#fff; --line:#d5d9e0; --accent:#2457d6; }
:root[data-host-theme="dark"] { --bg:#15181e; --fg:#e8ebf0; --card:#1e232b; --line:#363d49; --accent:#7ea2ff; }
body { margin:0; padding:24px 16px; background:var(--bg); color:var(--fg); font:15px/1.5 system-ui, sans-serif; }
main { max-width:1100px; margin:0 auto; }
h1 { font-size:1.3rem; margin:0 0 4px; }
p { margin:0 0 16px; opacity:.8; }
.bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:12px; }
button, select { font:inherit; color:var(--fg); background:var(--card); border:1px solid var(--line); border-radius:6px; padding:6px 12px; }
button[aria-pressed="true"] { border-color:var(--accent); box-shadow:inset 0 0 0 1px var(--accent); }
button:disabled { opacity:.5; }
#stage { border:1px solid var(--line); border-radius:8px; background:var(--card); }
iframe { display:block; width:100%; height:300px; border:0; resize:vertical; overflow:auto; }
.panel { margin-top:12px; padding:12px; background:var(--card); border:1px solid var(--line); border-radius:8px; }
.panel dt { font-weight:600; } .panel dd { margin:0 0 6px; font-family:ui-monospace, monospace; }
</style>
</head>
<body>
<main>
<h1>Marco de proceso</h1>
<p>Esta página hace de aplicación anfitriona: carga el mapa en un iframe y lo maneja con mensajes.</p>
<div class="bar" role="group" aria-label="Vista">
  <button type="button" data-view="map" aria-pressed="true">Mapa general</button>
  <button type="button" data-view="case" aria-pressed="false">Un caso</button>
  <button type="button" data-view="none" aria-pressed="false">Sin estado</button>
  <button type="button" id="advance">Avanzar un paso</button>
</div>
<div class="bar">
  <button type="button" id="theme">Cambiar tema</button>
  <label>Estilo <select id="preset"><option>classic</option><option>signal-flow</option><option>blueprint</option><option>editorial</option><option>biz</option></select></label>
  <label>Movimiento <select id="motion"><option value="live">Con movimiento</option><option value="still">Quieto</option></select></label>
</div>
<div id="stage"></div>
<dl class="panel" aria-live="polite">
  <dt>Último evento</dt><dd id="last-event">ninguno</dd>
  <dt>Última selección</dt><dd id="last-select">ninguna</dd>
  <dt>Última acción</dt><dd id="last-action">ninguna</dd>
</dl>
</main>
<script type="application/json" id="diagram">${safe(diagram)}</script>
<script type="module">
${safe(bundle.replace(exportTail, '\n'))}
${safe(host)}
</script>
</body>
</html>
`;

if (process.argv.includes('--check')) {
  if (!fs.existsSync(outFile) || fs.readFileSync(outFile, 'utf8') !== html) {
    console.error('Frame demo page is stale — run node scripts/build-frame-demo.mjs.');
    process.exit(1);
  }
} else fs.writeFileSync(outFile, html);
