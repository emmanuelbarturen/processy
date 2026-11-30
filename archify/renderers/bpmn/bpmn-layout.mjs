// BPMN auto layout: turns a coordinate-free document ("layout": "auto") into one with boxes and
// waypoints that the compiler draws as it draws an imported model.
// Pools stack top to bottom, lanes are horizontal bands, steps run left to right in shared columns.
import { throwDiagnosticProblems } from '../shared/diagnostics.mjs';

const SIZE = { task: [100, 60], subprocess: [100, 60], event: [36, 36], gateway: [40, 40] };
const COL = 170;        // column pitch
const ROW = 120;        // row pitch: a 60px shape, its outside label below, and a routing zone on top
const NODE_CY = 50;     // shape centre inside its row
const BAND = 30;        // title band of a pool or a lane
const PAD = 70;         // from the last band to the first column centre
const CLOSED = 60;      // height of a participant drawn closed
const POOL_GAP = 56;    // between participants; message flows turn here
const HALF = 50;        // half of the widest shape: where a column gap starts
const SLOT = 10;        // spacing of parallel vertical runs in a column gap
const TRACK = 5;        // spacing of parallel horizontal runs in a row's top zone
const PORT = 16;        // spacing of message flows leaving the same shape

const seq = (e) => e.kind === 'sequence';

function index(diagram) {
  const pools = diagram.pools ?? [], lanes = diagram.lanes ?? [], nodes = diagram.nodes ?? [], edges = diagram.edges ?? [];
  const poolById = new Map(pools.map((p) => [p.id, p]));
  const laneById = new Map(lanes.map((l) => [l.id, l]));
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const lanesOf = (poolId) => lanes.filter((l) => l.pool === poolId);
  // The participant an edge endpoint belongs to: '' when the document has no participants.
  const poolOf = (id) => {
    if (poolById.has(id)) return id;
    const n = nodeById.get(id);
    if (!n) return undefined;
    return n.lane !== undefined ? laneById.get(n.lane)?.pool : n.pool ?? '';
  };
  return { pools, lanes, nodes, edges, poolById, laneById, nodeById, lanesOf, poolOf };
}

export function checkAutoBpmn(diagram) {
  const { pools, lanes, nodes, edges, poolById, laneById, nodeById, lanesOf, poolOf } = index(diagram);
  const problems = [];
  const seen = new Set();
  for (const [what, list] of [['Pool', pools], ['Lane', lanes], ['Node', nodes], ['Edge', edges]]) {
    for (const item of list) {
      if (seen.has(item.id)) problems.push(`${what} id "${item.id}" is used more than once.`);
      seen.add(item.id);
    }
  }
  for (const l of lanes) if (!poolById.has(l.pool)) problems.push(`Lane "${l.id}" names pool "${l.pool}", which is not declared.`);
  for (const n of nodes) {
    if (n.kind === 'subprocess' && n.collapsed === false) problems.push(`Subprocess "${n.id}" is expanded; auto layout draws collapsed subprocesses only.`);
    if (n.lane !== undefined && n.pool !== undefined) problems.push(`Node "${n.id}" names both a lane and a pool; name one.`);
    else if (n.lane !== undefined) { if (!laneById.has(n.lane)) problems.push(`Node "${n.id}" names lane "${n.lane}", which is not declared.`); }
    else if (n.pool !== undefined) {
      if (!poolById.has(n.pool)) problems.push(`Node "${n.id}" names pool "${n.pool}", which is not declared.`);
      else if (lanesOf(n.pool).length) problems.push(`Node "${n.id}" names pool "${n.pool}", which has lanes; name one of its lanes.`);
    } else if (pools.length) problems.push(`Node "${n.id}" names no lane or pool; with participants declared every node belongs to one.`);
  }
  for (const e of edges) {
    const missing = [e.from, e.to].find((id) => !nodeById.has(id) && !poolById.has(id));
    if (missing !== undefined) { problems.push(`Edge "${e.id}" names "${missing}", which is not a node or a pool.`); continue; }
    if (e.from === e.to) { problems.push(`Edge "${e.id}" goes from "${e.from}" to itself.`); continue; }
    const [a, b] = [poolOf(e.from), poolOf(e.to)];
    if (a === undefined || b === undefined) continue; // already reported on the node
    if (seq(e)) {
      if (poolById.has(e.from) || poolById.has(e.to)) problems.push(`Sequence flow "${e.id}" ends on a pool; a sequence flow joins two nodes.`);
      else if (a !== b) problems.push(`Sequence flow "${e.id}" joins two participants; use a message flow between participants.`);
    } else if (a === b) problems.push(`Message flow "${e.id}" stays inside one participant; use a sequence flow there.`);
    else if (poolById.has(e.from) && poolById.has(e.to)) problems.push(`Message flow "${e.id}" joins two pools; one end must be a node.`);
  }
  if (problems.length) throwDiagnosticProblems('BPMN validation failed', problems, { code: 'bpmn/auto-layout', subject: { diagramType: 'bpmn' } });
}

