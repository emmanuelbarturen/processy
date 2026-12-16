import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
export const viewerCss = fs.readFileSync(path.resolve(here, '..', '..', 'viewer', 'viewer.css'), 'utf8');

// Body of the first rule block whose text starts at `blockSelector`.
export function blockDeclarations(blockSelector, css = viewerCss) {
  const start = css.indexOf(blockSelector);
  assert.ok(start >= 0, `preset block missing: ${blockSelector}`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  assert.fail(`unterminated block: ${blockSelector}`);
}

// Sorted `--x` names declared in the block with that selector.
export function variableNames(selector) {
  return [...blockDeclarations(selector).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]).sort();
}
