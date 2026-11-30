import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as shapes from '../archify/renderers/bpmn/bpmn-shapes.mjs';
import { fitLabel } from '../archify/renderers/bpmn/bpmn-text.mjs';
import { textUnits } from '../archify/renderers/shared/utils.mjs';
import { nodeTextFit } from '../archify/renderers/shared/text-fit.mjs';

const box = { x: 100, y: 200, width: 40, height: 40 };
const clean = (svg) => { assert.doesNotMatch(svg, /NaN|undefined|Infinity/); return svg; };

test('shapes: every shape is finite SVG that stays inside its box', () => {
  const all = [
    ...['start', 'intermediate', 'end'].flatMap((position) => ['none', 'message', 'timer', 'link', 'terminate', 'error', 'signal', 'conditional', 'escalation', 'compensation', 'cancel', 'multiple'].map((trigger) => shapes.eventShape(box, { position, trigger }))),
    ...['exclusive', 'parallel', 'inclusive', 'eventBased', 'complex'].map((t) => shapes.gatewayShape(box, t)),
    ...['none', 'user', 'manual', 'service', 'send', 'receive', 'script', 'businessRule'].map((taskType) => shapes.taskShape({ ...box, width: 100, height: 60 }, { taskType })),
    shapes.subprocessShape({ ...box, width: 100, height: 60 }, { collapsed: true }),
    shapes.dataObjectShape(box), shapes.dataStoreShape(box), shapes.annotationShape(box), shapes.groupShape(box), shapes.genericShape(box),
  ];
  for (const svg of all) {
    clean(svg);
    for (const [, n] of svg.matchAll(/\b(?:x|cx|x1|x2)="(-?[\d.]+)"/g)) assert.ok(+n >= 99 && +n <= 201, svg);
  }
});

test('shapes: gateway is a diamond through the four side midpoints', () => {
  const svg = shapes.gatewayShape(box, 'exclusive');
  const [, pts] = svg.match(/<polygon[^>]*\spoints="([^"]+)"/);
  const got = pts.trim().split(/\s+/).map((p) => p.split(',').map(Number));
  assert.deepEqual(got, [[120, 200], [140, 220], [120, 240], [100, 220]]);
  assert.doesNotMatch(shapes.gatewayShape(box, 'exclusive', { marker: false }), /<path/);
  assert.match(shapes.gatewayShape(box, 'exclusive'), /<path/);
});

test('clipToOutline: off-centre endpoints land on the real outline', () => {
  // diamond: |dx|/20 + |dy|/20 = 1 around centre (120,220)
  const [x, y] = shapes.clipToOutline('diamond', box, [130, 200], [130, 150]);
  assert.ok(Math.abs(Math.abs(x - 120) / 20 + Math.abs(y - 220) / 20 - 1) < 1e-6);
  assert.equal(x, 130);
  const [ex, ey] = shapes.clipToOutline('ellipse', box, [130, 200], [130, 150]);
  assert.ok(Math.abs(((ex - 120) / 20) ** 2 + ((ey - 220) / 20) ** 2 - 1) < 1e-6);
  assert.deepEqual(shapes.clipToOutline('rect', box, [120, 220], [120, 100]), [120, 200]);
});

test('fitLabel: never overflows the box, for empty, long and CJK text', () => {
  const width = 90, height = 50;
  for (const text of ['', 'Check', 'Recepciona según PROCESO DE ADMISIÓN DE PACIENTES', 'x'.repeat(300), '春节拼假调休会过期早点提交审批'.repeat(6)]) {
    const fit = fitLabel({ text, width, height });
    assert.ok(fit.fontSize >= 8 && fit.fontSize <= 11);
    assert.ok(fit.lines.length * fit.fontSize * 1.25 <= height + 1e-6, text.slice(0, 20));
    for (const line of fit.lines) assert.ok(textUnits(line) * fit.fontSize * nodeTextFit.widthFactor <= width + 1e-6, line);
  }
  assert.deepEqual(fitLabel({ text: '', width, height }).lines, []);
  const long = fitLabel({ text: 'x'.repeat(300), width, height });
  assert.equal(long.truncated, true);
  assert.ok(long.lines.at(-1).endsWith('…'));
  assert.equal(fitLabel({ text: 'Check', width, height }).truncated, false);
});

test('fix round 1: filled cancel glyph has a stroke; on-outline points are returned unchanged', () => {
  assert.match(shapes.eventShape(box, { position: 'end', trigger: 'cancel' }), /class="t-primary"[^>]*stroke="var\(--text\)"/);
  const on = { diamond: [120, 200], ellipse: [140, 220], rect: [100, 230] };
  for (const [kind, p] of Object.entries(on)) {
    assert.deepEqual(shapes.clipToOutline(kind, box, p, [120, 220]), p, kind);
    assert.ok(shapes.clipToOutline(kind, box, p, p).every(Number.isFinite), kind);
  }
});
