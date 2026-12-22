import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createScratchDirectory } from './helpers/scratch-directory.mjs';
import { compileBpmn } from '../archify/renderers/bpmn/bpmn-compiler.mjs';
import { exportBpmnXml } from '../archify/renderers/bpmn/bpmn-export.mjs';
import { importBpmnXml } from '../archify/modules/bpmn-import/from-bpmn-xml.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'archify/bin/archify.mjs');
const auto = path.join(root, 'test/fixtures/bpmn/auto');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const at = (n) => [n.x, n.y, n.width, n.height].map((v) => Math.round(v * 100) / 100);
function roundTrip(diagram) {
  const compiled = compileBpmn({ diagram });
  const { xml, warnings } = exportBpmnXml(compiled);
  const back = importBpmnXml(xml);
  assert.deepEqual(back.warnings, []);
  return { compiled, xml, warnings, back: back.diagrams[0].document };
}
const doc = (parts) => ({ schema_version: 1, diagram_type: 'bpmn', meta: { title: 'T' }, ...parts });
const task = (id, x, y = 20, more = {}) => ({ id, kind: 'task', x, y, width: 80, height: 40, label: id, ...more });
const flow = (id, from, to, kind = 'sequence', more = {}) => ({ id, from, to, kind, waypoints: [[0, 0], [50, 50]], ...more });

test('export: a process described in words comes back from its .bpmn as it was drawn', () => {
  for (const file of fs.readdirSync(auto)) {
    const { compiled, warnings, back } = roundTrip(read(path.join(auto, file)));
    assert.deepEqual(warnings, [], file);
    const byId = new Map(back.nodes.map((n) => [n.id, n]));
    for (const n of compiled.diagram.nodes) {
      const b = byId.get(n.id);
      assert.ok(b, `${file}: ${n.id}`);
      for (const key of ['kind', 'label', 'taskType', 'gatewayType', 'position', 'attachedTo', 'explanation']) assert.equal(b[key], key === 'taskType' && n.kind === 'task' ? n[key] ?? 'none' : n[key], `${file}: ${n.id}.${key}`);
      if (n.kind === 'event') assert.equal(b.trigger, n.trigger ?? 'none', `${file}: ${n.id}.trigger`);
      assert.deepEqual(at(b), at(n), `${file}: ${n.id}`);
    }
    const ends = (e) => `${e.id} ${e.from}>${e.to} ${e.kind} ${e.label ?? ''}`;
    assert.deepEqual(back.edges.map(ends).sort(), compiled.diagram.edges.map(ends).sort(), file);
    assert.deepEqual((back.lanes ?? []).map((l) => [l.id, l.pool, l.label, ...at(l)]), (compiled.diagram.lanes ?? []).map((l) => [l.id, l.pool, l.label, ...at(l)]), file);
  }
});

