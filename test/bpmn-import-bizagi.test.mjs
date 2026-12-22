// test/bpmn-import-bizagi.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { importXpdl } from '../archify/modules/bpmn-import/from-xpdl.mjs';
import { importBizagiBpm } from '../archify/modules/bpmn-import/from-bizagi-bpm.mjs';
import { importBpmnXml } from '../archify/modules/bpmn-import/from-bpmn-xml.mjs';
import { ImportError, readZip } from '../archify/modules/bpmn-import/zip.mjs';
import { validateSchema } from '../archify/renderers/shared/validator.mjs';
import { compileBpmn } from '../archify/renderers/bpmn/bpmn-compiler.mjs';

const fx = (p) => new URL(`./fixtures/bpmn/${p}`, import.meta.url);
const valid = (doc) => validateSchema('bpmn', { ...doc, meta: { ...doc.meta, output: 'x.html' } });
const P00 = 'P00_Macroprocess for Public Works FNDE and Municipalities - AS IS';
const bpmBuffer = fs.readFileSync(fx('public-works/FNDE Public Works Macroprocess - AS-IS.bpm'));
const bpm = importBizagiBpm(bpmBuffer, { fileName: 'AS-IS.bpm' });
const small = fs.readFileSync(fx('own/small.xpdl'), 'utf8');

test('xpdl: small file maps every element kind', () => {
  const { diagrams, warnings } = importXpdl(small, { fileName: 'small.xpdl' });
  const { document: d, calls } = diagrams[0];
  valid(d);
  assert.equal(d.pools.length, 1);
  assert.deepEqual([d.lanes.length, d.milestones.length], [2, 1]);
  const kinds = d.nodes.map((n) => n.kind);
  for (const k of ['event', 'task', 'gateway', 'subprocess', 'dataStore', 'text', 'generic']) assert.ok(kinds.includes(k), k);
  assert.equal(d.nodes.find((n) => n.kind === 'task').taskType, 'user');
  assert.equal(d.nodes.find((n) => n.kind === 'gateway').gatewayType, 'parallel');
  assert.ok(d.nodes.find((n) => n.kind === 'event' && n.attachedTo && n.trigger === 'timer'));
  assert.doesNotMatch(d.nodes.find((n) => n.kind === 'text').label, /<|&lt;/);
  assert.equal(Object.keys(calls).length, 1);
  // Bizagi writes data links as plain associations; a link touching a data store or object gets its arrow back.
  assert.ok(d.edges.some((e) => e.kind === 'message') && d.edges.find((e) => e.id === 'as-1').kind === 'dataAssociation');
  assert.deepEqual(warnings.map((w) => w.code), ['unknown-element']);
  // Lanes and phases are written relative to their pool; the hidden pool's own elements are still drawn.
  assert.deepEqual([d.lanes[1].x, d.lanes[1].y, d.milestones[0].x, d.milestones[0].y], [130, 250, 130, 50]);
  assert.ok(d.nodes.some((n) => n.id === 'start-hidden'));
  assert.equal(d.meta.source.format, 'bizagi-bpm');
});

test('xpdl: a second graphics entry is ignored, an undrawn boundary host frees its event, clashing ids are refused', () => {
  const twice = small.replace('<Coordinates XCoordinate="165" YCoordinate="120" />\n            </NodeGraphicsInfo>',
    '<Coordinates XCoordinate="165" YCoordinate="120" />\n            </NodeGraphicsInfo>\n            <NodeGraphicsInfo Height="30" Width="30"><Coordinates XCoordinate="900" YCoordinate="900" /></NodeGraphicsInfo>');
  let r = importXpdl(twice, { fileName: 'small.xpdl' });
  assert.equal(r.diagrams[0].document.nodes.find((n) => n.id === 'start-1').x, 165);
  assert.ok(r.warnings.some((w) => w.code === 'duplicate-element' && w.elementId === 'start-1'));

  r = importXpdl(small.replace('<Coordinates XCoordinate="260" YCoordinate="105" />', ''), { fileName: 'small.xpdl' });
  const timer = r.diagrams[0].document.nodes.find((n) => n.id === 'timer-1');
  assert.equal(timer.attachedTo, undefined);
  assert.ok(r.warnings.some((w) => w.code === 'missing-geometry' && w.elementId === 'timer-1'));
  valid(r.diagrams[0].document);

  r = importXpdl(small.replace('<Coordinates XCoordinate="560" YCoordinate="305" />', ''), { fileName: 'small.xpdl' });
  assert.deepEqual(r.diagrams[0].calls, {});                  // an undrawn sub-process calls nothing
  assert.ok(r.warnings.some((w) => w.code === 'missing-geometry' && w.elementId === 'sub-1'));

  assert.throws(() => importXpdl(small.replace('Id="end-1"', 'Id="start-1"'), { fileName: 'small.xpdl' }),
    (e) => e instanceof ImportError && e.code === 'duplicate-id');
});

