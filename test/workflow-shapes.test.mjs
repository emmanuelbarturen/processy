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
  const result = compile(v1);
  assert.equal(result.ok, false);
  assert.ok(result.diagnostics.some((d) => /Node "alert" uses shape "decision": use schema_version 2 for shapes/.test(d.message)), result.error);
});

// Edges fan into one decision from three lanes, so their ports sit off the side midpoints.
const fan = () => {
  const node = (id, lane, col, extra = {}) => ({ id, lane, col, type: 'frontend', label: id, ...extra });
  return {
    schema_version: 2, diagram_type: 'workflow', meta: { title: 't', output: 't.html' },
    lanes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    nodes: [node('s1', 'a', 0), node('s2', 'b', 0), node('s3', 'c', 0), node('d', 'b', 1, { shape: 'decision' }),
      node('e', 'b', 2, { shape: 'end' }), node('t1', 'a', 2), node('t3', 'c', 2), node('st', 'b', 3, { shape: 'start' })],
    edges: [['s1', 'd'], ['s2', 'd'], ['s3', 'd'], ['d', 'e'], ['d', 't1'], ['d', 't3'], ['t1', 'e'], ['t3', 'e'], ['st', 'e']]
      .map(([from, to]) => ({ id: `${from}_${to}`, from, to })),
  };
};

test('workflow shapes: off-centre ports are clipped onto the diamond along an axis-aligned last segment', () => {
  const result = compile(fan());
  assert.equal(result.ok, true, result.error);
  const box = result.receipt.nodes.find((n) => n.id === 'd');
  const a = box.width / 2, b = box.height / 2, cx = box.x + a, cy = box.y + b;
  const onBoxSide = ([x, y]) => [box.x, box.x + box.width].includes(x) || [box.y, box.y + box.height].includes(y);
  let offCentre = 0;
  for (const e of result.receipt.edges.filter((edge) => edge.from === 'd' || edge.to === 'd')) {
    const [end, next] = e.from === 'd' ? [e.points[0], e.points[1]] : [e.points.at(-1), e.points.at(-2)];
    assert.ok(Math.abs(Math.abs(end[0] - cx) / a + Math.abs(end[1] - cy) / b - 1) < 1e-3, `${e.id} on outline`);
    assert.ok(end[0] === next[0] || end[1] === next[1], `${e.id} last segment axis-aligned`);
    const vertex = (Math.abs(end[0] - cx) < 1e-6) !== (Math.abs(end[1] - cy) < 1e-6);
    if (!vertex) {
      offCentre += 1;
      assert.ok(!onBoxSide(end), `${e.id} is not the raw box point`);
    }
  }
  assert.ok(offCentre >= 2, `expected off-centre ports, got ${offCentre}`);
});

test('workflow shapes: a shape takes the tone of its own type', () => {
  const wf = fan();
  const svg = compile(wf).svg;
  const group = svg.match(/<g [^>]*data-node-id="d"[^>]*data-node-shape="decision">[\s\S]*?<\/g>/)[0];
  assert.match(group, /<polygon [^>]*class="c-frontend"/);
  assert.doesNotMatch(group, /c-cloud/);
});

test('workflow shapes: a shortened shape label is a warning, not a failure', () => {
  const wf = fan();
  wf.nodes.find((n) => n.id === 'd').label = '¿Supera el presupuesto anual aprobado por el directorio de la empresa?';
  wf.nodes.find((n) => n.id === 'st').label = 'Solicitud de compra recibida por el área de abastecimiento central';
  const result = compile(wf);
  assert.equal(result.ok, true, result.error);
  const warnings = result.receipt.diagnostics.filter((d) => d.code === 'workflow/shape-label-shortened');
  assert.deepEqual(warnings.map((d) => [d.severity, d.subject.node]).sort(), [['warning', 'd'], ['warning', 'st']]);
  assert.ok(warnings.every((d) => /full text remains in the node detail/.test(d.message)));
  assert.equal(compile(load('purchase-approval.workflow.json')).receipt.diagnostics.length, 0);
});
