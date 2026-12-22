// BPMN auto layout: turns a coordinate-free document ("layout": "auto") into one with boxes and
// waypoints that the compiler draws as it draws an imported model.
// Pools stack top to bottom, lanes are horizontal bands, steps run left to right in shared columns.
import { throwDiagnosticProblems } from '../shared/diagnostics.mjs';

const SIZE = { task: [100, 60], subprocess: [100, 60], event: [36, 36], gateway: [40, 40] };
const COL = 170;        // column pitch
const ROW = 124;        // row pitch: a 60px shape, its outside label below, and a routing zone on top
const NODE_CY = 60;     // shape centre inside its row
const BAND = 30;        // title band of a pool or a lane
const PAD = 70;         // from the last band to the first column centre
const CLOSED = 60;      // height of a participant drawn closed
const POOL_GAP = 56;    // between participants; message flows turn here
const HALF = 50;        // half of the widest shape: where a column gap starts
const SLOT = 10;        // spacing of parallel vertical runs in a column gap
const TRACK = 5;        // spacing of parallel horizontal runs in a row's top zone
const PORT = 16;        // spacing of message flows leaving the same shape
const CHAR = 6.2;       // width of one character of a flow label
const LABEL_MAX = 260;  // a column gap grows this far for a label; a longer one overflows

const labelWidth = (e) => (e.label?.trim() ? e.label.length * CHAR : 0);

const seq = (e) => e.kind === 'sequence';
// A boundary event sits on the border of the task it is attached to, not in a cell of the grid.
const boundary = (n) => n.attachedTo !== undefined;
const BOUNDARY_PITCH = 40; // between two events attached to the same task
const BOUNDARY_LABEL = 92; // width of the label beside a boundary event

function index(diagram) {
  const pools = diagram.pools ?? [], lanes = diagram.lanes ?? [], declared = diagram.nodes ?? [], edges = diagram.edges ?? [];
  const poolById = new Map(pools.map((p) => [p.id, p]));
  const laneById = new Map(lanes.map((l) => [l.id, l]));
  const declaredById = new Map(declared.map((n) => [n.id, n]));
  // A boundary event belongs wherever its task does.
  const nodes = declared.map((n) => {
    const host = boundary(n) ? declaredById.get(n.attachedTo) : undefined;
    if (!host) return n;
    const { lane, pool, ...rest } = n;
    return { ...rest, ...(host.lane !== undefined ? { lane: host.lane } : {}), ...(host.pool !== undefined ? { pool: host.pool } : {}) };
  });
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const lanesOf = (poolId) => lanes.filter((l) => l.pool === poolId);
  // The participant an edge endpoint belongs to: '' when the document has no participants.
  const poolOf = (id) => {
    if (poolById.has(id)) return id;
    const n = nodeById.get(id);
    if (!n) return undefined;
    return n.lane !== undefined ? laneById.get(n.lane)?.pool : n.pool ?? '';
  };
  return { pools, lanes, nodes, edges, poolById, laneById, nodeById, declaredById, lanesOf, poolOf };
}