test('export: a flow label gets a box its words fit in', () => {
  const { xml } = roundTrip(read(path.join(auto, 'compra.bpmn.json')));
  const labels = [...xml.matchAll(/<bpmndi:BPMNEdge[^>]*>(?:(?!<\/bpmndi:BPMNEdge>)[\s\S])*?<bpmndi:BPMNLabel>\s*<dc:Bounds [^>]*width="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.equal(labels.length, 3);
  assert.ok(Math.min(...labels) >= 24, `"No" needs about 16 px at 12 px type: ${labels}`);
});

test('export: each step is listed in the lane it is drawn in', () => {
  const { xml } = roundTrip(read(path.join(auto, 'compra.bpmn.json')));
  const lane = xml.slice(xml.indexOf('<bpmn:lane id="solicitante"'), xml.indexOf('</bpmn:lane>'));
  assert.match(lane, /<bpmn:flowNodeRef>registrar<\/bpmn:flowNodeRef>/);
  assert.doesNotMatch(lane, /presupuesto/);
});

test('export: hostile text and ids stay well-formed XML with unique ids', () => {
  const nodes = [task('1 año', 0), task('1_ano', 100), task('Process_1', 200, 20, { label: 'a "b" <c> & ]]>\u0007\nd' })];
  const { xml, back } = roundTrip(doc({ nodes, edges: [flow('f', '1 año', '1_ano'), flow('g', '1_ano', 'Process_1')] }));
  const ids = [...xml.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[A-Za-z_][\w.-]*$/);
  assert.equal(back.nodes.find((n) => n.id === 'Process_1').label, 'a "b" <c> & ]]> d');
});

test('export: what BPMN does not allow is rewritten, and a changed flow says so', () => {
  const pools = [{ id: 'a', label: 'A', x: 0, y: 0, width: 400, height: 100 }, { id: 'b', label: 'B', x: 0, y: 120, width: 400, height: 100 }];
  const across = roundTrip(doc({ pools, nodes: [task('t', 50), task('u', 50, 140)], edges: [flow('f', 't', 'u')] }));
  assert.deepEqual(across.warnings.map((w) => w.code), ['flow-changed']);
  assert.equal(across.back.edges[0].kind, 'message');
  const alone = roundTrip(doc({ nodes: [task('t', 50), task('u', 200)], edges: [flow('f', 't', 'u', 'message')] }));
  assert.deepEqual(alone.warnings.map((w) => w.code), ['flow-changed']);
  assert.equal(alone.back.edges[0].kind, 'association');
  const gateway = { id: 'g', kind: 'gateway', gatewayType: 'exclusive', x: 200, y: 20, width: 40, height: 40 };
  const data = { id: 'd', kind: 'dataObject', x: 0, y: 100, width: 30, height: 40 };
  const links = roundTrip(doc({ nodes: [task('t', 50), gateway, data], edges: [flow('in', 'd', 't', 'dataAssociation'), flow('no', 'd', 'g', 'dataAssociation')] }));
  assert.deepEqual(links.back.edges.map((e) => [e.id, e.from, e.to, e.kind]).sort(), [['in', 'd', 't', 'dataAssociation'], ['no', 'd', 'g', 'association']]);
});

test('export: steps inside an open sub-process are written inside it', () => {
  const sub = { id: 's', kind: 'subprocess', collapsed: false, x: 0, y: 0, width: 300, height: 150 };
  const { xml, back } = roundTrip(doc({ nodes: [sub, task('in', 20), task('in2', 150), task('out', 400)], edges: [flow('f', 'in', 'in2'), flow('g', 's', 'out')] }));
  const inner = xml.slice(xml.indexOf('<bpmn:subProcess'), xml.indexOf('</bpmn:subProcess>'));
  assert.match(inner, /<bpmn:task id="in"[\s\S]*<bpmn:task id="in2"|<bpmn:task id="in2"[\s\S]*<bpmn:task id="in"/);
  assert.match(inner, /<bpmn:sequenceFlow id="f"/);
  assert.doesNotMatch(inner, /id="out"/);
  assert.equal(back.nodes.find((n) => n.id === 's').collapsed, false);
});

test('export: the command writes the file the page carries, and refuses to overwrite its input', () => {
  const dir = createScratchDirectory(path.join(os.tmpdir(), 'archify-bpmn-export-'));
  const input = path.join(dir, 'compra.bpmn.json');
  fs.copyFileSync(path.join(auto, 'compra.bpmn.json'), input);
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 120000 });
  const done = run('export', 'bpmn', input, path.join(dir, 'compra.bpmn'), '--json');
  assert.equal(done.status, 0, done.stderr);
  assert.equal(JSON.parse(done.stdout).beta, true);
  const page = path.join(dir, 'compra.html');
  assert.equal(run('render', 'bpmn', input, page).status, 0);
  const html = fs.readFileSync(page, 'utf8');
  const carried = /<script id="archify-bpmn-data" type="application\/json">(.*?)<\/script>/.exec(html)[1];
  assert.equal(JSON.parse(carried), fs.readFileSync(path.join(dir, 'compra.bpmn'), 'utf8'));
  assert.match(html, /<button data-format="bpmn"[^\n]*export-item-beta">Beta</);
  for (const args of [[input, input], [input, path.join(dir, 'x.html')], [path.join(dir, 'missing.json'), path.join(dir, 'y.bpmn')], [path.join(root, 'archify/examples/web-app.architecture.json'), path.join(dir, 'z.bpmn')]]) {
    const refused = run('export', 'bpmn', ...args);
    assert.notEqual(refused.status, 0, args.join(' '));
    assert.doesNotMatch(refused.stderr, /\n\s+at /, 'a plain message, not a stack trace');
  }
  assert.deepEqual(fs.readdirSync(dir).sort(), ['compra.bpmn', 'compra.bpmn.json', 'compra.html']);
});

test('export: other diagram types offer no .bpmn', () => {
  const dir = createScratchDirectory(path.join(os.tmpdir(), 'archify-bpmn-export-'));
  const page = path.join(dir, 'a.html');
  const done = spawnSync(process.execPath, [cli, 'render', 'architecture', path.join(root, 'archify/examples/web-app.architecture.json'), page], { encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
  assert.doesNotMatch(fs.readFileSync(page, 'utf8'), /<button data-format="bpmn"|archify-bpmn-data"|ARCHIFY:BPMN/);
});
