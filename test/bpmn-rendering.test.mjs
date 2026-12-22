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
import { PROCESS_VOCABULARY } from '../archify/renderers/bpmn/bpmn-vocabulary.mjs';
import { validateTranslations } from '../archify/renderers/shared/i18n.mjs';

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

test('bpmn: the ambient trace runs along sequence and message flows in process order', () => {
  const diagram = {
    schema_version: 1, diagram_type: 'bpmn', meta: { title: 'T' },
    nodes: [
      { id: 's', kind: 'event', position: 'start', x: 0, y: 0, width: 30, height: 30 },
      { id: 'g', kind: 'gateway', gatewayType: 'exclusive', x: 60, y: 0, width: 40, height: 40 },
      { id: 'a', kind: 'task', x: 140, y: 0, width: 100, height: 60 },
      { id: 'n', kind: 'annotation', x: 140, y: 100, width: 100, height: 30 },
    ],
    edges: [
      { id: 'e1', kind: 'sequence', from: 's', to: 'g', waypoints: [[30, 15], [60, 20]] },
      { id: 'e2', kind: 'sequence', from: 'g', to: 'a', waypoints: [[100, 20], [140, 30]] },
      { id: 'e3', kind: 'sequence', from: 'a', to: 'g', waypoints: [[190, 0], [80, 0]] },
      { id: 'e4', kind: 'association', from: 'n', to: 'a', waypoints: [[190, 100], [190, 60]] },
    ],
  };
  const { svg } = compileBpmn({ diagram });
  const nodeStep = (id) => svg.slice(svg.indexOf(`data-node-id="${id}"`)).match(/data-animate="node" style="--step:(\d+)"/)?.[1];
  assert.deepEqual(['s', 'g', 'a'].map(nodeStep), ['0', '1', '2']);
  assert.doesNotMatch(svg.slice(svg.indexOf('data-node-id="n"')).split('</g>')[0], /data-animate/);
  const edgePaths = [...svg.matchAll(/<path[^>]*data-animate="edge"[^>]*>/g)].map((m) => m[0]);
  assert.equal(edgePaths.length, 3, 'only the sequence flows animate');
  assert.match(edgePaths[0], /data-composition-edge-from="s" data-composition-edge-to="g"/);
});

test('bpmn: with pools, elements outside them (a legend) are left out unless linked inside', () => {
  const diagram = {
    schema_version: 1, diagram_type: 'bpmn', meta: { title: 'T' },
    pools: [{ id: 'p', label: 'P', x: 0, y: 0, width: 400, height: 200 }],
    nodes: [
      { id: 'a', kind: 'task', x: 50, y: 50, width: 100, height: 60 },
      { id: 'note', kind: 'annotation', x: 50, y: 250, width: 100, height: 30 },
      { id: 'legend', kind: 'text', x: 200, y: 300, width: 150, height: 60, label: 'LEGEND' },
      { id: 'sample', kind: 'task', x: 200, y: 400, width: 100, height: 60 },
      { id: 'sampleNote', kind: 'annotation', x: 320, y: 400, width: 80, height: 30 },
    ],
    edges: [
      { id: 'e1', kind: 'association', from: 'note', to: 'a', waypoints: [[100, 250], [100, 110]] },
      { id: 'e2', kind: 'association', from: 'sampleNote', to: 'sample', waypoints: [[320, 415], [300, 430]] },
    ],
  };
  const { svg, receipt, warnings } = compileBpmn({ diagram });
  assert.deepEqual(receipt.nodes.map((n) => n.id), ['a', 'note']);
  assert.deepEqual(receipt.edges.map((e) => e.id), ['e1']);
  assert.doesNotMatch(svg, /LEGEND/);
  assert.deepEqual(warnings, []);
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
  const html = fs.readFileSync(output, 'utf8');
  assert.match(html, /data-bpmn-kind="gateway"/);
  assert.match(html, /data-node-outline="off"/, 'a process page shows no node index');
  assert.doesNotMatch(html, /class="page-feedback/, 'a process page shows no Archify footer');
  const check = spawnSync(process.execPath, [checker, output], { encoding: 'utf8', timeout: 20000 });
  assert.equal(check.status, 0, check.stdout + check.stderr);
  const layout = spawnSync(process.execPath, [renderer, input, output, '--layout-json'], { cwd: dir, encoding: 'utf8' });
  assert.equal(JSON.parse(layout.stdout).diagram_type, 'bpmn');
});

test('bpmn: finalize delivers an imported Bizagi diagram at the default quality', () => {
  const dir = createScratchDirectory(path.join(os.tmpdir(), 'archify-bpmn-finalize-'));
  const cli = path.join(root, 'bin', 'archify.mjs');
  const bpm = path.resolve(root, '..', 'test', 'fixtures', 'bpmn', 'public-works', 'FNDE Public Works Macroprocess - AS-IS.bpm');
  const imported = spawnSync(process.execPath, [cli, 'import', 'bpmn', bpm, dir, '--no-render'], { encoding: 'utf8', timeout: 120000 });
  assert.equal(imported.status, 0, imported.stderr);
  // Layout findings are warnings for bpmn (spec §4): its geometry comes from the source file and cannot be "repaired".
  const run = spawnSync(process.execPath, [cli, 'finalize', 'bpmn', 'p15-submission-of-proposals.bpmn.json', 'p15.html', '--json'], { cwd: dir, encoding: 'utf8', timeout: 180000 });
  assert.equal(run.status, 0, run.stdout.slice(0, 3000) + run.stderr);
});

const autoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'bpmn', 'auto');
const autoDocs = fs.readdirSync(autoDir).filter((f) => f.endsWith('.bpmn.json')).map((f) => JSON.parse(fs.readFileSync(path.join(autoDir, f), 'utf8')));

