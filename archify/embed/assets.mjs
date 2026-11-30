import fs from 'node:fs';
import { softwareNoticesHtml } from '../renderers/shared/software-notices.mjs';

// The bundled Viewer template with software notices, exactly as loadDiagram builds it.
// The browser bundle replaces this one module with an inlined copy.
export const template = fs.readFileSync(new URL('../assets/template.html', import.meta.url), 'utf8')
  .replace('</head>', `${softwareNoticesHtml}\n</head>`);
