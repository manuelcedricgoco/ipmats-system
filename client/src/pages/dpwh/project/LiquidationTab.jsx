import { useOutletContext } from 'react-router-dom';
import { ErrorState } from '../../../components/common/Feedback.jsx';
import FinanceSection from '../../../components/liquidation/FinanceSection.jsx';
import PhaseChecklist, { PhaseProgress } from '../../../components/liquidation/PhaseChecklist.jsx';
import PhaseMaterialCards from '../../../components/liquidation/PhaseMaterialCards.jsx';
import { useApi } from '../../../hooks/useApi.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { PhaseCardsSkeleton } from '../../../components/skeletons/pageSkeletons.jsx';

/**
 * Liquidation (048): the project's money and, per construction phase, the work done and the materials used.
 *   1. Finance summary and liquidation (FinanceSection).
 *   2. One card per phase: its points, the checklist of completed activities with proof photos (ticking an item
 *      is the progress report), then its planned and installed/used materials. A phase at 100% is locked.
 *   3. The financial records with their receipts (FinanceSection).
 */
export default function LiquidationTab() {
  const { project, reloadProject, canEdit, canReport, locked } = useOutletContext();
  const { role } = useAuth(); // the System Administrator may remove work from scope (054)
  const checklist = useApi(`/projects/${project.id}/checklist`, undefined, { select: (r) => r.data });
  const phases = checklist.data?.phases || [];
  const byId = new Map(phases.map((p) => [p.id, p]));
  const completePhaseIds = new Set(phases.filter((p) => p.complete).map((p) => p.id));
  const changed = () => {
    checklist.reload();
    reloadProject?.();
  };

  let body;
  if (checklist.loading && !checklist.data) body = <PhaseCardsSkeleton />; // the phase cards' own shape (not the whole tab again)
  else if (checklist.error) body = <ErrorState error={checklist.error} onRetry={checklist.reload} />;
  else {
    body = (
      <PhaseMaterialCards
        embedded
        completePhaseIds={completePhaseIds}
        renderPhaseTop={(phase) => {
          const cp = byId.get(phase.id);
          if (!cp) return null;
          return (
            <>
              <div className="px-5 pt-3"><PhaseProgress phase={cp} /></div>
              <div className="mt-3">
                <PhaseChecklist project={project} phase={cp} canEdit={canEdit && !locked} canReport={canReport && !locked} canRemoveScope={role === 'admin' && !locked} onChanged={changed} />
              </div>
            </>
          );
        }}
      />
    );
  }

  return <FinanceSection>{body}</FinanceSection>;
}
