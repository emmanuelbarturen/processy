import { textUnits } from '../shared/utils.mjs';
import { nodeTextFit } from '../shared/text-fit.mjs';

export function fitLabel({ text, width, height, preferred = 11, minimum = 8, lineHeight = 1.25 }) {
  const source = String(text ?? '').trim();
  if (!source) return { lines: [], fontSize: preferred, truncated: false };
  const fits = (s, fs) => textUnits(s) * fs * nodeTextFit.widthFactor <= width + 1e-9;
  const wrap = (fs) => {
    const lines = [];
    let cur = '';
    for (const word of source.split(/\s+/)) {
      if (cur && fits(`${cur} ${word}`, fs)) { cur = `${cur} ${word}`; continue; }
      if (cur) lines.push(cur);
      cur = '';
      for (const ch of Array.from(word)) { // a word wider than the box splits by character
        if (!cur || fits(cur + ch, fs)) cur += ch;
        else { lines.push(cur); cur = ch; }
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };
  for (let fs = preferred; fs >= minimum; fs -= 0.5) {
    const lines = wrap(fs);
    if (lines.length * fs * lineHeight <= height + 1e-9) return { lines, fontSize: fs, truncated: false };
  }
  const fs = minimum;
  const kept = wrap(fs).slice(0, Math.max(0, Math.floor((height + 1e-9) / (fs * lineHeight))));
  if (!kept.length) return { lines: [], fontSize: fs, truncated: true };
  let last = Array.from(kept.pop());
  while (last.length && !fits(`${last.join('')}…`, fs)) last.pop();
  kept.push(`${last.join('')}…`);
  return { lines: kept, fontSize: fs, truncated: true };
}
