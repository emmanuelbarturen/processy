import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDiagram, writeDiagram } from '../shared/cli.mjs';
import { compileBpmn } from './bpmn-compiler.mjs';
import { exportBpmnXml } from './bpmn-export.mjs';
import { PROCESS_VOCABULARY } from './bpmn-vocabulary.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const layoutJson = process.argv.includes('--layout-json');
const { diagram, template, outPath, sourceEvidence } = loadDiagram({
  rendererDir: __dirname,
  diagramType: 'bpmn',
  defaultExample: 'all-elements.bpmn.json',
  argv: process.argv.filter((arg) => arg !== '--layout-json'),
  vocabulary: PROCESS_VOCABULARY,
});

const compiled = compileBpmn({ diagram });
for (const warning of compiled.warnings) process.stderr.write(`bpmn warning: ${warning.message}\n`);

if (layoutJson) {
  const report = { ok: compiled.ok, diagram_type: 'bpmn', ...compiled.receipt, warnings: compiled.warnings };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  writeDiagram({
    outPath,
    template,
    diagramType: 'bpmn',
    // A process page shows only the diagram: no Archify footer unless the document asks for it.
    meta: { feedback_links: false, ...compiled.diagram.meta },
    svg: compiled.svg,
    cards: compiled.diagram.cards,
    sourceEvidence,
    diagram: compiled.diagram,
    // The guide credits what drew the page: BPMN is Processy's own diagram type.
    creditHref: 'https://github.com/emmanuelbarturen/processy',
    bpmnXml: exportBpmnXml(compiled).xml,
  });
}
