import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as shapes from '../archify/renderers/bpmn/bpmn-shapes.mjs';
import { fitLabel } from '../archify/renderers/bpmn/bpmn-text.mjs';
import { textUnits } from '../archify/renderers/shared/utils.mjs';
import { nodeTextFit } from '../archify/renderers/shared/text-fit.mjs';

const box = { x: 100, y: 200, width: 40, height: 40 };
const taskBox = { ...box, width: 100, height: 60 };
const clean = (svg) => { assert.doesNotMatch(svg, /NaN|undefined|Infinity/); return svg; };
// First glyph group: its centre, scale and stroke width (in the 24-unit grid).
const glyphTransform = (svg) => {
  const [, cx, cy, scale, strokeWidth] = svg.match(/<g class="bpmn-glyph"[^>]*transform="translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)[^"]*"[^>]*stroke-width="([\d.]+)"/);
  return { cx: +cx, cy: +cy, scale: +scale, strokeWidth: +strokeWidth };
};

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
    // Glyph coordinates live in their own 24-unit grid; the glyph tests check those.
    for (const [, n] of svg.split('<g class="bpmn-glyph"')[0].matchAll(/\b(?:x|cx|x1|x2)="(-?[\d.]+)"/g)) assert.ok(+n >= 99 && +n <= 201, svg);
  }
});

test('shapes: gateway is a diamond through the four side midpoints', () => {
  const svg = shapes.gatewayShape(box, 'exclusive');
  const [, pts] = svg.match(/<polygon[^>]*\spoints="([^"]+)"/);
  const got = pts.trim().split(/\s+/).map((p) => p.split(',').map(Number));
  assert.deepEqual(got, [[120, 200], [140, 220], [120, 240], [100, 220]]);
  assert.doesNotMatch(shapes.gatewayShape(box, 'exclusive', { marker: false }), /<path/);
  assert.doesNotMatch(shapes.gatewayShape(box, 'exclusive'), /<path/);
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
  assert.match(shapes.eventShape(box, { position: 'end', trigger: 'cancel' }), /<g class="bpmn-glyph"[^>]*>.*class="k"/);
  const on = { diamond: [120, 200], ellipse: [140, 220], rect: [100, 230] };
  for (const [kind, p] of Object.entries(on)) {
    assert.deepEqual(shapes.clipToOutline(kind, box, p, [120, 220]), p, kind);
    assert.ok(shapes.clipToOutline(kind, box, p, p).every(Number.isFinite), kind);
  }
});

test('glyphs: every trigger, task type, loop and gateway draws a bpmn-glyph group, except exclusive and untyped', () => {
  for (const trigger of ['message', 'timer', 'link', 'terminate', 'error', 'signal', 'conditional', 'escalation', 'compensation', 'cancel', 'multiple']) {
    assert.match(shapes.eventShape(box, { position: 'intermediate', trigger }), /<g class="bpmn-glyph" data-tone="messagebus"/, trigger);
  }
  for (const taskType of ['user', 'manual', 'service', 'send', 'receive', 'script', 'businessRule']) {
    assert.match(shapes.taskShape(taskBox, { taskType }), /<g class="bpmn-glyph" data-tone="frontend"/, taskType);
  }
  for (const loop of ['standard', 'multiParallel', 'multiSequential']) assert.match(shapes.taskShape(taskBox, { loop }), /bpmn-glyph/, loop);
  assert.notEqual(shapes.taskShape(taskBox, { loop: 'multiParallel' }), shapes.taskShape(taskBox, { loop: 'multiSequential' }));
  for (const type of ['parallel', 'inclusive', 'eventBased', 'complex']) assert.match(shapes.gatewayShape(box, type), /data-tone="cloud"/, type);
  assert.doesNotMatch(shapes.gatewayShape(box, 'exclusive'), /bpmn-glyph|<path/);
  assert.doesNotMatch(shapes.taskShape(taskBox, { taskType: 'none' }), /bpmn-glyph/);
  assert.doesNotMatch(shapes.eventShape(box, { position: 'start' }), /bpmn-glyph/);
});

