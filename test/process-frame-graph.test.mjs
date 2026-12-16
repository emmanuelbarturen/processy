import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Every module reachable from `entry` through relative static imports.
export function importGraph(entry) {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = fs.readFileSync(file, 'utf8');
    for (const m of source.matchAll(/^\s*(?:import|export)\b[^'"]*?from\s*['"](\.[^'"]+)['"]/gm)) walk(path.resolve(path.dirname(file), m[1]));
  };
  walk(path.join(root, entry));
  return [...seen].map((f) => path.relative(root, f));
}

test('frame: the bpmn compiler does not reach the Node-only CLI module', () => {
  const graph = importGraph('archify/renderers/bpmn/bpmn-compiler.mjs');
  assert.ok(!graph.includes('archify/renderers/shared/cli.mjs'), graph.join('\n'));
  assert.ok(graph.includes('archify/renderers/shared/svg-attrs.mjs'));
});

test('frame: the embed entry stays off the Node-only CLI module and reads files only through known modules', () => {
  const graph = importGraph('archify/embed/index.mjs');
  assert.ok(!graph.includes('archify/renderers/shared/cli.mjs'), graph.join('\n'));
  const readers = graph.filter((file) => /readFileSync/.test(fs.readFileSync(path.join(root, file), 'utf8')));
  assert.deepEqual(readers.sort(), ['archify/embed/assets.mjs', 'archify/renderers/shared/i18n.mjs', 'archify/renderers/shared/software-notices.mjs']);
});

const example = JSON.parse(fs.readFileSync(path.join(root, 'archify/examples/all-elements.bpmn.json'), 'utf8'));

test('frame: renderProcessEmbed marks the page and rejects bad input', async () => {
  const { renderProcessEmbed } = await import('../archify/embed/index.mjs');
  const html = renderProcessEmbed(example, { preset: 'blueprint', motion: 'still', theme: 'dark' });
  // The example has no meta.locale, so the page language is English.
  assert.match(html, /<html lang="en" data-theme="dark" data-preset="blueprint" data-embed="true" data-frame="process" data-frame-motion="still">/);
  assert.match(html, /<svg [^>]*data-preset="blueprint"/);
  assert.doesNotMatch(html, /class="page-feedback"/);
  assert.match(renderProcessEmbed(example, { locale: 'es' }), /<html lang="es" data-theme="light" data-preset="classic" data-embed="true" data-frame="process" data-frame-motion="live">/);
  assert.throws(() => renderProcessEmbed(example, { motion: 'fast' }), (error) => error instanceof TypeError && /motion/.test(error.message));
  assert.throws(() => renderProcessEmbed(example, { theme: 'sepia' }), (error) => error instanceof TypeError && /theme/.test(error.message));
  assert.match(renderProcessEmbed(example, { preset: 'biz' }), /<html lang="en" data-theme="light" data-preset="biz" /);
  assert.throws(() => renderProcessEmbed(example, { preset: 'bizagi' }), TypeError);
  assert.throws(() => renderProcessEmbed(example, { preset: 'neon' }), (error) => error instanceof TypeError && /preset/.test(error.message));
  assert.throws(() => renderProcessEmbed({ ...example, nodes: 'x' }));
});

test('frame: applyTemplate without frame is unchanged', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-frame-graph-'));
  try {
    const out = path.join(scratch, 'bpmn.html');
    execFileSync(process.execPath, [path.join(root, 'archify/renderers/bpmn/render-bpmn.mjs'), path.join(root, 'archify/examples/all-elements.bpmn.json'), out]);
    assert.equal(fs.readFileSync(out, 'utf8').match(/<html [^>]*>/)[0], '<html lang="en" data-theme="dark" data-preset="classic">');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
