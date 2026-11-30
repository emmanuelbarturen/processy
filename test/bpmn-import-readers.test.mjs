import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readZip, ImportError } from '../archify/modules/bpmn-import/zip.mjs';
import { parseXml, children, attr, htmlToText } from '../archify/modules/bpmn-import/xml.mjs';

const bpm = fs.readFileSync(new URL('./fixtures/bpmn/public-works/FNDE Public Works Macroprocess - AS-IS.bpm', import.meta.url));
const code = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof ImportError, String(e)); return e.code; } assert.fail('did not throw'); };

test('zip: reads a real Bizagi file and its nested diagrams', () => {
  const outer = readZip(bpm);
  const diags = [...outer.keys()].filter((n) => n.endsWith('.diag'));
  assert.equal(diags.length, 31);
  const inner = readZip(outer.get(diags[0]));
  assert.match(inner.get('Diagram.xml').toString('utf8', 0, 300), /XPDL2\.2/);
});

test('zip: refuses non-zips, truncated files and anything over the limits', () => {
  assert.equal(code(() => readZip(Buffer.from('<?xml version="1.0"?><x/>'))), 'not-a-zip');
  assert.equal(code(() => readZip(Buffer.alloc(0))), 'not-a-zip');
  assert.ok(['zip-corrupt', 'not-a-zip'].includes(code(() => readZip(bpm.subarray(0, bpm.length - 200)))));
  assert.equal(code(() => readZip(bpm, { maxEntries: 3 })), 'zip-too-large');
  assert.equal(code(() => readZip(bpm, { maxEntryBytes: 1000 })), 'zip-too-large');
  assert.equal(code(() => readZip(bpm, { maxTotalBytes: 5000 })), 'zip-too-large');
});

test('xml: parses namespaced documents by local name and refuses DOCTYPE', () => {
  const doc = parseXml('﻿<a:root xmlns:a="urn:x"><a:item Id="1"/><a:item Id="2"/></a:root>');
  assert.deepEqual(children(doc.documentElement, 'item').map((e) => attr(e, 'Id')), ['1', '2']);
  assert.equal(code(() => parseXml('<!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>')), 'xml-doctype');
  assert.equal(code(() => parseXml('<x><y></x>')), 'xml-invalid');
});

test('xml: Bizagi documentation HTML becomes plain text', () => {
  assert.equal(htmlToText('<p style="x"><span>El registro &lt;A&gt; &amp;&nbsp;B</span></p><p>Dos</p>'), 'El registro <A> & B\nDos');
  assert.equal(htmlToText(''), '');
});
