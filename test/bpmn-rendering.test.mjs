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
  assert.match(fs.readFileSync(output, 'utf8'), /data-bpmn-kind="gateway"/);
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
