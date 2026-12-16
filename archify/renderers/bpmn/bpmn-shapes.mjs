// Pure BPMN shape primitives: each returns SVG markup (no <svg> wrapper) for a {x,y,width,height} box.
// Tone classes come from the template; line marks use `a-default` and symbols the `bpmn-glyph` group, so both follow the theme.
const TONE = { task: 'c-frontend', gateway: 'c-cloud', start: 'c-backend', end: 'c-security', intermediate: 'c-messagebus', data: 'c-database', plain: 'c-external' };

const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => String(r2(v));
const pt = (x, y) => `${num(x)},${num(y)}`;
const line = (cls, d, extra = '') => `<path d="${d}" class="${cls}"${extra}/>`;
const stroke = (d, extra = '') => line('a-default', d, extra);
const centre = (b) => [b.x + b.width / 2, b.y + b.height / 2];

// The process builder's icon set, copied from its design: symbols on a 24-unit grid with a 1.5 stroke,
// centred on (12,12). `k` is filled in the symbol colour; `kl` is a line in the background colour over a fill.
const C = (r, attrs = '', cx = 12, cy = 12) => `<circle cx="${cx}" cy="${cy}" r="${r}" ${attrs}/>`;
// The builder draws a nested symbol with a non-scaling stroke; the stroke is widened by 1/scale instead.
const at = (scale, body) => `<g transform="translate(12 12) scale(${scale}) translate(-12 -12)" stroke-width="${1.5 / scale}">${body}</g>`;
// Every unclassed element turns solid; a symbol with a line over its fill has its own `…Filled` entry.
const filled = (body) => body.replace(/<(path|circle|rect|ellipse) (?![^>]*\bclass=)/g, '<$1 class="k" ');
const GLYPH = {
  timer: C(4.75) + '<path d="M12 9.25V12l1.75 1.25"/>',
  timerFilled: C(4.75, 'class="k"') + '<path class="kl" d="M12 9.25V12l1.75 1.25"/>',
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
  user: C(2.25, '', 12, 9.75) + '<path d="M8 16.75a4 4 0 0 1 8 0"/>',
  service: C(1.5) + C(3.5) + '<path d="M12 7v1.5m0 7V17m-5-5h1.5m7 0H17M8.46 8.46l1.06 1.06m4.96 4.96 1.06 1.06m0-7.08-1.06 1.06m-4.96 4.96-1.06 1.06"/>',
  script: '<path d="M9.5 7.25h5.75c-1.25 1.5-1.25 3 0 4.75s1.25 3.25 0 4.75H9.5c1.25-1.5 1.25-3 0-4.75s-1.25-3.25 0-4.75Z"/><path d="M10.75 10h3m-2.75 4h3"/>',
  manual: '<path d="M9 16.75V12a1 1 0 0 1 2 0V9a1 1 0 0 1 2 0v2V8.25a1 1 0 0 1 2 0v5.25a3.25 3.25 0 0 1-3.25 3.25Z"/>',
  rule: '<rect x="7.75" y="8.5" width="8.5" height="7" rx="1"/><path d="M7.75 11h8.5m-8.5 2.25h8.5M10.75 11v4.5"/>',
  loop: '<path d="M14.6 14.4a3.25 3.25 0 1 1 .65-3.65M15.25 8v2.75H12.5"/>',
  multiInstance: '<path d="M10 9v6m2-6v6m2-6v6"/>',
  subprocess: '<rect x="9.25" y="11.25" width="5.5" height="5.5" rx="1"/><path d="M12 12.5v3m-1.5-1.5h3"/>',
};
// Gateway interiors, from the builder's gateway icons.
Object.assign(GLYPH, {
  gatewayParallel: '<path d="M12 8v8m-4-4h8" stroke-width="2"/>',
  gatewayInclusive: C(3.75, 'stroke-width="1.75"'),
  gatewayEventBased: C(4.75) + C(3.75) + at(0.42, GLYPH.multiple),
  gatewayComplex: '<path d="M12 7.75v8.5M7.75 12h8.5M9 9l6 6m0-6-6 6" stroke-width="1.75"/>',
});

const r4 = (v) => Math.round(v * 1e4) / 1e4;
// A builder symbol inside a `cell`-px square centred on (cx,cy). Stroke widths are divided by the
// scale so they render at their grid width in px at any size, export included (no vector-effect).
export function glyph(name, cx, cy, cell, { solid = false, tone, rotate = 0 } = {}) {
  const s = r4(cell / 24);
  const body = (solid ? GLYPH[`${name}Filled`] ?? filled(GLYPH[name]) : GLYPH[name])
    .replace(/stroke-width="([\d.]+)"/g, (_, w) => `stroke-width="${r4(w / s)}"`);
  const turn = rotate ? ` rotate(${rotate})` : '';
  return `<g class="bpmn-glyph"${tone ? ` data-tone="${tone}"` : ''} transform="translate(${num(cx)} ${num(cy)}) scale(${s})${turn} translate(-12 -12)" stroke-width="${r4(1.5 / s)}">${body}</g>`;
}
const toneName = (cls) => cls.replace(/^c-/, '');