test('bizagi: real file yields 31 valid diagrams with phases', () => {
  assert.equal(bpm.diagrams.length, 31);
  for (const { document } of bpm.diagrams) valid(document);
  const d = bpm.diagrams.find((x) => x.name === P00).document;
  assert.equal(d.milestones.length, 6);
  assert.equal(d.milestones[0].label, 'S1. Conception and Planning');
  assert.deepEqual([d.pools.length, d.lanes.length], [1, 6]);
  assert.ok(d.nodes.filter((n) => n.kind === 'text').length >= 2);   // Header + FormattedText
  assert.equal(bpm.warnings.filter((w) => w.code === 'unknown-element').length, 0);
});

test('bizagi: the .bpm and its exported .bpmn agree on shared geometry', () => {
  const a = bpm.diagrams.find((x) => x.name === P00).document;
  const b = importBpmnXml(fs.readFileSync(fx(`public-works/${P00}.bpmn`), 'utf8'), { fileName: 'P00.bpmn' }).diagrams[0].document;
  const box = (n) => [n.x, n.y, n.width, n.height].map((v) => Math.round(v));
  const shared = (ka) => (ka === 'text' ? false : true);
  for (const key of ['pools', 'lanes']) {
    assert.deepEqual(Object.fromEntries(a[key].map((n) => [n.id, box(n)])), Object.fromEntries(b[key].map((n) => [n.id, box(n)])), key);
  }
  const bNodes = new Map(b.nodes.map((n) => [n.id, n]));
  let compared = 0;
  for (const n of a.nodes.filter((x) => shared(x.kind))) {
    const other = bNodes.get(n.id);
    if (!other) continue;                                   // only elements both formats carry
    assert.deepEqual([n.kind, ...box(n)], [other.kind, ...box(other)], n.id);
    compared += 1;
  }
  assert.ok(compared >= 60, `only ${compared} nodes compared`);
  const bEdges = new Map(b.edges.map((e) => [e.id, e]));
  for (const e of a.edges.filter((x) => x.kind === 'sequence')) {
    assert.deepEqual(e.waypoints.map((p) => p.map(Math.round)), bEdges.get(e.id).waypoints.map((p) => p.map(Math.round)), e.id);
  }
});

test('bizagi: an XML file handed in as .bpm is refused with a helpful error', () => {
  assert.throws(() => importBizagiBpm(Buffer.from('<?xml version="1.0"?><definitions/>'), { fileName: 'x.bpm' }),
    (e) => e instanceof ImportError && e.code === 'unsupported-format' && /bpmn/i.test(e.message));
});

test('bizagi: one size budget covers the outer zip and every nested diagram zip', () => {
  const outer = readZip(bpmBuffer);
  const outerBytes = [...outer.values()].reduce((s, b) => s + b.length, 0);
  const largestDiagram = Math.max(...[...outer].filter(([n]) => n.endsWith('.diag'))
    .map(([, b]) => [...readZip(b).values()].reduce((s, x) => s + x.length, 0)));
  const tooLarge = (limits) => assert.throws(() => importBizagiBpm(bpmBuffer, { fileName: 'AS-IS.bpm', limits }),
    (e) => e instanceof ImportError && e.code === 'zip-too-large');
  // Each limit fits the outer zip plus any single diagram, but not all 31 diagrams together.
  tooLarge({ maxEntries: outer.size + 10 });
  tooLarge({ maxTotalBytes: outerBytes + largestDiagram });
});

