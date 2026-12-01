/**
 * Phase checklists (048): each construction phase is a checklist of completed activities whose
 * whole points total the phase's weight. Ticking an item (1–3 photos) is a progress report that adds
 * its points; a phase whose points reach its weight is complete and locked.
 *
 * Pure rules only (no database): templates, point splitting, seeding and the checks the API runs
 * before every write. The database trigger of 048 enforces the lock again.
 */
import { manilaDate } from './citizenReports.js';
import { isoDate, percentFromPoints, phasePoints } from './completion.js';

export const PHASE_LOCK_MESSAGE = 'This phase is complete (100%); it can no longer be changed.';
export const MAX_ITEM_PHOTOS = 3;
export const ITEM_MIN = 10;
export const ITEM_MAX = 300;
export const NOTE_MAX = 500;
export const REASON_MIN = 10;
export const REASON_MAX = 500;
export const MAX_ITEMS = 20;

/** Today in the Philippines (Asia/Manila), not the UTC day: dates typed before 08:00 Manila time are not "the future". */
const today = (now) => manilaDate(now ? new Date(now) : new Date());

const SITE_PREPARATION = [
  'Conducted initial site inspection, boundary verification, and topographic survey/staking.',
  'Completed clearing and grubbing of the project site, removing vegetation, debris, and obstructions.',
  'Installed required DPWH project billboard, safety signage, barricades, and temporary traffic management controls.',
  'Mobilized heavy equipment, manpower, and established the temporary field office and material staging area.',
];

