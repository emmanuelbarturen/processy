import { parseXml, children, child, attr, num, htmlToText } from './xml.mjs';
import { ImportError } from './zip.mjs';

const EVENT = { startEvent: 'start', endEvent: 'end', intermediateCatchEvent: 'intermediate', intermediateThrowEvent: 'intermediate', boundaryEvent: 'intermediate' };
const TASK = { task: 'none', userTask: 'user', manualTask: 'manual', serviceTask: 'service', sendTask: 'send', receiveTask: 'receive', scriptTask: 'script', businessRuleTask: 'businessRule' };
const SUBPROCESS = new Set(['subProcess', 'callActivity', 'transaction', 'adHocSubProcess']);
const GATEWAY = { exclusiveGateway: 'exclusive', parallelGateway: 'parallel', inclusiveGateway: 'inclusive', eventBasedGateway: 'eventBased', complexGateway: 'complex' };
const OTHER = { dataObjectReference: 'dataObject', dataObject: 'dataObject', dataStoreReference: 'dataStore', textAnnotation: 'annotation', group: 'group' };
const EDGE = { sequenceFlow: 'sequence', messageFlow: 'message', association: 'association', dataInputAssociation: 'dataAssociation', dataOutputAssociation: 'dataAssociation' };
const TRIGGER = { message: 'message', timer: 'timer', link: 'link', terminate: 'terminate', error: 'error', signal: 'signal', conditional: 'conditional', escalation: 'escalation', compensate: 'compensation', cancel: 'cancel' };
export const EXTERNAL_LABEL = new Set(['event', 'gateway', 'dataObject', 'dataStore']); // the only kinds the renderer places a labelBox for
const NO_GEOMETRY = 'el archivo no trae la disposición del diagrama (BPMNDiagram)';

const nodeKind = (t) => (EVENT[t] ? 'event' : TASK[t] ? 'task' : SUBPROCESS.has(t) ? 'subprocess' : GATEWAY[t] ? 'gateway' : OTHER[t]);
export const normId = (id) => String(id ?? '').trim().replace(/^Id_/, '');
export const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const near = (a, b) => Math.abs(a - b) <= 0.5;
const elements = (el) => [...el.childNodes].filter((n) => n.nodeType === 1);
const descendants = (el) => [...el.getElementsByTagName('*')];
const ancestor = (el, names) => { for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) if (names.includes(p.localName)) return p; return null; };
const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;

function bounds(el) {
  const b = child(el, 'Bounds');
  const box = { x: num(b, 'x'), y: num(b, 'y'), width: num(b, 'width'), height: num(b, 'height') };
  return [box.x, box.y].every(Number.isFinite) && box.width > 0 && box.height > 0 ? box : null;
}