const TRIGGER_GLYPH = {
  ...Object.fromEntries(['message', 'timer', 'link', 'terminate', 'error', 'signal', 'escalation', 'compensation', 'cancel', 'multiple'].map((t) => [t, t])),
  conditional: 'condition',
};
// Symbol cell per event position, as a share of the box: the builder's 18.5-unit ring in a 24-unit icon.
const EVENT_CELL = { start: 24 / 18.5, intermediate: (24 / 18.5) * 0.78, end: (24 / 18.5) * 0.82 };
export const EVENT_RING = { start: 1.5, intermediate: 1.5, end: 2.5, gap: 2 / 18.5 }; // widths in px; gap: share of the box between the two intermediate rings

export function eventShape(box, { position = 'start', trigger = 'none', throwing, interrupting = true, tone, ring = EVENT_RING } = {}) {
  const [cx, cy] = centre(box);
  const rx = box.width / 2, ry = box.height / 2;
  const d = Math.min(box.width, box.height);
  const cls = tone || TONE[position] || TONE.start;
  const sw = position === 'end' ? ring.end : position === 'intermediate' ? ring.intermediate : ring.start;
  const dash = interrupting ? '' : ' stroke-dasharray="3,2"';
  const ellipse = (inset, extra = '') => `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx - inset)}" ry="${num(ry - inset)}" class="${extra}"`;
  let out = `${ellipse(sw / 2, cls)} stroke-width="${sw}"${dash}/>`;
  if (position === 'intermediate') out += `${ellipse(sw / 2 + ring.gap * d, 'a-default')} stroke-width="${sw}"${dash}/>`;
  const name = TRIGGER_GLYPH[trigger];
  if (name) {
    const solid = trigger === 'terminate' || (throwing ?? position === 'end') && trigger !== 'conditional';
    out += glyph(name, cx, cy, d * (EVENT_CELL[position] ?? EVENT_CELL.start), { solid, tone: toneName(cls) });
  }
  return out;
}

const GATEWAY_GLYPH = { parallel: 'gatewayParallel', inclusive: 'gatewayInclusive', eventBased: 'gatewayEventBased', complex: 'gatewayComplex' };

export function gatewayShape(box, gatewayType = 'exclusive', { marker = true, tone = TONE.gateway } = {}) {
  const [cx, cy] = centre(box);
  const { x, y, width: w, height: h } = box;
  const out = `<polygon points="${pt(cx, y)} ${pt(x + w, cy)} ${pt(cx, y + h)} ${pt(x, cy)}" class="${tone}" stroke-width="1.5" stroke-linejoin="round"/>`;
  const name = GATEWAY_GLYPH[gatewayType]; // the exclusive gateway stays empty, as in the builder
  return marker && name ? out + glyph(name, cx, cy, (Math.min(w, h) * 24) / 19, { tone: toneName(tone) }) : out;
}

const TASK_GLYPH = { user: 'user', manual: 'manual', service: 'service', send: 'message', receive: 'message', script: 'script', businessRule: 'rule' };
const WIDE_TASK_GLYPH = new Set(['service', 'send', 'receive', 'businessRule']);
const LOOP_GLYPH = { standard: ['loop', 0], multiParallel: ['multiInstance', 0], multiSequential: ['multiInstance', 90] };
const activityTone = toneName(TONE.task);
const loopMark = (loop, cx, cy) => {
  const [name, rotate] = LOOP_GLYPH[loop] ?? [];
  return name ? glyph(name, cx, cy, 26, { tone: activityTone, rotate }) : '';
};

export function taskShape(box, { taskType = 'none', loop = 'none' } = {}) {
  const { x, y, width: w, height: h } = box;
  let out = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="8" class="${TONE.task}" stroke-width="1.5"/>`;
  const name = TASK_GLYPH[taskType];
  if (name) out += glyph(name, x + 16, y + 16, WIDE_TASK_GLYPH.has(taskType) ? 31.5 : 30, { solid: taskType === 'send', tone: activityTone });
  return out + loopMark(loop, x + w / 2, y + h - 9);
}

export function subprocessShape(box, { collapsed = true, loop = 'none' } = {}) {
  const { x, y, width: w, height: h } = box;
  let out = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="8" class="${TONE.task}" stroke-width="1.5"/>`;
  if (collapsed) out += glyph('subprocess', x + w / 2, y + h - 16, 40, { tone: activityTone });
  return out + loopMark(loop, x + w / 2 + (collapsed ? -18 : 0), y + h - 9);
}

