import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateSchema } from '../archify/renderers/shared/validator.mjs';
import { checkAutoBpmn, placeBpmn, layoutBpmn } from '../archify/renderers/bpmn/bpmn-layout.mjs';

const load = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/bpmn/auto/${name}.bpmn.json`, import.meta.url), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));
const compra = load('compra'), ramas = load('ramas'), ciclo = load('ciclo'), mensajes = load('mensajes');
const cx = (b) => b.x + b.width / 2, cy = (b) => b.y + b.height / 2;
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

// source: the coordinate-free document, which still says where each node belongs.
function assertPlaced(source, { pools = [], lanes = [], nodes }) {
  for (const [i, a] of nodes.entries()) for (const b of nodes.slice(i + 1)) assert.ok(!overlap(a, b), `${a.id} overlaps ${b.id}`);
  for (const n of source.nodes) {
    const box = nodes.find((x) => x.id === n.id);
    const home = n.lane !== undefined ? lanes.find((l) => l.id === n.lane) : pools.find((p) => p.id === n.pool);
    if (home) assert.ok(inside(box, home), `${n.id} is outside ${home.id}`);
  }
  for (const l of lanes) assert.ok(inside(l, pools.find((p) => p.id === l.pool)), `lane ${l.id} is outside its pool`);
  for (const [i, a] of lanes.entries()) for (const b of lanes.slice(i + 1)) assert.ok(!overlap(a, b), `lane ${a.id} overlaps ${b.id}`);
  for (const [i, p] of pools.entries()) if (i) assert.ok(p.y >= pools[i - 1].y + pools[i - 1].height, `pool ${p.id} is not below ${pools[i - 1].id}`);
}

const segments = (e) => e.waypoints.slice(1).map((b, i) => [e.waypoints[i], b]);
const shareEnd = (a, b) => a.from === b.from || a.to === b.to;
function assertRouted(doc) {
  assert.doesNotThrow(() => validateSchema('bpmn', doc));
  const runs = [];
  for (const e of doc.edges) {
    assert.ok(e.waypoints.length >= 2, e.id);
    for (const [[x1, y1], [x2, y2]] of segments(e)) {
      assert.ok(x1 === x2 || y1 === y2, `${e.id} has a diagonal run`);
      for (const n of doc.nodes) {
        if (n.id === e.from || n.id === e.to) continue;
        const crosses = Math.max(x1, x2) > n.x && Math.min(x1, x2) < n.x + n.width && Math.max(y1, y2) > n.y && Math.min(y1, y2) < n.y + n.height;
        assert.ok(!crosses, `${e.id} crosses ${n.id}`);
      }
      runs.push({ e, horizontal: y1 === y2, at: y1 === y2 ? y1 : x1, lo: y1 === y2 ? Math.min(x1, x2) : Math.min(y1, y2), hi: y1 === y2 ? Math.max(x1, x2) : Math.max(y1, y2) });
    }
    if (e.label) {
      assert.ok(Array.isArray(e.labelAt), `${e.id} has no label position`);
      for (const n of doc.nodes) assert.ok(!(e.labelAt[0] > n.x && e.labelAt[0] < n.x + n.width && e.labelAt[1] > n.y && e.labelAt[1] < n.y + n.height), `label of ${e.id} sits on ${n.id}`);
    }
  }
  // Flows that leave one shape, or enter one, may share a trunk; any other pair may not share a run.
  for (const [i, a] of runs.entries()) for (const b of runs.slice(i + 1)) {
    if (a.e === b.e || shareEnd(a.e, b.e) || a.horizontal !== b.horizontal || a.at !== b.at) continue;
    assert.ok(a.hi <= b.lo || b.hi <= a.lo, `${a.e.id} and ${b.e.id} run on top of each other`);
  }
}

test('bpmn auto: a well-formed document passes the reference check', () => {
  for (const doc of [compra, ramas, ciclo, mensajes]) assert.doesNotThrow(() => checkAutoBpmn(doc));
});

test('bpmn auto: each broken reference is reported with the id it concerns', () => {
  const cases = [
    ['node without a lane', (d) => { delete d.nodes[0].lane; }, /"inicio" names no lane or pool/],
    ['unknown lane', (d) => { d.nodes[0].lane = 'nadie'; }, /"inicio" names lane "nadie"/],
    ['pool that has lanes', (d) => { delete d.nodes[0].lane; d.nodes[0].pool = 'empresa'; }, /"inicio" names pool "empresa", which has lanes/],
    ['duplicate id', (d) => { d.nodes[1].id = 'inicio'; }, /"inicio" is used more than once/],
    ['missing endpoint', (d) => { d.edges[0].to = 'nada'; }, /"e1" names "nada"/],
    ['self loop', (d) => { d.edges[0].to = 'inicio'; }, /"e1" goes from "inicio" to itself/],
    ['sequence across participants', (d) => { d.nodes.push({ id: 'p', kind: 'task', pool: 'proveedor' }); d.edges.push({ id: 'x', from: 'emitir', to: 'p', kind: 'sequence' }); }, /"x" joins two participants/],
    ['message inside a participant', (d) => { d.edges[0].kind = 'message'; }, /"e1" stays inside one participant/],
    ['sequence to a pool', (d) => { d.edges[0].to = 'proveedor'; }, /"e1" ends on a pool/],
  ];
  for (const [name, breakIt, message] of cases) {
    const doc = clone(compra); breakIt(doc);
    assert.throws(() => checkAutoBpmn(doc), (err) => message.test(JSON.stringify(err.problems ?? err.message) + err.message), name);
  }
  assert.doesNotThrow(() => checkAutoBpmn(ramas), 'nodes without participants need no lane');
});

test('bpmn auto: compra is placed in lanes, left to right, with the supplier closed', () => {
  const placed = placeBpmn(compra);
  assertPlaced(compra, placed);
  const box = new Map(placed.nodes.map((n) => [n.id, n]));
  for (const e of compra.edges.filter((x) => x.kind === 'sequence' && !placed.back.has(x.id))) assert.ok(cx(box.get(e.from)) < cx(box.get(e.to)), e.id);
  const [empresa, proveedor] = placed.pools;
  assert.equal(proveedor.collapsed, true);
  assert.equal(proveedor.width, empresa.width);
});

test('bpmn auto: four parallel branches get four rows, without participants', () => {
  const placed = placeBpmn(ramas);
  assertPlaced(ramas, placed);
  const ys = ['identidad', 'credito', 'contrato', 'cuenta'].map((id) => cy(placed.nodes.find((n) => n.id === id)));
  assert.equal(new Set(ys).size, 4);
  assert.deepEqual([placed.pools, placed.lanes], [[], []]);
});

test('bpmn auto: a loop is placed and its returning flow is the only back edge', () => {
  const placed = placeBpmn(ciclo);
  assertPlaced(ciclo, placed);
  assert.deepEqual([...placed.back], ['vuelta']);
});

test('bpmn auto: one node, and nodes with no flows, are still placed', () => {
  const one = { schema_version: 1, diagram_type: 'bpmn', layout: 'auto', meta: { title: 'T' }, nodes: [{ id: 'a', kind: 'task' }] };
  assertPlaced(one, placeBpmn(one));
  const loose = { ...one, nodes: [{ id: 'a', kind: 'task' }, { id: 'b', kind: 'event', position: 'start' }, { id: 'c', kind: 'gateway', gatewayType: 'exclusive' }] };
  assertPlaced(loose, placeBpmn(loose));
  assertRouted({ ...layoutBpmn(loose), edges: [] });
});

test('bpmn auto: every fixture is laid out with clean orthogonal flows', () => {
  for (const doc of [compra, ramas, ciclo, mensajes]) {
    const out = layoutBpmn(doc);
    assert.equal(out.layout, undefined);
    assertPlaced(doc, out);
    assertRouted(out);
  }
});

test('bpmn auto: a message to a closed participant ends vertically on its border', () => {
  const out = layoutBpmn(compra);
  const orden = out.edges.find((e) => e.id === 'm1');
  const proveedor = out.pools.find((p) => p.id === 'proveedor');
  const [first, last] = [segments(orden)[0], segments(orden).at(-1)];
  assert.equal(first[0][0], first[1][0]);
  assert.equal(last[0][0], last[1][0]);
  assert.equal(orden.waypoints.at(-1)[1], proveedor.y);
});

test('bpmn auto: two opposite messages between two participants keep apart', () => {
  const out = layoutBpmn(mensajes);
  const xs = ['ida', 'vuelta'].map((id) => out.edges.find((e) => e.id === id).waypoints[0][0]);
  assert.notEqual(xs[0], xs[1]);
});

test('bpmn auto: layout leaves its input untouched', () => {
  const before = clone(compra);
  layoutBpmn(compra);
  assert.deepEqual(compra, before);
});
