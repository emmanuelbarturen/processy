import { compileBpmn } from '../renderers/bpmn/bpmn-compiler.mjs';
import { collectExplanations } from '../renderers/shared/svg-attrs.mjs';
import { applyTemplate, renderCards } from '../renderers/shared/utils.mjs';
import { validateSchema } from '../renderers/shared/validator.mjs';
import { template as bundledTemplate } from './assets.mjs';

const FRAME_MARGIN_X = 8;
const FRAME_MARGIN_TOP = 18;

const CHOICES = {
  preset: ['classic', 'signal-flow', 'blueprint', 'editorial', 'biz'],
  motion: ['live', 'still'],
  theme: ['light', 'dark'],
};

// Renders a bpmn document as an interactive process frame: a page that shows
// only the diagram, for a host to load in an <iframe srcdoc>.
export function renderProcessEmbed(diagram, { preset = 'classic', motion = 'live', theme = 'light', locale, template = bundledTemplate } = {}) {
  const chosen = { preset, motion, theme };
  for (const [name, value] of Object.entries(chosen)) {
    if (!CHOICES[name].includes(value)) throw new TypeError(`renderProcessEmbed: ${name} must be one of ${CHOICES[name].join(', ')}`);
  }
  validateSchema('bpmn', diagram);
  const meta = { ...diagram.meta, visual_preset: preset, ...(locale === undefined ? {} : { locale }) };
  const doc = { ...diagram, meta };
  // A frame fills its host edge to edge: the drawing keeps a third of the side margin and three quarters of the top one.
  const compiled = compileBpmn({ diagram: doc, marginX: FRAME_MARGIN_X, marginTop: FRAME_MARGIN_TOP });
  return applyTemplate(template, {
    title: meta.title,
    subtitle: meta.subtitle,
    svg: compiled.svg,
    cards: renderCards(doc.cards),
    locale: meta.locale,
    visualPreset: preset,
    feedbackLinks: false,
    explanations: collectExplanations('bpmn', doc),
    frame: { motion, theme },
  });
}
