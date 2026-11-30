import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { renderProcessEmbed } from '../archify/embed/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundlePath = path.join(root, 'archify/dist/processy-embed.mjs');
const example = JSON.parse(fs.readFileSync(path.join(root, 'archify/examples/all-elements.bpmn.json'), 'utf8'));

test('embed bundle: is current, self-contained and free of Node APIs', () => {
  const check = spawnSync(process.execPath, [path.join(root, 'scripts/build-embed.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stdout + check.stderr);
  const source = fs.readFileSync(bundlePath, 'utf8');
  assert.doesNotMatch(source, /^\s*import\b/m);
  assert.doesNotMatch(source, /['"]node:/);
});

// vm.SourceTextModule needs --experimental-vm-modules, so run it in a child.
// Each case yields the rendered HTML, or the error's name and message.
const childScript = `
import fs from 'node:fs';
import vm from 'node:vm';
const [bundle, cases] = JSON.parse(fs.readFileSync(0, 'utf8'));
// A context with no process, require, Buffer or fs, and a page that is not
// cross-origin isolated (no SharedArrayBuffer): only what a browser has.
const context = vm.createContext({ URL, TextEncoder, TextDecoder, console, SharedArrayBuffer: undefined });
const module = new vm.SourceTextModule(bundle, { context });
await module.link(() => { throw new Error('the bundle must not import anything'); });
await module.evaluate();
const results = cases.map(([diagram, options]) => {
  try { return { html: module.namespace.renderProcessEmbed(diagram, options) }; }
  catch (error) { return { error: { name: error.name, message: error.message } }; }
});
process.stdout.write(JSON.stringify(results));
`;

const unicode = { ...example, meta: { ...example.meta, title: 'Compras 🚀 — 注文プロセス ñ', output: 'proceso-compras.html' } };
const cases = [
  [example, { preset: 'signal-flow', motion: 'live', theme: 'dark' }],
  [example, { locale: 'es' }],
  [unicode, { preset: 'blueprint', motion: 'still' }],
  [unicode, { locale: 'zh-CN', theme: 'dark' }],
  [{ ...example, nodes: 'x' }, {}],
  [{ ...example, meta: { ...example.meta, output: '../escape.html' } }, {}],
  [example, { preset: 'neon' }],
  [example, { theme: 'sepia' }],
];

function renderInNode([diagram, options]) {
  try { return { html: renderProcessEmbed(diagram, options) }; }
  catch (error) { return { error: { name: error.name, message: error.message } }; }
}

test('embed bundle: runs without Node globals and matches the Node renderer', () => {
  const child = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', childScript], {
    input: JSON.stringify([fs.readFileSync(bundlePath, 'utf8'), cases]),
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  assert.equal(child.status, 0, child.stderr);
  const results = JSON.parse(child.stdout);
  cases.forEach((testCase, index) => assert.deepEqual(results[index], renderInNode(testCase), `case ${index}`));
  // The error cases really are errors, with the expected kind.
  assert.ok(results[4].error && results[5].error);
  assert.equal(results[6].error.name, 'TypeError');
  assert.equal(results[7].error.name, 'TypeError');
});

test('embed bundle: carries only the bpmn validator and stays small', () => {
  const source = fs.readFileSync(bundlePath, 'utf8');
  assert.match(source, /schemas\/bpmn\.schema\.json/);
  for (const type of ['architecture', 'sequence', 'workflow', 'erd']) {
    assert.doesNotMatch(source, new RegExp(`schemas/${type}\\.schema\\.json`), `${type} validator leaked into the bundle`);
  }
  assert.ok(Buffer.byteLength(source) < 1_720_000, `bundle is ${Buffer.byteLength(source)} bytes`);
});