export function dataObjectShape(box) {
  const { x, y, width: w, height: h } = box;
  const f = Math.min(w, h) * 0.3;
  return `<path d="M${pt(x, y)}H${num(x + w - f)}L${pt(x + w, y + f)}V${num(y + h)}H${num(x)}Z" class="${TONE.data}" stroke-width="1.5" stroke-linejoin="round"/>` + stroke(`M${pt(x + w - f, y)}V${num(y + f)}H${num(x + w)}`, ' stroke-width="1"');
}

export function dataStoreShape(box) {
  const { x, y, width: w, height: h } = box;
  const e = Math.min(h * 0.18, w * 0.25);
  return `<path d="M${pt(x, y + e)}a${num(w / 2)},${num(e)} 0 0,1 ${num(w)},0V${num(y + h - e)}a${num(w / 2)},${num(e)} 0 0,1 ${num(-w)},0Z" class="${TONE.data}" stroke-width="1.5"/>` + stroke(`M${pt(x, y + e)}a${num(w / 2)},${num(e)} 0 0,0 ${num(w)},0`, ' stroke-width="1"');
}

export function annotationShape(box) {
  const { x, y, width: w, height: h } = box;
  const b = Math.min(10, w / 3);
  return `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" class="c-mask"/>` + stroke(`M${pt(x + b, y)}H${num(x)}V${num(y + h)}H${num(x + b)}`, ' stroke-width="1.5"');
}

export function groupShape(box) {
  return `<rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="10" fill="none" class="a-default" stroke-width="1.25" stroke-dasharray="8,3,2,3"/>`;
}

export function genericShape(box) {
  return `<rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="8" class="${TONE.plain}" stroke-width="1.5"/>`;
}

export function outlineKind(node) {
  return node?.kind === 'event' ? 'ellipse' : node?.kind === 'gateway' ? 'diamond' : 'rect';
}

// Where the segment inside→outside leaves the outline. Works in box-normalised space where every
// outline is a gauge f(p)=1, so f along the segment is convex and the exit is its first unit crossing.
export function clipToOutline(kind, box, inside, outside) {
  const [cx, cy] = centre(box);
  const a = box.width / 2, b = box.height / 2;
  const u0 = (inside[0] - cx) / a, v0 = (inside[1] - cy) / b;
  const du = (outside[0] - inside[0]) / a, dv = (outside[1] - inside[1]) / b;
  const gauge = (u, v) => (kind === 'ellipse' ? Math.hypot(u, v) : kind === 'diamond' ? Math.abs(u) + Math.abs(v) : Math.max(Math.abs(u), Math.abs(v)));
  const f0 = gauge(u0, v0);
  const done = (u, v) => [r9(cx + u * a), r9(cy + v * b)];
  // The line meets the outline over an interval [lo, hi] of t (convex gauge).
  let lo, hi;
  if (kind === 'ellipse') {
    const A = du * du + dv * dv, B = 2 * (u0 * du + v0 * dv), C = u0 * u0 + v0 * v0 - 1;
    const disc = B * B - 4 * A * C;
    if (A && disc >= 0) [lo, hi] = [(-B - Math.sqrt(disc)) / (2 * A), (-B + Math.sqrt(disc)) / (2 * A)];
  } else {
    const dirs = kind === 'diamond' ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
    lo = -Infinity; hi = Infinity;
    for (const [s, q] of dirs) {
      const rate = s * du + q * dv, c = s * u0 + q * v0;
      if (Math.abs(rate) < 1e-12) { if (c > 1) { lo = undefined; break; } continue; }
      const t = (1 - c) / rate;
      if (rate > 0) hi = Math.min(hi, t); else lo = Math.max(lo, t);
    }
    if (lo > hi || !Number.isFinite(hi) && !Number.isFinite(lo)) lo = undefined;
  }
  if (lo === undefined) return f0 ? done(u0 / f0, v0 / f0) : done(1, 0); // line misses the outline: nearest point along the ray from centre
  // inside: leave through hi (stop at `outside` if that is still inside); outside: nearest crossing, preferring the segment's direction.
  const eps = 1e-9;
  if (f0 >= 1 - eps && (Math.abs(lo) <= eps || Math.abs(hi) <= eps)) return done(u0, v0); // already on the outline
  const t = f0 < 1 - eps ? Math.min(hi, 1) : lo > 0 ? lo : hi;
  return done(u0 + t * du, v0 + t * dv);
}
const r9 = (v) => Math.round(v * 1e9) / 1e9;