// Sequence flows that close a cycle, found depth-first from the declared order.
function backEdges(nodes, edges) {
  const out = new Map(nodes.map((n) => [n.id, []]));
  const incoming = new Set();
  for (const e of edges.filter(seq)) { out.get(e.from).push(e); incoming.add(e.to); }
  const state = new Map();
  const back = new Set();
  const visit = (start) => {
    const stack = [[start, 0]];
    state.set(start, 1);
    while (stack.length) {
      const top = stack.at(-1);
      const e = out.get(top[0])[top[1]++];
      if (!e) { state.set(top[0], 2); stack.pop(); continue; }
      const s = state.get(e.to);
      if (s === 1) back.add(e.id);
      else if (!s) { state.set(e.to, 1); stack.push([e.to, 0]); }
    }
  };
  for (const n of nodes) if (!incoming.has(n.id) && !state.has(n.id)) visit(n.id);
  for (const n of nodes) if (!state.has(n.id)) visit(n.id);
  return back;
}

// Column of each node: longest path over forward sequence flows; a message flow between two
// nodes keeps its target from landing left of its source when the model allows it.
function columns(nodes, edges, nodeById, back) {
  const forward = edges.filter((e) => seq(e) && !back.has(e.id));
  const messages = edges.filter((e) => !seq(e) && nodeById.has(e.from) && nodeById.has(e.to));
  const run = (withMessages) => {
    const col = new Map(nodes.map((n) => [n.id, 0]));
    for (let pass = 0; pass <= nodes.length + 1; pass++) {
      let moved = false;
      const raise = (id, v) => { if (col.get(id) < v) { col.set(id, v); moved = true; } };
      for (const e of forward) raise(e.to, col.get(e.from) + 1);
      if (withMessages) for (const e of messages) raise(e.to, col.get(e.from));
      if (!moved) return col;
    }
    return null; // messages contradict the sequence order
  };
  return run(true) ?? run(false);
}

export function placeBpmn(diagram) {
  const { pools, lanes, nodes, edges, nodeById, lanesOf } = index(diagram);
  const back = backEdges(nodes, edges);
  const col = columns(nodes, edges, nodeById, back);
  const containerOf = (n) => n.lane ?? n.pool ?? '';

  // Rows inside each container: a node takes the row of the step before it when that cell is free.
  const row = new Map();
  const taken = new Set();
  const rows = new Map();
  const forward = edges.filter((e) => seq(e) && !back.has(e.id));
  for (const n of [...nodes].sort((a, b) => col.get(a.id) - col.get(b.id))) {
    const box = containerOf(n);
    const before = forward.find((e) => e.to === n.id && row.has(e.from) && containerOf(nodeById.get(e.from)) === box);
    let r = before ? row.get(before.from) : 0;
    while (taken.has(`${box}|${col.get(n.id)}|${r}`)) r++;
    taken.add(`${box}|${col.get(n.id)}|${r}`);
    row.set(n.id, r);
    rows.set(box, Math.max(rows.get(box) ?? 0, r + 1));
  }

  const anyLanes = lanes.length > 0;
  const left = pools.length ? BAND + (anyLanes ? BAND : 0) : 0;
  const lastCol = Math.max(0, ...col.values());
  const width = left + PAD + lastCol * COL + PAD;
  const top = new Map(); // container id -> y of its first row
  const placedPools = [], placedLanes = [];
  let y = 0;
  for (const pool of pools) {
    const own = lanesOf(pool.id);
    const closed = !own.length && !nodes.some((n) => n.pool === pool.id);
    const start = y;
    if (closed) y += CLOSED;
    else if (!own.length) { top.set(pool.id, y); y += (rows.get(pool.id) ?? 1) * ROW; }
    else for (const lane of own) {
      const height = (rows.get(lane.id) ?? 1) * ROW;
      top.set(lane.id, y);
      placedLanes.push({ ...lane, x: BAND, y, width: width - BAND, height });
      y += height;
    }
    placedPools.push({ ...pool, x: 0, y: start, width, height: y - start, ...(closed ? { collapsed: true } : {}) });
    y += POOL_GAP;
  }
  if (!pools.length) top.set('', 0);

  const placedNodes = nodes.map((n) => {
    const [w, h] = SIZE[n.kind];
    const cx = left + PAD + col.get(n.id) * COL;
    const cy = top.get(containerOf(n)) + row.get(n.id) * ROW + NODE_CY;
    return { ...n, x: cx - w / 2, y: cy - h / 2, width: w, height: h };
  });
  // Lanes keep the order they were declared in, whatever pool order they were placed in.
  const laneOrder = new Map(lanes.map((l, i) => [l.id, i]));
  placedLanes.sort((a, b) => laneOrder.get(a.id) - laneOrder.get(b.id));
  return { pools: placedPools, lanes: placedLanes, nodes: placedNodes, back, col, left };
}

