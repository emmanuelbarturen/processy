import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const credits = '[Archify](https://github.com/tt-a1i/archify) · [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)';
const readmes = [['README.md', 'Based on', 'README.es.md'], ['README.es.md', 'Basado en', 'README.md']];

for (const [file, title, other] of readmes) {
  test(`${file}: credits, usage and no Archify branding`, () => {
    const md = read(file);
    assert.match(md, new RegExp(`^## ${title}$`, 'm'));
    assert.ok(md.includes(credits));
    assert.ok(md.includes('npx skills add emmanuelbarturen/processy --skill processy'));
    assert.ok(md.includes('node archify/bin/archify.mjs import bpmn'));
    // Describing a process to an agent is the core; importing files is one feature.
    assert.ok(md.indexOf('npx skills add') < md.indexOf('import bpmn'));
    assert.match(md, /Claude Code/);
    assert.match(md, /Codex/);
    assert.equal(md.match(/Bizagi/g)?.length, 1);
    assert.doesNotMatch(md, /git clone/);
    assert.match(md, /Archify\b.*\bOMG|OMG\b.*\bArchify/);
    assert.match(md, /Apache/);
    assert.doesNotMatch(md, /archify\.si|archify-lockup|trendshift|discord\.gg|img\.shields\.io/i);
    assert.ok(md.split('\n').length <= 120);
  });

  test(`${file}: links to the other language near the top and every relative link resolves`, () => {
    const md = read(file);
    assert.ok(md.split('\n').slice(0, 6).join('\n').includes(`(${other})`));
    const targets = [...md.matchAll(/\]\(([^)\s]+)\)|(?:src|srcset)="([^"]+)"/g)]
      .map((m) => m[1] || m[2]).filter((t) => !/^(https?:|#|mailto:)/.test(t));
    assert.ok(targets.length >= 2);
    for (const target of targets) {
      assert.ok(existsSync(path.join(root, target.split('#')[0])), `${file} links to missing ${target}`);
    }
  });
}

test('Archify READMEs in other languages are gone', () => {
  for (const file of ['README_EN.md', 'README_ZH.md', 'README_JA.md', 'README_KO.md']) {
    assert.equal(existsSync(path.join(root, file)), false, `${file} should be removed`);
  }
});
