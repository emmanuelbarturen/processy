import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateSchema } from '../archify/renderers/shared/validator.mjs';

const example = JSON.parse(fs.readFileSync(new URL('../archify/examples/all-elements.bpmn.json', import.meta.url), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));

test('bpmn schema: the all-elements example is valid and covers every kind', () => {
  assert.doesNotThrow(() => validateSchema('bpmn', example));
  const kinds = new Set(example.nodes.map((n) => n.kind));
  for (const k of ['event', 'task', 'subprocess', 'gateway', 'dataObject', 'dataStore', 'annotation', 'group', 'text', 'generic']) assert.ok(kinds.has(k), k);
  assert.deepEqual(new Set(example.edges.map((e) => e.kind)), new Set(['sequence', 'message', 'association', 'dataAssociation']));
  assert.ok(example.pools.length >= 2 && example.pools.some((p) => p.collapsed));
  assert.ok(example.lanes.length >= 2 && example.milestones.length >= 2);
  assert.ok(example.nodes.some((n) => n.kind === 'event' && n.attachedTo));
  const gateways = new Set(example.nodes.filter((n) => n.kind === 'gateway').map((n) => n.gatewayType));
  assert.equal(gateways.size, 5);
});

test('bpmn schema: rejects a gateway without type, a zero-size box and a foreign field', () => {
  const noType = clone(example); delete noType.nodes.find((n) => n.kind === 'gateway').gatewayType;
  assert.throws(() => validateSchema('bpmn', noType));
  const flat = clone(example); flat.nodes[0].width = 0;
  assert.throws(() => validateSchema('bpmn', flat));
  const foreign = clone(example); foreign.nodes.find((n) => n.kind === 'task').gatewayType = 'parallel';
  assert.throws(() => validateSchema('bpmn', foreign));
});

const auto = JSON.parse(fs.readFileSync(new URL('./fixtures/bpmn/auto/compra.bpmn.json', import.meta.url), 'utf8'));

test('bpmn schema: an auto-layout document is valid without coordinates', () => {
  assert.doesNotThrow(() => validateSchema('bpmn', auto));
});

test('bpmn schema: auto layout rejects coordinates, waypoints and unsupported kinds', () => {
  const withBox = clone(auto); Object.assign(withBox.nodes[0], { x: 0, y: 0, width: 36, height: 36 });
  assert.throws(() => validateSchema('bpmn', withBox));
  const withWay = clone(auto); withWay.edges[0].waypoints = [[0, 0], [1, 1]];
  assert.throws(() => validateSchema('bpmn', withWay));
  const data = clone(auto); data.nodes.push({ id: 'd', kind: 'dataObject', lane: 'compras' });
  assert.throws(() => validateSchema('bpmn', data));
});

test('bpmn schema: without layout auto, coordinates stay required and lane is refused', () => {
  const noBox = clone(example); delete noBox.nodes[0].x;
  assert.throws(() => validateSchema('bpmn', noBox));
  const lane = clone(example); lane.nodes[0].lane = 'x';
  assert.throws(() => validateSchema('bpmn', lane));
});
