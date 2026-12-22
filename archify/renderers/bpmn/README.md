# BPMN Renderer and Importer

Render `diagram_type: "bpmn"` JSON files into the standard Archify HTML
template, and import `.bpmn` and Bizagi `.bpm` files into that JSON.

```bash
node archify/renderers/bpmn/render-bpmn.mjs input.bpmn.json output.html
node archify/bin/archify.mjs import bpmn <file.bpmn|file.bpm|dir> <out-dir>
```

The renderer validates input against `archify/schemas/bpmn.schema.json`. If
`output.html` is omitted it uses `meta.output`.

## bpmn or workflow

- `bpmn` with `"layout": "auto"` is for a business process you describe in
  words: write what exists and how it connects, with no coordinates, and the
  renderer places and routes everything. See [Auto layout](#auto-layout).
- `bpmn` with coordinates draws exactly what it is given. It is the target of
  the importer: an existing BPMN model keeps its layout.
- `workflow` (schema version 2) with `shape` is for a technical flow. See
  [`../workflow/README.md`](../workflow/README.md).

## Auto layout

Set `"layout": "auto"` at the root and leave out every `x`, `y`, `width`,
`height`, `waypoints` and `labelAt`. A document is in one mode or the other;
mixing them fails validation.

- Participants are `pools`, stacked top to bottom in the order you declare
  them. `lanes` are horizontal bands inside their pool.
- Every node names its `lane`, or its `pool` when that participant has no
  lanes. With no pools at all, nodes name neither and are drawn as one process.
- A pool with no nodes is drawn closed. Use it for a customer or supplier whose
  steps you do not know.
- `sequence` edges join two nodes of the same participant and set the
  left-to-right order. A flow that goes back to an earlier step is routed
  around.
- `message` edges join two participants: node to node, or a node and a pool.
- Nodes: `task` (with `taskType`), `event` (with `position` and `trigger`),
  `gateway` (with `gatewayType`) and collapsed `subprocess`. Expanded
  subprocesses, data objects, annotations, groups and milestones need
  coordinates and are refused here.
- A boundary event is an intermediate `event` with `attachedTo` naming a task
  or a subprocess, and `interrupting: false` when the task goes on. It belongs
  to the task's lane and only has flows going out. It is drawn on the bottom
  border of the task, and what it leads to in that lane is placed one row
  below; when everything it leads to is above the task (another lane), it is
  drawn on the top border instead, so its flow does not go round the task.
- Among the routes that cross no shape and run over no other flow, a flow
  takes the one that cuts across the fewest flows already drawn.

```json
{
  "schema_version": 1,
  "diagram_type": "bpmn",
  "layout": "auto",
  "meta": { "title": "Purchase request", "output": "purchase.html" },
  "pools": [{ "id": "company", "label": "Purchase request" }, { "id": "supplier", "label": "Supplier" }],
  "lanes": [
    { "id": "requester", "pool": "company", "label": "Requester" },
    { "id": "purchasing", "pool": "company", "label": "Purchasing" }
  ],
  "nodes": [
    { "id": "start", "kind": "event", "position": "start", "lane": "requester", "label": "Need found" },
    { "id": "register", "kind": "task", "taskType": "user", "lane": "requester", "label": "Register request" },
    { "id": "budget", "kind": "gateway", "gatewayType": "exclusive", "lane": "purchasing", "label": "Budget?" },
    { "id": "order", "kind": "task", "taskType": "send", "lane": "purchasing", "label": "Issue order" },
    { "id": "reject", "kind": "task", "taskType": "send", "lane": "purchasing", "label": "Notify rejection" },
    { "id": "done", "kind": "event", "position": "end", "lane": "purchasing", "label": "Order sent" },
    { "id": "rejected", "kind": "event", "position": "end", "lane": "purchasing", "label": "Rejected" }
  ],
  "edges": [
    { "id": "e1", "from": "start", "to": "register", "kind": "sequence" },
    { "id": "e2", "from": "register", "to": "budget", "kind": "sequence" },
    { "id": "e3", "from": "budget", "to": "order", "kind": "sequence", "label": "Yes" },
    { "id": "e4", "from": "budget", "to": "reject", "kind": "sequence", "label": "No" },
    { "id": "e5", "from": "order", "to": "done", "kind": "sequence" },
    { "id": "e6", "from": "reject", "to": "rejected", "kind": "sequence" },
    { "id": "m1", "from": "order", "to": "supplier", "kind": "message", "label": "Order" }
  ]
}
```

The layout aims at processes of up to about 20 steps with two or three
participants. Larger ones are drawn, but flows may cross.

## Recommended elements

A process described in words is drawn by default with these elements; every
other element stays valid when the process needs it.

| Group | Elements |
| --- | --- |
| Start | `event` at `position` `start`, `trigger` `none`, `timer` or `message` |
| Task | `task` with `taskType` `user`, `service`, `send`, `script` or `businessRule` |
| Subprocess | `subprocess`, collapsed |
| Gateway | `gateway` with `gatewayType` `exclusive` or `parallel` |
| Intermediate event | `event` at `position` `intermediate`, `trigger` `timer` or `message`, free or attached to a task (`attachedTo`) |
| End | `event` at `position` `end`, `trigger` `none`, `message` or `error` |
| Flows | edge `kind` `sequence` or `message` |
| Participants | `pools` and `lanes` |

A process is drawn as one pool named after the process, and whoever does each
step (a role, a team, an agent) is a lane inside that pool, so the lanes sit
together; steps in different lanes are joined by `sequence` flows. A second
pool is only for a participant outside the process (a customer, a supplier),
reached by `message` flows.

## Input (with coordinates)

```json
{
  "schema_version": 1,
  "diagram_type": "bpmn",
  "meta": { "title": "Order handling", "output": "order.html" },
  "pools": [{ "id": "p1", "label": "Shop", "x": 0, "y": 0, "width": 600, "height": 200 }],
  "lanes": [{ "id": "l1", "pool": "p1", "label": "Sales", "x": 30, "y": 0, "width": 570, "height": 200 }],
  "nodes": [
    { "id": "s", "kind": "event", "position": "start", "x": 60, "y": 80, "width": 36, "height": 36, "label": "Order received" },
    { "id": "t", "kind": "task", "taskType": "user", "x": 140, "y": 68, "width": 100, "height": 60, "label": "Check order" }
  ],
  "edges": [{ "id": "e1", "from": "s", "to": "t", "kind": "sequence", "waypoints": [[96, 98], [140, 98]] }]
}
```

Top-level arrays: `pools`, `lanes` (each names its `pool`), `milestones`
(phase bands: `id`, `label`, box), `nodes`, `edges`, `cards`. Required:
`schema_version`, `diagram_type`, `meta` (with `title`) and `nodes`. `meta.source` (`format` `bpmn-xml` or `bizagi-bpm`,
`file`, `diagram`) records where an import came from. `locale`, `translations`,
`visual_preset` and `feedback_links` work as in the other types.

The `biz` preset uses fixed colours per BPMN element type, in light and dark:
tasks blue, start events green, gateways yellow, intermediate events ochre and
end events red. In a BPMN map it also colours each symbol with its type colour,
tints the name band of pools and lanes and leaves the pool body unfilled. It
sets the map in the system sans typeface, so an exported image depends on the
fonts installed on the machine. The exclusive gateway is drawn empty (no X) in
every preset.

Every node has `id`, `kind`, `x`, `y`, `width`, `height`. Optional on any
node: `label` (max 400), `explanation` (max 1200, shown in the element detail),
`drilldowns` (links to other diagrams), `labelBox` (`x`, `y`, `width`, `height`
for a label drawn outside the shape).

| `kind` | Extra fields |
| --- | --- |
| `event` | `position` (required: `start`, `intermediate`, `end`); `trigger` (`none`, `message`, `timer`, `link`, `terminate`, `error`, `signal`, `conditional`, `escalation`, `compensation`, `cancel`, `multiple`; default `none`); `throwing`; `attachedTo` (host node id, makes it a boundary event); `interrupting` |
| `task` | `taskType` (`none`, `user`, `manual`, `service`, `send`, `receive`, `script`, `businessRule`); `loop` |
| `subprocess` | `collapsed` (default true); `loop` |
| `gateway` | `gatewayType` (required: `exclusive`, `parallel`, `inclusive`, `eventBased`, `complex`) |
| `dataObject`, `dataStore`, `annotation`, `group`, `text`, `generic` | none |

`loop` is `none`, `standard`, `multiParallel` or `multiSequential`. The schema
refuses event-only fields on other kinds, `taskType` outside tasks and
`gatewayType` outside gateways. `generic` is a plain box, used for elements the
importer does not know.

An edge has `id`, `from`, `to` (node ids) and `kind`: `sequence`, `message`,
`association` or `dataAssociation`. Optional: `label`, `labelAt` (`[x, y]`),
`waypoints` (at least two `[x, y]` points), `default` and `conditional` (the
slash and diamond markers on a sequence flow). An edge with a missing endpoint
or no usable waypoints is drawn straight or skipped, with a `bad-edge` warning.

Layout-quality findings (crossings, label clearance, page height, small
projected text) are warnings for `bpmn` at every quality profile, so
`finalize bpmn` delivers an imported model as it is.

The renderer prints `bpmn warning: ...` lines on stderr. `label-truncated`
means a label did not fit its box and was shortened; the full text stays in the
element detail.

## The process page

The page the renderer writes is the shared Viewer with a process in it:

- It speaks of steps, flows and lanes. `bpmn-vocabulary.mjs` replaces the
  shared Viewer wording (systems, nodes, traffic) in English and Spanish; other
  languages keep the shared catalog, and `meta.translations` still wins.
- The filter (`L`) picks lanes as well as element types. One lane shows its
  steps and the flows that touch them; two lanes show the hand-offs between
  them. A step's lane is the one drawn around its centre, so imported
  diagrams get it too.
- On a phone the process opens whole, fitted to the screen's width, with a
  hint to pinch or zoom in.
- The guide (`?`) credits Processy and links to its repository.
- Export gives a `.bpmn` file (beta, see [Exporting](#exporting-beta)), images
  (PNG, JPEG, WebP, SVG) and a short WebM video.

## Process frame

A process frame is a minimal, interactive render of a `bpmn` diagram for a host
application: no toolbar, header or navigation, just the diagram, fitted to its
box. The host loads it in an `<iframe srcdoc>` and drives it with `postMessage`.
The frame never reads or writes `localStorage`, and a step never navigates
inside it: clicking a step opens a card with its name, lane, state and
description (`explanation`).

```js
import { renderProcessEmbed } from './archify/dist/processy-embed.mjs'; // browser bundle
// Node: import { renderProcessEmbed } from './archify/embed/index.mjs';
const html = renderProcessEmbed(diagram, { preset: 'classic', motion: 'live', theme: 'light' }); // `locale` and `template` are optional too
```

`preset` is `classic`, `signal-flow`, `blueprint`, `editorial` or `biz`; `motion` is
`live` or `still`; `theme` is `light` or `dark`. A bad option throws a
`TypeError`; a bad diagram throws the usual validation error. The bundle is
built by `node scripts/build-embed.mjs` and loads on pages that are not
cross-origin isolated.

Every message carries `channel: 'processy-frame'`. The frame accepts messages
only from its parent window; the host should check `event.source` too.

| Host to frame | Fields | Effect |
| --- | --- | --- |
| `state` | `nodes: { [nodeId]: { tone, detail?, stateLabel?, here?, hereStill?, action?: { label }, marker?: { icon: 'clock', tone, sign?: 'check' or 'alert', label? } } }` | Replaces the whole state. `marker` draws a small icon in its own tone over the task-type icon; its `label` is its legend in the step card. |
| `theme` | `theme: 'light' or 'dark'` | Switches theme. |
| `motion` | `motion: 'live' or 'still'` | Switches motion. |
| `select` | `id: string or null` | Opens or closes the card without echoing. |
| `menu` | `label: string, open?: boolean` | Adds a menu button after the zoom stepper, named `label`; pressing it sends `menu`. Send it again with `open` while the host's menu is open: the chevron, pointing up, turns down. |
| `zoom` | `scale: number` | Zooms to that level (1 is 100%), between 0.25 and 3. |
| `fit` | none | Returns to the opening view, which follows the frame's size again. |
| `minimap` | `open: boolean` | Opens or closes the minimap. |

Inside the frame, Ctrl or Cmd + wheel (or a trackpad pinch) zooms the diagram; once zoomed in, dragging pans it, and so does a sideways wheel or Shift + wheel. The bottom right corner holds the zoom stepper: zoom out, the current level (click it to return to the fitted view) and zoom in; it follows the wheel.

| Frame to host | Fields | When |
| --- | --- | --- |
| `ready` | none | The frame is listening; send `state` now. |
| `select` | `id: string or null` | A person opened or closed a card. |
| `action` | `id` | A person pressed the card's action button. |
| `menu` | `left, top, right, bottom` | A person pressed the menu button; the box is the button's, in the frame's coordinates, for the host to open its menu there. |
| `minimap` | `open: boolean` | The minimap opened or closed. |

`tone` is `neutral`, `agent`, `human`, `done`, `done_late`, `near_deadline`,
`overdue`, `pending` or `external`; anything else is `neutral`. `detail`,
`here`, `stateLabel` and `action.label` are plain text, capped at 80
characters. Unknown nodes and malformed messages are ignored.

```js
const frame = document.createElement('iframe');
frame.srcdoc = renderProcessEmbed(diagram, { preset: 'signal-flow' });
document.body.append(frame);
const send = (message) => frame.contentWindow.postMessage({ channel: 'processy-frame', ...message }, '*');
addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || e.data?.channel !== 'processy-frame') return;
  if (e.data.type === 'ready') {
    send({ type: 'state', nodes: { redactar: { tone: 'human', here: 'Aqui' }, aprobar: { tone: 'pending' } } });
  } else if (e.data.type === 'select') {
    console.log('selected', e.data.id);
  }
});
```

A working host page, with the bundle and the example diagram
(`archify/examples/seo.bpmn.json`) inlined, is `examples/process-frame-demo.html`.
Open it from disk or from a static server; regenerate it with
`node scripts/build-frame-demo.mjs`.

## Exporting (beta)

```bash
archify export bpmn <input.json> <output.bpmn> [--json]
```

Writes the process as BPMN 2.0 XML with its drawing, to open and edit it in
another BPMN tool. The page's export menu downloads the same file. It holds what
the page draws, in the same places; colours and fonts are the other tool's own.

- `isExecutable` is false: the file describes the process. Forms, conditions,
  assignees and other engine settings are not in the document, so not in the file.
- `explanation` becomes `documentation`. `drilldowns`, `cards` and the page
  settings are left out.
- BPMN has no phases, plain text blocks or `generic` boxes: they are written as
  groups, text annotations and tasks.
- A data link BPMN does not allow (into a gateway, say) becomes an association.
- An intermediate event with no trigger is written as a throwing one, the only
  kind BPMN has.
- An id that is not a valid XML name is changed: accents go, other characters
  become `_`, and one that starts with a digit gets the prefix `Id_`.

`flow-changed` warns that a flow was written as another kind, because BPMN does
not allow it between those two elements; `trigger-changed`, that a `multiple`
event was written with a message and a signal. The page does not show them.

## Importing

```bash
archify import bpmn <file.bpmn|file.bpm|dir> <out-dir> [--no-render] [--json]
```

- Input is a `.bpmn` file, a Bizagi `.bpm` file, or a folder (its `.bpmn` and
  `.bpm` files, not subfolders). A `.bpm` yields one diagram per `.diag` in it.
- Each diagram becomes `<name>.bpmn.json` and `<name>.html` in `out-dir`, named
  after the diagram (slugified; a repeated name gets `-2`, `-3`), not after the
  source file. `--no-render` writes only the JSON.
- Everything is imported and rendered into a staging folder inside `out-dir`
  first, then moved in. If any file fails to import or render, nothing is
  moved. A failure while moving (rare: for example a folder already named like
  an output) can leave the files moved before it in place. Files already in
  `out-dir` are never deleted; a re-run overwrites only its own outputs.
- A call activity or sub-process that points at another imported diagram gets a
  drilldown link to it. Links resolve across all files of a folder import.
- `--json` prints `{ ok, files, warnings }`. On failure the exit code is 1 and
  the message is `import failed: <file>: <reason>`.

Edit the `.bpmn.json` afterwards (labels, `explanation`, `cards`) and render it
again with `render-bpmn.mjs`.

### Warnings

The summary groups warnings by code. They never stop the import.

| Code | Meaning |
| --- | --- |
| `unknown-element` | element type not supported; drawn as a `generic` box |
| `missing-geometry` | no usable position or bounds; the element was skipped, or a boundary event whose host is not drawn became a free event |
| `bad-edge` | a flow whose end is not drawn, or with no usable path; skipped or drawn straight |
| `duplicate-element` | several graphics entries for one element; only the first was used |
| `unresolved-subprocess` | the called process is not among the imported diagrams, or is the diagram itself; no link |
| `label-truncated` | a label over 400 characters was cut, or a label did not fit its box when rendering |
| `explanation-truncated` | documentation over 1200 characters was cut |

### Refusals

The import stops with an error for: a file with no diagram geometry
(`no-geometry`), duplicate ids (`duplicate-id`), malformed XML (`xml-invalid`),
any XML with a DOCTYPE (`xml-doctype`), a file that is not `.bpmn`, `.bpm` or a
folder holding them (`unsupported-format`), a render failure (`render-failed`),
and these archive problems: `not-a-zip`, `zip-corrupt`, `zip-encrypted`,
`zip-unsupported` (ZIP64 or an unknown compression method), `zip-too-large`.

Size limits for a `.bpm`, shared by the outer archive and the archives nested
in it: at most 2000 entries, 20 MiB per entry and 200 MiB inflated in total.

### Bizagi specifics

- Bizagi's hidden default pool (marked `isMainParticipant` in `.bpmn`, or
  `BoundaryVisible="false"` in a `.bpm`) is not drawn, but the elements of its
  process are.
- Lane positions in a Bizagi `.bpmn` export are relative to the pool; they are
  shifted to where Bizagi draws them. The same applies to lanes and phases in
  a `.bpm`.
- Bizagi stores every drawn data link as a plain association. A Bizagi
  association with exactly one end on a data object or data store becomes a
  `dataAssociation`, so it keeps its arrowhead.
- Phases (`milestones`), the diagram header and formatted text exist only in
  the native `.bpm`. A Bizagi header keeps only the diagram name; author,
  version and logo are not carried over.

### What is lost

Colours, fonts and Bizagi's custom properties are ignored. Everything else not
listed in the schema is dropped; the warnings name what could not be drawn.

The Public-Works sample models used as test fixtures are attributed in
`test/fixtures/bpmn/public-works/ATTRIBUTION.md`.