/** Default checklist per project type and template phase name (services/completion.js PHASE_TEMPLATES). */
export const CHECKLIST_TEMPLATES = {
  road: {
    'Site Preparation': [
      'Conducted initial site inspection, boundary verification, and topographic survey/staking.',
      'Completed clearing and grubbing operations along the entire project alignment, removing vegetation, debris, and obstructions.',
      'Installed required DPWH project billboard, safety signage, barricades, and temporary traffic management controls.',
      'Mobilized heavy equipment, manpower, and established the temporary field office and material staging area.',
    ],
    Earthworks: [
      'Executed roadway excavation and removal of unsuitable soil materials to reach the required design subgrade elevation.',
      'Performed embankment filling using approved selected borrow materials in uniform layers.',
      'Completed mechanical grading, watering, and compaction of the subgrade, passing all required Field Density Tests (FDT).',
      'Finalized subgrade preparation and cross-slope shaping prior to drainage and base course works.',
    ],
    'Drainage Construction': [
      'Completed trench excavation and bedding preparation for reinforced concrete pipe culverts (RCPC) and lined canals.',
      'Installed and aligned RCPC sections, including proper joint mortaring and waterproofing.',
      'Completed rebar installation, formwork, and concrete pouring for drainage headwalls, catch basins, and side ditches.',
      'Performed structural backfilling and compaction around completed drainage structures.',
    ],
    'Road Concreting': [
      'Placed, graded, and compacted the aggregate base course to the required thickness, passing Field Density Tests (FDT).',
      'Installed steel forms, dowel bars, and tie bars along the approved line and grade.',
      'Poured, vibrated, screeded, and textured Portland Cement Concrete Pavement (PCCP), with concrete samples taken for strength tests.',
      'Completed curing, joint sawing, and joint sealing of the concrete pavement.',
    ],
    'Finishing and Inspection': [
      'Completed shoulder construction, backfilling, and slope finishing along both sides of the road.',
      'Applied pavement markings and installed permanent road signs and safety devices.',
      'Cleared the site of excess materials, equipment, and debris, and demobilized the temporary facilities.',
      'Conducted final inspection with the DPWH inspectorate team and completed all punch list items.',
    ],
  },
  bridge: {
    'Mobilization and Site Preparation': [
      'Conducted site inspection, bridge axis staking, and verification of the survey control points.',
      'Cleared the work area and built temporary access roads, detours, and work platforms.',
      'Installed the DPWH project billboard, safety signage, barricades, and traffic management controls.',
      'Mobilized cranes, piling equipment, manpower, and established the field office and staging area.',
    ],
    'Substructure (Foundation and Piers)': [
      'Completed excavation, cofferdam works, and dewatering for the abutment and pier foundations.',
      'Driven or bored the foundation piles to the required depth, with pile load and integrity tests passed.',
      'Completed rebar installation, formwork, and concrete pouring for the pile caps and footings.',
      'Constructed the abutments and piers up to the bearing seat elevation.',
    ],
    'Superstructure (Girders and Deck)': [
      'Installed bridge bearings and the girders on the approved alignment and elevation.',
      'Completed diaphragm, deck slab formwork, and rebar installation, inspected before pouring.',
      'Poured, finished, and cured the concrete deck slab, with concrete samples taken for strength tests.',
      'Installed expansion joints, railings, and deck drainage scuppers.',
    ],
    'Approaches and Slope Protection': [
      'Completed embankment filling and compaction of the bridge approaches, passing Field Density Tests (FDT).',
      'Constructed the approach slabs and concrete pavement of the approaches.',
      'Completed slope protection (grouted riprap or gabions) around the abutments and approaches.',
    ],
    'Finishing and Inspection': [
      'Applied pavement markings, painted railings, and installed permanent signs and safety devices.',
      'Cleared the waterway and site of excess materials, temporary works, and debris.',
      'Conducted final inspection with the DPWH inspectorate team and completed all punch list items.',
    ],
  },
  flood_control: {
    'Site Preparation': SITE_PREPARATION,
    'Excavation and Dewatering': [
      'Excavated the foundation trench of the structure to the design grade and line.',
      'Installed and operated the dewatering system and temporary cofferdams to keep the work area dry.',
      'Removed unsuitable materials and prepared the foundation bed, inspected before construction.',
    ],
    'Revetment / Dike Construction': [
      'Installed the toe protection and foundation of the revetment or dike.',
      'Completed rebar installation, formwork, and concrete pouring (or stone masonry) of the revetment walls.',
      'Placed and compacted the dike embankment in uniform layers, passing Field Density Tests (FDT).',
      'Installed weep holes, filter materials, and the slope protection along the structure.',
    ],
    'Drainage Outlets': [
      'Excavated and prepared the bedding of the drainage outlets and culverts.',
      'Installed the outlet pipes, flap gates, and headwalls on the approved alignment.',
      'Completed backfilling and compaction around the drainage outlets.',
    ],
    'Finishing and Inspection': [
      'Completed the access ramps, railings, and permanent signage of the structure.',
      'Cleared the waterway and site of excess materials, cofferdams, and debris.',
      'Conducted final inspection with the DPWH inspectorate team and completed all punch list items.',
    ],
  },
  building: {
    'Site Preparation': SITE_PREPARATION,
    Foundation: [
      'Completed layout, batter boards, and excavation of the footings to the design depth.',
      'Placed and compacted gravel bedding and lean concrete under the footings.',
      'Completed rebar installation, formwork, and concrete pouring of the footings and tie beams, with samples taken for strength tests.',
      'Completed backfilling and compaction, soil poisoning, and the slab on grade.',
    ],
    'Structural Frame': [
      'Completed rebar installation, formwork, and concrete pouring of the columns.',
      'Completed rebar installation, formwork, and concrete pouring of the beams and suspended slabs.',
      'Removed formwork after the required curing period and inspected the structural members.',
    ],
    'Roofing and Masonry': [
      'Installed the roof framing, purlins, and roofing sheets with flashing and gutters.',
      'Completed the concrete hollow block walls with the required reinforcement.',
      'Completed plastering of the walls and installation of door and window frames.',
    ],
    'Finishing and Inspection': [
      'Completed the electrical, plumbing, and sanitary installations, tested and approved.',
      'Completed floor tiling, ceiling works, painting, doors, and windows.',
      'Cleared the site of excess materials and debris, and demobilized the temporary facilities.',
      'Conducted final inspection with the DPWH inspectorate team and completed all punch list items.',
    ],
  },
  water_supply: {
    'Site Preparation': SITE_PREPARATION,
    'Source Development': [
      'Completed drilling or development of the water source (well, spring box, or intake).',
      'Installed the pump, motor, and controls at the source.',
      'Conducted pumping and yield tests, and water quality tests of the source.',
    ],
    'Transmission and Distribution Lines': [
      'Completed trench excavation along the approved pipeline alignment.',
      'Laid, joined, and bedded the transmission and distribution pipes with fittings and valves.',
      'Completed backfilling, compaction, and surface restoration of the pipe trenches.',
      'Installed service connections, tap stands, and valve boxes.',
    ],
    'Reservoir and Structures': [
      'Completed excavation and foundation works of the reservoir and pump house.',
      'Completed rebar installation, formwork, and concrete pouring of the reservoir walls and roof.',
      'Completed the pump house, fencing, and appurtenant structures.',
    ],
    'Testing and Commissioning': [
      'Conducted pressure and leak tests of the pipelines and the reservoir.',
      'Disinfected the system and passed the water quality tests.',
      'Conducted test runs, final inspection, and turnover of the system to the beneficiary.',
    ],
  },
  other: {
    'Site Preparation': SITE_PREPARATION,
    'Main Works': [
      'Completed layout, excavation, and foundation works of the main structure.',
      'Completed the principal construction works according to the approved plans.',
      'Completed the required material tests and inspections of the main works.',
    ],
    'Finishing and Inspection': [
      'Completed finishing works, signage, and safety devices.',
      'Cleared the site of excess materials, equipment, and debris.',
      'Conducted final inspection with the DPWH inspectorate team and completed all punch list items.',
    ],
  },
};

