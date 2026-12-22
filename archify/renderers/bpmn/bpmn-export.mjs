// Beta: writes a compiled BPMN diagram as BPMN 2.0 XML, with the drawing (BPMN DI) other tools need to open it.
// It takes what compileBpmn drew, so the file and the page show the same elements in the same places.
import { textUnits } from '../shared/utils.mjs';

const TASK = { user: 'userTask', manual: 'manualTask', service: 'serviceTask', send: 'sendTask', receive: 'receiveTask', script: 'scriptTask', businessRule: 'businessRuleTask' };
const GATEWAY = { exclusive: 'exclusiveGateway', parallel: 'parallelGateway', inclusive: 'inclusiveGateway', eventBased: 'eventBasedGateway', complex: 'complexGateway' };
const TRIGGER = { message: ['message'], timer: ['timer'], link: ['link'], terminate: ['terminate'], error: ['error'], signal: ['signal'], conditional: ['conditional'], escalation: ['escalation'], compensation: ['compensate'], cancel: ['cancel'], multiple: ['message', 'signal'] };
const ACTIVITY = new Set(['task', 'subprocess', 'generic']);
const FLOW_NODE = new Set([...ACTIVITY, 'event', 'gateway']);
const DATA = new Set(['dataObject', 'dataStore']);
const ARTIFACT = new Set(['annotation', 'text', 'group']);

const r2 = (v) => Math.round(v * 100) / 100;
const area = (b) => b.width * b.height;
const smallest = (boxes) => boxes.reduce((best, b) => (!best || area(b) < area(best) ? b : best), undefined);
const around = (b, node) => { const [x, y] = [node.x + node.width / 2, node.y + node.height / 2]; return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height; };
const holds = (b, node) => b !== node && area(b) > area(node) && node.x >= b.x && node.y >= b.y && node.x + node.width <= b.x + b.width && node.y + node.height <= b.y + b.height;

// Characters XML 1.0 cannot carry are dropped; line breaks survive as references, also inside attributes.
const xml = (value) => String(value).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"\t\n\r]/g, (c) => `&#${c.charCodeAt(0)};`);
function el(name, attrs = {}, ...children) {
  const open = `${name}${Object.entries(attrs).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => ` ${k}="${xml(v)}"`).join('')}`;
  const body = children.flat(Infinity).filter(Boolean);
  return body.length ? `<${open}>\n${body.join('\n').replace(/^/gm, '  ')}\n</${name}>` : `<${open} />`;
}
const text = (name, value) => `<${name}>${xml(value)}</${name}>`;
const bounds = (b) => el('dc:Bounds', { x: r2(b.x), y: r2(b.y), width: r2(b.width), height: r2(b.height) });

// Ids must be unique XML names. The "Id_" prefix is the one Bizagi uses, and the importer takes it off again.
function idMaker() {
  const used = new Set();
  return (raw) => {
    const plain = String(raw).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9_.-]/g, '_');
    const base = /^[A-Za-z_]/.test(plain) ? plain : `Id_${plain}`;
    let id = base;
    for (let n = 2; used.has(id); n += 1) id = `${base}_${n}`;
    used.add(id);
    return id;
  };
}

