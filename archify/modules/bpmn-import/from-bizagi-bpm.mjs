import { readZip, ImportError } from './zip.mjs';
import { importXpdl } from './from-xpdl.mjs';

// A .bpm is a zip of .diag entries, each itself a zip holding Diagram.xml (XPDL 2.2).
export function importBizagiBpm(buffer, { fileName = 'diagram.bpm', limits = {} } = {}) {
  if (Buffer.isBuffer(buffer) && /^﻿?\s*</.test(buffer.toString('utf8', 0, 64))) {
    throw new ImportError('unsupported-format', 'parece XML, no un .bpm de Bizagi; ¿es un .bpmn?');
  }
  // One budget for the outer zip and every nested one, so nesting cannot multiply the limits.
  const budget = { maxEntries: limits.maxEntries ?? 2000, maxTotalBytes: limits.maxTotalBytes ?? 200 * 2 ** 20 };
  const read = (buf) => {
    const used = {};
    const files = readZip(buf, budget, used);
    budget.maxEntries -= used.entries;
    budget.maxTotalBytes -= used.bytes;
    return files;
  };
  const outer = read(buffer);
  const entries = [...outer.keys()].filter((n) => /\.diag$/i.test(n)).sort();
  if (!entries.length) throw new ImportError('unsupported-format', 'El archivo no contiene diagramas de Bizagi (.diag); ¿es un .bpm?');
  const results = entries.map((entry) => {
    const xml = read(outer.get(entry)).get('Diagram.xml');
    if (!xml) throw new ImportError('unsupported-format', `El diagrama "${entry}" no contiene Diagram.xml.`);
    return importXpdl(xml.toString('utf8'), { fileName });
  });
  results.sort((a, b) => a.diagrams[0].name.localeCompare(b.diagrams[0].name, 'en'));
  return { diagrams: results.flatMap((r) => r.diagrams), warnings: results.flatMap((r) => r.warnings) };
}