/**
 * Split `total` whole points over `count` items by largest remainder, earlier items getting the extra
 * point (10 over 4 → [3, 3, 2, 2]). Fewer items when there are fewer points than items, so each item
 * keeps at least one point (2 over 4 → [1, 1]); [] for 0 points.
 */
export function splitPoints(total, count) {
  const t = Math.max(0, Math.trunc(Number(total) || 0));
  const n = Math.min(Math.max(0, Math.trunc(Number(count) || 0)), t);
  if (!n) return [];
  const base = Math.floor(t / n);
  const extra = t - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/** The template descriptions for a phase: its project type first, then any type with that phase name. */
function templateFor(projectType, name) {
  const own = CHECKLIST_TEMPLATES[projectType]?.[name];
  if (own) return own;
  for (const phases of Object.values(CHECKLIST_TEMPLATES)) if (phases[name]) return phases[name];
  return null;
}

/** Group descriptions into `n` items (in order) when there are fewer points than template items. */
function mergeInto(descriptions, n) {
  if (n <= 0) return [];
  if (n >= descriptions.length) return descriptions.slice(0, n);
  const out = Array.from({ length: n }, () => []);
  descriptions.forEach((d, i) => out[Math.floor((i * n) / descriptions.length)].push(d));
  return out.map((group) => group.join(' ').slice(0, ITEM_MAX));
}

function itemsOver(projectType, name, total) {
  const descriptions = templateFor(projectType, name);
  if (!descriptions) return total > 0 ? [{ description: `Work on ${name}`.slice(0, ITEM_MAX), points: total }] : [];
  const points = splitPoints(total, descriptions.length);
  const texts = mergeInto(descriptions, points.length);
  return points.map((p, i) => ({ description: texts[i], points: p }));
}

/** The default checklist of a phase: its template split over the weight, or one item for the whole weight. */
export function defaultItems(projectType, phase) {
  return itemsOver(projectType, phase.name, Number(phase.weight));
}

/**
 * The first checklist of a phase that has none. Points already reported (before 048) become one ticked
 * legacy item, and the defaults share what is left, so the phase keeps its progress.
 */
export function seedItems(projectType, phase, lastChangeDate) {
  const done = phasePoints(phase);
  const weight = Number(phase.weight);
  const items = [];
  if (done > 0) {
    items.push({ description: `Progress reported before the checklist (${done} pts)`, points: done, is_legacy: true, checked_at: lastChangeDate || today() });
  }
  for (const d of itemsOver(projectType, phase.name, weight - done)) items.push({ ...d, is_legacy: false, checked_at: null });
  return items;
}

export const isPhaseComplete = (phase) => Number(phase?.weight) > 0 && phasePoints(phase) >= Number(phase.weight);
const isTicked = (item) => Boolean(item?.checked_at);

/** Checks of PUT /projects/:id/phases/:phaseId/checklist. `items`: [{ id?, description, points }] in order. */
export function checkChecklistSave({ phase, existing = [], items = [] }) {
  if (isPhaseComplete(phase)) return [{ field: 'phase', message: PHASE_LOCK_MESSAGE }];
  const problems = [];
  const add = (field, message) => problems.push({ field, message });
  const byId = new Map(existing.map((i) => [i.id, i]));
  if (!items.length || items.length > MAX_ITEMS) add('items', `A checklist has 1 to ${MAX_ITEMS} items.`);

  const kept = new Set();
  items.forEach((it, i) => {
    const f = `items.${i}`;
    const text = String(it.description ?? '').trim();
    if (text.length < ITEM_MIN || text.length > ITEM_MAX) add(`${f}.description`, `Describe each item in ${ITEM_MIN} to ${ITEM_MAX} characters.`);
    if (!Number.isInteger(Number(it.points)) || Number(it.points) < 1) add(`${f}.points`, 'Each item is worth at least 1 whole point.');
    if (it.id) {
      const old = byId.get(it.id);
      if (!old) return add(`${f}.id`, 'An item does not belong to this phase.');
      kept.add(it.id);
      if (isTicked(old) && (text !== String(old.description).trim() || Number(it.points) !== Number(old.points))) {
        add(`${f}.description`, 'A ticked item cannot be changed. Undo the tick first.');
      }
    }
  });
  for (const old of existing) {
    if (isTicked(old) && !kept.has(old.id)) add('items', `"${old.description}" is ticked and cannot be removed. Undo the tick first.`);
  }
  const total = items.reduce((s, it) => s + (Number(it.points) || 0), 0);
  const weight = Number(phase.weight);
  if (total !== weight) add('items', `The items total ${total} of ${weight} points: they must total the phase weight.`);
  return problems;
}

/** Report-date rules shared with progress reports (validationRules.checkProgressUpdate). */
function dateProblems({ project, lastReportDate, reportDate, now }) {
  const problems = [];
  if (!reportDate) problems.push({ field: 'report_date', message: 'Give the date the work was finished.' });
  else if (reportDate > today(now)) problems.push({ field: 'report_date', message: 'The report date cannot be in the future.' });
  else if (project?.notice_to_proceed && reportDate < project.notice_to_proceed) {
    problems.push({ field: 'report_date', message: `The report date cannot be earlier than the Notice to Proceed (${project.notice_to_proceed}).` });
  } else if (lastReportDate && reportDate < lastReportDate) {
    problems.push({ field: 'report_date', message: `A later report already exists (${lastReportDate}). Progress reports must be in date order.` });
  }
  return problems;
}

/** Checks of POST /projects/:id/checklist/:itemId/check. */
export function checkTick({ project, phase, item, lastReportDate = null, reportDate, photoCount = 0, note = '', now }) {
  if (isPhaseComplete(phase)) return [{ field: 'phase', message: PHASE_LOCK_MESSAGE }];
  const problems = [];
  if (isTicked(item)) problems.push({ field: 'item', message: 'This item is already ticked.' });
  problems.push(...dateProblems({ project, lastReportDate, reportDate, now }));
  if (photoCount < 1 || photoCount > MAX_ITEM_PHOTOS) problems.push({ field: 'photos', message: `Attach 1 to ${MAX_ITEM_PHOTOS} photos that prove this item.` });
  if (String(note || '').length > NOTE_MAX) problems.push({ field: 'note', message: `The note can be at most ${NOTE_MAX} characters.` });
  return problems;
}

/** Checks of POST /projects/:id/checklist/:itemId/uncheck. */
export function checkUntick({ phase, item, reason }) {
  if (isPhaseComplete(phase)) return [{ field: 'phase', message: PHASE_LOCK_MESSAGE }];
  const problems = [];
  if (!isTicked(item)) problems.push({ field: 'item', message: 'This item is not ticked.' });
  const len = String(reason || '').trim().length;
  if (len < REASON_MIN || len > REASON_MAX) problems.push({ field: 'reason', message: `Explain why the tick is undone (${REASON_MIN}–${REASON_MAX} characters).` });
  return problems;
}

/**
 * Removed from scope (owner decision 2026-12-02): the Admin closes an open item whose work was taken out of the
 * contract (deductive variation order), with a reason. Its points count, so the phase can complete; it is labelled.
 */
export function checkRemoveFromScope({ phase, item, reason }) {
  if (isPhaseComplete(phase)) return [{ field: 'phase', message: PHASE_LOCK_MESSAGE }];
  const problems = [];
  if (isTicked(item)) problems.push({ field: 'item', message: 'This item is already done; only an open item can be removed from scope.' });
  const len = String(reason || '').trim().length;
  if (len < REASON_MIN || len > REASON_MAX) problems.push({ field: 'reason', message: `Explain why the work was removed from the contract (${REASON_MIN}–${REASON_MAX} characters).` });
  return problems;
}

/** The phases with one phase's points changed (input untouched). */
function withPoints(phases, phase, points) {
  return phases.map((p) => (p.id === phase.id ? { ...p, points, accomplishment: percentFromPoints(points, p.weight) } : p));
}

/**
 * What a tick changes, for the report: the phase gains the item's points. The phase itself is written by the
 * database (048 trigger phase_checklist_items_points), never from this read, so two ticks at once both count.
 * Returns { changes: [{ phase, from, to, note }], phases } (the phases as expected after the tick).
 */
export function tickPatch({ phases, phase, item, note = '' }) {
  const from = phasePoints(phase);
  const to = from + Number(item.points);
  const extra = String(note || '').trim();
  return {
    changes: [{ phase, from, to, note: extra ? `${item.description} — ${extra}` : item.description }],
    phases: withPoints(phases, phase, to),
  };
}

/** What removing an item from scope changes, for the report: like a tick, labelled "Removed from scope". */
export function removePatch({ phases, phase, item, reason }) {
  const t = tickPatch({ phases, phase, item });
  t.changes[0].note = `Removed from scope: ${item.description} — ${String(reason).trim()}`;
  return t;
}

/** What an untick changes, for the report: the phase loses the item's points. Same shape as tickPatch. */
export function untickPatch({ phases, phase, item }) {
  const from = phasePoints(phase);
  const to = Math.max(0, from - Number(item.points));
  return {
    changes: [{ phase, from, to, note: `Undone: ${item.description}` }],
    phases: withPoints(phases, phase, to),
  };
}

/** The changes restated from the phases as stored after the write: same step, the stored points as `to`. */
export function restateChanges(changes, fresh) {
  const byId = new Map(fresh.map((p) => [p.id, p]));
  return changes.map((c) => {
    const now = byId.get(c.phase.id);
    if (!now) return c;
    const to = phasePoints(now);
    return { ...c, phase: now, from: to - (c.to - c.from), to };
  });
}

/** The actual completion date a report gives: its date once every phase (as stored) has all its points. */
export const completionDateFor = (phases, reportDate) => (phases.length > 0 && phases.every(isPhaseComplete) ? reportDate : null);

/**
 * A phase-plan weight change: the unticked items share `newWeight − ticked points`, in order. Returns
 * { items } (same items, new points) or { problem } when they cannot each keep a whole point.
 */
export function respreadForWeight({ items, newWeight }) {
  const weight = Number(newWeight);
  const ticked = items.filter(isTicked).reduce((s, i) => s + Number(i.points), 0);
  const open = items.filter((i) => !isTicked(i));
  const left = weight - ticked;
  if (left < 0 || left < open.length || (left > 0 && !open.length)) {
    return { problem: `The new weight (${weight}) must leave at least 1 point for each unticked item (${ticked} points are already ticked, ${open.length} item${open.length === 1 ? '' : 's'} left).` };
  }
  const points = splitPoints(left, open.length);
  let k = 0;
  return { items: items.map((i) => (isTicked(i) ? i : { ...i, points: points[k++] })) };
}