/** @returns {{ xml: string, warnings: { code: string, message: string, elementId: string }[] }} */
export function exportBpmnXml({ diagram, receipt }) {
  const warnings = [];
  const warn = (code, message, elementId) => warnings.push({ code, message, elementId });
  const title = diagram.meta.title;
  const pools = diagram.pools ?? [];
  const lanes = diagram.lanes ?? [];
  const drawn = new Set(receipt.nodes.map((n) => n.id));
  const nodes = [
    ...diagram.nodes.filter((n) => drawn.has(n.id)),
    // BPMN has no phases: each one travels as a named group in the same place.
    ...(diagram.milestones ?? []).map((m) => ({ ...m, kind: 'group' })),
  ];
  const declared = new Map((diagram.edges ?? []).map((e) => [e.id, e]));
  const edges = receipt.edges.map(({ id, points }) => ({ ...declared.get(id), points }));

  const makeId = idMaker();
  const ids = new Map();
  for (const item of [...pools, ...lanes, ...nodes, ...edges]) ids.set(item, makeId(item.id));
  const idOf = (item) => ids.get(item);
  const poolById = new Map(pools.map((p) => [p.id, p]));
  // Flows end on nodes or pools; BPMN has no flow to a lane, so its pool stands in.
  const ends = new Map([...pools.map((p) => [p.id, p]), ...lanes.map((l) => [l.id, poolById.get(l.pool)]), ...nodes.map((n) => [n.id, n])]);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // --- Where each element belongs: an expanded sub-process, the process of its pool, or the only process.
  const scope = (owner, name) => ({ owner, name, id: undefined, flow: [], artifacts: [] });
  const open = pools.filter((p) => !p.collapsed || nodes.some((n) => FLOW_NODE.has(n.kind) && around(p, n)));
  const processes = open.map((p) => scope(p, p.label));
  if (!processes.length) processes.push(scope(null, title));
  const processOf = new Map(processes.map((p) => [p.owner, p]));
  const expanded = new Map(nodes.filter((n) => n.kind === 'subprocess' && n.collapsed === false).map((n) => [n, scope(n)]));
  const hostOf = (n) => { const host = nodeById.get(n.attachedTo); return host && ACTIVITY.has(host.kind) ? host : undefined; };
  const placed = (n) => {
    const at = hostOf(n) ?? n;
    const sub = smallest([...expanded.keys()].filter((s) => holds(s, at)));
    return sub ? expanded.get(sub) : processOf.get(pools.length ? open.find((p) => around(p, at)) : null);
  };
  // An element drawn outside every pool goes with whatever it is linked to.
  const linked = (n) => edges.filter((e) => e.kind !== 'message').map((e) => (e.from === n.id ? e.to : e.to === n.id ? e.from : null))
    .map((id) => nodeById.get(id)).filter(Boolean).map(placed).find(Boolean);
  const home = new Map(nodes.map((n) => [n, placed(n) ?? linked(n) ?? processes[0]]));
  const processFor = (n) => { let s = home.get(n); while (s?.owner && expanded.has(s.owner)) s = home.get(s.owner); return s; };

  // --- Flows, first: elements list the ones that enter and leave them.
  const collaboration = { messages: [], artifacts: [] };
  const dataLinks = new Map();
  const defaults = new Map();
  const incoming = new Map(), outgoing = new Map();
  const push = (map, key, value) => map.set(key, [...(map.get(key) ?? []), value]);
  const canSend = (item) => poolById.get(item.id) === item || (FLOW_NODE.has(item.kind) && item.kind !== 'gateway');
  const catches = (n) => ACTIVITY.has(n.kind) || (n.kind === 'event' && n.position !== 'end' && !throwing(n));
  const takes = (n) => ACTIVITY.has(n.kind) || (n.kind === 'event' && (n.position === 'end' || throwing(n)));
  const association = (e, from, to, direction) => {
    const [a, b] = [home.get(from), home.get(to)];
    const target = a && a === b ? a : pools.length ? collaboration : processes[0];
    target.artifacts.push(el('bpmn:association', { id: idOf(e), associationDirection: direction, sourceRef: idOf(from), targetRef: idOf(to) }));
  };
  for (const e of edges) {
    const from = ends.get(e.from), to = ends.get(e.to);
    const attrs = { id: idOf(e), name: e.label, sourceRef: idOf(from), targetRef: idOf(to) };
    const steps = FLOW_NODE.has(from.kind) && FLOW_NODE.has(to.kind);
    if (e.kind === 'sequence' && steps && processFor(from) === processFor(to)) {
      push(outgoing, from, idOf(e));
      push(incoming, to, idOf(e));
      if (e.default && (ACTIVITY.has(from.kind) || ['exclusive', 'inclusive', 'complex'].includes(from.gatewayType))) defaults.set(from, idOf(e));
      home.get(from).flow.push(el('bpmn:sequenceFlow', attrs, e.conditional && el('bpmn:conditionExpression', { 'xsi:type': 'bpmn:tFormalExpression' })));
    } else if ((e.kind === 'message' || e.kind === 'sequence') && pools.length && canSend(from) && canSend(to)) {
      if (e.kind === 'sequence') warn('flow-changed', `Flow "${e.id}" joins two participants; BPMN only allows a message flow there, so it was written as one.`, e.id);
      collaboration.messages.push(el('bpmn:messageFlow', attrs));
    } else if (e.kind === 'dataAssociation' && DATA.has(from.kind) && takes(to)) push(dataLinks, to, { e, data: from, input: true });
    else if (e.kind === 'dataAssociation' && DATA.has(to.kind) && catches(from)) push(dataLinks, from, { e, data: to, input: false });
    else {
      if (e.kind === 'sequence' || e.kind === 'message') warn('flow-changed', `Flow "${e.id}" joins elements BPMN does not allow a ${e.kind} flow between; it was written as an association.`, e.id);
      association(e, from, to, e.kind === 'association' ? undefined : 'One');
    }
  }

  // --- Elements.
  const categories = [];
  const dataAssociations = (n) => {
    const links = dataLinks.get(n) ?? [];
    const inputs = links.filter((l) => l.input);
    // BPMN wants the activity's end to be one of its own data slots; this is the placeholder bpmn.io writes.
    const slot = inputs.length ? makeId(`Property_${idOf(n)}`) : null;
    return [
      slot && el('bpmn:property', { id: slot, name: '__targetRef_placeholder' }),
      inputs.map(({ e, data }) => el('bpmn:dataInputAssociation', { id: idOf(e) }, text('bpmn:sourceRef', idOf(data)), text('bpmn:targetRef', slot))),
      links.filter((l) => !l.input).map(({ e, data }) => el('bpmn:dataOutputAssociation', { id: idOf(e) }, text('bpmn:targetRef', idOf(data)))),
    ];
  };
  const loops = (n) => (n.loop === 'standard' ? el('bpmn:standardLoopCharacteristics')
    : n.loop === 'multiParallel' || n.loop === 'multiSequential' ? el('bpmn:multiInstanceLoopCharacteristics', { isSequential: n.loop === 'multiSequential' ? 'true' : undefined }) : null);
  const definitions = (n) => (TRIGGER[n.trigger] ?? []).map((type) => el(`bpmn:${type}EventDefinition`,
    { id: makeId(`${type}EventDefinition_${idOf(n)}`), name: type === 'link' ? n.label?.trim() || idOf(n) : undefined },
    type === 'conditional' && el('bpmn:condition', { 'xsi:type': 'bpmn:tFormalExpression' })));

  const elementOf = (n) => {
    const attrs = { id: idOf(n), name: n.label };
    const docs = n.explanation?.trim() && text('bpmn:documentation', n.explanation);
    const flows = [(incoming.get(n) ?? []).map((id) => text('bpmn:incoming', id)), (outgoing.get(n) ?? []).map((id) => text('bpmn:outgoing', id))];
    switch (n.kind) {
      case 'event': {
        const host = hostOf(n);
        if (n.trigger === 'multiple') warn('trigger-changed', `Event "${n.id}" has several triggers that the diagram does not name; it was written with a message and a signal.`, n.id);
        const type = n.position === 'start' ? 'startEvent' : n.position === 'end' ? 'endEvent' : host ? 'boundaryEvent' : throwing(n) ? 'intermediateThrowEvent' : 'intermediateCatchEvent';
        if (host) Object.assign(attrs, { attachedToRef: idOf(host), cancelActivity: n.interrupting === false ? 'false' : undefined });
        return el(`bpmn:${type}`, attrs, docs, flows, dataAssociations(n), definitions(n));
      }
      case 'gateway': return el(`bpmn:${GATEWAY[n.gatewayType]}`, { ...attrs, default: defaults.get(n) }, docs, flows);
      case 'subprocess': {
        const inner = expanded.get(n);
        return el('bpmn:subProcess', { ...attrs, default: defaults.get(n) }, docs, flows, dataAssociations(n), loops(n), inner?.flow, inner?.artifacts);
      }
      case 'dataObject': {
        const object = makeId(`DataObject_${idOf(n)}`);
        return [el('bpmn:dataObjectReference', { ...attrs, dataObjectRef: object }, docs), el('bpmn:dataObject', { id: object })];
      }
      case 'dataStore': return el('bpmn:dataStoreReference', attrs, docs);
      case 'annotation':
      case 'text': return el('bpmn:textAnnotation', { id: attrs.id }, docs, text('bpmn:text', n.label ?? ''));
      case 'group': {
        const value = n.label?.trim() && makeId(`CategoryValue_${idOf(n)}`);
        if (value) categories.push(el('bpmn:category', { id: makeId(`Category_${idOf(n)}`) }, el('bpmn:categoryValue', { id: value, value: n.label })));
        return el('bpmn:group', { id: attrs.id, categoryValueRef: value || undefined }, docs);
      }
      default: return el(`bpmn:${TASK[n.taskType] ?? 'task'}`, { ...attrs, default: defaults.get(n) }, docs, flows, dataAssociations(n), loops(n));
    }
  };
  // Smallest first: a sub-process is written once everything inside it is.
  for (const n of [...nodes].sort((a, b) => area(a) - area(b))) {
    const artifact = ARTIFACT.has(n.kind);
    (artifact ? home.get(n).artifacts : home.get(n).flow).push(...[elementOf(n)].flat());
  }

  // --- Lanes list the steps drawn in them; a lane inside another one goes in its child set.
  const laneFor = (n) => smallest(lanes.filter((l) => around(l, hostOf(n) ?? n)));
  const laneSet = (pool, parent, tag) => {
    const parentOf = (l) => smallest(lanes.filter((o) => o.pool === l.pool && holds(o, l)));
    const own = lanes.filter((l) => l.pool === pool.id && parentOf(l) === parent);
    if (!own.length) return null;
    return el(tag, { id: makeId(`LaneSet_${idOf(parent ?? pool)}`) }, own.map((l) => el('bpmn:lane', { id: idOf(l), name: l.label },
      nodes.filter((n) => FLOW_NODE.has(n.kind) && home.get(n) === processOf.get(pool) && laneFor(n) === l).map((n) => text('bpmn:flowNodeRef', idOf(n))),
      laneSet(pool, l, 'bpmn:childLaneSet'))));
  };
  const processXml = processes.map((p) => {
    p.id = makeId(`Process_${p.owner ? idOf(p.owner) : '1'}`);
    return el('bpmn:process', { id: p.id, name: p.name, isExecutable: 'false' }, p.owner && laneSet(p.owner, undefined, 'bpmn:laneSet'), p.flow, p.artifacts);
  });
  const collaborationId = pools.length ? makeId('Collaboration_1') : null;
  const collaborationXml = collaborationId && el('bpmn:collaboration', { id: collaborationId, name: title },
    pools.map((p) => el('bpmn:participant', { id: idOf(p), name: p.label, processRef: processOf.get(p)?.id })), collaboration.messages, collaboration.artifacts);

  // --- The drawing.
  const shape = (item, attrs, label) => el('bpmndi:BPMNShape', { id: makeId(`${idOf(item)}_di`), bpmnElement: idOf(item), ...attrs }, bounds(item), label && el('bpmndi:BPMNLabel', {}, bounds(label)));
  const edgeLabel = (e) => {
    if (!e.label?.trim() || !e.labelAt) return null;
    // Roomy on purpose: other tools set the label in their own font and break a word that does not fit.
    const width = textUnits(e.label) * 8 + 10;
    return el('bpmndi:BPMNLabel', {}, bounds({ x: e.labelAt[0] - width / 2, y: e.labelAt[1] - 7, width, height: 14 }));
  };
  const plane = el('bpmndi:BPMNPlane', { id: makeId('BPMNPlane_1'), bpmnElement: collaborationId ?? processes[0].id },
    pools.map((p) => shape(p, { isHorizontal: 'true' })),
    lanes.map((l) => shape(l, { isHorizontal: 'true' })),
    nodes.map((n) => shape(n, n.kind === 'subprocess' ? { isExpanded: String(n.collapsed === false) } : {}, n.label?.trim() ? n.labelBox : null)),
    edges.map((e) => el('bpmndi:BPMNEdge', { id: makeId(`${idOf(e)}_di`), bpmnElement: idOf(e) }, e.points.map(([x, y]) => el('di:waypoint', { x: r2(x), y: r2(y) })), edgeLabel(e))));

  const root = el('bpmn:definitions', {
    'xmlns:bpmn': 'http://www.omg.org/spec/BPMN/20100524/MODEL',
    'xmlns:bpmndi': 'http://www.omg.org/spec/BPMN/20100524/DI',
    'xmlns:dc': 'http://www.omg.org/spec/DD/20100524/DC',
    'xmlns:di': 'http://www.omg.org/spec/DD/20100524/DI',
    'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    id: makeId('Definitions_1'),
    targetNamespace: 'https://github.com/emmanuelbarturen/processy',
    exporter: 'Processy (beta)',
  }, collaborationXml, processXml, categories, el('bpmndi:BPMNDiagram', { id: makeId('BPMNDiagram_1'), name: title }, plane));
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${root}\n`, warnings };
}

// An intermediate event with no trigger can only throw: BPMN has nothing for it to wait for.
function throwing(n) {
  return n.position === 'intermediate' && n.attachedTo === undefined && (n.throwing === true || (n.trigger ?? 'none') === 'none');
}
