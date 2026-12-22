// BPMN compiler: draws every element exactly where the source document puts it.
// No layout and no coordinate transform; the viewBox is fitted around the content.
import { esc, renderDefinitions } from '../shared/utils.mjs';
import {
  animateAttr,
  focusEdgeAttrs,
  focusNodeAttrs,
  focusNodeTitle,
  renderDrilldownMark,
  resolveNodeDrilldowns,
  svgAccessibleText,
  svgRootAttrs,
  wrapSingleChildAnchor,
} from '../shared/svg-attrs.mjs';
import { throwDiagnosticProblems } from '../shared/diagnostics.mjs';
import { arrowheadTriangle } from '../shared/arrowhead.mjs';
import {
  annotationShape,
  clipToOutline,
  dataObjectShape,
  dataStoreShape,
  eventShape,
  gatewayShape,
  genericShape,
  groupShape,
  outlineKind,
  subprocessShape,
  taskShape,
} from './bpmn-shapes.mjs';
import { fitLabel } from './bpmn-text.mjs';
import { layoutBpmn } from './bpmn-layout.mjs';

const MARGIN = 24;
const BAND = 30;
const LABEL_FONT = 11;
const LINE_HEIGHT = 1.25;
const INNER = 6;
const ICON = 16;
const OUTER_LABEL = { width: 90, height: 40, gap: 4 };
const EXTERNAL = new Set(['event', 'gateway', 'dataObject', 'dataStore']);

const r2 = (v) => Math.round(v * 100) / 100;
const pt = ([x, y]) => `${r2(x)},${r2(y)}`;
const finitePoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const centre = (b) => [b.x + b.width / 2, b.y + b.height / 2];

function shapeFor(node) {
  const loop = node.loop ?? 'none';
  switch (node.kind) {
    case 'event': return eventShape(node, node);
    case 'task': return taskShape(node, { taskType: node.taskType, loop });
    case 'subprocess': return subprocessShape(node, { collapsed: node.collapsed ?? true, loop });
    case 'gateway': return gatewayShape(node, node.gatewayType);
    case 'dataObject': return dataObjectShape(node);
    case 'dataStore': return dataStoreShape(node);
    case 'annotation': return annotationShape(node);
    case 'group': return groupShape(node);
    case 'text': return `<rect x="${r2(node.x)}" y="${r2(node.y)}" width="${r2(node.width)}" height="${r2(node.height)}" class="bpmn-hit"/>`;
    default: return genericShape(node);
  }
}

function textLines({ lines, fontSize }, [cx, cy], attrs = 'class="t-primary"', anchor = 'middle') {
  if (!lines.length) return '';
  const lh = fontSize * LINE_HEIGHT;
  const top = cy - ((lines.length - 1) * lh) / 2 + fontSize * 0.35;
  const tspans = lines.map((line, i) => `<tspan x="${r2(cx)}" y="${r2(top + i * lh)}">${esc(line)}</tspan>`).join('');
  return `<text ${attrs} font-size="${fontSize}" text-anchor="${anchor}">${tspans}</text>`;
}

// Name shown for an element without a label (index, detail, hover), instead of its id.
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function kindName(node) {
  if (node.kind === 'gateway') return `${cap(node.gatewayType === 'eventBased' ? 'event-based' : node.gatewayType ?? 'exclusive')} gateway`;
  if (node.kind === 'event') return `${cap(node.position ?? 'intermediate')} event`;
  return { dataObject: 'Data object', dataStore: 'Data store' }[node.kind] ?? cap(node.kind);
}

// The area a node's label is fitted into, and whether it sits outside the shape.
function labelArea(node) {
  if (EXTERNAL.has(node.kind)) {
    return node.labelBox
      ?? { x: node.x + node.width / 2 - OUTER_LABEL.width / 2, y: node.y + node.height + OUTER_LABEL.gap, width: OUTER_LABEL.width, height: OUTER_LABEL.height };
  }
  if (node.kind === 'group' || (node.kind === 'subprocess' && node.collapsed === false)) {
    return { x: node.x + INNER, y: node.y + INNER, width: node.width - 2 * INNER, height: Math.min(node.height - 2 * INNER, 2 * LABEL_FONT * LINE_HEIGHT) };
  }
  const icon = node.kind === 'task' && node.taskType && node.taskType !== 'none' ? ICON : 0;
  const marker = (node.kind === 'subprocess' && node.collapsed !== false) || (node.loop && node.loop !== 'none') ? ICON : 0;
  return { x: node.x + INNER, y: node.y + INNER + icon, width: node.width - 2 * INNER, height: node.height - 2 * INNER - icon - marker };
}

