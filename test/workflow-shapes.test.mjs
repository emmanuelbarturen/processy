import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compileWorkflow } from '../archify/renderers/workflow/workflow-compiler.mjs';

const load = (name) => JSON.parse(fs.readFileSync(new URL(`../archify/examples/${name}`, import.meta.url), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));
const compile = (workflow) => compileWorkflow({ workflow });

test('workflow shapes: the purchase example draws a diamond, a start and an end', () => {
  const result = compile(load('purchase-approval.workflow.json'));
  assert.equal(result.ok, true, result.error);
  assert.match(result.svg, /data-node-shape="decision"/);
  assert.match(result.svg, /data-node-shape="start"/);
  assert.match(result.svg, /data-node-shape="end"/);
  assert.doesNotMatch(result.svg, /NaN|undefined/);
});

test('workflow shapes: every arrow that touches a decision ends on the diamond outline', () => {
  const wf = load('purchase-approval.workflow.json');
  const result = compile(wf);
  assert.equal(result.ok, true, result.error);
  const decision = wf.nodes.find((n) => n.shape === 'decision');
  const box = result.receipt.nodes.find((n) => n.id === decision.id);
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const onOutline = ([x, y]) => Math.abs(Math.abs(x - cx) / (box.width / 2) + Math.abs(y - cy) / (box.height / 2) - 1) < 0.02;
  const touching = result.receipt.edges.filter((e) => e.from === decision.id || e.to === decision.id);
  assert.ok(touching.length >= 3);
  for (const e of touching) assert.ok(onOutline(e.from === decision.id ? e.points[0] : e.points.at(-1)), `${e.from}→${e.to}`);
});

test('workflow shapes: every arrow that touches a start or end ends on the circle', () => {
  const wf = load('purchase-approval.workflow.json');
  const result = compile(wf);
  const events = wf.nodes.filter((n) => n.shape === 'start' || n.shape === 'end');
  assert.ok(events.length >= 3);
  for (const event of events) {
    const box = result.receipt.nodes.find((n) => n.id === event.id);
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const touching = result.receipt.edges.filter((e) => e.from === event.id || e.to === event.id);
    assert.ok(touching.length >= 1, event.id);
    for (const e of touching) {
      const [x, y] = e.from === event.id ? e.points[0] : e.points.at(-1);
      assert.ok(Math.abs(Math.hypot((x - cx) / (box.width / 2), (y - cy) / (box.height / 2)) - 1) < 0.02, `${e.from}→${e.to}`);
    }
  }
});

test('workflow shapes: the rendered path ends where the receipt says', () => {
  const result = compile(load('purchase-approval.workflow.json'));
  for (const e of result.receipt.edges) {
    const value = e.points.map(([x, y]) => `${x},${y}`).join(';');
    assert.ok(result.svg.includes(`data-composition-points="${value}"`), `${e.from}→${e.to}`);
  }
});

test('workflow shapes: documents without shape compile to identical SVG', () => {
  let comparedV2 = 0;
  for (const name of ['agent-tool-call.workflow.json', 'holiday-planning.workflow.json', 'release-delivery.workflow.json', 'incident-response.workflow.json']) {
    const wf = load(name);
    const withCard = clone(wf); withCard.nodes.forEach((n) => { n.shape = 'card'; });
    const plain = compile(wf);
    assert.equal(plain.ok, true, name);
    assert.equal(compile(withCard).svg, plain.svg, name);
    if (wf.schema_version === 2) comparedV2 += 1;
  }
  assert.ok(comparedV2 >= 1, 'at least one schema_version 2 example was compared');
});

test('workflow shapes: schema v1 refuses shapes instead of guessing', () => {
  const v1 = load('incident-response.workflow.json');
  assert.equal(v1.schema_version, 1);
  v1.nodes[0].shape = 'decision';
  let failed = false;
  try { failed = compile(v1).ok === false; } catch { failed = true; }
  assert.equal(failed, true);
});
