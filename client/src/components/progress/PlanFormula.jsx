import { Calculator, ChevronDown } from 'lucide-react';
import { date, peso } from '../../lib/format.js';
import { planFormulaExample } from '../../lib/planFormula.js';

function Step({ n, title, formula, children }) {
  return (
    <li className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
      <p className="flex items-baseline gap-2 text-sm font-semibold text-slate-900">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-700 text-[11px] font-bold text-white">{n}</span>
        {title}
      </p>
      <p className="mt-1.5 rounded-md bg-slate-50 px-2.5 py-1.5 font-mono text-[13px] text-brand-900 ring-1 ring-inset ring-slate-200">{formula}</p>
      <div className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-600">{children}</div>
    </li>
  );
}

const Example = ({ children }) => (
  <p>
    <span className="font-semibold text-slate-700">Example: </span>
    {children}
  </p>
);

/**
 * "How is this computed?" (phase plan): the four numbers of the plan explained, each with a worked example from
 * this project's own plan as it is being edited, so an engineer can follow it and it can be explained to the panel.
 * Explanation only: nothing here changes how progress is computed.
 */
export default function PlanFormula({ rows = [], contractAmount = null, today, ntp = null, target = null }) {
  const { example: ex, totals } = planFormulaExample(rows, { contractAmount, today, ntp, target });
  const ahead = totals.behind <= 0;

  return (
    <details className="group mt-4 rounded-lg border border-brand-100 bg-brand-50/60">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-semibold text-brand-800 [&::-webkit-details-marker]:hidden">
        <Calculator className="h-4 w-4" aria-hidden />
        How is this computed?
        <span className="font-normal text-slate-500">Weights, points and the planned progress</span>
        <ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ol className="grid gap-2.5 px-3 pb-3 md:grid-cols-2">
        <Step n={1} title="Weight (points)" formula="Weight = (cost of the phase ÷ total contract cost) × 100">
          <p>Taken from the approved Program of Work. The weights of all phases add up to exactly 100 points, so 1 point = 1% of the project.</p>
          {ex?.pesoShare != null && (
            <Example>
              {ex.name} = {ex.weight} pts, so it is {ex.weight}% of the contract: {ex.weight} ÷ 100 × {peso(contractAmount)} = <strong>{peso(ex.pesoShare)}</strong>.
            </Example>
          )}
          <p>Total now: <strong className={totals.weight === 100 ? 'text-emerald-700' : 'text-red-700'}>{totals.weight} / 100 points</strong>.</p>
        </Step>

        <Step n={2} title="Points done" formula="Points done = Σ points of the ticked checklist items">
          <p>
            Each phase is a checklist in Liquidation; its items share the phase weight. Ticking an item (with 1–3 proof photos) adds its points. A phase is
            complete when its points reach its weight, and it is then locked.
          </p>
          <p>This plan: <strong>{totals.points} points done</strong>.</p>
        </Step>

        <Step n={3} title="Planned today (per phase)" formula="Planned = Weight × (days since planned start ÷ days of the planned window)">
          <p>A straight line over the phase&apos;s planned dates: 0 before the start, the full weight from the planned end, rounded to whole points.</p>
          {ex ? (
            <Example>
              {ex.name} ({date(ex.start)} – {date(ex.end)}): {ex.weight} × ({ex.elapsedDays} of {ex.totalDays} days){' '}
              <strong>= {ex.plannedPoints} pts</strong> planned by today.
            </Example>
          ) : (
            <p className="font-medium text-amber-700">Set planned dates on the phases to see the planned progress.</p>
          )}
        </Step>

        <Step n={4} title="Overall progress and how far behind" formula="Overall = Σ points done · Behind = Σ planned − Σ points done">
          <p>
            Overall: <strong>{totals.points}%</strong> done against <strong>{totals.planned}%</strong> planned today, so the project is{' '}
            <strong className={ahead ? 'text-emerald-700' : 'text-amber-700'}>
              {ahead ? `${Math.abs(totals.behind)} point(s) ahead or on time` : `${totals.behind} point(s) behind`}
            </strong>
            .
          </p>
          <p>More than 5 points behind → Yellow flag; more than 15 → Red (defaults the Administrator can change). A project shows 99% until both the Auditor and PACC verify completion.</p>
        </Step>
      </ol>
    </details>
  );
}