function renderLabel(node, warnings) {
  if (!node.label?.trim()) return '';
  const area = labelArea(node);
  const fit = fitLabel({ text: node.label, width: Math.max(0, area.width), height: Math.max(0, area.height), preferred: LABEL_FONT, paragraphs: node.kind === 'text' });
  if (fit.truncated) warnings.push({ code: 'label-truncated', message: `Label of "${node.id}" does not fit its box and was shortened; the full text stays in the element detail.`, elementId: node.id });
  // Outside labels and text blocks start at the top of their box, as Bizagi draws them (its label box often overlaps the shape).
  const top = area.y + (fit.lines.length * fit.fontSize * LINE_HEIGHT) / 2;
  if (node.kind === 'text') return textLines(fit, [area.x, top], 'data-node-label="" class="t-primary"', 'start');
  // Outside labels get a halo so a flow passing underneath does not run through the text.
  if (EXTERNAL.has(node.kind)) return textLines(fit, [area.x + area.width / 2, top], 'data-node-label="" class="t-primary bpmn-halo"');
  return textLines(fit, centre(area), 'data-node-label="" class="t-primary"');
}

// Flows the viewer's ambient trace runs along; data links and annotations stay still.
const FLOW_KINDS = new Set(['sequence', 'message']);

// Breadth-first order from the elements nothing flows into (the start events), so the
// trace enters each element in process order and splits at every gateway.
function flowSteps(edges) {
  const flows = edges.filter((e) => FLOW_KINDS.has(e.kind));
  const targets = new Set(flows.map((e) => e.to));
  const steps = new Map();
  const queue = [];
  const visit = (id, step) => { if (!steps.has(id)) { steps.set(id, step); queue.push(id); } };
  for (const e of flows) if (!targets.has(e.from)) visit(e.from, 0);
  for (let i = 0; i < queue.length; i += 1) {
    for (const e of flows) if (e.from === queue[i]) visit(e.to, steps.get(queue[i]) + 1);
  }
  // A loop nothing enters still animates, from the start of the cycle.
  for (const e of flows) { visit(e.from, 0); visit(e.to, 0); }
  return steps;
}

function renderNode(node, locale, warnings, motion, lane) {
  const label = node.label?.trim() ? node.label : kindName(node);
  const drilldowns = resolveNodeDrilldowns(node);
  const passport = { kind: node.kind, drilldowns };
  const mark = drilldowns.length ? `\n          ${renderDrilldownMark(node)}` : '';
  // The Viewer filters by lane: a step names the one it sits in. A lane with no name is not offered.
  const inLane = lane?.label?.trim() ? ` data-node-lane="${esc(lane.id)}" data-node-lane-label="${esc(lane.label.trim())}"` : '';
  return wrapSingleChildAnchor(`        <g ${focusNodeAttrs(node.id, label, passport, locale)} data-bpmn-kind="${esc(node.kind)}"${inLane}>
          ${focusNodeTitle(label, passport)}
          ${motion.steps.has(node.id) ? `<g${animateAttr(motion.meta, 'node', motion.steps.get(node.id))}>${shapeFor(node)}</g>` : shapeFor(node)}
          ${renderLabel(node, warnings)}${mark}
        </g>`, drilldowns);
}

