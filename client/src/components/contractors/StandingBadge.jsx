import { Award, CircleDashed, Eye, ShieldAlert } from 'lucide-react';
import { STANDING_META, standingReasons } from '../../lib/standing.js';

const ICONS = { good: Award, watch: Eye, red: ShieldAlert, no_record: CircleDashed };

/**
 * Contractor good-standing badge (checklist #12). `standing` is the API's standing object; nothing renders without
 * one (the standing could not be read). `staff` picks the wording of the reasons (lib/standing.js), shown as the
 * tooltip and, with `withReason`, under the badge.
 */
export default function StandingBadge({ standing, staff = false, size = 'md', withReason = false }) {
  const m = standing && STANDING_META[standing.standing];
  if (!m) return null;
  const Icon = ICONS[standing.standing];
  const reasons = standingReasons(standing, { staff });
  const sz = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';
  const badge = (
    <span title={reasons.join(' ')} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold ring-1 ring-inset ${m.cls} ${sz}`}>
      <Icon className={size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden />
      {m.label}
    </span>
  );
  if (!withReason) return badge;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      {badge}
      {reasons.map((r) => <span key={r} className="text-xs text-slate-600">{r}</span>)}
    </span>
  );
}
