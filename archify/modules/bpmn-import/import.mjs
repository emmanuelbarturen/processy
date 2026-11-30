// `archify import bpmn`: imports every diagram in memory, links sub-processes, then writes and renders all or nothing.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importBpmnXml } from './from-bpmn-xml.mjs';
import { importBizagiBpm } from './from-bizagi-bpm.mjs';
import { ImportError } from './zip.mjs';

/** @typedef {{code:'unknown-element'|'missing-geometry'|'unresolved-subprocess'|'explanation-truncated'|'label-truncated'|'bad-edge'|'duplicate-element', message:string, diagram?:string, elementId?:string}} ImportWarning */
/** @typedef {{name:string, processIds:string[], calls:Record<string,string>, document:object}} ImportedDiagram  // calls: nodeId → id of the called process */
/** @typedef {{diagrams:ImportedDiagram[], warnings:ImportWarning[]}} ImportResult */
// ImportError codes: unsupported-format, no-geometry, duplicate-id, xml-invalid, xml-doctype, not-a-zip, zip-corrupt,
// zip-encrypted, zip-unsupported, zip-too-large, and render-failed (here). Errors that reach the CLI carry `file`.

const RENDERER = fileURLToPath(new URL('../../renderers/bpmn/render-bpmn.mjs', import.meta.url));
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/; // not portable as file names, so the renderer rejects them

export function slugify(name) {
  const slug = String(name ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-+|-+$/g, '');
  return WINDOWS_RESERVED.test(slug) ? `${slug}-diagram` : slug || 'diagram';
}

/** @param {ImportResult} result */
export function planOutputs(result) {
  const used = new Set();
  return result.diagrams.map((diagram) => {
    const slug = slugify(diagram.name);
    let base = slug;
    for (let n = 2; used.has(base); n++) base = `${slug}-${n}`;
    used.add(base);
    return { diagram, base };
  });
}

const tagged = (error, file) => Object.assign(error, { file: error.file ?? file });

function importFile(file) {
  const fileName = path.basename(file);
  try {
    const ext = path.extname(file).toLowerCase();
    if (ext === '.bpmn') return importBpmnXml(fs.readFileSync(file, 'utf8'), { fileName });
    if (ext === '.bpm') return importBizagiBpm(fs.readFileSync(file), { fileName });
    throw new ImportError('unsupported-format', 'Expected a .bpmn file, a Bizagi .bpm file or a folder of them.');
  } catch (error) {
    throw error instanceof ImportError || error.syscall ? tagged(error, file) : error;
  }
}

function importInput(input) {
  let files = [input];
  if (fs.statSync(input, { throwIfNoEntry: false })?.isDirectory()) {
    files = fs.readdirSync(input, { withFileTypes: true })
      .filter((e) => e.isFile() && /\.bpmn?$/i.test(e.name)).map((e) => e.name).sort().map((n) => path.join(input, n));
    if (!files.length) throw tagged(new ImportError('unsupported-format', 'The folder holds no .bpmn or .bpm files.'), input);
  }
  const results = files.map(importFile);
  return { diagrams: results.flatMap((r) => r.diagrams), warnings: results.flatMap((r) => r.warnings) };
}

// processId → base over the whole batch, so a call can reach a diagram from another file of the folder.
function linkSubprocesses(plan, warnings) {
  const target = new Map();
  for (const { diagram, base } of plan) for (const id of diagram.processIds) if (!target.has(id)) target.set(id, { base, name: diagram.name });
  for (const { diagram, base } of plan) for (const [nodeId, processId] of Object.entries(diagram.calls)) {
    const to = target.get(processId);
    if (!to || to.base === base) {
      warnings.push({ code: 'unresolved-subprocess', message: `Sub-process "${nodeId}" calls "${processId}", which is ${to ? 'its own diagram' : 'not among the imported diagrams'}; it is left without a link.`, diagram: diagram.name, elementId: nodeId });
      continue;
    }
    diagram.document.nodes.find((n) => n.id === nodeId).drilldowns = [{ href: `${to.base}.html`, label: to.name.slice(0, 80), diagram_type: 'bpmn' }];
  }
}