export function importBpmnXml(text, { fileName = 'diagram.bpmn' } = {}) {
  const root = parseXml(text).documentElement;
  const top = elements(root);
  const diagramEls = top.filter((e) => e.localName === 'BPMNDiagram');
  if (!diagramEls.some((d) => d.getElementsByTagNameNS('*', 'BPMNShape').length)) throw new ImportError('no-geometry', NO_GEOMETRY);

  const byId = new Map();
  for (const t of top.filter((e) => e.localName !== 'BPMNDiagram')) for (const el of [t, ...descendants(t)]) {
    const id = attr(el, 'id');
    if (!id || ancestor(el, ['extensionElements'])) continue; // vendor extension ids are not BPMN element ids
    if (byId.has(id)) throw new ImportError('duplicate-id', `Two elements share the id "${id}".`);
    byId.set(id, el);
  }
  const bizagi = [...root.attributes].some((a) => (a.name === 'targetNamespace' || a.name.startsWith('xmlns')) && a.value.includes('bizagi.com'));
  const collaboration = top.find((e) => e.localName === 'collaboration');
  const firstProcess = top.find((e) => e.localName === 'process');
  const fallbackName = clean(attr(collaboration, 'name')) || clean(attr(firstProcess, 'name')) || clean(fileName.replace(/\.[^.]*$/, '')) || 'diagram';

  const warnings = [];
  const diagrams = diagramEls.map((diagramEl) => {
    const plane = child(diagramEl, 'BPMNPlane');
    const planeEl = byId.get(attr(plane, 'bpmnElement'));
    const name = clean(attr(diagramEl, 'name')) || clean(attr(planeEl, 'name')) || fallbackName;
    const warn = (code, message, id) => warnings.push({ code, message, diagram: name, ...(id ? { elementId: normId(id) } : {}) });

    const shapes = new Map(), edgeDi = new Map();
    for (const [map, tag] of [[shapes, 'BPMNShape'], [edgeDi, 'BPMNEdge']]) for (const di of children(plane, tag)) {
      const ref = attr(di, 'bpmnElement');
      if (map.has(ref)) warn('duplicate-element', `"${ref}" is drawn twice; the second ${tag} was ignored.`, ref);
      else map.set(ref, di);
    }

    // Semantic scope of this diagram: its plane element, plus the processes a collaboration's participants reference.
    const participants = planeEl?.localName === 'collaboration' ? children(planeEl, 'participant') : [];
    const roots = [planeEl, ...participants.map((p) => byId.get(attr(p, 'processRef')))].filter(Boolean);
    const processIds = [...new Set(roots.filter((r) => r.localName === 'process').map((r) => normId(attr(r, 'id'))))];

    // Pools first: lanes and the Bizagi hidden-pool rule need them.
    const pools = [], poolByProcess = new Map();
    for (const p of participants) {
      const box = bounds(shapes.get(attr(p, 'id')));
      if (!box) { if (shapes.has(attr(p, 'id'))) warn('missing-geometry', `Shape of pool "${clean(attr(p, 'name')) || attr(p, 'id')}" has no usable bounds and was skipped.`, attr(p, 'id')); continue; } // no shape at all: the sweep below reports it
      const proc = byId.get(attr(p, 'processRef'));
      if (bizagi && isHiddenDefaultPool(p, box, proc, shapes)) continue;
      const pool = { id: normId(attr(p, 'id')), label: clean(attr(p, 'name')), ...box };
      if (!proc || attr(shapes.get(attr(p, 'id')), 'isExpanded') === 'false') pool.collapsed = true;
      pools.push(pool);
      if (proc) poolByProcess.set(proc, pool);
    }

    const lanes = [], nodes = [], edges = [], calls = {};
    for (const [ref, shape] of shapes) {
      const el = byId.get(ref);
      const type = el?.localName;
      if (type === 'participant') continue;
      const box = bounds(shape);
      if (!box) { warn('missing-geometry', `Shape of "${ref}" has no usable bounds and was skipped.`, ref); continue; }
      if (type === 'lane') {
        const pool = poolByProcess.get(ancestor(el, ['process']));
        if (!pool) { warn('missing-geometry', `Lane "${clean(attr(el, 'name')) || ref}" has no drawn pool and was skipped.`, ref); continue; }
        // Bizagi writes lane x relative to the pool (y stays absolute); the lane really spans to the pool's right edge.
        if (bizagi && near(box.x + box.width, pool.width) && !near(box.x + box.width, pool.x + pool.width)) box.x += pool.x;
        lanes.push({ id: normId(ref), pool: pool.id, label: clean(attr(el, 'name')), ...box });
        continue;
      }
      const kind = nodeKind(type);
      const node = { id: normId(ref), kind: kind ?? 'generic', ...box };
      const label = clean(type === 'textAnnotation' ? child(el, 'text')?.textContent : type === 'group' ? groupLabel(el, byId) : attr(el, 'name') || attr(byId.get(attr(el, 'dataStoreRef')), 'name')); // a store reference is named by its store
      if (!kind) warn('unknown-element', `"${type ?? 'missing element'}" ${label ? `"${label}" ` : ''}is not a supported BPMN element; drawn as a plain box.`, ref);
      setText(node, label, htmlToText(child(el, 'documentation')?.textContent), warn, ref);
      if (kind && EXTERNAL_LABEL.has(kind)) { const lb = bounds(child(shape, 'BPMNLabel')); if (lb) node.labelBox = lb; }
      if (kind === 'event') Object.assign(node, eventFields(el, type));
      if (kind === 'task') node.taskType = TASK[type];
      if (kind === 'gateway') node.gatewayType = GATEWAY[type];
      if (kind === 'task' || kind === 'subprocess') { const loop = loopOf(el); if (loop) node.loop = loop; }
      if (kind === 'subprocess') {
        node.collapsed = attr(shape, 'isExpanded') !== 'true';
        if (type === 'callActivity' && attr(el, 'calledElement')) calls[node.id] = normId(attr(el, 'calledElement'));
      }
      nodes.push(node);
    }

    const drawn = drawnIds([...pools, ...lanes, ...nodes], nodes, warn);
    for (const [ref, di] of edgeDi) {
      const el = byId.get(ref);
      const kind = EDGE[el?.localName];
      if (!kind) { warn('unknown-element', `Connector "${ref}" (${el?.localName ?? 'missing element'}) is not a supported BPMN flow and was not drawn.`, ref); continue; }
      const [from, to] = edgeEnds(el).map(normId);
      if (!drawn.has(from) || !drawn.has(to)) { warn('bad-edge', `Flow "${normId(ref)}" connects "${!drawn.has(from) ? from : to}", which is not drawn; the flow was skipped.`, ref); continue; }
      if (edges.some((e) => e.id === normId(ref))) throw new ImportError('duplicate-id', `Two flows share the id "${normId(ref)}" once the "Id_" prefix is removed.`);
      const edge = { id: normId(ref), from, to, kind };
      const label = clean(attr(el, 'name'));
      if (label) edge.label = label;
      const lb = bounds(child(di, 'BPMNLabel'));
      if (label && lb) edge.labelAt = [lb.x + lb.width / 2, lb.y + lb.height / 2];
      const points = children(di, 'waypoint').map((w) => [num(w, 'x'), num(w, 'y')]).filter((p) => p.every(Number.isFinite));
      if (points.length >= 2) edge.waypoints = points;
      if (kind === 'sequence') {
        const source = byId.get(attr(el, 'sourceRef'));
        if (source && attr(source, 'default') === ref) edge.default = true;
        else if (child(el, 'conditionExpression') && !GATEWAY[source?.localName]) edge.conditional = true;
      }
      edges.push(edge);
    }

    // Supported elements the diagram leaves out. Undrawn dataObjects are normal (their references are what get drawn).
    const linked = new Set(edges.flatMap((e) => [`${e.from} ${e.to}`, `${e.to} ${e.from}`]));
    for (const r of roots) for (const el of descendants(r)) {
      const type = el.localName, id = attr(el, 'id');
      if (!id || type === 'dataObject' || shapes.has(id) || edgeDi.has(id)) continue;
      if (!(nodeKind(type) || EDGE[type] || type === 'lane' || type === 'participant')) continue;
      // Bizagi repeats each drawn activity–data association as an undrawn data association: not a loss.
      if (EDGE[type] === 'dataAssociation' && edgeEnds(el).some((end) => linked.has(`${normId(attr(el.parentNode, 'id'))} ${normId(end)}`))) continue;
      const sub = ancestor(el, [...SUBPROCESS]);
      if (sub && attr(shapes.get(attr(sub, 'id')), 'isExpanded') !== 'true') continue; // a collapsed subprocess draws its content elsewhere
      warn('missing-geometry', `"${type}" "${clean(attr(el, 'name')) || normId(id)}" has no shape in the diagram and was skipped.`, id);
    }

    return { name, processIds, calls, document: bpmnDocument(name, 'bpmn-xml', fileName, { pools, lanes, nodes, edges }) };
  });
  return { diagrams, warnings };
}

