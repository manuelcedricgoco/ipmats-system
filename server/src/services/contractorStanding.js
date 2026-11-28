/**
 * Contractor good standing (instructor checklist #12: "paggandahin" a contractor with no bad records).
 *
 * A contractor is in GOOD STANDING when it has at least one rated project, every rated project is
 * Green, and none of its projects has an open PACC case. Otherwise:
 *   red        a project is Red, or a project has an open PACC case (under investigation / case filed)
 *   watch      no Red and no case, but a project is Yellow (at risk): not yet good standing
 *   no_record  no rated project yet (a new contractor): no track record to judge
 * It follows the projects as they are now: when a project goes back to Green and its case closes,
 * the badge comes back. Projects that were never evaluated (no flag) are not counted.
 *
 * Each audience is judged only on what it may already see, so a badge never reveals a PACC
 * investigation that is still confidential:
 *   staff       DPWH staff and PACC: the current flag and every open PACC case (v_project_summary)
 *   public      the public portal, and contractor accounts looking at OTHER companies (bidding):
 *               the reviewed public flag and only the cases PACC made public (v_public_projects, as anon)
 *   contractor  a contractor account looking at its OWN company: its projects' current flags (it
 *               already sees them) and only the cases PACC made public
 */
import { adminClient, anonClient } from '../config/supabase.js';
import { readAllPages } from '../utils/pagination.js';

export const STANDINGS = Object.freeze(['good', 'watch', 'red', 'no_record']);
export const OPEN_CASE_STATUSES = Object.freeze(['under_investigation', 'case_filed']);
const FLAGS = ['green', 'yellow', 'red'];
const CHUNK = 100;

/**
 * The standing from a contractor's projects, each `{ flag, case_status }` (flag green/yellow/red or
 * null when not rated; case_status the open PACC case or null).
 * @returns {{ standing: string, projects: number, rated: number, green: number, yellow: number, red: number, open_cases: number }}
 */
export function computeStanding(projects = []) {
  const out = { projects: projects.length, rated: 0, green: 0, yellow: 0, red: 0, open_cases: 0 };
  for (const p of projects) {
    if (FLAGS.includes(p.flag)) {
      out.rated += 1;
      out[p.flag] += 1;
    }
    if (OPEN_CASE_STATUSES.includes(p.case_status)) out.open_cases += 1;
  }
  let standing = 'no_record';
  if (out.red || out.open_cases) standing = 'red';
  else if (out.yellow) standing = 'watch';
  else if (out.green) standing = 'good';
  return { standing, ...out };
}

/** Map contractor id → standing for every id in `ids`, from rows `{ contractor_id, flag, case_status }`. */
export function groupStandings(rows, ids) {
  const by = new Map(ids.map((id) => [id, []]));
  for (const r of rows) by.get(r.contractor_id)?.push(r);
  return new Map([...by].map(([id, list]) => [id, computeStanding(list)]));
}

/** How each audience's rows are read, and which columns stand for the flag and the case. */
const SOURCES = {
  staff: { client: () => adminClient, table: 'v_project_summary', flag: 'current_flag', cases: 'pacc_case_status' },
  public: { client: () => anonClient, table: 'v_public_projects', flag: 'public_flag', cases: 'pacc_public_status' },
  contractor: { client: () => adminClient, table: 'projects', flag: 'current_flag', cases: 'pacc_public_status' },
};

/** The audience a signed-in viewer judges OTHER companies by: staff and PACC see all, anyone else the public view. */
export function audienceFor(user) {
  return ['admin', 'dpwh_personnel', 'auditor', 'pacc'].includes(user?.role) ? 'staff' : 'public';
}

/**
 * Standings of `contractorIds` as `audience` ('staff' | 'public' | 'contractor') sees them.
 * Without a database client every id gets no_record (the badge is informative, never blocking).
 * @returns {Promise<Map<string, ReturnType<typeof computeStanding>>>}
 */
export async function standingsFor(audience, contractorIds) {
  const src = SOURCES[audience];
  if (!src) throw new Error(`Unknown standing audience: ${audience}`);
  const ids = [...new Set(contractorIds.filter(Boolean))];
  const client = src.client();
  const rows = [];
  if (client && ids.length) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK);
      const page = await readAllPages(() => client.from(src.table).select(`id, contractor_id, ${src.flag}, ${src.cases}`).in('contractor_id', chunk));
      for (const r of page) rows.push({ contractor_id: r.contractor_id, flag: r[src.flag] ?? null, case_status: r[src.cases] ?? null });
    }
  }
  return groupStandings(rows, ids);
}

/**
 * standingsFor for pages where the badge is extra information: a failed read is logged and every id
 * gets null (no badge), so the page itself still loads.
 */
export async function tryStandingsFor(audience, contractorIds) {
  try {
    return await standingsFor(audience, contractorIds);
  } catch (err) {
    console.error('[contractor standing] could not be read:', err?.message ?? err);
    return new Map(contractorIds.map((id) => [id, null]));
  }
}

/** One contractor's standing as `audience` sees it. */
export async function standingOf(audience, contractorId) {
  if (!contractorId) return computeStanding([]);
  return (await standingsFor(audience, [contractorId])).get(contractorId);
}
