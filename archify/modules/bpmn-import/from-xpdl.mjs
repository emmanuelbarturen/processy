import { parseXml, children, child, attr, num, htmlToText } from './xml.mjs';
import { ImportError } from './zip.mjs';
import { normId, clean, EXTERNAL_LABEL, setText, drawnIds, bpmnDocument } from './from-bpmn-xml.mjs';

const POSITION = { StartEvent: 'start', IntermediateEvent: 'intermediate', EndEvent: 'end' };
const TRIGGER = { None: 'none', Message: 'message', Timer: 'timer', Link: 'link', Terminate: 'terminate', Error: 'error', Signal: 'signal', Conditional: 'conditional', Rule: 'conditional', Escalation: 'escalation', Compensation: 'compensation', Cancel: 'cancel', Multiple: 'multiple', ParallelMultiple: 'multiple' };
const GATEWAY = { Exclusive: 'exclusive', XOR: 'exclusive', Parallel: 'parallel', AND: 'parallel', Inclusive: 'inclusive', OR: 'inclusive', Complex: 'complex' };
const TASK = { TaskUser: 'user', TaskManual: 'manual', TaskService: 'service', TaskSend: 'send', TaskReceive: 'receive', TaskScript: 'script', TaskBusinessRule: 'businessRule' };
// Data associations go last: an undrawn one is only dropped silently when a drawn edge already links its ends.
const EDGE = [['Transition', 'sequence', 'From', 'To'], ['MessageFlow', 'message', 'Source', 'Target'], ['Association', 'association', 'Source', 'Target'], ['DataAssociation', 'dataAssociation', 'From', 'To']];

const elements = (el) => (el ? [...el.childNodes].filter((n) => n.nodeType === 1) : []);
const rect = (x, y, width, height) => ([x, y].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height } : null);
const boxOf = (info) => { const c = child(info, 'Coordinates'); return rect(num(c, 'XCoordinate'), num(c, 'YCoordinate'), num(info, 'Width'), num(info, 'Height')); };
const textBox = (info) => rect(num(info, 'TextX'), num(info, 'TextY'), num(info, 'TextWidth'), num(info, 'TextHeight'));

