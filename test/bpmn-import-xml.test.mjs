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

const CAMUNDA = read('own/camunda-style.bpmn');
const P15 = 'public-works/P15. Submission of Proposals.bpmn';
const shapeXml = (id, x, y, w, h) => `<bpmndi:BPMNShape id="${id}_di2" bpmnElement="${id}"><dc:Bounds x="${x}" y="${y}" width="${w}" height="${h}" /></bpmndi:BPMNShape>`;
const addShapes = (text, xml) => text.replace('</bpmndi:BPMNPlane>', `${xml}</bpmndi:BPMNPlane>`);

test('bpmn-xml: on a Bizagi file only the pool tagged isMainParticipant is hidden; an empty 700x350 pool is kept', () => {
  const text = read(P15)
    .replace(/(<collaboration [^>]*>)/, '$1<participant id="Id_bb" name="Customer" />')
    .replace('</BPMNPlane>', '<BPMNShape id="DI_bb" bpmnElement="Id_bb"><Bounds x="30" y="900" width="700" height="350" xmlns="http://www.omg.org/spec/DD/20100524/DC" /></BPMNShape></BPMNPlane>');
  const { diagrams, warnings } = importBpmnXml(text, { fileName: 'P15.bpmn' });
  const pools = diagrams[0].document.pools;
  assert.deepEqual(pools.map((p) => [p.id, p.collapsed ?? false]),
    [['bb', true], ['f7d3653f-6049-4d83-901b-166d46ba57b1', false]]);
  assert.deepEqual(warnings, []);
});

test('bpmn-xml: a drawn data input association ends on its activity, not on the activity\'s input property', () => {
  const text = addShapes(CAMUNDA
    .replace('<bpmn:startEvent ', '<bpmn:dataObject id="DO_1" /><bpmn:dataObjectReference id="DOR_1" name="Order form" dataObjectRef="DO_1" /><bpmn:startEvent ')
    .replace('</bpmn:documentation>', '</bpmn:documentation><bpmn:property id="Property_1" /><bpmn:dataInputAssociation id="DIA_1"><bpmn:sourceRef>DOR_1</bpmn:sourceRef><bpmn:targetRef>Property_1</bpmn:targetRef></bpmn:dataInputAssociation>'),
  `${shapeXml('DOR_1', 260, 20, 36, 50)}<bpmndi:BPMNEdge id="DIA_1_di" bpmnElement="DIA_1"><di:waypoint x="278" y="70" /><di:waypoint x="278" y="115" /></bpmndi:BPMNEdge>`);
  const { diagrams, warnings } = importBpmnXml(text, { fileName: 'camunda-style.bpmn' });
  const edge = diagrams[0].document.edges.find((e) => e.id === 'DIA_1');
  assert.deepEqual([edge.from, edge.to, edge.kind], ['DOR_1', 'Task_review', 'dataAssociation']);
  assert.deepEqual(warnings.map((w) => w.code), ['unknown-element']);
});

test('bpmn-xml: a data store reference without a name shows the name of its store, as Bizagi draws it', () => {
  const text = addShapes(CAMUNDA
    .replace('<bpmn:process ', '<bpmn:dataStore id="DS_1" name="Orders DB" /><bpmn:process ')
    .replace('<bpmn:startEvent ', '<bpmn:dataStoreReference id="DSR_1" dataStoreRef="DS_1" /><bpmn:startEvent '),
  shapeXml('DSR_1', 260, 20, 50, 50));
  const { diagrams, warnings } = importBpmnXml(text, { fileName: 'camunda-style.bpmn' });
  assert.equal(diagrams[0].document.nodes.find((n) => n.id === 'DSR_1').label, 'Orders DB');
  assert.deepEqual(warnings.map((w) => w.code), ['unknown-element']);
});

test('bpmn-xml: a boundary event whose host is not drawn becomes a free event, and the document still renders', async () => {
  const { compileBpmn } = await import('../archify/renderers/bpmn/bpmn-compiler.mjs');
  const text = CAMUNDA.replace(/<bpmndi:BPMNShape id="Task_review_di"[\s\S]*?<\/bpmndi:BPMNShape>/, '');
  const { diagrams, warnings } = importBpmnXml(text, { fileName: 'camunda-style.bpmn' });
  const d = diagrams[0].document;
  assert.equal(d.nodes.find((n) => n.id === 'Timer_1').attachedTo, undefined);
  assert.ok(warnings.some((w) => w.code === 'missing-geometry' && w.elementId === 'Timer_1'));
  valid(d);
  assert.doesNotThrow(() => compileBpmn({ diagram: { ...d, meta: { ...d.meta, output: 'x.html' } } }));
});

test('bpmn-xml: a second shape for an element is ignored with a warning; ids that clash are refused', () => {
  const twice = importBpmnXml(addShapes(CAMUNDA, shapeXml('Start_1', 900, 137, 36, 36)), { fileName: 'a.bpmn' });
  assert.equal(twice.diagrams[0].document.nodes.find((n) => n.id === 'Start_1').x, 172);
  assert.deepEqual(twice.warnings.map((w) => `${w.code}:${w.elementId}`), ['duplicate-element:Start_1', 'unknown-element:Choreo_1']);
  const clash = addShapes(CAMUNDA.replace('<bpmn:endEvent ', '<bpmn:endEvent id="Id_End_1" /><bpmn:endEvent '), shapeXml('Id_End_1', 632, 200, 36, 36));
  assert.throws(() => importBpmnXml(clash, { fileName: 'a.bpmn' }), (e) => e instanceof ImportError && e.code === 'duplicate-id');
  const same = CAMUNDA.replace('<bpmn:endEvent id="End_1" name="Done" />', '<bpmn:endEvent id="End_1" name="Done" /><bpmn:endEvent id="End_1" />');
  assert.throws(() => importBpmnXml(same, { fileName: 'a.bpmn' }), (e) => e instanceof ImportError && e.code === 'duplicate-id');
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
