// test/bpmn-import-cli.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createScratchDirectory } from './helpers/scratch-directory.mjs';
import { slugify, planOutputs } from '../archify/modules/bpmn-import/import.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, '..', 'archify', 'bin', 'archify.mjs');
const fx = (p) => path.join(here, 'fixtures', 'bpmn', p);
const run = (...args) => spawnSync(process.execPath, [cli, 'import', 'bpmn', ...args], { encoding: 'utf8', timeout: 120000 });
const out = () => createScratchDirectory(path.join(os.tmpdir(), 'archify-bpmn-import-'));

test('import: names are safe, readable and never collide', () => {
  assert.equal(slugify('P15. Submission of Proposals'), 'p15-submission-of-proposals');
  assert.equal(slugify('Proceso de atención / consultorio'), 'proceso-de-atencion-consultorio');
  assert.equal(slugify('¿¡!?'), 'diagram');
  assert.ok(slugify('x'.repeat(200)).length <= 80);
  assert.equal(slugify('Aux'), 'aux-diagram'); // Windows device names are refused by the renderer's output check
  const d = (name) => ({ name, processIds: [], calls: {}, document: {} });
  assert.deepEqual(planOutputs({ diagrams: [d('A b'), d('a-b'), d('A/B')], warnings: [] }).map((p) => p.base), ['a-b', 'a-b-2', 'a-b-3']);
});

test('import: a Bizagi file becomes linked JSON + HTML per diagram', () => {
  const dir = out();
  const r = run(fx('public-works/FNDE Public Works Macroprocess - AS-IS.bpm'), dir, '--json');
  assert.equal(r.status, 0, r.stderr);
  const report = JSON.parse(r.stdout);
  assert.equal(report.files.length, 31);
  for (const f of report.files) { assert.ok(fs.existsSync(f.json)); assert.ok(fs.existsSync(f.html)); }
  const p00 = JSON.parse(fs.readFileSync(report.files.find((f) => path.basename(f.json).startsWith('p00')).json, 'utf8'));
  const linked = p00.nodes.filter((n) => n.drilldowns);
  assert.ok(linked.length >= 20, `only ${linked.length} sub-processes linked`);
  for (const n of linked) assert.ok(fs.existsSync(path.join(dir, n.drilldowns[0].href)), n.drilldowns[0].href);
});

test('import: a single .bpmn works and --no-render writes only JSON', () => {
  const dir = out();
  const r = run(fx('own/camunda-style.bpmn'), dir, '--no-render', '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(dir), ['order-handling.bpmn.json']); // named after the diagram (its collaboration), not the file
  assert.ok(JSON.parse(r.stdout).warnings.some((w) => w.code === 'unresolved-subprocess'));
});

test('import: bad input fails loudly and leaves nothing behind', () => {
  for (const [name, bytes] of [['broken.bpm', Buffer.from('not a zip at all')], ['empty.bpmn', Buffer.from('')], ['notes.txt', Buffer.from('hi')]]) {
    const src = out(); const dir = out();
    const file = path.join(src, name); fs.writeFileSync(file, bytes);
    const r = run(file, dir);
    assert.notEqual(r.status, 0, name);
    assert.match(r.stderr, new RegExp(`import failed: .*${name.replace('.', '\\.')}`));
    assert.deepEqual(fs.readdirSync(dir), [], name);
  }
  const src = out(); const dir = out();
  fs.copyFileSync(fx('own/camunda-style.bpmn'), path.join(src, 'ok.bpmn'));
  fs.copyFileSync(fx('own/no-di.bpmn'), path.join(src, 'zz-bad.bpmn'));
  assert.notEqual(run(src, dir).status, 0);
  assert.deepEqual(fs.readdirSync(dir), []);                // all-or-nothing across a folder
});

test('import: a failed render leaves only what was there before; re-runs overwrite their own outputs', () => {
  const src = out(); const dir = out();
  for (const name of ['a.bpmn', 'b.bpmn']) fs.copyFileSync(fx('own/camunda-style.bpmn'), path.join(src, name));
  fs.writeFileSync(path.join(dir, 'keep.txt'), 'unrelated');
  // The CLI passes its environment to each renderer; this hook makes the second diagram's render fail.
  const hook = path.join(src, 'fail-second-render.mjs');
  fs.writeFileSync(hook, 'if (process.argv[2]?.endsWith("-2.bpmn.json")) process.exit(7);\n');
  const failing = (outDir) => spawnSync(process.execPath, [cli, 'import', 'bpmn', src, outDir], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: `--import=${hook}` } });
  const r = failing(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /import failed: order-handling-2\.bpmn\.json: The renderer exited with code 7/);
  assert.deepEqual(fs.readdirSync(dir), ['keep.txt']);
  assert.equal(failing(path.join(dir, 'new')).status, 1);
  assert.deepEqual(fs.readdirSync(dir), ['keep.txt']);     // a folder the run created is removed too
  const outputs = ['keep.txt', 'order-handling-2.bpmn.json', 'order-handling-2.html', 'order-handling.bpmn.json', 'order-handling.html'];
  for (let i = 0; i < 2; i++) {
    assert.equal(run(src, dir).status, 0);
    assert.deepEqual(fs.readdirSync(dir).sort(), outputs);
  }
});

test('import: a call into another file of the folder is linked', () => {
  const src = out(); const dir = out();
  const xml = fs.readFileSync(fx('own/camunda-style.bpmn'), 'utf8');
  fs.writeFileSync(path.join(src, 'parent.bpmn'), xml);
  fs.writeFileSync(path.join(src, 'child.bpmn'), xml.replaceAll('Process_main', 'Process_child').replace('name="Order handling"', 'name="Child flow"'));
  const r = run(src, dir, '--no-render', '--json');
  assert.equal(r.status, 0, r.stderr);
  const parent = JSON.parse(fs.readFileSync(path.join(dir, 'order-handling.bpmn.json'), 'utf8'));
  assert.equal(parent.meta.output, 'order-handling.html');
  assert.deepEqual(parent.nodes.find((n) => n.id === 'Call_child').drilldowns, [{ href: 'child-flow.html', label: 'Child flow', diagram_type: 'bpmn' }]);
  const child = JSON.parse(fs.readFileSync(path.join(dir, 'child-flow.bpmn.json'), 'utf8'));
  assert.equal(child.nodes.find((n) => n.id === 'Call_child').drilldowns, undefined); // never linked to itself
  assert.deepEqual(JSON.parse(r.stdout).warnings.filter((w) => w.code === 'unresolved-subprocess').map((w) => w.diagram), ['Child flow']);
});