// The helpers below are shared with the XPDL importer so both formats yield the same document shape.

// Caps a node's label and explanation to the schema limits, warning on each cut.
export function setText(node, label, explanation, warn, ref) {
  if (label.length > 400) { label = `${label.slice(0, 399)}…`; warn('label-truncated', `Label of "${node.id}" was longer than 400 characters and was shortened.`, ref); }
  if (label) node.label = label;
  if (explanation.length > 1200) { explanation = `${explanation.slice(0, 1199)}…`; warn('explanation-truncated', `Documentation of "${node.id}" was longer than 1200 characters and was shortened.`, ref); }
  if (explanation) node.explanation = explanation;
}

// Refuses clashing ids and frees boundary events whose host is not drawn (the compiler throws on a dangling attachedTo).
export function drawnIds(items, nodes, warn) {
  const drawn = new Set();
  for (const { id } of items) {
    if (drawn.has(id)) throw new ImportError('duplicate-id', `Two drawn elements share the id "${id}" once the "Id_" prefix is removed.`);
    drawn.add(id);
  }
  for (const node of nodes) if (node.attachedTo !== undefined && !drawn.has(node.attachedTo)) {
    warn('missing-geometry', `Boundary event "${node.id}" is attached to "${node.attachedTo}", which is not drawn; it is drawn as a free event.`, node.id);
    delete node.attachedTo;
  }
  return drawn;
}