export function checkAutoBpmn(diagram) {
  const { pools, lanes, nodes, edges, poolById, laneById, nodeById, declaredById, lanesOf, poolOf } = index(diagram);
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
    if (boundary(n)) {
      const host = nodeById.get(n.attachedTo);
      if (!host) problems.push(`Event "${n.id}" is attached to "${n.attachedTo}", which is not declared.`);
      else if (host.kind !== 'task' && host.kind !== 'subprocess') problems.push(`Event "${n.id}" is attached to "${n.attachedTo}", which is not a task or a subprocess.`);
      else if ((declaredById.get(n.id).lane ?? declaredById.get(n.id).pool) !== undefined && (declaredById.get(n.id).lane ?? declaredById.get(n.id).pool) !== (host.lane ?? host.pool)) problems.push(`Event "${n.id}" names a lane or pool other than that of "${n.attachedTo}", the task it is attached to.`);
      if (n.kind !== 'event' || n.position !== 'intermediate') problems.push(`Node "${n.id}" is attached to a task; only an intermediate event can be.`);
      if (edges.some((e) => seq(e) && e.to === n.id)) problems.push(`Event "${n.id}" is attached to a task and has a sequence flow coming in; a boundary event only has flows going out.`);
      continue;
    }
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
  // A flow that leaves a boundary event counts from the task the event is on.
  const hostOf = (id) => nodeById.get(id)?.attachedTo ?? id;
  const forward = edges.filter((e) => seq(e) && !back.has(e.id)).map((e) => ({ ...e, from: hostOf(e.from) }));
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
  const { pools, lanes, nodes: all, edges, nodeById, lanesOf } = index(diagram);
  const attached = all.filter(boundary);
  const nodes = all.filter((n) => !boundary(n));
  const back = backEdges(all, edges);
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
    // What a boundary event leads to goes one row below the task the event is on.
    const under = forward.map((e) => e.to === n.id && nodeById.get(nodeById.get(e.from).attachedTo)).find((host) => host && row.has(host.id) && containerOf(host) === box);
    let r = under ? row.get(under.id) + 1 : before ? row.get(before.from) : 0;
    while (taken.has(`${box}|${col.get(n.id)}|${r}`)) r++;
    taken.add(`${box}|${col.get(n.id)}|${r}`);
    row.set(n.id, r);
    rows.set(box, Math.max(rows.get(box) ?? 0, r + 1));
  }

  // A boundary event goes on the top border when everything it leads to is above its task, so its
  // flow does not go round the task; else on the bottom one.
  const order = new Map(pools.flatMap((p) => (lanesOf(p.id).length ? lanesOf(p.id).map((l) => l.id) : [p.id])).map((id, i) => [id, i]));
  const height = (n) => [order.get(containerOf(n)) ?? 0, row.get(n.id)];
  const above = (a, b) => height(a)[0] < height(b)[0] || (height(a)[0] === height(b)[0] && height(a)[1] < height(b)[1]);
  const leadsTo = (n) => forward.filter((e) => e.from === n.id).map((e) => nodeById.get(e.to));
  const goesUp = (n) => leadsTo(n).length > 0 && leadsTo(n).every((t) => above(t, nodeById.get(n.attachedTo)));
  const onTop = new Map();
  for (const n of attached) if (goesUp(n)) onTop.set(n.attachedTo, (onTop.get(n.attachedTo) ?? 0) + 1);
  // The label of a boundary event lies beside its task, so the flows that turn in the gap after
  // that column do it past the label.
  const shift = new Map(attached.map((n) => [col.get(n.attachedTo), BOUNDARY_LABEL + 4]));

  const anyLanes = lanes.length > 0;
  const left = pools.length ? BAND + (anyLanes ? BAND : 0) : 0;
  const lastCol = Math.max(0, ...col.values());
  // A column gap widens to hold the label of a flow that starts beside it.
  const colX = [left + PAD];
  for (let c = 0; c < lastCol; c++) {
    const widest = Math.max(0, ...forward.filter((e) => col.get(e.from) === c).map((e) => Math.min(labelWidth(e), LABEL_MAX)));
    // A second event on top of a task is labelled to its left, clear of the flows that turn before it.
    const before = nodes.some((n) => col.get(n.id) === c + 1 && onTop.get(n.id) > 1) ? BOUNDARY_LABEL + 4 : 0;
    colX.push(colX[c] + COL + Math.max(0, widest + 46 - (COL - 2 * HALF)) + (shift.get(c) ?? 0) + before);
  }
  const width = colX[lastCol] + PAD;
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
    const cx = colX[col.get(n.id)];
    const cy = top.get(containerOf(n)) + row.get(n.id) * ROW + NODE_CY;
    return { ...n, x: cx - w / 2, y: cy - h / 2, width: w, height: h };
  });
  // Boundary events sit on their border from the task's right corner leftwards. On top, the event
  // that leads nearest takes the corner: its flow turns first, inside the others.
  const boxOf = new Map(placedNodes.map((n) => [n.id, n]));
  const perSide = new Map();
  const nearest = (n) => (goesUp(n) ? -Math.max(...leadsTo(n).map((t) => boxOf.get(t.id).y)) : 0);
  for (const n of [...attached].sort((a, b) => nearest(a) - nearest(b))) {
    const host = boxOf.get(n.attachedTo);
    const up = goesUp(n);
    const i = perSide.get(`${host.id}|${up}`) ?? 0;
    perSide.set(`${host.id}|${up}`, i + 1);
    const [w, h] = SIZE.event;
    col.set(n.id, col.get(host.id));
    // Mostly outside the border, so the task keeps its label.
    const x = host.x + host.width - (up ? 6 : 14) - w - i * BOUNDARY_PITCH;
    const y = up ? host.y - h + 10 : host.y + host.height - 10;
    // The first event is labelled to its right and the rest to their left: straight above or below,
    // the labels would sit on each other and on the flows going out.
    const labelBox = up
      ? { x: i ? x - 4 - BOUNDARY_LABEL : host.x + host.width + 4, y: i ? y : host.y - 2, width: BOUNDARY_LABEL, height: 22 }
      : { x: i ? x - 4 - BOUNDARY_LABEL : x + w + 4, y: host.y + host.height + 2 + Math.max(0, i - 1) * 24, width: BOUNDARY_LABEL, height: 22 };
    placedNodes.push({ ...n, x, y, width: w, height: h, ...(n.label?.trim() ? { labelBox } : {}) });
  }
  // Lanes keep the order they were declared in, whatever pool order they were placed in.
  const laneOrder = new Map(lanes.map((l, i) => [l.id, i]));
  placedLanes.sort((a, b) => laneOrder.get(a.id) - laneOrder.get(b.id));
  return { pools: placedPools, lanes: placedLanes, nodes: placedNodes, back, col, colX, shift };
}

