// Pure BPMN shape primitives: each returns SVG markup (no <svg> wrapper) for a {x,y,width,height} box.
// Tone classes come from the template; glyph strokes use `a-default` so they follow the theme.
const TONE = { task: 'c-frontend', gateway: 'c-cloud', start: 'c-backend', end: 'c-security', intermediate: 'c-messagebus', data: 'c-database', plain: 'c-external' };

const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => String(r2(v));
const pt = (x, y) => `${num(x)},${num(y)}`;
const line = (cls, d, extra = '') => `<path d="${d}" class="${cls}"${extra}/>`;
const stroke = (d, extra = '') => line('a-default', d, extra);
// Stroked as well as filled so line-only parts (cancel X, envelope flap) still show.
const fillGlyph = (d) => `<path d="${d}" class="t-primary" stroke="var(--text)" stroke-width="2" stroke-linejoin="round"/>`;
const circleD = (cx, cy, r) => `M${num(cx - r)},${num(cy)}a${num(r)},${num(r)} 0 1,0 ${num(2 * r)},0a${num(r)},${num(r)} 0 1,0 ${num(-2 * r)},0`;
const poly = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
  return `${i ? 'L' : 'M'}${pt(cx + r * Math.cos(a), cy + r * Math.sin(a))}`;
}).join('') + 'Z';
const centre = (b) => [b.x + b.width / 2, b.y + b.height / 2];

// Trigger glyphs, drawn around (c,d) within radius r. Returns [pathData, filledByDefault].
const GLYPHS = {
  message: (c, d, r) => `M${pt(c - r, d - 0.7 * r)}h${num(2 * r)}v${num(1.4 * r)}h${num(-2 * r)}zM${pt(c - r, d - 0.7 * r)}L${pt(c, d + 0.1 * r)}L${pt(c + r, d - 0.7 * r)}`,
  timer: (c, d, r) => `${circleD(c, d, r)}M${pt(c, d - 0.7 * r)}V${num(d)}L${pt(c + 0.5 * r, d + 0.3 * r)}`,
  link: (c, d, r) => `M${pt(c - r, d - 0.5 * r)}H${num(c)}V${num(d - r)}L${pt(c + r, d)}L${pt(c, d + r)}V${num(d + 0.5 * r)}H${num(c - r)}Z`,
  terminate: (c, d, r) => circleD(c, d, 0.8 * r),
  error: (c, d, r) => `M${pt(c - r, d + r)}L${pt(c - 0.4 * r, d - 0.2 * r)}L${pt(c + 0.1 * r, d + 0.3 * r)}L${pt(c + r, d - r)}L${pt(c + 0.4 * r, d + 0.2 * r)}L${pt(c - 0.1 * r, d - 0.3 * r)}Z`,
  signal: (c, d, r) => `M${pt(c, d - r)}L${pt(c + r, d + 0.8 * r)}H${num(c - r)}Z`,
  conditional: (c, d, r) => `M${pt(c - 0.7 * r, d - r)}h${num(1.4 * r)}v${num(2 * r)}h${num(-1.4 * r)}zM${pt(c - 0.4 * r, d - 0.45 * r)}h${num(0.8 * r)}M${pt(c - 0.4 * r, d)}h${num(0.8 * r)}M${pt(c - 0.4 * r, d + 0.45 * r)}h${num(0.8 * r)}`,
  escalation: (c, d, r) => `M${pt(c, d - r)}L${pt(c + 0.8 * r, d + r)}L${pt(c, d + 0.4 * r)}L${pt(c - 0.8 * r, d + r)}Z`,
  compensation: (c, d, r) => `M${pt(c, d)}L${pt(c + r, d - 0.7 * r)}V${num(d + 0.7 * r)}ZM${pt(c - r, d)}L${pt(c, d - 0.7 * r)}V${num(d + 0.7 * r)}Z`,
  cancel: (c, d, r) => `M${pt(c - 0.8 * r, d - 0.8 * r)}L${pt(c + 0.8 * r, d + 0.8 * r)}M${pt(c + 0.8 * r, d - 0.8 * r)}L${pt(c - 0.8 * r, d + 0.8 * r)}`,
  multiple: (c, d, r) => poly(c, d, r, 5),
};

export function eventShape(box, { position = 'start', trigger = 'none', throwing, interrupting = true, tone } = {}) {
  const [cx, cy] = centre(box);
  const rx = box.width / 2, ry = box.height / 2;
  const sw = position === 'end' ? 3 : 1.25;
  const dash = interrupting ? '' : ' stroke-dasharray="3,2"';
  const ring = (inset, extra = '') => `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx - inset)}" ry="${num(ry - inset)}" class="${extra}"`;
  let out = `${ring(sw / 2, tone || TONE[position] || TONE.start)} stroke-width="${sw}"${dash}/>`;
  if (position === 'intermediate') out += `${ring(3 + 0.625, 'a-default')} stroke-width="1"${dash}/>`;
  const glyph = GLYPHS[trigger];
  if (glyph) {
    const r = Math.min(rx, ry) * 0.45;
    const d = glyph(cx, cy, r);
    const filled = trigger === 'terminate' || (throwing ?? position === 'end') && trigger !== 'conditional';
    out += filled ? fillGlyph(d) : stroke(d, ' stroke-linejoin="round"');
  }
  return out;
}