// Hands out parallel positions so two unrelated runs never share a line. Runs of one group
// (the flows leaving one shape, or the flows entering one) share theirs on purpose.
function allocator() {
  const used = new Map(); // key -> [{ slot, lo, hi, group }]
  return (key, lo, hi, group, limit) => {
    const list = used.get(key) ?? used.set(key, []).get(key);
    const mine = list.find((u) => u.group === group);
    let slot = mine ? mine.slot : 0;
    if (!mine) while (slot < limit && list.some((u) => u.slot === slot && u.lo <= hi && lo <= u.hi)) slot++;
    list.push({ slot, lo, hi, group });
    return slot;
  };
}

function route(diagram, placed) {
  const { edges, nodeById: sourceNodes } = index(diagram);
  const node = new Map(placed.nodes.map((n) => [n.id, n]));
  const pool = new Map(placed.pools.map((p) => [p.id, p]));
  const laneById = new Map(placed.lanes.map((l) => [l.id, l]));
  const cx = (n) => n.x + n.width / 2, cy = (n) => n.y + n.height / 2;
  const colOf = (n) => placed.col.get(n.id);
  const gapX = (c) => placed.left + PAD + c * COL + HALF + 12; // first slot of the gap right of column c
  const rowTop = (n) => cy(n) - NODE_CY;
  const slotOf = allocator();
  const vertical = (c, y1, y2, group) => gapX(c) + SLOT * slotOf(`v${c}`, Math.min(y1, y2), Math.max(y1, y2), group, 6);
  const track = (top, x1, x2, group) => top + 4 + TRACK * slotOf(`h${top}`, Math.min(x1, x2), Math.max(x1, x2), group, 3);
  const others = (a, b) => placed.nodes.filter((n) => n !== a && n !== b);
  const rowClear = (y, x1, x2, a, b) => !others(a, b).some((n) => n.y < y && y < n.y + n.height && n.x < Math.max(x1, x2) && Math.min(x1, x2) < n.x + n.width);
  const columnClear = (x, y1, y2, a) => !others(a).some((n) => n.x < x && x < n.x + n.width && n.y < Math.max(y1, y2) && Math.min(y1, y2) < n.y + n.height);
  const incoming = new Map(), outgoing = new Map();
  for (const e of edges.filter(seq)) { incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1); outgoing.set(e.from, (outgoing.get(e.from) ?? 0) + 1); }
  // Flows that fan out of one shape share a trunk; so do flows that merge into one.
  const groupOf = (e) => ((incoming.get(e.to) ?? 0) > 1 && (outgoing.get(e.from) ?? 0) <= 1 ? `to:${e.to}` : `from:${e.from}`);

  const sequence = (e) => {
    const a = node.get(e.from), b = node.get(e.to);
    const [ax, bx] = [a.x + a.width, b.x];
    const [ay, by] = [cy(a), cy(b)];
    const group = groupOf(e);
    if (placed.back.has(e.id) || colOf(b) <= colOf(a)) {
      // Back around: up from the source, along its row's top zone, down into the target.
      const y = track(rowTop(a), cx(a), cx(b), `back:${e.id}`);
      const enterTop = y <= b.y;
      return { points: [[cx(a), a.y], [cx(a), y], [cx(b), y], [cx(b), enterTop ? b.y : b.y + b.height]], label: [(cx(a) + cx(b)) / 2, y - 8] };
    }
    if (ay === by && rowClear(ay, ax, bx, a, b)) return { points: [[ax, ay], [bx, by]], label: [ax + 22, ay - 10] };
    if (colOf(b) === colOf(a) + 1 || rowClear(by, ax + 1, bx, a, b)) {
      const x = vertical(colOf(a), ay, by, group);
      return { points: [[ax, ay], [x, ay], [x, by], [bx, by]], label: [x + 18, by - 10] };
    }
    if (rowClear(ay, ax, bx - 1, a, b)) {
      const x = vertical(colOf(b) - 1, ay, by, group);
      return { points: [[ax, ay], [x, ay], [x, by], [bx, by]], label: [ax + 22, ay - 10] };
    }
    const x1 = vertical(colOf(a), ay, rowTop(b), group);
    const x2 = vertical(colOf(b) - 1, rowTop(b), by, `in:${e.id}`);
    const y = track(rowTop(b), x1, x2, `long:${e.id}`);
    return { points: [[ax, ay], [x1, ay], [x1, y], [x2, y], [x2, by], [bx, by]], label: [(x1 + x2) / 2, y - 8] };
  };

  // Message flows leave a shape through its top or bottom; several on one side spread out.
  const ports = new Map();
  for (const e of edges.filter((x) => !seq(x))) for (const id of [e.from, e.to]) if (node.has(id)) {
    const other = id === e.from ? e.to : e.from;
    const o = node.get(other) ?? pool.get(other);
    const side = o.y > node.get(id).y ? 'down' : 'up';
    const key = `${id}|${side}`;
    (ports.get(key) ?? ports.set(key, []).get(key)).push(e.id);
  }
  const portX = (n, side, edgeId) => {
    const list = ports.get(`${n.id}|${side}`);
    return cx(n) + (list.indexOf(edgeId) - (list.length - 1) / 2) * PORT;
  };
  const poolOfNode = (n) => {
    const src = sourceNodes.get(n.id);
    return pool.get(src.lane !== undefined ? laneById.get(src.lane).pool : src.pool);
  };
  // From a shape out to the edge of its participant. Straight when the column is free; otherwise
  // a short step sideways into the column gap, turning in the top zone of the next row.
  const leave = (n, side, edgeId) => {
    const own = poolOfNode(n);
    const edgeY = side === 'down' ? own.y + own.height : own.y;
    const x = portX(n, side, edgeId);
    const startY = side === 'down' ? n.y + n.height : n.y;
    if (columnClear(x, startY, edgeY, n)) return [[x, startY], [x, edgeY]];
    const top = side === 'down' ? rowTop(n) + ROW : rowTop(n);
    const gx = vertical(colOf(n), top, edgeY, `msg:${edgeId}`);
    const y = track(top, x, gx, `msg:${edgeId}`);
    return [[x, startY], [x, y], [gx, y], [gx, edgeY]];
  };
  const message = (e) => {
    const a = node.get(e.from), b = node.get(e.to);
    const pa = a ? poolOfNode(a) : pool.get(e.from), pb = b ? poolOfNode(b) : pool.get(e.to);
    const down = pb.y > pa.y;
    const [aSide, bSide] = down ? ['down', 'up'] : ['up', 'down'];
    const out = a ? leave(a, aSide, e.id) : null;
    const into = b ? leave(b, bSide, e.id).reverse() : null;
    const borderA = down ? pa.y + pa.height : pa.y, borderB = down ? pb.y : pb.y + pb.height;
    let points;
    if (!into) points = [...out.slice(0, -1), [out.at(-1)[0], borderB]];
    else if (!out) points = [[into[0][0], borderA], ...into.slice(1)];
    else if (out.at(-1)[0] === into[0][0]) points = [...out.slice(0, -1), ...into.slice(1)];
    else {
      const [x1, x2] = [out.at(-1)[0], into[0][0]];
      const gapTop = Math.min(borderA, borderB);
      const y = gapTop + 12 + 8 * slotOf(`g${gapTop}`, Math.min(x1, x2), Math.max(x1, x2), `msg:${e.id}`, 4);
      points = [...out.slice(0, -1), [x1, y], [x2, y], ...into.slice(1)];
    }
    const [p, q] = [points[0], points[1]];
    return { points, label: [p[0] + 24, p[1] + (q[1] > p[1] ? 12 : -12)] };
  };

  return edges.map((e) => {
    const { points, label } = seq(e) ? sequence(e) : message(e);
    // Drop a point that repeats the one before it (a zero-length run).
    const clean = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
    return { ...e, waypoints: clean, ...(e.label?.trim() ? { labelAt: label } : {}) };
  });
}

export function layoutBpmn(diagram) {
  checkAutoBpmn(diagram);
  const placed = placeBpmn(diagram);
  const { layout, ...rest } = diagram;
  const strip = ({ lane, pool, ...n }) => n;
  return {
    ...rest,
    ...(diagram.pools ? { pools: placed.pools } : {}),
    ...(diagram.lanes ? { lanes: placed.lanes } : {}),
    nodes: placed.nodes.map(strip),
    ...(diagram.edges ? { edges: route(diagram, placed) } : {}),
  };
}
