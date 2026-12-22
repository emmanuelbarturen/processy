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

const doc = (parts) => ({ schema_version: 1, diagram_type: 'bpmn', layout: 'auto', meta: { title: 'T' }, ...parts });
const task = (id, where = {}) => ({ id, kind: 'task', label: id, ...where });
const flow = (from, to, kind = 'sequence') => ({ id: `${from}-${to}`, from, to, kind });
const laidOut = (source) => { const warnings = []; const out = layoutBpmn(source, warnings); assertPlaced(source, out); assertRouted(out); assert.deepEqual(warnings, []); return out; };

test('bpmn auto: a message that skips a participant goes around its shapes', () => {
  const pools = ['a', 'b', 'c'].map((id) => ({ id, label: id }));
  laidOut(doc({ pools, nodes: [task('a1', { pool: 'a' }), task('b1', { pool: 'b' }), task('c1', { pool: 'c' })], edges: [flow('a1', 'c1', 'message')] }));
  laidOut(doc({ pools: [...pools, { id: 'd', label: 'd' }], nodes: [task('a1', { pool: 'a' }), task('b1', { pool: 'b' }), task('c1', { pool: 'c' })], edges: [flow('a1', 'd', 'message'), flow('c1', 'a1', 'message')] }));
});

test('bpmn auto: a flow going back does not cross a shape in its target column', () => {
  laidOut(doc({ nodes: ['s', 't', 'u', 'a', 'c', 'd'].map((id) => task(id)), edges: [flow('s', 't'), flow('s', 'u'), flow('t', 'a'), flow('t', 'c'), flow('t', 'd'), flow('d', 't')] }));
});

test('bpmn auto: staggered and crossing messages never share a line, in either order', () => {
  const pools = [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }];
  const nodes = [task('a1', { pool: 'A' }), task('a2', { pool: 'A' }), task('b1', { pool: 'B' }), task('b2', { pool: 'B' }), task('b3', { pool: 'B' })];
  const seqs = [flow('a1', 'a2'), flow('b1', 'b2'), flow('b2', 'b3')];
  const pairs = [[flow('a1', 'b2', 'message'), flow('a2', 'b3', 'message')], [flow('a1', 'b2', 'message'), flow('a2', 'b1', 'message')], [flow('a1', 'b1', 'message'), flow('b1', 'a1', 'message')]];
  for (const [m, n] of pairs) for (const messages of [[m, n], [n, m]]) laidOut(doc({ pools, nodes, edges: [...seqs, ...messages] }));
});

test('bpmn auto: flows stepping between lanes do not run over each other', () => {
  const pools = [{ id: 'p', label: 'p' }];
  const lanes = ['l1', 'l2', 'l3'].map((id) => ({ id, pool: 'p', label: id }));
  laidOut(doc({ pools, lanes, nodes: [task('x', { lane: 'l1' }), task('a', { lane: 'l2' }), task('y', { lane: 'l2' }), task('b', { lane: 'l3' })], edges: [flow('x', 'y'), flow('a', 'b')] }));
});

test('bpmn auto: a long flow label sits clear of every shape', () => {
  const source = clone(compra);
  source.edges.find((e) => e.id === 'e3').label = 'Hay presupuesto disponible';
  source.edges.find((e) => e.id === 'e4').label = 'No hay presupuesto este mes';
  source.edges.find((e) => e.id === 'm1').label = 'Orden de compra firmada';
  const back = clone(ciclo);
  back.edges.find((e) => e.id === 'vuelta').label = 'Necesita más correcciones';
  for (const doc of [source, back]) {
    const out = laidOut(doc);
    for (const e of out.edges.filter((x) => x.label)) {
      const w = e.label.length * 6.2;
      const box = { x: e.labelAt[0] - w / 2, y: e.labelAt[1] - 6, width: w, height: 12 };
      for (const n of out.nodes) assert.ok(!overlap(box, n), `label of ${e.id} overlaps ${n.id}`);
    }
  }
});

test('bpmn auto: a boundary event sits on the border of its task that faces what it leads to', () => {
  const pegados = load('pegados');
  const warnings = [];
  const doc = layoutBpmn(pegados, warnings);
  assert.deepEqual(warnings, []);
  assert.doesNotThrow(() => validateSchema('bpmn', doc));
  const box = (id) => doc.nodes.find((n) => n.id === id);
  const host = box('a');
  // "t" leads to the lane above and "m" to the row below.
  for (const [id, border] of [['t', host.y], ['m', host.y + host.height]]) {
    const e = box(id);
    assert.ok(e.y < border && e.y + e.height > border, `${id} is not on the border that faces its target`);
    assert.ok(e.x >= host.x && e.x + e.width <= host.x + host.width, `${id} is not within the task's width`);
    const flow = doc.edges.find((f) => f.from === id);
    const [x, y] = flow.waypoints[0];
    assert.ok((x === cx(e) && (y === e.y || y === e.y + e.height)) || (x === e.x + e.width && y === e.y + e.height / 2), `${id}'s flow does not start on the event`);
    for (const [[x1, y1], [x2, y2]] of segments(flow)) assert.ok(x1 === x2 || y1 === y2, `${flow.id} has a diagonal run`);
  }
  assert.deepEqual(doc.edges.find((f) => f.from === 'm').waypoints[0], [cx(box('m')), box('m').y + box('m').height], 'm does not leave through its bottom');
  assert.ok(doc.edges.find((f) => f.from === 't').waypoints.every(([, y]) => y <= host.y), "t's flow goes round its task");
  assert.ok(!overlap(box('t'), box('m')), 'the two events overlap');
  // What an event leads to is placed like any other step: clear of every shape but the event's own task.
  const grid = doc.nodes.filter((n) => n.attachedTo === undefined);
  for (const [i, a] of grid.entries()) for (const b of grid.slice(i + 1)) assert.ok(!overlap(a, b), `${a.id} overlaps ${b.id}`);
});