export function importXpdl(text, { fileName = 'diagram.xpdl' } = {}) {
  const root = parseXml(text).documentElement;
  if (root?.localName !== 'Package') throw new ImportError('unsupported-format', 'Not an XPDL package (no <Package> root).');
  const all = [...root.getElementsByTagName('*')];
  const pick = (list, item) => all.filter((e) => e.localName === item && e.parentNode.localName === list);
  const name = clean(attr(root, 'Name')) || clean(fileName.replace(/\.[^.]*$/, '')) || 'diagram';
  const warnings = [];
  const warn = (code, message, id) => warnings.push({ code, message, diagram: name, ...(id ? { elementId: normId(id) } : {}) });
  const graphics = (el, tag = 'NodeGraphicsInfo') => {
    const infos = children(child(el, `${tag}s`), tag);
    if (infos.length > 1) warn('duplicate-element', `"${attr(el, 'Id')}" has ${infos.length} ${tag} entries; only the first was used.`, attr(el, 'Id'));
    return infos[0] || null;
  };
  const unplaced = (el, what) => warn('missing-geometry', `${what} "${clean(attr(el, 'Name')) || normId(attr(el, 'Id'))}" has no usable position in the diagram and was skipped.`, attr(el, 'Id'));

  const pools = [], lanes = [], milestones = [], nodes = [], edges = [], calls = {};
  for (const p of pick('Pools', 'Pool')) {
    const parts = [...children(child(p, 'Lanes'), 'Lane'), ...children(child(p, 'Milestones'), 'Milestone')];
    if (attr(p, 'BoundaryVisible') === 'false') { // Bizagi's hidden default pool: not drawn, but its process's elements are
      for (const part of parts) warn('missing-geometry', `${part.localName} "${clean(attr(part, 'Name'))}" belongs to a hidden pool and was skipped.`, attr(part, 'Id'));
      continue;
    }
    const box = boxOf(graphics(p));
    if (!box) { unplaced(p, 'Pool'); continue; }
    const pool = { id: normId(attr(p, 'Id')), label: clean(attr(p, 'Name')), ...box };
    if (!attr(p, 'Process')) pool.collapsed = true;
    pools.push(pool);
    for (const part of parts) {
      const b = boxOf(graphics(part));
      if (!b) { unplaced(part, part.localName); continue; }
      // Bizagi writes lane and phase positions relative to their pool (its own TextX/TextY are absolute).
      const entry = { id: normId(attr(part, 'Id')), label: clean(attr(part, 'Name')), x: b.x + box.x, y: b.y + box.y, width: b.width, height: b.height };
      if (part.localName === 'Lane') lanes.push({ id: entry.id, pool: pool.id, ...entry });
      else milestones.push(entry);
    }
  }

  const addNode = (el, fields, label, explanation = '') => {
    const info = graphics(el);
    const box = boxOf(info);
    if (!box) return unplaced(el, fields?.kind ?? el.localName);
    const node = { id: normId(attr(el, 'Id')), kind: fields?.kind ?? 'generic', ...box };
    if (!fields) warn('unknown-element', `"${el.localName}" ${label ? `"${label}" ` : ''}is not a supported Bizagi element; drawn as a plain box.`, attr(el, 'Id'));
    setText(node, label, explanation, warn, attr(el, 'Id'));
    const lb = node.label && EXTERNAL_LABEL.has(node.kind) && textBox(info);
    if (lb) node.labelBox = lb;
    nodes.push(Object.assign(node, fields));
    return node;
  };

  for (const a of pick('Activities', 'Activity')) {
    const node = addNode(a, activityFields(a), clean(attr(a, 'Name')), htmlToText(child(a, 'Documentation')?.textContent || child(a, 'Description')?.textContent));
    const called = attr(child(child(a, 'Implementation'), 'SubFlow'), 'Id');
    if (node && called) calls[node.id] = normId(called);
  }
  for (const d of pick('DataObjects', 'DataObject')) addNode(d, { kind: 'dataObject' }, clean(attr(d, 'Name')));
  const stores = new Map(pick('DataStores', 'DataStore').map((s) => [attr(s, 'Id'), s]));
  for (const r of pick('DataStoreReferences', 'DataStoreReference')) addNode(r, { kind: 'dataStore' }, clean(attr(stores.get(attr(r, 'DataStoreRef')), 'Name') ?? attr(r, 'Name')));
  for (const art of pick('Artifacts', 'Artifact')) {
    const bizagiType = attr(art, 'BizAgiArtifactType'), type = attr(art, 'ArtifactType');
    if (bizagiType === 'FormattedText' || bizagiType === 'Header') {
      // A Header carries no text of its own: Bizagi fills it with the diagram name and package details.
      addNode(art, { kind: 'text' }, htmlToText(attr(art, 'TextAnnotation')) || (bizagiType === 'Header' ? name : ''));
    } else if (type === 'Annotation') addNode(art, { kind: 'annotation' }, clean(attr(art, 'TextAnnotation')));
    else if (type === 'Group') addNode(art, { kind: 'group' }, clean(attr(child(art, 'Group'), 'Name') ?? attr(art, 'Name')));
    else addNode(art, null, clean(attr(art, 'Name') ?? attr(art, 'TextAnnotation')));
  }

  const drawn = drawnIds([...pools, ...lanes, ...milestones, ...nodes], nodes, warn);
  const gateways = new Set(nodes.filter((n) => n.kind === 'gateway').map((n) => n.id));
  // Bizagi points data associations at an activity's own input/output entries; the drawn end is the activity.
  const owner = new Map();
  for (const a of pick('Activities', 'Activity')) for (const io of a.getElementsByTagName('*')) if (/^(Input|Output)$/.test(io.localName) && attr(io, 'ArtifactId')) owner.set(normId(attr(io, 'ArtifactId')), normId(attr(a, 'Id')));
  const linked = new Set();
  for (const [tag, kind, fromAttr, toAttr] of EDGE) for (const el of pick(`${tag}s`, tag)) {
    const ref = attr(el, 'Id'), id = normId(ref);
    const [from, to] = [attr(el, fromAttr), attr(el, toAttr)].map((end) => owner.get(normId(end)) ?? normId(end));
    const info = graphics(el, 'ConnectorGraphicsInfo');
    const points = children(info, 'Coordinates').map((c) => [num(c, 'XCoordinate'), num(c, 'YCoordinate')]).filter((p) => p.every(Number.isFinite));
    if (points.length < 2) {
      if (kind !== 'dataAssociation' || !linked.has(`${from} ${to}`)) warn('missing-geometry', `${tag} "${id}" has no path in the diagram and was skipped.`, ref);
      continue;
    }
    if (!drawn.has(from) || !drawn.has(to)) { warn('bad-edge', `Flow "${id}" connects "${!drawn.has(from) ? from : to}", which is not drawn; the flow was skipped.`, ref); continue; }
    if (edges.some((e) => e.id === id)) throw new ImportError('duplicate-id', `Two flows share the id "${id}".`);
    const edge = { id, from, to, kind };
    const label = clean(attr(el, 'Name'));
    if (label) edge.label = label;
    const lb = textBox(info);
    if (label && lb) edge.labelAt = [lb.x + lb.width / 2, lb.y + lb.height / 2];
    edge.waypoints = points;
    if (kind === 'sequence') {
      const condition = attr(child(el, 'Condition'), 'Type');
      if (condition === 'OTHERWISE') edge.default = true;
      else if (condition === 'CONDITION' && !gateways.has(from)) edge.conditional = true;
    }
    edges.push(edge);
    linked.add(`${from} ${to}`).add(`${to} ${from}`);
  }

  const processIds = pick('WorkflowProcesses', 'WorkflowProcess').map((p) => normId(attr(p, 'Id')));
  const document = bpmnDocument(name, 'bizagi-bpm', fileName, { pools, lanes, milestones, nodes, edges });
  return { diagrams: [{ name, processIds, calls, document }], warnings };
}