test('bpmn: an auto-layout document compiles like any other', () => {
  assert.ok(autoDocs.length >= 4);
  for (const doc of autoDocs) {
    const { ok, svg, warnings } = compileBpmn({ diagram: doc });
    assert.equal(ok, true);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    for (const node of doc.nodes) assert.ok(svg.includes(`data-node-id="${node.id}"`), node.id);
    assert.deepEqual(warnings.filter((w) => w.code === 'bad-edge'), []);
  }
});

test('bpmn: auto layout renders through the CLI and passes the output checker', () => {
  const dir = createScratchDirectory(path.join(os.tmpdir(), 'archify-bpmn-auto-'));
  const out = path.join(dir, 'compra.html');
  const render = spawnSync(process.execPath, [renderer, path.join(autoDir, 'compra.bpmn.json'), out], { encoding: 'utf8' });
  assert.equal(render.status, 0, render.stderr);
  const check = spawnSync(process.execPath, [checker, out], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stdout + check.stderr);
});

test('bpmn: long labels do not break auto layout', () => {
  const doc = clone(autoDocs.find((d) => d.meta.title === 'Solicitud de compra'));
  const long = 'Una etiqueta muy larga que no cabe en ninguna caja del diagrama';
  doc.nodes.find((n) => n.kind === 'task').label = long;
  doc.edges.find((e) => e.label).label = long;
  const { ok, svg } = compileBpmn({ diagram: doc });
  assert.equal(ok, true);
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
});