// Routing: every flow tries its shapes in order of preference and takes the first that crosses
// no shape, runs over no unrelated flow and cuts across the fewest flows already drawn. Flows that leave one shape, or enter one, may share
// a trunk. A flow with no clean shape keeps its best one and is reported.
function route(diagram, placed, warnings) {
  const { edges, nodeById: sourceNodes } = index(diagram);
  const node = new Map(placed.nodes.map((n) => [n.id, n]));
  const pool = new Map(placed.pools.map((p) => [p.id, p]));
  const laneById = new Map(placed.lanes.map((l) => [l.id, l]));
  const cx = (n) => n.x + n.width / 2, cy = (n) => n.y + n.height / 2;
  const colOf = (n) => placed.col.get(n.id);
  const rowTop = (n) => cy(n) - NODE_CY;
  const gapX = (c, i) => placed.colX[c] + HALF + 12 + (placed.shift.get(c) ?? 0) + SLOT * i; // run i in the gap right of column c
  const trackY = (top, k) => top + 12 + TRACK * k;                           // run k in a row's top zone
  const SLOTS = [0, 1, 2, 3, 4], TRACKS = [0, 1, 2];

  const clean = (points) => points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  const runsOf = (points, e) => points.slice(1).map((b, i) => {
    const a = points[i], h = a[1] === b[1];
    return { h, at: h ? a[1] : a[0], lo: Math.min(h ? a[0] : a[1], h ? b[0] : b[1]), hi: Math.max(h ? a[0] : a[1], h ? b[0] : b[1]), from: e.from, to: e.to };
  });
  const drawn = [];
  const bad = (run) => {
    const [x1, x2, y1, y2] = run.h ? [run.lo, run.hi, run.at, run.at] : [run.at, run.at, run.lo, run.hi];
    if (placed.nodes.some((n) => n.id !== run.from && n.id !== run.to && x2 > n.x && x1 < n.x + n.width && y2 > n.y && y1 < n.y + n.height)) return true;
    return drawn.some((d) => d.h === run.h && d.at === run.at && d.lo < run.hi && run.lo < d.hi && d.from !== run.from && d.to !== run.to);
  };
  // How many flows already drawn a run cuts across.
  const cuts = (run) => drawn.filter((d) => d.h !== run.h && d.at > run.lo && d.at < run.hi && run.at > d.lo && run.at < d.hi).length;
  const settle = (e, candidates) => {
    let best = null;
    for (const c of candidates) {
      const points = clean(c.points);
      const runs = runsOf(points, e);
      const faults = runs.filter(bad).length;
      if (best && faults > best.faults) continue;
      const crossings = runs.reduce((n, run) => n + cuts(run), 0);
      if (!best || faults < best.faults || crossings < best.crossings) best = { points, label: c.label, faults, crossings };
      if (!faults && !crossings) break;
    }
    if (best.faults) warnings.push({ code: 'auto-layout', message: `Flow "${e.id}" has no clean route; it may cross a shape or run over another flow.`, elementId: e.id });
    drawn.push(...runsOf(best.points, e));
    return best;
  };

  function* sequence(e) {
    const a = node.get(e.from), b = node.get(e.to);
    const [ca, cb] = [colOf(a), colOf(b)];
    const w = labelWidth(e);
    const host = a.attachedTo !== undefined ? node.get(a.attachedTo) : undefined;
    if (host && cb > ca && a.y > host.y) {
      // Out of the bottom of a boundary event: straight down to the target's row, or across the top
      // zone of the row below the task and down a column gap.
      const [sx, sy, bx, by] = [cx(a), a.y + a.height, b.x, cy(b)];
      const below = rowTop(host) + ROW;
      if (by > sy) yield { points: [[sx, sy], [sx, by], [bx, by]], label: [sx + 8 + w / 2, by - 10] };
      for (const k of TRACKS) for (const i of SLOTS) {
        const [x, y] = [gapX(cb - 1, i), trackY(below, k)];
        yield { points: [[sx, sy], [sx, y], [x, y], [x, by], [bx, by]], label: [sx + 8 + w / 2, y - 7] };
      }
    }
    if (host && cb > ca && a.y < host.y && a.x + a.width + BOUNDARY_PITCH <= host.x + host.width) {
      // Out of the top of a boundary event that has another to its right: over it under the row
      // above and up a column gap, or straight up. The corner one leaves sideways like any shape.
      const [sx, sy, bx, by] = [cx(a), a.y, b.x, cy(b)];
      for (const k of TRACKS) for (const i of SLOTS) {
        const [x, y] = [gapX(cb - 1, i), rowTop(host) - 8 - TRACK * k];
        if (by < y) yield { points: [[sx, sy], [sx, y], [x, y], [x, by], [bx, by]], label: [sx + 8 + w / 2, y - 7] };
      }
      yield { points: [[sx, sy], [sx, by], [bx, by]], label: [sx + 8 + w / 2, by - 10] };
    }
    const [ax, bx, ay, by] = [a.x + a.width, b.x, cy(a), cy(b)];
    if (placed.back.has(e.id) || cb <= ca) {
      // Back around through the top zone of a row; into another row it changes row in a column gap.
      const sameRow = rowTop(a) === rowTop(b);
      for (const k of TRACKS) {
        const ya = trackY(rowTop(a), k);
        if (sameRow) yield { points: [[cx(a), a.y], [cx(a), ya], [cx(b), ya], [cx(b), b.y]], label: [cx(a) - 8 - w / 2, ya - 7] };
        else for (const i of SLOTS) for (const k2 of TRACKS) {
          const [gx, yb] = [gapX(cb, i), trackY(rowTop(b), k2)];
          yield { points: [[cx(a), a.y], [cx(a), ya], [gx, ya], [gx, yb], [cx(b), yb], [cx(b), b.y]], label: [cx(a) - 8 - w / 2, ya - 7] };
        }
      }
      // Or down the gap before the target, into its top or into its side like a flow going forward.
      if (rowTop(a) !== rowTop(b) && cb > 0) for (const k of TRACKS) for (const i of SLOTS) {
        const [ya, gx] = [trackY(rowTop(a), k), gapX(cb - 1, i)];
        for (const k2 of TRACKS) {
          const yb = trackY(rowTop(b), k2);
          yield { points: [[cx(a), a.y], [cx(a), ya], [gx, ya], [gx, yb], [cx(b), yb], [cx(b), b.y]], label: [cx(a) - 8 - w / 2, ya - 7] };
        }
        yield { points: [[cx(a), a.y], [cx(a), ya], [gx, ya], [gx, cy(b)], [b.x, cy(b)]], label: [cx(a) - 8 - w / 2, ya - 7] };
      }
      return;
    }
    if (ay === by) yield { points: [[ax, ay], [bx, by]], label: [ax + 8 + w / 2, ay - 10] };
    for (const i of SLOTS) { const x = gapX(ca, i); yield { points: [[ax, ay], [x, ay], [x, by], [bx, by]], label: [x + 6 + w / 2, by - 10] }; }
    if (cb - 1 !== ca) for (const i of SLOTS) { const x = gapX(cb - 1, i); yield { points: [[ax, ay], [x, ay], [x, by], [bx, by]], label: [ax + 8 + w / 2, ay - 10] }; }
    for (const top of new Set([rowTop(b), rowTop(a)])) for (const k of TRACKS) for (const i of SLOTS) for (const j of SLOTS) {
      const [x1, x2, y] = [gapX(ca, i), gapX(cb - 1, j), trackY(top, k)];
      yield { points: [[ax, ay], [x1, ay], [x1, y], [x2, y], [x2, by], [bx, by]], label: [(x1 + x2) / 2, y - 7] };
    }
  }

  // Message flows leave a shape through its top or bottom; several on one side spread out.
  const ports = new Map();
  for (const e of edges.filter((x) => !seq(x))) for (const id of [e.from, e.to]) if (node.has(id)) {
    const other = id === e.from ? e.to : e.from;
    const side = (node.get(other) ?? pool.get(other)).y > node.get(id).y ? 'down' : 'up';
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
  // From a shape to the edge of its participant: straight, or with a step sideways into a
  // column gap that turns in the top zone of the row it passes.
  const leave = (n, side, edgeId) => {
    const own = poolOfNode(n);
    const edgeY = side === 'down' ? own.y + own.height : own.y;
    const x = portX(n, side, edgeId);
    const startY = side === 'down' ? n.y + n.height : n.y;
    const top = side === 'down' ? rowTop(n) + ROW : rowTop(n);
    const ways = [[[x, startY], [x, edgeY]]];
    if (side === 'up' || top < edgeY) for (const i of [0, 1, 2]) for (const k of [0, 1]) {
      const [gx, y] = [gapX(colOf(n), i), trackY(top, k)];
      ways.push([[x, startY], [x, y], [gx, y], [gx, edgeY]]);
    }
    return ways;
  };
  function* message(e) {
    const a = node.get(e.from), b = node.get(e.to);
    const pa = a ? poolOfNode(a) : pool.get(e.from), pb = b ? poolOfNode(b) : pool.get(e.to);
    const down = pb.y > pa.y;
    const borderA = down ? pa.y + pa.height : pa.y, borderB = down ? pb.y : pb.y + pb.height;
    // The gap beside each participant, named by its top so two ends in one gap share its runs.
    const topA = down ? borderA : borderA - POOL_GAP, topB = down ? borderB - POOL_GAP : borderB;
    const outs = a ? leave(a, down ? 'down' : 'up', e.id) : [null];
    const ins = b ? leave(b, down ? 'up' : 'down', e.id).map((w) => [...w].reverse()) : [null];
    for (const out of outs) for (const into of ins) {
      const xA = out?.at(-1)[0], xB = into?.[0][0];
      // Where the flow crosses whatever lies between the two participants.
      const through = [...new Set([xA, xB, ...[0, 1, 2].map((i) => gapX(colOf(a ?? b), i))].filter((x) => x !== undefined))];
      for (const xm of through) for (const u of [0, 1, 2, 3]) for (const v of [0, 1, 2, 3]) {
        const [yA, yB] = [topA + 12 + 8 * u, topB + 12 + 8 * v];
        const points = out ? out.slice(0, -1) : [[xm, borderA]];
        if (out && xA !== xm) points.push([xA, yA], [xm, yA]);
        if (into && xB !== xm) points.push([xm, yB], [xB, yB]);
        if (into) points.push(...into.slice(1)); else points.push([xm, borderB]);
        const [p, q] = [points[0], points[1]];
        // An event or a gateway is named under its shape, where a flow going down starts: there the
        // label waits for the first turn of the flow, or for its far end when it runs straight.
        const named = a && down && !boundary(a) && (a.kind === 'event' || a.kind === 'gateway');
        const at = named ? [q[0], q[1] - (points.length > 2 ? 7 : 12)] : [p[0], p[1] + (q[1] > p[1] ? 12 : -12)];
        yield { points, label: [at[0] + 8 + labelWidth(e) / 2, at[1]] };
      }
    }
  }

  return edges.map((e) => {
    const { points, label } = settle(e, seq(e) ? sequence(e) : message(e));
    return { ...e, waypoints: points, ...(e.label?.trim() ? { labelAt: label } : {}) };
  });
}

// warnings: an array that receives a finding for every flow drawn without a clean route.
export function layoutBpmn(diagram, warnings = []) {
  checkAutoBpmn(diagram);
  const placed = placeBpmn(diagram);
  const { layout, ...rest } = diagram;
  const strip = ({ lane, pool, ...n }) => n;
  return {
    ...rest,
    ...(diagram.pools ? { pools: placed.pools } : {}),
    ...(diagram.lanes ? { lanes: placed.lanes } : {}),
    nodes: placed.nodes.map(strip),
    ...(diagram.edges ? { edges: route(diagram, placed, warnings) } : {}),
  };
}