test('bizagi: P15 from the .bpm draws at its source coordinates and reads like Bizagi', () => {
  const d = bpm.diagrams.find((x) => x.name === 'P15. Submission of Proposals').document;
  const { svg } = compileBpmn({ diagram: d });
  const group = (attr) => { const at = svg.indexOf(attr); assert.ok(at >= 0, attr); return svg.slice(at, svg.indexOf('</g>', at)); };
  const node = (id) => group(`data-node-id="${id}"`);
  const baselines = (g) => [...g.matchAll(/<tspan x="[^"]+" y="([^"]+)"/g)].map((m) => Number(m[1]));
  // Constants read from the XPDL in the fixture.
  const POOL = 'f7d3653f-6049-4d83-901b-166d46ba57b1';
  const pool = group(`data-bpmn-pool="${POOL}"`);
  assert.match(pool, /<rect x="26" y="31" width="1290" height="827"/);              // Pool Width=1290 Height=827 at 26,31
  assert.match(node('b15c1fbf-ae64-4372-9fe7-07be4928b3b7'), /<rect x="397.2" y="469" width="140" height="60"/);   // "Check requirements"
  assert.match(node('138613fa-a5c1-4f67-8df8-4b7a82075753'), /<path d="M357,175H[\d.]+L397,[\d.]+V225H357Z"/);    // "PRJ MNC", 40×50 at 357,175
  // "Prospective Enterprise" is written at x=50 y=272 relative to the pool.
  assert.match(group('data-bpmn-lane="fde0dc29-96bc-40e6-a458-834ccd1bfb13"'), /<rect x="76" y="303" width="1240" height="336"/);
  // Every interior waypoint stays in the drawn path (the rounded corner keeps it as its control point).
  let interior = 0;
  for (const e of d.edges.filter((x) => svg.includes(`data-edge-id="${x.id}"`))) { // the legend below the pool is not drawn
    const path = group(`data-edge-id="${e.id}"`).match(/<path d="([^"]+)"/)[1];
    for (const [x, y] of e.waypoints.slice(1, -1)) { assert.ok(path.includes(`${x},${y}`), `${e.id} misses ${x},${y}`); interior += 1; }
  }
  assert.ok(interior >= 6, `only ${interior} interior waypoints checked`);

  // 1. Outside labels sit at the top of their label box, as Bizagi draws them.
  const prj = node('138613fa-a5c1-4f67-8df8-4b7a82075753');
  assert.ok(Math.max(...baselines(prj)) < 175, 'PRJ MNC label must sit above the data object');
  assert.ok(baselines(node('274b191b-21d7-4eb0-a925-d3bd84dfd105'))[0] < 730 + 15, 'Proposal documents label starts at the top of its box');
  // 2. Data links keep their arrowhead; annotation links stay plain.
  const kinds = d.edges.map((e) => e.kind);
  assert.deepEqual([kinds.filter((k) => k === 'dataAssociation').length, kinds.filter((k) => k === 'association').length], [3, 4]);
  assert.match(group('data-bpmn-edge="dataAssociation"'), /stroke-dasharray="2 3"[\s\S]*<path d="M[^"]+" class="a-default"/);
  // 3. The pool title band spans to where its lanes start (lanes at x=76, pool at x=26), with no extra divider.
  assert.match(pool, /rotate\(-90 51 /);
  assert.doesNotMatch(pool, /class="bpmn-band"/);
  // 4. Phases are drawn over the pool and lanes, outline only.
  assert.ok(svg.indexOf('<!-- Milestones -->') > svg.indexOf('<!-- Lanes -->'));
  assert.match(group('data-bpmn-milestone='), /<rect [^>]*class="bpmn-lane"/);
  // 5. The legend block below the pool is not part of the process and is not drawn.
  assert.doesNotMatch(svg, /data-node-id="362de090-6269-4f90-8e4d-2f60b0244a67"/);
  // Text blocks keep their paragraphs, left-aligned from the top (drawn without pools, everything shows).
  const free = compileBpmn({ diagram: { ...d, pools: [], lanes: [] } }).svg;
  const legend = free.slice(free.indexOf('data-node-id="362de090-6269-4f90-8e4d-2f60b0244a67"'), free.indexOf('</g>', free.indexOf('data-node-id="362de090-6269-4f90-8e4d-2f60b0244a67"')));
  assert.match(legend, /text-anchor="start"/);
  assert.match(legend, /<tspan x="572" y="[^"]+">LEGEND<\/tspan>/);
  assert.ok(baselines(legend).length > 3);
  // 6. An unnamed element is named by its kind, never by its GUID.
  for (const n of d.nodes.filter((x) => svg.includes(`data-node-id="${x.id}"`))) {
    const head = svg.slice(svg.indexOf(`data-node-id="${n.id}"`), svg.indexOf('</title>', svg.indexOf(`data-node-id="${n.id}"`)));
    // Its own id and its lane's are identifiers, not names.
    assert.doesNotMatch(head.replace(`data-node-id="${n.id}"`, '').replace(/ data-node-lane="[^"]*"/, ''), /[0-9a-f]{8}-[0-9a-f]{4}-/, n.id);
  }
  assert.match(node('203b2b19-ad43-4ca2-bb69-e34999d20b18'), /<title>Start event<\/title>/);
});
