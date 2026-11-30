// test/bpmn-import-xml.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { importBpmnXml } from '../archify/modules/bpmn-import/from-bpmn-xml.mjs';
import { ImportError } from '../archify/modules/bpmn-import/zip.mjs';
import { validateSchema } from '../archify/renderers/shared/validator.mjs';

const read = (p) => fs.readFileSync(new URL(`./fixtures/bpmn/${p}`, import.meta.url), 'utf8');
const P00 = 'public-works/P00_Macroprocess for Public Works FNDE and Municipalities - AS IS.bpmn';
const valid = (doc) => validateSchema('bpmn', { ...doc, meta: { ...doc.meta, output: 'x.html' } });

test('bpmn-xml: standard file maps every element and keeps literal geometry', () => {
  const { diagrams, warnings } = importBpmnXml(read('own/camunda-style.bpmn'), { fileName: 'camunda-style.bpmn' });
  assert.equal(diagrams.length, 1);
  const { document: d, calls } = diagrams[0];
  valid(d);
  assert.equal(d.meta.source.format, 'bpmn-xml');
  const by = (k) => d.nodes.filter((n) => n.kind === k);
  assert.equal(by('task')[0].taskType, 'user');
  const boundary = by('event').find((e) => e.attachedTo);
  assert.deepEqual([boundary.position, boundary.trigger, boundary.interrupting], ['intermediate', 'timer', false]);
  assert.equal(by('gateway')[0].gatewayType, 'exclusive');
  assert.deepEqual(Object.values(calls), ['Process_child']);
  assert.ok(d.edges.some((e) => e.kind === 'message'));
  assert.ok(d.lanes.every((l) => l.x === 130));           // not Bizagi: no lane correction
  assert.equal(by('generic').length, 1);
  assert.deepEqual(warnings.map((w) => w.code), ['unknown-element']);
});

test('bpmn-xml: a file without diagram interchange is refused with a clear error', () => {
  assert.throws(() => importBpmnXml(read('own/no-di.bpmn'), { fileName: 'no-di.bpmn' }),
    (e) => e instanceof ImportError && e.code === 'no-geometry');
});

test('bpmn-xml: a supported element without a shape is skipped and reported, with the flows that reach it', () => {
  const text = read('own/camunda-style.bpmn').replace(/<bpmndi:BPMNShape id="End_1_di"[\s\S]*?<\/bpmndi:BPMNShape>/, '');
  const { diagrams, warnings } = importBpmnXml(text, { fileName: 'camunda-style.bpmn' });
  assert.ok(!diagrams[0].document.nodes.some((n) => n.id === 'End_1'));
  assert.deepEqual(warnings.map((w) => `${w.code}:${w.elementId}`).sort(),
    ['bad-edge:Flow_4', 'bad-edge:Flow_5', 'missing-geometry:End_1', 'unknown-element:Choreo_1']);
});

test('bpmn-xml: Bizagi export of P00 is corrected to what Bizagi draws', () => {
  const { diagrams, warnings } = importBpmnXml(read(P00), { fileName: 'P00.bpmn' });
  assert.deepEqual(warnings, []);                          // Bizagi's undrawn duplicate data associations are not losses
  const d = diagrams[0].document;
  valid(d);
  assert.equal(d.pools.length, 1);                         // hidden default pool dropped
  assert.equal(d.pools[0].label, 'Public Works Macroprocess - FNDE and Municipalities');
  assert.equal(d.lanes.length, 6);
  const pool = d.pools[0];
  for (const lane of d.lanes) {
    assert.ok(lane.x >= pool.x && lane.x + lane.width <= pool.x + pool.width + 0.5, lane.label);
  }
  assert.equal(d.lanes.find((l) => l.id === '8dbe7425-181f-4da0-9191-141dacd7f1d3').x, 93); // literal 50 + pool x 43
  assert.equal(d.nodes.filter((n) => n.kind === 'gateway').length, 15);
  assert.equal(d.nodes.filter((n) => n.kind === 'subprocess').length, 27);
  assert.equal(d.edges.filter((e) => e.kind === 'sequence').length, 57);
  assert.ok(d.nodes.every((n) => !n.id.startsWith('Id_')));
  assert.ok(d.nodes.every((n) => !/<\w+[^>]*>/.test(n.explanation ?? '')));
});
