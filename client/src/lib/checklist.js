/**
 * Phase checklists (046): a phase's % is the points of its ticked items; a phase at 100% is locked.
 * Display and form checks only; the API checks everything again (server services/checklist.js).
 */
export const COMPLETE_WARNING = 'This completes the phase. It will be locked and can no longer be changed.';
export const UNCHECK_REASON_MIN = 10;
export const UNCHECK_REASON_MAX = 500;
export const ITEM_MIN = 10;
export const ITEM_MAX = 300;
export const NOTE_MAX = 500;
export const MAX_ITEM_PHOTOS = 3;

export const checklistTotal = (items = []) => items.reduce((s, i) => s + (Number(i.points) || 0), 0);

/** The first problem of an edited checklist, or null. */
export function checklistProblem(items = [], weight) {
  if (!items.length) return 'Add at least one item.';
  if (items.some((i) => String(i.description || '').trim().length < ITEM_MIN || String(i.description || '').trim().length > ITEM_MAX)) {
    return `Describe each item in ${ITEM_MIN} to ${ITEM_MAX} characters.`;
  }
  if (items.some((i) => !Number.isInteger(Number(i.points)) || Number(i.points) < 1 || i.points === '')) return 'Each item is worth at least 1 whole point.';
  const total = checklistTotal(items);
  if (total !== Number(weight)) return `Items total ${total} of ${weight} points.`;
  return null;
}

export const isPhaseComplete = (phase) => Number(phase?.weight) > 0 && Number(phase.points) >= Number(phase.weight);

/** Ticking this (unticked) item gives the phase all its points. */
export const completesPhase = (phase, item) => !item.checked_at && Number(phase.points) + Number(item.points) >= Number(phase.weight);
