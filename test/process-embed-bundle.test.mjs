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
const childScript = `
import fs from 'node:fs';
import vm from 'node:vm';
const [bundle, example, options] = JSON.parse(fs.readFileSync(0, 'utf8'));
// A context with no process, require, Buffer or fs: only what a browser has.
const context = vm.createContext({ URL, TextEncoder, TextDecoder, console });
const module = new vm.SourceTextModule(bundle, { context });
await module.link(() => { throw new Error('the bundle must not import anything'); });
await module.evaluate();
const html = module.namespace.renderProcessEmbed(example, options);
let threw = false;
try { module.namespace.renderProcessEmbed({ ...example, nodes: 'x' }); } catch { threw = true; }
process.stdout.write(JSON.stringify({ html, threw }));
`;

test('embed bundle: runs without Node globals and matches the Node renderer', () => {
  const options = { preset: 'signal-flow', motion: 'live', theme: 'dark' };
  const child = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', childScript], {
    input: JSON.stringify([fs.readFileSync(bundlePath, 'utf8'), example, options]),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  assert.equal(child.status, 0, child.stderr);
  const result = JSON.parse(child.stdout);
  assert.equal(result.html, renderProcessEmbed(example, options));
  assert.equal(result.threw, true);
});
