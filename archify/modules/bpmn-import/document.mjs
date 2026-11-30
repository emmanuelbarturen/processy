// Helpers shared by the .bpmn and XPDL importers, so both formats yield the same document shape and warnings.
import { ImportError } from './zip.mjs';

export const EXTERNAL_LABEL = new Set(['event', 'gateway', 'dataObject', 'dataStore']); // the only kinds the renderer places a labelBox for
export const normId = (id) => String(id ?? '').trim().replace(/^Id_/, '');
export const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export const warnFor = (warnings, diagram) => (code, message, id) => {
  warnings.push({ code, message, diagram, ...(id ? { elementId: normId(id) } : {}) });
};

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

// Adds a flow between two drawn elements and returns it, or warns and returns null when an end is not drawn.
export function addEdge(edges, drawn, warn, { ref, id, from, to, kind, label, labelBox }) {
  if (!drawn.has(from) || !drawn.has(to)) {
    warn('bad-edge', `Flow "${id}" connects "${!drawn.has(from) ? from : to}", which is not drawn; the flow was skipped.`, ref);
    return null;
  }
  if (edges.some((e) => e.id === id)) throw new ImportError('duplicate-id', `Two flows share the id "${id}" once the "Id_" prefix is removed.`);
  const edge = { id, from, to, kind };
  if (label) edge.label = label;
  if (label && labelBox) edge.labelAt = [labelBox.x + labelBox.width / 2, labelBox.y + labelBox.height / 2];
  edges.push(edge);
  return edge;
}

const DATA = new Set(['dataObject', 'dataStore']);

// `bizagi`: the file comes from Bizagi, which stores every drawn data link as a plain association (no arrow).
export function bpmnDocument(name, format, file, { pools, lanes, milestones = [], nodes, edges, bizagi = false }) {
  if (bizagi) {
    const kind = new Map(nodes.map((n) => [n.id, n.kind]));
    for (const e of edges) if (e.kind === 'association' && DATA.has(kind.get(e.from)) !== DATA.has(kind.get(e.to))) e.kind = 'dataAssociation';
  }
  const document = { schema_version: 1, diagram_type: 'bpmn', meta: { title: name, source: { format, file, diagram: name } } };
  if (pools.length) document.pools = pools;
  if (lanes.length) document.lanes = lanes;
  if (milestones.length) document.milestones = milestones;
  document.nodes = nodes;
  if (edges.length) document.edges = edges;
  return document;
}