// Pools and lanes: a title band on the left with the title turned -90°; a collapsed pool is a titled bar.
// A pool's band reaches to where its lanes start; their own edge then draws the divider.
function renderContainer(box, kind, { band = BAND, divider = true } = {}) {
  const rect = `<rect x="${r2(box.x)}" y="${r2(box.y)}" width="${r2(box.width)}" height="${r2(box.height)}" class="bpmn-${kind}" stroke-width="1.25"/>`;
  // The name band's own fill; a collapsed pool is all band. Transparent unless a style paints it.
  const bandFill = `<rect x="${r2(box.x)}" y="${r2(box.y)}" width="${r2(box.collapsed ? box.width : band)}" height="${r2(box.height)}" class="bpmn-band-fill"/>`;
  const fit = fitLabel({ text: box.label, width: box.collapsed ? box.width - 2 * INNER : box.height - 2 * INNER, height: box.collapsed ? box.height - 2 * INNER : band - INNER, preferred: 12 });
  if (box.collapsed) return `        <g data-bpmn-${kind}="${esc(box.id)}">${rect}${bandFill}${textLines(fit, centre(box))}</g>`;
  const [bx, by] = [box.x + band / 2, box.y + box.height / 2];
  const line = divider ? `<path d="M${pt([box.x + band, box.y])}V${r2(box.y + box.height)}" class="bpmn-band" stroke-width="1"/>` : '';
  const title = fit.lines.length ? `<g transform="rotate(-90 ${r2(bx)} ${r2(by)})">${textLines(fit, [bx, by])}</g>` : '';
  return `        <g data-bpmn-${kind}="${esc(box.id)}">${rect}${bandFill}${line}${title}</g>`;
}

// Phases are drawn over pools and lanes, outline only, so the pool fill does not wash them out.
function renderMilestone(m) {
  const fit = fitLabel({ text: m.label, width: m.width - 2 * INNER, height: Math.min(m.height, 2 * 12 * LINE_HEIGHT), preferred: 12 });
  return `        <g data-bpmn-milestone="${esc(m.id)}"><rect x="${r2(m.x)}" y="${r2(m.y)}" width="${r2(m.width)}" height="${r2(m.height)}" class="bpmn-lane" stroke-width="1"/>${textLines(fit, [m.x + m.width / 2, m.y + Math.min(m.height, 30) / 2])}</g>`;
}

