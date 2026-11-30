import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'yaml';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const skill = readFileSync(path.join(root, 'archify', 'SKILL.md'), 'utf8');
const meta = parse(skill.match(/^---\r?\n([\s\S]*?)\r?\n---/)[1]);

test('the skill installs as processy and keeps license and original author', () => {
  assert.equal(meta.name, 'processy');
  assert.equal(meta.license, 'Apache-2.0');
  assert.match(meta.metadata.author, /tt-a1i/);
  assert.match(meta.metadata.author, /emmanuelbarturen/);
  assert.match(meta.description, /BPMN/);
  assert.match(meta.description, /\.bpmn/);
  assert.ok(meta.description.length <= 1024);
  assert.ok(Buffer.byteLength(meta.description, 'utf8') <= 1024);
});

test('update checks are off unless explicitly enabled', async () => {
  const saved = process.env.ARCHIFY_UPDATE_CHECK_DISABLED;
  delete process.env.ARCHIFY_UPDATE_CHECK_DISABLED;
  try {
    const { checkForUpdate, readCachedUpdate } = await import('../archify/scripts/check-update.mjs');
    const fetchImpl = () => { throw new Error('network must not be touched'); };
    assert.deepEqual(await checkForUpdate({ fetchImpl }), { status: 'silent', reason: 'disabled' });
    assert.deepEqual(await readCachedUpdate(), { status: 'silent', reason: 'disabled' });
  } finally {
    if (saved !== undefined) process.env.ARCHIFY_UPDATE_CHECK_DISABLED = saved;
  }
});

test('SKILL.md does not ask the agent to show update notices', () => {
  assert.doesNotMatch(skill, /update\.noticeRequired/);
});

test('the skill sends a described business process to bpmn auto layout', () => {
  const skill = readFileSync(path.join(root, 'archify/SKILL.md'), 'utf8');
  const readme = readFileSync(path.join(root, 'archify/renderers/bpmn/README.md'), 'utf8');
  assert.match(skill, /"layout": "auto"/);
  assert.doesNotMatch(skill, /is not written by hand/);
  assert.match(readme, /"layout": "auto"/);
  assert.doesNotMatch(readme, /Do not write a `bpmn` file by hand/);
});