test('bpmn: every pool and lane has a name band as tall as itself; a closed pool is band all over', () => {
  const containers = (doc) => {
    const { svg } = compileBpmn({ diagram: doc });
    return Object.fromEntries([...svg.matchAll(/<g data-bpmn-(pool|lane)="([^"]+)">(.*)$/gm)].map(([, kind, id, body]) => {
      const rects = Object.fromEntries([...body.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)" class="([\w-]+)"/g)]
        .map(([, x, y, width, height, cls]) => [cls, { x: +x, y: +y, width: +width, height: +height }]));
      return [id, { kind, box: rects[`bpmn-${kind}`], band: rects['bpmn-band-fill'], divider: +(body.match(/class="bpmn-band"/) && body.match(/<path d="M([-\d.]+),/)[1]) }];
    }));
  };
  const revision = containers(autoDocs.find((d) => d.meta.title === 'Request review'));
  const lanes = Object.values(revision).filter((c) => c.kind === 'lane');
  assert.equal(lanes.length, 2);
  for (const [id, { kind, box, band, divider }] of Object.entries(revision)) {
    assert.ok(band, `${id} has a band`);
    // A lane's band ends at its divider; a pool's reaches to where its lanes start.
    const width = kind === 'lane' ? divider - box.x : Math.min(...lanes.map((l) => l.box.x)) - box.x;
    assert.deepEqual(band, { x: box.x, y: box.y, width, height: box.height }, id);
  }
  const closed = containers(autoDocs.find((d) => d.meta.title === 'Solicitud de compra')).proveedor;
  assert.deepEqual(closed.band, closed.box);
});

const purchase = {
  schema_version: 1, diagram_type: 'bpmn', layout: 'auto', meta: { title: 'Purchase request' },
  pools: [{ id: 'company', label: 'Purchase request' }],
  lanes: [{ id: 'requester', pool: 'company', label: 'Requester' }, { id: 'purchasing', pool: 'company', label: 'Purchasing' }],
  nodes: [
    { id: 'start', kind: 'event', position: 'start', lane: 'requester', label: 'Need' },
    { id: 'check', kind: 'task', taskType: 'user', lane: 'purchasing', label: 'Check budget' },
    { id: 'done', kind: 'event', position: 'end', lane: 'purchasing', label: 'Done' },
  ],
  edges: [
    { id: 'a', from: 'start', to: 'check', kind: 'sequence' },
    { id: 'b', from: 'check', to: 'done', kind: 'sequence' },
  ],
};

test('bpmn: a step names the lane it is drawn in, declared or only drawn around it', () => {
  const lane = (svg, id) => svg.match(new RegExp(`data-node-id="${id}"[^>]*data-node-lane="([^"]*)" data-node-lane-label="([^"]*)"`))?.slice(1);
  const auto = compileBpmn({ diagram: clone(purchase) });
  assert.deepEqual(lane(auto.svg, 'start'), ['requester', 'Requester']);
  assert.deepEqual(lane(auto.svg, 'check'), ['purchasing', 'Purchasing']);
  // An imported document has coordinates and no lane on its nodes.
  const imported = clone(auto.diagram);
  delete imported.layout;
  for (const node of imported.nodes) delete node.lane;
  assert.deepEqual(lane(compileBpmn({ diagram: imported }).svg, 'check'), ['purchasing', 'Purchasing']);
  const bare = { ...clone(purchase), pools: undefined, lanes: undefined, nodes: purchase.nodes.map(({ lane, ...node }) => node) };
  assert.doesNotMatch(compileBpmn({ diagram: JSON.parse(JSON.stringify(bare)) }).svg, /data-node-lane/);
});

test('bpmn: the process vocabulary only replaces messages the Viewer has, with the same placeholders', () => {
  for (const [locale, words] of Object.entries(PROCESS_VOCABULARY)) {
    const report = validateTranslations(words);
    assert.deepEqual(report.unknownKeys, [], locale);
    assert.deepEqual(report.placeholderMismatches, [], locale);
  }
  assert.deepEqual(Object.keys(PROCESS_VOCABULARY.es).sort(), Object.keys(PROCESS_VOCABULARY.en).sort());
});

test('bpmn: a process page speaks of steps and credits Processy, in the language asked for', () => {
  const scratch = createScratchDirectory(path.join(os.tmpdir(), 'archify-bpmn-words-'));
  {
    const page = (meta) => {
      const input = path.join(scratch, 'in.bpmn.json');
      const out = path.join(scratch, 'out.html');
      fs.writeFileSync(input, JSON.stringify({ ...purchase, meta: { ...purchase.meta, ...meta } }));
      const run = spawnSync(process.execPath, [renderer, input, out], { encoding: 'utf8' });
      assert.equal(run.status, 0, run.stderr);
      return fs.readFileSync(out, 'utf8');
    };
    const en = page({});
    assert.match(en, /<html lang="en"/);
    assert.match(en, /Explore this process/);
    assert.doesNotMatch(en, /Explore this system|Semantic lens/);
    assert.match(en, /class="diagram-guide-credit" href="https:\/\/github\.com\/emmanuelbarturen\/processy"/);
    assert.doesNotMatch(en, /tt-a1i\/archify/);
    const es = page({ locale: 'es' });
    assert.match(es, /Explora este proceso/);
    // The author's own words still win over the vocabulary.
    assert.match(page({ locale: 'es', translations: { 'viewer.guide.title': 'Mi proceso' } }), /Mi proceso/);
    // A language without a vocabulary keeps the shared catalog, not English.
    assert.doesNotMatch(page({ locale: 'ko' }), /Explore this process/);
  }
});