// Returns the kind-specific fields of an activity, or null when it is none of the supported kinds.
function activityFields(a) {
  const route = child(a, 'Route');
  if (route) {
    const type = attr(route, 'GatewayType') ?? 'Exclusive';
    const gatewayType = /^EventBased/.test(type) || attr(route, 'ExclusiveType') === 'Event' ? 'eventBased' : GATEWAY[type];
    return gatewayType ? { kind: 'gateway', gatewayType } : null;
  }
  const event = elements(child(a, 'Event')).find((e) => POSITION[e.localName]);
  if (event) {
    const trigger = TRIGGER[attr(event, 'Trigger') ?? attr(event, 'Result') ?? 'None'];
    if (!trigger) return null;
    const fields = { kind: 'event', position: POSITION[event.localName], trigger };
    if (event.localName === 'IntermediateEvent') {
      if (elements(event).some((c) => attr(c, 'CatchThrow') === 'THROW')) fields.throwing = true;
      if (attr(event, 'Target')) Object.assign(fields, { attachedTo: normId(attr(event, 'Target')), interrupting: attr(event, 'Interrupting') !== 'false' });
    }
    return fields;
  }
  const impl = child(a, 'Implementation'), sub = child(impl, 'SubFlow'), block = child(a, 'BlockActivity');
  let fields;
  if (sub || block) {
    fields = { kind: 'subprocess', collapsed: sub ? true : attr(child(child(a, 'NodeGraphicsInfos'), 'NodeGraphicsInfo'), 'Expanded') === 'false' };
  } else if (impl) {
    fields = { kind: 'task', taskType: TASK[elements(child(impl, 'Task')).find((c) => TASK[c.localName])?.localName] ?? 'none' };
  } else return null;
  const loop = child(a, 'Loop'), loopType = attr(loop, 'LoopType');
  if (loopType === 'Standard') fields.loop = 'standard';
  if (loopType === 'MultiInstance') fields.loop = attr(child(loop, 'LoopMultiInstance'), 'MIOrdering') === 'Sequential' ? 'multiSequential' : 'multiParallel';
  return fields;
}
