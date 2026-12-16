# Íconos BPMN del builder (referencia para el estilo `biz`)

Copia textual del juego de íconos del diseño del builder de procesos, tomada el 2026-12-16. Cada ícono se dibuja
en una cuadrícula de 24 × 24 con trazo de 1,5: `FRAME` es el marco del tipo, `GLYPH` el símbolo interior e `ICON`
la combinación por elemento. Las clases marcan el color: `f` se rellena con el color de fondo del tipo, `k` con el
color de trazo del tipo (símbolos rellenos) y `kl` es una línea del color de fondo sobre un símbolo relleno.

```js
const C = (r, attrs = "", cx = 12, cy = 12) => `<circle cx="${cx}" cy="${cy}" r="${r}" ${attrs}/>`;
const at = (scale, body) => `<g transform="translate(12 12) scale(${scale}) translate(-12 -12)">${body}</g>`;
const filled = (body) => body.replaceAll("<path ", '<path class="k" ');
const FRAME = {
  start: C(9.25, 'class="f"'),
  event: C(9.25, 'class="f"') + C(7.25),
  end: C(8.75, 'class="f" stroke-width="2.5"'),
  task: '<rect class="f" x="2.75" y="5.25" width="18.5" height="13.5" rx="3"/>',
  call: '<rect class="f" x="3.25" y="5.75" width="17.5" height="12.5" rx="2.75" stroke-width="2.5"/>',
  gate: '<path class="f" d="M12 2.5 21.5 12 12 21.5 2.5 12Z"/>',
};
// Símbolos en una caja de ~10 px centrada en (12, 12); cada marco los escala a su espacio interior.
const GLYPH = {
  timer: C(4.75) + '<path d="M12 9.25V12l1.75 1.25"/>',
  message: '<rect x="7.25" y="8.75" width="9.5" height="6.5" rx="1"/><path d="m7.5 9.25 4.5 3.25 4.5-3.25"/>',
  messageFilled: '<rect class="k" x="7.25" y="8.75" width="9.5" height="6.5" rx="1"/><path class="kl" d="m7.75 9.5 4.25 3 4.25-3"/>',
  signal: '<path d="M12 7.5 16.5 15.5h-9Z"/>',
  condition: '<rect x="8.5" y="7.25" width="7" height="9.5" rx="1"/><path d="M10.25 10h3.5M10.25 12h3.5M10.25 14h3.5"/>',
  multiple: '<path d="M12 7.25 16.5 10.5 14.8 15.75H9.2L7.5 10.5Z"/>',
  parallel: '<path d="M10.75 7.25h2.5v3.5h3.5v2.5h-3.5v3.5h-2.5v-3.5h-3.5v-2.5h3.5Z"/>',
  link: '<path d="M7.25 10.75H12v-2.5L16.75 12 12 15.75v-2.5H7.25Z"/>',
  compensation: '<path d="M11.75 8.5v7L7.25 12Z"/><path d="M16.75 8.5v7L12.25 12Z"/>',
  escalation: '<path d="M12 7.25 15.75 16.5 12 13.5 8.25 16.5Z"/>',
  error: '<path d="M7.75 16.25 9.75 8.5l2.75 3.75 3.75-4.5-2 7.75-2.75-3.75Z"/>',
  cancel: '<path d="m8.75 8.75 6.5 6.5m0-6.5-6.5 6.5" stroke-width="2"/>',
  terminate: C(5, 'class="k"'),
  user: C(2.25, "", 12, 9.75) + '<path d="M8 16.75a4 4 0 0 1 8 0"/>',
  service: C(1.5) + C(3.5) + '<path d="M12 7v1.5m0 7V17m-5-5h1.5m7 0H17M8.46 8.46l1.06 1.06m4.96 4.96 1.06 1.06m0-7.08-1.06 1.06m-4.96 4.96-1.06 1.06"/>',
  script: '<path d="M9.5 7.25h5.75c-1.25 1.5-1.25 3 0 4.75s1.25 3.25 0 4.75H9.5c1.25-1.5 1.25-3 0-4.75s-1.25-3.25 0-4.75Z"/><path d="M10.75 10h3m-2.75 4h3"/>',
  manual: '<path d="M9 16.75V12a1 1 0 0 1 2 0V9a1 1 0 0 1 2 0v2V8.25a1 1 0 0 1 2 0v5.25a3.25 3.25 0 0 1-3.25 3.25Z"/>',
  rule: '<rect x="7.75" y="8.5" width="8.5" height="7" rx="1"/><path d="M7.75 11h8.5m-8.5 2.25h8.5M10.75 11v4.5"/>',
  loop: '<path d="M14.6 14.4a3.25 3.25 0 1 1 .65-3.65M15.25 8v2.75H12.5"/>',
  multiInstance: '<path d="M10 9v6m2-6v6m2-6v6"/>',
  subprocess: '<rect x="9.25" y="11.25" width="5.5" height="5.5" rx="1"/><path d="M12 12.5v3m-1.5-1.5h3"/>',
};
const glyphs = (names, scale) => at(scale, names.map((n) => GLYPH[n]).join(""));
const ICON = {
  ...Object.fromEntries(["none", "timer", "message", "signal", "condition", "parallel-multiple", "multiple"].map((k) =>
    [`start-event-${k}`, FRAME.start + (k === "none" ? "" : at(1, GLYPH[{ "parallel-multiple": "parallel" }[k] ?? k]))])),
  ...Object.fromEntries([["none"], ["catch-timer", "timer"], ["catch-message", "message"], ["catch-signal", "signal"], ["catch-link", "link"], ["throw-compensation", "compensation"], ["throw-escalation", "escalation"], ["catch-condition", "condition"], ["catch-parallel-multiple", "parallel"], ["catch-multiple", "multiple"]].map(([k, g]) =>
    [`intermediate-event-${k}`, FRAME.event + (g ? at(0.78, GLYPH[g]) : "")])),
  ...Object.fromEntries([["none"], ["terminate", "terminate"], ["message", "messageFilled"], ["signal"], ["compensation"], ["escalation"], ["error"], ["cancel", "cancel"], ["multiple"]].map(([k, g]) =>
    [`end-event-${k}`, FRAME.end + (k === "none" ? "" : at(0.82, g ? GLYPH[g] : filled(GLYPH[k])))])),
  "task-none": FRAME.task,
  "user-task": FRAME.task + glyphs(["user"], 1),
  "service-task": FRAME.task + glyphs(["service"], 1.05),
  "receive-task": FRAME.task + glyphs(["message"], 1.05),
  "send-task": FRAME.task + glyphs(["messageFilled"], 1.05),
  "script-task": FRAME.task + glyphs(["script"], 1),
  "manual-task": FRAME.task + glyphs(["manual"], 1),
  "business-rule-task": FRAME.task + glyphs(["rule"], 1.05),
  "loop-marker": FRAME.task + glyphs(["loop"], 1.1),
  "parallel-mi-marker": FRAME.task + glyphs(["multiInstance"], 1),
  "subprocess-collapsed": FRAME.task + GLYPH.subprocess,
  "call-activity": FRAME.call + GLYPH.subprocess,
  "gateway-none": FRAME.gate,
  "gateway-parallel": FRAME.gate + '<path d="M12 8v8m-4-4h8" stroke-width="2"/>',
  "gateway-or": FRAME.gate + C(3.75, 'stroke-width="1.75"'),
  "gateway-eventbased": FRAME.gate + C(4.75) + C(3.75) + at(0.42, GLYPH.multiple),
  "x-gateway-exclusive-eventbased": FRAME.gate + C(4.75) + at(0.55, GLYPH.multiple),
  "x-gateway-parallel-eventbased": FRAME.gate + C(4.75) + at(0.55, GLYPH.parallel),
  "gateway-complex": FRAME.gate + '<path d="M12 7.75v8.5M7.75 12h8.5M9 9l6 6m0-6-6 6" stroke-width="1.75"/>',
  "connection": '<path d="M4.75 19.25 15 9"/><path class="k" d="M19.25 4.75 17.9 11.1l-5-5Z"/>',
  "x-message-flow": C(1.75, "", 5.75, 18.25) + '<path d="M7.25 16.75 15 9" stroke-dasharray="2.25 2"/><path d="M19.25 4.75 17.9 11.1l-5-5Z"/>',
  "x-association": '<path d="M4.75 19.25 19.25 4.75" stroke-dasharray=".01 3"/>',
  "x-data-association": '<path d="M4.75 19.25 18.5 5.5" stroke-dasharray=".01 3"/><path d="M13.5 4.75h5.75v5.75"/>',
  "participant": '<rect x="2.75" y="5.25" width="18.5" height="13.5" rx="1.5"/><path d="M6.75 5.25v13.5"/>',
  "lane": '<rect x="2.75" y="5.25" width="18.5" height="13.5" rx="1.5"/><path d="M6.75 5.25v13.5M6.75 12h14.5"/>',
  "x-phase": '<path d="M6.5 3h8l3.5 4.5-2.5 3V21h-9Z"/>',
  "data-object": '<path d="M6.75 3.25h7l3.5 3.5v14H6.75Z"/><path d="M13.75 3.25v3.5h3.5"/>',
  "data-store": '<ellipse cx="12" cy="6.75" rx="6.25" ry="2.5"/><path d="M5.75 6.75v10.5c0 1.4 2.8 2.5 6.25 2.5s6.25-1.1 6.25-2.5V6.75M5.75 10.25c0 1.4 2.8 2.5 6.25 2.5s6.25-1.1 6.25-2.5"/>',
  "text-annotation": '<path d="M9.25 4.75h-3v14.5h3"/><path d="M11.75 9h6m-6 3h6m-6 3h4"/>',
  "group": '<rect x="3.75" y="4.75" width="16.5" height="14.5" rx="2.5" stroke-dasharray="4 2.5 .01 2.5"/>',
  "x-image": '<rect x="3.25" y="5.25" width="17.5" height="13.5" rx="2"/>' + C(1.5, "", 8.5, 9.75) + '<path d="m4 17.25 5-5 4 4 3-3 3.75 3.75"/>',
  "x-header": '<rect x="3.25" y="5.25" width="17.5" height="13.5" rx="1.5"/><path d="M3.25 9.25h17.5m-17.5 4.5h17.5m-10.75-4.5v9.5"/>',
  "x-text": '<path d="M6.25 6.75h11.5M12 6.75v12m-2.5 0h5"/>',
};
```
