import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