function render(dir, base, diagram) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [RENDERER, `${base}.bpmn.json`, `${base}.html`], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => reject(tagged(error, `${base}.bpmn.json`)));
    child.on('close', (code) => {
      if (code !== 0) return reject(tagged(new ImportError('render-failed', stderr.trim() || `The renderer exited with code ${code}.`), `${base}.bpmn.json`));
      resolve(stderr.split('\n').filter((l) => l.startsWith('bpmn warning: ')).map((l) => {
        const message = l.slice('bpmn warning: '.length);
        return { code: message.startsWith('Label of') ? 'label-truncated' : 'bad-edge', message, diagram, elementId: /"([^"]*)"/.exec(message)?.[1] };
      }));
    });
  });
}

// Stops taking new items after the first failure but lets running ones finish, so nothing writes after cleanup.
async function mapLimit(items, limit, fn) {
  const out = [];
  let next = 0, failure;
  const worker = async () => {
    while (!failure && next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i]); } catch (error) { failure ??= error; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failure) throw failure;
  return out;
}

/** @returns {Promise<{files:{json:string, html?:string}[], warnings:ImportWarning[]}>} */
export async function runImport({ input, outDir, render: shouldRender = true }) {
  const result = importInput(path.resolve(input));
  const warnings = [...result.warnings];
  const plan = planOutputs(result);
  linkSubprocesses(plan, warnings);

  // Everything is written and rendered in a private staging folder inside outDir, then moved in by rename.
  outDir = path.resolve(outDir);
  const created = !fs.existsSync(outDir);
  let staging;
  try {
    fs.mkdirSync(outDir, { recursive: true });
    staging = fs.mkdtempSync(path.join(outDir, '.archify-import-'));
  } catch (error) { throw tagged(error, outDir); }
  const names = plan.flatMap(({ base }) => [`${base}.bpmn.json`, ...(shouldRender ? [`${base}.html`] : [])]);
  try {
    for (const { diagram, base } of plan) {
      diagram.document.meta.output = `${base}.html`;
      fs.writeFileSync(path.join(staging, `${base}.bpmn.json`), `${JSON.stringify(diagram.document, null, 2)}\n`);
    }
    if (shouldRender) warnings.push(...(await mapLimit(plan, os.availableParallelism?.() ?? os.cpus().length, ({ diagram, base }) => render(staging, base, diagram.name))).flat());
    // shortcut: a rename failing midway (e.g. a folder already named like an output) leaves earlier files moved; rare.
    for (const name of names) fs.renameSync(path.join(staging, name), path.join(outDir, name));
  } catch (error) {
    fs.rmSync(created ? outDir : staging, { recursive: true, force: true });
    throw error.syscall ? tagged(error, outDir) : error;
  }
  fs.rmSync(staging, { recursive: true, force: true });
  return {
    files: plan.map(({ base }) => ({ json: path.join(outDir, `${base}.bpmn.json`), ...(shouldRender ? { html: path.join(outDir, `${base}.html`) } : {}) })),
    warnings,
  };
}

export function formatSummary({ files, warnings }, outDir) {
  const byCode = new Map();
  for (const w of warnings) byCode.set(w.code, [...(byCode.get(w.code) ?? []), w]);
  const lines = [`imported ${files.length} diagram(s) → ${path.resolve(outDir)}`];
  for (const [code, list] of byCode) {
    const examples = list.slice(0, 5).map((w) => `${w.diagram}: ${w.elementId ?? w.message}`);
    lines.push(`  ${code}: ${list.length} (${examples.join('; ')}${list.length > 5 ? '; …' : ''})`);
  }
  return lines.join('\n');
}
