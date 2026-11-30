import { DOMParser } from '../code-analysis/vendor/deps.cjs';
import { ImportError } from './zip.mjs';

export function parseXml(text) {
  const src = String(text).replace(/^﻿/, '');
  if (/<!DOCTYPE/i.test(src)) throw new ImportError('xml-doctype', 'DOCTYPE/entity declarations are not allowed.');
  try {
    return new DOMParser({ onError(level, message) { throw new Error(message); } }).parseFromString(src, 'application/xml');
  } catch (e) { throw new ImportError('xml-invalid', e.message); } // the parser wraps thrown errors, so re-wrap
}

export const children = (el, localName) =>
  el ? [...el.childNodes].filter((n) => n.nodeType === 1 && n.localName === localName) : [];
export const child = (el, localName) => children(el, localName)[0] || null;
export const attr = (el, name) => (el && el.hasAttribute(name) ? el.getAttribute(name) : undefined);
export const num = (el, name) => {
  const v = attr(el, name);
  const n = v === undefined || v.trim() === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
export function htmlToText(html) {
  return String(html ?? '')
    .replace(/<\/p\s*>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, h, w) => {
      if (w) return ENT[w.toLowerCase()] ?? m;
      const cp = d ? Number(d) : parseInt(h, 16);
      return cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    })
    .split('\n').map((l) => l.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean).join('\n');
}