export function gatewayShape(box, gatewayType = 'exclusive', { marker = true, tone = TONE.gateway } = {}) {
  const [cx, cy] = centre(box);
  const { x, y, width: w, height: h } = box;
  let out = `<polygon points="${pt(cx, y)} ${pt(x + w, cy)} ${pt(cx, y + h)} ${pt(x, cy)}" class="${tone}" stroke-width="1.5" stroke-linejoin="round"/>`;
  if (!marker) return out;
  const r = Math.min(w, h) * 0.2;
  const d = {
    exclusive: `M${pt(cx - r, cy - r)}L${pt(cx + r, cy + r)}M${pt(cx + r, cy - r)}L${pt(cx - r, cy + r)}`,
    parallel: `M${pt(cx - r, cy)}H${num(cx + r)}M${pt(cx, cy - r)}V${num(cy + r)}`,
    inclusive: circleD(cx, cy, r * 1.1),
    eventBased: `${circleD(cx, cy, r * 1.3)}${circleD(cx, cy, r * 1.0)}${poly(cx, cy, r * 0.7, 5)}`,
    complex: `M${pt(cx - r, cy)}H${num(cx + r)}M${pt(cx, cy - r)}V${num(cy + r)}M${pt(cx - 0.7 * r, cy - 0.7 * r)}L${pt(cx + 0.7 * r, cy + 0.7 * r)}M${pt(cx + 0.7 * r, cy - 0.7 * r)}L${pt(cx - 0.7 * r, cy + 0.7 * r)}`,
  }[gatewayType] ?? '';
  return d ? out + stroke(d, ' stroke-width="2"') : out;
}

const loopMark = (cx, cy) => stroke(`M${pt(cx + 4, cy - 3)}a${5},${5} 0 1,0 1,4M${pt(cx + 4, cy - 3)}l${-0.5},-3M${pt(cx + 4, cy - 3)}l3.5,0.5`, ' stroke-width="1.25"');

// 14px task-type icons in the top-left corner, drawn at (x,y).
const TASK_ICONS = {
  user: (x, y) => `${circleD(x + 6, y + 4, 3)}M${pt(x + 1, y + 13)}v-2a5,4 0 0,1 10,0v2z`,
  manual: (x, y) => `M${pt(x + 1, y + 9)}V${num(y + 3)}h2v4V${num(y + 1)}h2v6V${num(y + 2)}h2v5V${num(y + 4)}h2v6l-2,3h-6z`,
  service: (x, y) => `${circleD(x + 7, y + 7, 2.5)}M${pt(x + 7, y)}v3M${pt(x + 7, y + 11)}v3M${pt(x, y + 7)}h3M${pt(x + 11, y + 7)}h3M${pt(x + 2, y + 2)}l2,2M${pt(x + 10, y + 10)}l2,2M${pt(x + 12, y + 2)}l-2,2M${pt(x + 4, y + 10)}l-2,2`,
  receive: (x, y) => GLYPHS.message(x + 7, y + 7, 6.5),
  script: (x, y) => `M${pt(x + 3, y)}h9v11q0,3 -3,3h-8q3,0 3,-3zM${pt(x + 5, y + 3)}h5M${pt(x + 5, y + 6)}h5M${pt(x + 5, y + 9)}h3`,
  businessRule: (x, y) => `M${pt(x, y + 1)}h14v12h-14zM${pt(x, y + 5)}h14M${pt(x + 5, y + 5)}v8`,
};

export function taskShape(box, { taskType = 'none', loop = false } = {}) {
  const { x, y, width: w, height: h } = box;
  let out = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="8" class="${TONE.task}" stroke-width="1.5"/>`;
  if (taskType === 'send') out += fillGlyph(GLYPHS.message(x + 13, y + 13, 6.5)) + stroke(`M${pt(x + 6.5, y + 9.3)}L${pt(x + 13, y + 13.1)}L${pt(x + 19.5, y + 9.3)}`, ' stroke-width="1" style="stroke:var(--mask)"');
  else if (TASK_ICONS[taskType]) out += stroke(TASK_ICONS[taskType](x + 6, y + 6), ' stroke-width="1.25" stroke-linejoin="round"');
  if (loop) out += loopMark(x + w / 2, y + h - 8);
  return out;
}

export function subprocessShape(box, { collapsed = true, loop = false } = {}) {
  const { x, y, width: w, height: h } = box;
  let out = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="8" class="${TONE.task}" stroke-width="1.5"/>`;
  const my = y + h - 9;
  if (collapsed) out += `<rect x="${num(x + w / 2 - 7)}" y="${num(my - 7)}" width="14" height="14" class="a-default" stroke-width="1"/>` + stroke(`M${pt(x + w / 2 - 4, my)}h8M${pt(x + w / 2, my - 4)}v8`, ' stroke-width="1.25"');
  if (loop) out += loopMark(x + w / 2 + (collapsed ? -18 : 0), my);
  return out;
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