// Polyline through every point with each corner rounded (radius 6, at most half of either adjacent segment).
function roundedPath(points) {
  let d = `M${pt(points[0])}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = Math.min(6, l1 / 2, l2 / 2);
    if (!r) { d += `L${pt(b)}`; continue; }
    const p = [b[0] - ((b[0] - a[0]) / l1) * r, b[1] - ((b[1] - a[1]) / l1) * r];
    const q = [b[0] + ((c[0] - b[0]) / l2) * r, b[1] + ((c[1] - b[1]) / l2) * r];
    d += `L${pt(p)}Q${pt(b)} ${pt(q)}`;
  }
  return `${d}L${pt(points.at(-1))}`;
}

// Unit direction of the first segment with length, walking from one end.
function direction(points, fromEnd) {
  const list = fromEnd ? [...points].reverse() : points;
  for (let i = 1; i < list.length; i += 1) {
    const dx = list[0][0] - list[i][0], dy = list[0][1] - list[i][1];
    const len = Math.hypot(dx, dy);
    if (len) return { tip: list[0], u: [dx / len, dy / len] }; // u points outwards, towards the end point
  }
  return null;
}

function headAt(points, cls) {
  const dir = direction(points, true);
  if (!dir) return '';
  const { tip, u } = dir;
  const head = arrowheadTriangle([tip[0] - u[0], tip[1] - u[1]], [tip[0] - 10 * u[0], tip[1] - 10 * u[1]], 1);
  const p = head.points.map(pt).join(' ');
  return cls === 'open' ? `<path d="M${head.points.map(pt).join('L')}" class="a-default" stroke-width="1.25" stroke-linejoin="round"/>` : `<polygon points="${p}" class="${cls}" stroke-width="1.25" stroke-linejoin="round"/>`;
}

function startMark(points, edge) {
  const dir = direction(points, false);
  if (!dir) return '';
  const [x, y] = dir.tip;
  const u = [-dir.u[0], -dir.u[1]]; // along the edge
  const n = [-u[1], u[0]];
  const at = (s, t) => [x + u[0] * s + n[0] * t, y + u[1] * s + n[1] * t];
  if (edge.kind === 'message') return `<circle cx="${r2(x + u[0] * 4)}" cy="${r2(y + u[1] * 4)}" r="4" class="bpmn-head-hollow" stroke-width="1.25"/>`;
  if (edge.kind !== 'sequence') return '';
  if (edge.conditional) return `<polygon points="${[at(0, 0), at(6, 4), at(12, 0), at(6, -4)].map(pt).join(' ')}" class="bpmn-head-hollow" stroke-width="1.25"/>`;
  if (edge.default) return `<path d="M${pt(at(5, 5))}L${pt(at(11, -5))}" class="a-default" stroke-width="1.5"/>`;
  return '';
}

function edgeLabel(edge, points) {
  if (!edge.label?.trim()) return '';
  let at = finitePoint(edge.labelAt) ? edge.labelAt : null;
  let anchor = 'middle';
  if (!at) {
    const i = Math.floor(points.length / 2); // the middle segment
    const [a, b] = [points[i - 1], points[i]];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const horizontal = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
    at = horizontal ? [mid[0], mid[1] - 10] : [mid[0] + 6, mid[1]];
    anchor = horizontal ? 'middle' : 'start';
  }
  return `        <text data-bpmn-edge-label="${esc(edge.id)}" x="${r2(at[0])}" y="${r2(at[1] + 3.5)}" class="t-edge-default bpmn-edge-label" font-size="10" text-anchor="${anchor}">${esc(edge.label)}</text>`;
}

const EDGE_STYLE = {
  sequence: { cls: 'a-default', dash: '', head: 'm-default' },
  message: { cls: 'a-default', dash: '6 4', head: 'bpmn-head-hollow' },
  association: { cls: 'a-default', dash: '2 3', head: null },
  dataAssociation: { cls: 'a-default', dash: '2 3', head: 'open' },
};

// With pools present only the process itself is drawn: an element outside every pool and lane
// (a legend, a title block, sample shapes) is left out unless an edge links it to one inside.
function processNodes(nodes, containers, edges) {
  if (!containers.length) return nodes;
  const within = (n) => { const [x, y] = centre(n); return containers.some((b) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height); };
  const inside = new Set([...containers.map((b) => b.id), ...nodes.filter(within).map((n) => n.id)]);
  const linked = new Set(edges.flatMap((e) => (inside.has(e.from) ? [e.to] : inside.has(e.to) ? [e.from] : [])));
  return nodes.filter((n) => inside.has(n.id) || linked.has(n.id));
}

export function compileBpmn({ diagram, marginX = MARGIN, marginTop = MARGIN }) {
  // A coordinate-free document is laid out first; one with coordinates is drawn as it is.
  const layoutWarnings = [];
  if (diagram.layout === 'auto') diagram = layoutBpmn(diagram, layoutWarnings);
  const meta = diagram.meta ?? {};
  let nodes = diagram.nodes ?? [];
  const pools = diagram.pools ?? [];
  const lanes = diagram.lanes ?? [];
  const milestones = diagram.milestones ?? [];
  const edges = diagram.edges ?? [];
  const warnings = [...layoutWarnings];

  const poolIds = new Set(pools.map((p) => p.id));
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const problems = [
    ...lanes.filter((l) => !poolIds.has(l.pool)).map((l) => `Lane "${l.id}" names pool "${l.pool}", which is not declared.`),
    ...nodes.filter((n) => n.attachedTo !== undefined && !nodeById.has(n.attachedTo)).map((n) => `Event "${n.id}" is attached to "${n.attachedTo}", which is not declared.`),
  ];
  if (problems.length) throwDiagnosticProblems('BPMN validation failed', problems, { code: 'bpmn/broken-reference', subject: { diagramType: 'bpmn' } });
  const shown = processNodes(nodes, [...pools, ...lanes], edges);
  const hidden = new Set(nodes.filter((n) => !shown.includes(n)).map((n) => n.id));
  if (hidden.size) nodes = shown;

  // Edge endpoints may be nodes or containers (a message flow can end on a pool).
  const endpoint = new Map([...pools, ...lanes].map((b) => [b.id, { box: b, kind: 'rect' }]));
  for (const n of nodes) endpoint.set(n.id, { box: n, kind: outlineKind(n) });

  const motion = { meta, steps: flowSteps(edges) };
  const routed = [];
  for (const edge of edges) {
    if (hidden.has(edge.from) || hidden.has(edge.to)) continue;
    const from = endpoint.get(edge.from), to = endpoint.get(edge.to);
    if (!from || !to) {
      warnings.push({ code: 'bad-edge', message: `Edge "${edge.id}" names a missing endpoint ("${!from ? edge.from : edge.to}") and was not drawn.`, elementId: edge.id });
      continue;
    }
    let points;
    if (Array.isArray(edge.waypoints) && edge.waypoints.length >= 2 && edge.waypoints.every(finitePoint)) {
      points = edge.waypoints.map((p) => [...p]);
      points[0] = clipToOutline(from.kind, from.box, points[0], points[1]);
      points[points.length - 1] = clipToOutline(to.kind, to.box, points.at(-1), points.at(-2));
    } else {
      warnings.push({ code: 'bad-edge', message: `Edge "${edge.id}" has no usable waypoints; drawn as a straight line between its endpoints.`, elementId: edge.id });
      const [a, b] = [centre(from.box), centre(to.box)];
      points = [clipToOutline(from.kind, from.box, a, b), clipToOutline(to.kind, to.box, b, a)];
    }
    routed.push({ edge, points });
  }

  const renderEdge = ({ edge, points }, index) => {
    const style = EDGE_STYLE[edge.kind] ?? EDGE_STYLE.sequence;
    const dash = style.dash ? ` stroke-dasharray="${style.dash}"` : '';
    // The relay reads the endpoints from the animated path itself.
    const trace = FLOW_KINDS.has(edge.kind)
      ? ` data-composition-edge-from="${esc(edge.from)}" data-composition-edge-to="${esc(edge.to)}"${animateAttr(meta, 'edge', motion.steps.get(edge.from))}`
      : '';
    return `        <g ${focusEdgeAttrs(edge.from, edge.to, edge.label, index, edge.id)} data-bpmn-edge="${esc(edge.kind)}">
          <path d="${roundedPath(points)}" class="${style.cls}"${trace} stroke-width="1.5"${dash} fill="none"/>
          ${startMark(points, edge)}${style.head ? headAt(points, style.head) : ''}
        </g>`;
  };

  // Bounds of everything drawn, including outside labels and edge points.
  const boxes = [...pools, ...lanes, ...milestones, ...nodes, ...nodes.filter((n) => n.label?.trim() && EXTERNAL.has(n.kind)).map(labelArea)];
  const xs = [...boxes.flatMap((b) => [b.x, b.x + b.width]), ...routed.flatMap(({ points }) => points.map((p) => p[0]))];
  const ys = [...boxes.flatMap((b) => [b.y, b.y + b.height]), ...routed.flatMap(({ points }) => points.map((p) => p[1]))];
  const viewBox = xs.length
    ? [r2(Math.min(...xs) - marginX), r2(Math.min(...ys) - marginTop), r2(Math.max(...xs) - Math.min(...xs) + 2 * marginX), r2(Math.max(...ys) - Math.min(...ys) + marginTop + MARGIN)]
    : [0, 0, 2 * MARGIN, 2 * MARGIN];

  const locale = meta.locale;
  const isGroup = (n) => n.kind === 'group';
  const isBoundary = (n) => n.attachedTo !== undefined;
  const layer = (name, body) => `        <!-- ${name} -->\n${body}`;
  // An imported step carries no lane of its own, so the lane is the one drawn around its centre.
  const laneOf = (n) => {
    const [cx, cy] = centre(n);
    return lanes.find((l) => cx >= l.x && cx <= l.x + l.width && cy >= l.y && cy <= l.y + l.height);
  };
  const drawNode = (n) => renderNode(n, locale, warnings, motion, laneOf(n));
  const poolStyle = (pool) => {
    const own = lanes.filter((l) => l.pool === pool.id);
    const band = own.length ? Math.min(...own.map((l) => l.x - pool.x)) : 0;
    return { band: band >= 12 ? band : BAND, divider: !own.length };
  };
  const svg = `      <svg viewBox="${viewBox.join(' ')}" ${svgRootAttrs(meta)} data-diagram-type="bpmn" data-bpmn-ui="" data-node-outline="off">
${svgAccessibleText(meta, 'bpmn')}
${renderDefinitions()}
        <style>
          svg[data-bpmn-ui] .bpmn-pool, svg[data-bpmn-ui] .bpmn-lane { fill: var(--lane-fill); stroke: var(--lane-stroke); }
          svg[data-bpmn-ui] .bpmn-lane { fill: none; }
          svg[data-bpmn-ui] .bpmn-band { stroke: var(--lane-stroke); fill: none; }
          svg[data-bpmn-ui] .bpmn-head-hollow { fill: var(--mask); stroke: var(--arrow); }
          svg[data-bpmn-ui] .bpmn-hit { fill: transparent; stroke: none; }
          svg[data-bpmn-ui] :is(.bpmn-edge-label, .bpmn-halo) { paint-order: stroke; stroke: var(--mask); stroke-width: 3px; stroke-linejoin: round; }
          svg[data-bpmn-ui] .bpmn-glyph { fill: none; stroke: var(--glyph, var(--arrow)); stroke-linecap: round; stroke-linejoin: round; }
          svg[data-bpmn-ui] .bpmn-glyph .k { fill: var(--glyph, var(--text)); stroke: var(--glyph, var(--text)); }
          svg[data-bpmn-ui] .bpmn-glyph .kl { stroke: var(--glyph-bg, var(--mask)); }
          svg[data-bpmn-ui] .bpmn-band-fill { fill: none; stroke: none; }
          svg[data-bpmn-ui][data-preset="biz"] .bpmn-pool { fill: none; }
          svg[data-bpmn-ui][data-preset="biz"] .bpmn-band-fill { fill: var(--lane-fill); }
          svg[data-bpmn-ui][data-preset="biz"] .bpmn-glyph[data-tone="frontend"] { --glyph: var(--frontend-stroke); --glyph-bg: var(--frontend-fill); }
          svg[data-bpmn-ui][data-preset="biz"] .bpmn-glyph[data-tone="backend"] { --glyph: var(--backend-stroke); --glyph-bg: var(--backend-fill); }
          svg[data-bpmn-ui][data-preset="biz"] .bpmn-glyph[data-tone="cloud"] { --glyph: var(--cloud-stroke); --glyph-bg: var(--cloud-fill); }
          svg[data-bpmn-ui][data-preset="biz"] .bpmn-glyph[data-tone="messagebus"] { --glyph: var(--messagebus-stroke); --glyph-bg: var(--messagebus-fill); }
          svg[data-bpmn-ui][data-preset="biz"] .bpmn-glyph[data-tone="security"] { --glyph: var(--security-stroke); --glyph-bg: var(--security-fill); }
          svg[data-bpmn-ui][data-preset="biz"] [data-bpmn-kind="event"] ellipse.a-default { stroke: var(--messagebus-stroke); }
          svg[data-bpmn-ui][data-preset="biz"] text { font-family: -apple-system, "Inter", "Segoe UI", sans-serif; }
          svg[data-bpmn-ui][data-preset="biz"] [data-bpmn-pool] text { font-weight: 600; }
        </style>
${layer('Pools', pools.map((p) => renderContainer(p, 'pool', poolStyle(p))).join('\n'))}
${layer('Lanes', lanes.map((l) => renderContainer(l, 'lane')).join('\n'))}
${layer('Milestones', milestones.map(renderMilestone).join('\n'))}
${layer('Groups', nodes.filter(isGroup).map(drawNode).join('\n'))}
${layer('Edges', routed.map(renderEdge).join('\n'))}
${layer('Nodes', nodes.filter((n) => !isGroup(n) && !isBoundary(n)).map(drawNode).join('\n'))}
${layer('Boundary events', nodes.filter(isBoundary).map(drawNode).join('\n'))}
${layer('Edge labels', routed.map(({ edge, points }) => edgeLabel(edge, points)).filter(Boolean).join('\n'))}
      </svg>`;

  return {
    ok: true,
    diagram,
    svg,
    receipt: {
      viewBox,
      nodes: nodes.map(({ id, kind, x, y, width, height }) => ({ id, kind, x, y, width, height })),
      edges: routed.map(({ edge, points }) => ({ id: edge.id, kind: edge.kind, points })),
    },
    warnings,
  };
}
