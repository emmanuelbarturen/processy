#!/usr/bin/env node
// Bundles archify/embed/index.mjs into one browser ES module with no imports.
// Files the renderer reads at load time (locale catalogs, notices, the viewer
// template) are inlined into a virtual `node:fs`; any other node: import or
// a read outside that table fails the build.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, 'archify/embed/index.mjs');
const generatedValidators = path.join(root, 'archify/renderers/shared/generated-validators.mjs');
const outFile = path.join(root, 'archify/dist/processy-embed.mjs');
// Machine-independent module URLs, so the output is the same everywhere.
const FAKE_ROOT = 'file:///processy/';

function inlinedFiles() {
  const files = ['archify/assets/template.html', 'archify/NOTICE', 'archify/LICENSE', 'archify/LICENSE-MIT', 'archify/THIRD_PARTY_NOTICES.md'];
  for (const name of fs.readdirSync(path.join(root, 'archify/locales')).sort()) files.push(`archify/locales/${name}`);
  return Object.fromEntries(files.map(file => [`/processy/${file}`, fs.readFileSync(path.join(root, file), 'utf8')]));
}

const virtualFs = () => `
const files = ${JSON.stringify(inlinedFiles())};
export function readFileSync(file) {
  if (file instanceof URL) file = file.pathname;
  if (!Object.hasOwn(files, file)) throw new Error('embed bundle has no inlined file ' + file);
  return files[file];
}
export default { readFileSync };
`;
const virtualUrl = `
export function fileURLToPath(url) { return new URL(url).pathname; }
export default { fileURLToPath };
`;

// diagnostics.mjs only calls path.resolve while reporting a CLI failure, which
// never runs in the browser; the stub keeps its import from breaking the load.
const virtualPath = `
export function resolve(...parts) { return parts.join('/'); }
export default { resolve };
`;
// Free `process` and `Buffer` references (the CLI diagnostics read process.env at
// load) resolve to inert stand-ins, so the bundle never touches a Node global.
// portable-path.mjs measures UTF-8 length with Buffer.byteLength.
const processShim = `
export const process = { env: {}, argv: [], platform: 'browser' };
export const Buffer = { byteLength: (text) => new TextEncoder().encode(text).length };
`;

// The generated validators end every function with a top-level `name.evaluated =
// ...` assignment. esbuild must keep those as side effects, and that keeps every
// diagram type's schema alive. `keep` lists the names whose assignment to keep:
// a first pass drops them all, the second restores them for the survivors.
const evaluatedAssignment = /\b([A-Za-z_$][\w$]*)\.evaluated = [^;]*;/gu;
const pluginFor = keep => ({
  name: 'inline-node-reads',
  setup(b) {
    b.onResolve({ filter: /^embed-process-shim$/ }, args => ({ path: args.path, namespace: 'virtual-node' }));
    // The frame only validates bpmn. validator.mjs indexes the generated module
    // dynamically, which keeps every validator alive, so give it a bpmn-only view.
    b.onResolve({ filter: /generated-validators\.mjs$/ }, args => {
      if (args.importer === 'bpmn-validator-only') return { path: generatedValidators };
      if (!/[\\/]validator\.mjs$/u.test(args.importer)) return undefined;
      if (!/^export function bpmn\(/mu.test(fs.readFileSync(generatedValidators, 'utf8'))) {
        return { errors: [{ text: 'embed build: generated-validators.mjs no longer exports bpmn' }] };
      }
      return { path: 'bpmn-validator-only', namespace: 'virtual-node' };
    });
    b.onResolve({ filter: /^node:/ }, args => {
      if (!['node:fs', 'node:url', 'node:path'].includes(args.path)) {
        return { errors: [{ text: `embed bundle cannot use ${args.path} (imported from ${path.relative(root, args.importer)})` }] };
      }
      return { path: args.path, namespace: 'virtual-node' };
    });
    b.onLoad({ filter: /.*/, namespace: 'virtual-node' }, args => ({
      contents: { 'embed-process-shim': processShim, 'node:fs': virtualFs(), 'node:url': virtualUrl, 'node:path': virtualPath,
        'bpmn-validator-only': `export { bpmn } from ${JSON.stringify(generatedValidators)};` }[args.path],
      loader: 'js',
    }));
    b.onLoad({ filter: /\.mjs$/ }, args => {
      const url = FAKE_ROOT + path.relative(root, args.path).split(path.sep).join('/');
      let contents = fs.readFileSync(args.path, 'utf8').replaceAll('import.meta.url', JSON.stringify(url));
      if (/[\\/]diagnostics\.mjs$/u.test(args.path)) {
        // SharedArrayBuffer is missing on pages that are not cross-origin isolated.
        // readerSignal is only waited on by the CLI's uncaughtException handler,
        // which the browser never installs, so a plain buffer is safe here.
        const shared = 'new Int32Array(new SharedArrayBuffer(4))';
        if (!contents.includes(shared)) throw new Error('embed build: diagnostics.mjs no longer has the readerSignal SharedArrayBuffer to replace');
        contents = contents.replace(shared, 'new Int32Array(new ArrayBuffer(4))');
      }
      if (args.path === generatedValidators) {
        contents = contents.replace(evaluatedAssignment, (text, name) => (keep.has(name) ? text : ''));
      }
      return { contents, loader: 'js' };
    });
  },
});

const bundle = keep => build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
  minify: false,
  legalComments: 'none',
  logLevel: 'silent',
  inject: ['embed-process-shim'],
  plugins: [pluginFor(keep)],
}).catch(error => {
  console.error(error.message);
  process.exit(1);
});
const first = await bundle(new Set());
const survivors = new Set([...first.outputFiles[0].text.matchAll(/^function ([\w$]+)\(/gmu)].map(match => match[1]));
const output = (await bundle(survivors)).outputFiles[0].text;

if (process.argv.includes('--check')) {
  if (!fs.existsSync(outFile) || fs.readFileSync(outFile, 'utf8') !== output) {
    console.error('Embed bundle is stale — run pnpm run build:embed.');
    process.exit(1);
  }
} else {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, output);
}