test('glyphs: solid on end and throwing events, line on catching ones; terminate always solid; conditional never', () => {
  const solid = (o) => /class="k"/.test(shapes.eventShape(box, o));
  assert.equal(solid({ position: 'end', trigger: 'message' }), true);
  assert.equal(solid({ position: 'intermediate', trigger: 'message', throwing: true }), true);
  assert.equal(solid({ position: 'intermediate', trigger: 'message' }), false);
  assert.equal(solid({ position: 'start', trigger: 'timer' }), false);
  assert.equal(solid({ position: 'end', trigger: 'terminate' }), true);
  assert.equal(solid({ position: 'end', trigger: 'conditional' }), false);
});

test('glyphs: strokes render near 1.5px and stay inside the node, from 16px to 80px', () => {
  for (const size of [16, 36, 80]) {
    const b = { x: 100, y: 200, width: size, height: size };
    const svg = shapes.eventShape(b, { position: 'intermediate', trigger: 'timer' });
    const { scale, strokeWidth, cx, cy } = glyphTransform(svg);
    assert.ok(Math.abs(scale * strokeWidth - 1.5) < 0.01, `stroke at ${size}`);
    assert.deepEqual([cx, cy], [b.x + size / 2, b.y + size / 2], `centred at ${size}`);
    assert.ok(scale * 5.5 <= size / 2, `inside at ${size}`);
  }
});

test('event rings: BPMN proportions by default, caller widths when given', () => {
  assert.match(shapes.eventShape(box, { position: 'start' }), /stroke-width="1\.5"/);
  assert.match(shapes.eventShape(box, { position: 'end' }), /stroke-width="2\.5"/);
  assert.match(shapes.eventShape(box, { position: 'end', ring: { start: 1.25, end: 3 } }), /stroke-width="3"/);
});

test('event rings: the inner intermediate ring sits 2/18.5 of the box inside the outer one', () => {
  const svg = shapes.eventShape({ x: 0, y: 0, width: 36, height: 36 }, { position: 'intermediate' });
  const radii = [...svg.matchAll(/<ellipse [^>]*rx="([\d.]+)"/g)].map((m) => +m[1]);
  assert.deepEqual(radii, [17.25, 13.36]);
});

test('glyphs: a solid symbol is solid in every element, lines over a fill stay lines', () => {
  const elements = (svg) => [...svg.slice(svg.indexOf('<g class="bpmn-glyph"')).matchAll(/<(path|circle|rect|ellipse)\b[^>]*>/g)].map((m) => m[0]);
  const timer = elements(shapes.eventShape(box, { position: 'end', trigger: 'timer' }));
  assert.match(timer[0], /<circle [^>]*class="k"/);
  for (const el of timer) assert.match(el, /class="kl?"/, el);
  for (const trigger of ['terminate', 'message', 'error', 'compensation']) {
    for (const el of elements(shapes.eventShape(box, { position: 'end', trigger }))) {
      assert.match(el, /class="kl?"/, `${trigger}: ${el}`);
      assert.doesNotMatch(el, /class="[^"]*"[^>]*class=/, `${trigger}: one class attribute`);
    }
  }
});

test('glyphs: nested symbol groups keep their strokes at 1.5px', () => {
  const svg = shapes.gatewayShape(box, 'eventBased');
  const inner = svg.slice(svg.indexOf('<g class="bpmn-glyph"'));
  const stack = [{ scale: 1, width: NaN }];
  let shapesSeen = 0;
  for (const [, close, tag, attrs] of inner.matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
    if (close) { stack.pop(); continue; }
    const top = stack.at(-1);
    const scale = top.scale * +(attrs.match(/scale\(([\d.]+)\)/)?.[1] ?? 1);
    const width = +(attrs.match(/stroke-width="([\d.]+)"/)?.[1] ?? top.width);
    if (tag === 'g') { stack.push({ scale, width }); continue; }
    shapesSeen += 1;
    assert.ok(Math.abs(width * scale - 1.5) < 0.01, `${tag}${attrs}: ${width * scale}`);
  }
  assert.ok(shapesSeen >= 3);
});
