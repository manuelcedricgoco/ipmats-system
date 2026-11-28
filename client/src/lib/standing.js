/**
 * Contractor good standing (checklist #12). The API sends `standing` objects
 * `{ standing, projects, rated, green, yellow, red, open_cases }` (server: services/contractorStanding.js):
 *   good       every rated project Green and no open PACC case
 *   watch      a project is Yellow (at risk), none Red: not yet good standing
 *   red        a project is Red, or under a PACC case
 *   no_record  no rated project yet
 * Staff and PACC are judged on every open case; the public and contractor accounts only on cases PACC made public.
 */
export const STANDING_META = Object.freeze({
  good: { label: 'Good standing', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-600/30' },
  watch: { label: 'Under watch', cls: 'bg-amber-50 text-amber-800 ring-amber-600/30' },
  red: { label: 'Red record', cls: 'bg-red-50 text-red-800 ring-red-600/30' },
  no_record: { label: 'No record yet', cls: 'bg-slate-100 text-slate-600 ring-slate-400/30' },
});

/** The order of the Contractors page filter. */
export const STANDING_ORDER = Object.freeze(['good', 'watch', 'red', 'no_record']);

const projects = (n) => `${n} project${n === 1 ? '' : 's'}`;

/**
 * Plain-language reasons for a standing. `staff` (true for staff and PACC) adds the PACC case clause; for anyone
 * else a "no PACC case" claim is never made, since a confidential case is not part of their view.
 */
export function standingReasons(s, { staff = false } = {}) {
  if (!s || !STANDING_META[s.standing]) return [];
  switch (s.standing) {
    case 'good':
      return [`${s.rated === 1 ? 'Its only rated project is' : `All ${s.rated} rated projects are`} Green${staff ? ', with no open PACC case' : ''}.`];
    case 'watch':
      return [`${projects(s.yellow)} at risk (Yellow). Every rated project must be Green for Good standing.`];
    case 'red': {
      const out = [];
      if (s.red) out.push(`${projects(s.red)} flagged Red.`);
      if (s.open_cases) out.push(`${projects(s.open_cases)} under a PACC case.`);
      return out;
    }
    default:
      return ['No rated project yet, so there is no track record to judge.'];
  }
}

/** Count of contractors per standing (rows without a standing are left out). */
export function countStandings(rows = []) {
  const out = Object.fromEntries(STANDING_ORDER.map((k) => [k, 0]));
  for (const r of rows) if (r.standing && out[r.standing.standing] != null) out[r.standing.standing] += 1;
  return out;
}
