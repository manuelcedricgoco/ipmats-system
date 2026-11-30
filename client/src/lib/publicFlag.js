/**
 * PUBLIC PORTAL — flag shown to visitors. `public_flag` comes from the database (projects.public_flag,
 * migration 052): the project's flag as soon as DPWH Personnel upload or update it (the automatic flag,
 * or the Auditor's decision once reviewed). There is no "Under review" state any more; null only means the
 * project has not been evaluated yet (a brand-new project), shown as a neutral gray pin that is not in the legend.
 */
import { FLAG_META } from './constants.js';

export const NOT_EVALUATED = Object.freeze({ label: 'Not yet evaluated', color: '#94a3b8' });

const labelOf = (flag) => `${FLAG_META[flag].label} · ${FLAG_META[flag].long}`;

/** Map pin colour and label for a public project row. */
export function publicFlagMarker(project) {
  const flag = project?.public_flag;
  return FLAG_META[flag] ? { color: FLAG_META[flag].color, label: labelOf(flag) } : { color: NOT_EVALUATED.color, label: NOT_EVALUATED.label };
}

/** Legend under the public map, in severity order: Green, Yellow, Red. */
export const PUBLIC_FLAG_LEGEND = Object.freeze(['green', 'yellow', 'red'].map((flag) => ({ key: flag, color: FLAG_META[flag].color, label: labelOf(flag) })));