export function bpmnDocument(name, format, file, { pools, lanes, milestones = [], nodes, edges }) {
  const document = { schema_version: 1, diagram_type: 'bpmn', meta: { title: name, source: { format, file, diagram: name } } };
  if (pools.length) document.pools = pools;
  if (lanes.length) document.lanes = lanes;
  if (milestones.length) document.milestones = milestones;
  document.nodes = nodes;
  if (edges.length) document.edges = edges;
  return document;
}

// Bizagi exports a shape for its invisible default pool, tagged with the isMainParticipant property. None of its
// own process's drawn elements sit inside it: they float elsewhere on the canvas.
function isHiddenDefaultPool(participant, box, proc, shapes) {
  if (!descendants(participant).some((e) => e.localName === 'BizagiProperty' && attr(e, 'name') === 'isMainParticipant')) return false;
  const own = proc ? descendants(proc).map((e) => shapes.get(attr(e, 'id'))).filter(Boolean).map(bounds).filter(Boolean) : [];
  return !own.some((b) => inside(b, box));
}

function eventFields(el, type) {
  const defs = elements(el).filter((c) => c.localName.endsWith('EventDefinition'));
  const trigger = defs.length > 1 ? 'multiple' : TRIGGER[defs[0]?.localName.replace(/EventDefinition$/, '')] ?? 'none';
  const fields = { position: EVENT[type], trigger };
  if (type === 'intermediateThrowEvent') fields.throwing = true;
  if (type === 'boundaryEvent') {
    if (attr(el, 'attachedToRef')) fields.attachedTo = normId(attr(el, 'attachedToRef'));
    fields.interrupting = attr(el, 'cancelActivity') !== 'false';
  }
  return fields;
}

function loopOf(el) {
  if (child(el, 'standardLoopCharacteristics')) return 'standard';
  const multi = child(el, 'multiInstanceLoopCharacteristics');
  return multi ? (attr(multi, 'isSequential') === 'true' ? 'multiSequential' : 'multiParallel') : undefined;
}

function groupLabel(el, byId) {
  return attr(byId.get(attr(el, 'categoryValueRef')), 'value');
}

// Data associations sit inside their activity; the activity side always points at one of its own inputs or outputs
// (a property or dataInput/dataOutput), so the drawn end there is the activity itself.
function edgeEnds(el) {
  if (el.localName === 'dataInputAssociation') return [child(el, 'sourceRef')?.textContent, attr(el.parentNode, 'id')];
  if (el.localName === 'dataOutputAssociation') return [attr(el.parentNode, 'id'), child(el, 'targetRef')?.textContent];
  return [attr(el, 'sourceRef'), attr(el, 'targetRef')];
}