test('bpmn auto: two boundary events on top of a task leave without crossing each other or its label', () => {
  const d = clone(load('pegados'));
  Object.assign(d.nodes.find((n) => n.id === 'fm'), { lane: 'ag' });
  const doc = layoutBpmn(d);
  const [t, m] = ['t', 'm'].map((id) => doc.edges.find((f) => f.from === id));
  const crosses = ([[ax, ay], [bx, by]], [[cx1, cy1], [dx, dy]]) => (ax === bx) !== (cx1 === dx) && (ax === bx
    ? ax > Math.min(cx1, dx) && ax < Math.max(cx1, dx) && cy1 > Math.min(ay, by) && cy1 < Math.max(ay, by)
    : cx1 > Math.min(ax, bx) && cx1 < Math.max(ax, bx) && ay > Math.min(cy1, dy) && ay < Math.max(cy1, dy));
  for (const p of segments(t)) for (const q of segments(m)) assert.ok(!crosses(p, q), 'the two flows cross');
  const host = doc.nodes.find((n) => n.id === 'a');
  for (const id of ['t', 'm']) assert.ok(doc.nodes.find((n) => n.id === id).y < host.y, `${id} is not on the top border`);
  // The label to the left stays clear of every flow.
  for (const n of doc.nodes.filter((x) => x.labelBox)) for (const f of doc.edges) for (const [[x1, y1], [x2, y2]] of segments(f)) {
    const b = n.labelBox;
    assert.ok(!(Math.max(x1, x2) > b.x && Math.min(x1, x2) < b.x + b.width && Math.max(y1, y2) > b.y && Math.min(y1, y2) < b.y + b.height), `${f.id} runs over the label of ${n.id}`);
  }
});

test('bpmn auto: a boundary event must be an intermediate event on a task, with nothing flowing in', () => {
  const bad = (change) => { const d = clone(load('pegados')); change(d); return () => checkAutoBpmn(d); };
  const event = (d) => d.nodes.find((n) => n.id === 't');
  assert.throws(bad((d) => { event(d).attachedTo = 'nope'; }), /attached to "nope", which is not declared/);
  assert.throws(bad((d) => { event(d).attachedTo = 's'; }), /which is not a task or a subprocess/);
  assert.throws(bad((d) => { event(d).position = 'end'; }), /only an intermediate event can be/);
  assert.throws(bad((d) => { event(d).lane = 'ag'; }), /names a lane or pool other than that of "a"/);
  assert.throws(bad((d) => { d.edges.push({ id: 'in', from: 'd', to: 't', kind: 'sequence' }); }), /only has flows going out/);
});

test('bpmn auto: the label of a message leaving an event downwards stays off the label under that event', () => {
  const event = (id, where = {}) => ({ id, kind: 'event', position: 'end', trigger: 'message', label: `Pedido ${id} enviado`, ...where });
  const named = (from, to) => ({ ...flow(from, to, 'message'), label: `PRO-X:${from}` });
  const pools = [{ id: 'a', label: 'a' }, { id: 'b', label: 'b' }];
  const cases = {
    'straight to a closed participant': doc({ pools, nodes: [task('a1', { pool: 'a' }), event('fin', { pool: 'a' })], edges: [flow('a1', 'fin'), named('fin', 'b')] }),
    'two events in one column': doc({ pools, nodes: [task('a1', { pool: 'a' }), event('fin1', { pool: 'a' }), event('fin2', { pool: 'a' })], edges: [flow('a1', 'fin1'), flow('a1', 'fin2'), named('fin1', 'b'), named('fin2', 'b')] }),
    'into a shape of another participant': doc({ pools, nodes: [task('a1', { pool: 'a' }), event('fin', { pool: 'a' }), task('b1', { pool: 'b' })], edges: [flow('a1', 'fin'), named('fin', 'b1')] }),
  };
  for (const [name, source] of Object.entries(cases)) {
    const out = laidOut(source);
    const boxes = out.edges.filter((e) => e.label).map((e) => { const w = e.label.length * 6.2; return { id: e.id, x: e.labelAt[0] - w / 2, y: e.labelAt[1] - 6, width: w, height: 12 }; });
    // Where the compiler writes the name of an event: a 90x40 area, 4px under the shape.
    const under = out.nodes.filter((n) => n.kind === 'event').map((n) => ({ id: n.id, x: cx(n) - 45, y: n.y + n.height + 4, width: 90, height: 40 }));
    for (const box of boxes) for (const area of under) assert.ok(!overlap(box, area), `${name}: label of ${box.id} sits on the label of ${area.id}`);
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(!overlap(a, b), `${name}: labels of ${a.id} and ${b.id} overlap`);
  }
});
