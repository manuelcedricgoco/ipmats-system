import { ChevronDown, ClipboardList, Images, Lock, Plus, Trash2, TrendingDown, TrendingUp, Wrench } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Button from '../../../components/common/Button.jsx';
import { Card, CardHeader, StatCard } from '../../../components/common/Card.jsx';
import { Alert, EmptyState, ErrorState } from '../../../components/common/Feedback.jsx';
import { TabSkeleton } from '../../../components/common/RouteSkeleton.jsx';
import { Field, Input, Textarea } from '../../../components/common/Form.jsx';
import Modal from '../../../components/common/Modal.jsx';
import ReferencePhotosInput from '../../../components/progress/ReferencePhotosInput.jsx';
import { PhaseChanges, SnapshotBreakdown } from '../../../components/progress/ReportPhotos.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { useApi } from '../../../hooks/useApi.js';
import { api } from '../../../lib/api.js';
import { byLabel } from '../../../lib/permissions.js';
import { date, pct, todayIso } from '../../../lib/format.js';
import {
  MAX_PHOTOS_PER_PHASE,
  PHASE_NOTE_MAX,
  PHASE_NOTE_MIN,
  VERIFIED_LOCK_MESSAGE,
  officialProgress,
  overallPoints,
  phasePlanPayload,
  phasePlanReady,
  planWeightProblem,
  planWeightTotal,
  pointsProblem,
  pointsText,
  progressDecreased,
  progressFormData,
  progressFormProblem,
  progressFormRows,
  rowChanged,
} from '../../../lib/progress.js';

/** Server errors: the main message plus every detail the checks returned. */
function ServerError({ err, title }) {
  if (!err) return null;
  const details = (err.details || []).filter((d) => d.message !== err.message);
  return (
    <Alert tone="error" title={title}>
      <p>{err.message}</p>
      {details.length > 0 && <ul className="mt-1 list-disc pl-4">{details.map((d, i) => <li key={i}>{d.message}</li>)}</ul>}
    </Alert>
  );
}

/**
 * WEEK 2 — Phase-by-phase progress page (Tracy Ann Milaflores, front-end).
 * 035: each construction phase has a weight in points (the weights total 100) and its progress is the points done
 * ("8 / 15"); overall completion is the sum of the points, a whole number. Every report shows, per changed phase,
 * what was finished and the 1–3 photos that prove it. Progress rules (030): a verified project is locked.
 */
export default function ProgressTab() {
  // canEdit: the phase plan (DPWH Personnel); canReport: progress reports (Personnel).
  const { project, reloadProject, canEdit: canEditPlan, canReport: canReportAny, canConfirmCompletion, locked: projectLocked } = useOutletContext();
  const toast = useToast();
  const phases = useApi(`/projects/${project.id}/phases`, undefined, { select: (r) => r.data });
  const history = useApi(`/projects/${project.id}/progress`, undefined, { select: (r) => r.data });
  const [reporting, setReporting] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [openRow, setOpenRow] = useState(null);

  if (phases.loading && !phases.data) return <TabSkeleton label="Loading phases…" />;
  if (phases.error) return <ErrorState error={phases.error} onRetry={phases.reload} />;
  const d = phases.data;
  const reports = history.data || [];
  const locked = Boolean(projectLocked || d.locked);
  const canEdit = canEditPlan && !locked;
  const canReport = canReportAny && !locked;

  const saved = (message) => {
    setReporting(false);
    setPlanning(false);
    toast.success(message);
    phases.reload();
    history.reload();
    reloadProject();
  };

  if (!d.phases.length) {
    return (
      <>
        <EmptyState
          icon={ClipboardList}
          title="No construction phases yet"
          description={canEdit ? 'Set up the phases from the approved program of work. A template for this project type is filled in for you.' : 'DPWH personnel have not set up the phases for this project yet.'}
          action={canEdit && <Button icon={Wrench} onClick={() => setPlanning(true)}>Set up phases</Button>}
        />
        <PhasePlanModal open={planning} onClose={() => setPlanning(false)} project={project} phases={d.template || []} isNew onSaved={() => saved('Phase plan saved.')} />
      </>
    );
  }

  const slipping = d.slippage < 0;
  const totalWeight = d.phases.reduce((s, x) => s + Number(x.weight), 0);
  const totalPoints = d.phases.reduce((s, x) => s + Number(x.points || 0), 0);
  return (
    <div className="space-y-6">
      {locked && (
        <Alert tone="info" title="Completed – verified">
          <span className="inline-flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" aria-hidden />{VERIFIED_LOCK_MESSAGE}</span>
        </Alert>
      )}
      <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Overall completion" value={pct(d.overall_progress)} hint={d.completion_label || 'Sum of the points done'} icon={TrendingUp} tone="green" />
        <StatCard label="Planned as of today" value={pct(d.planned_progress)} hint="From the phase schedule" icon={ClipboardList} />
        <StatCard
          label="Slippage"
          value={`${d.slippage > 0 ? '+' : ''}${Math.round(d.slippage)} pts`}
          hint={slipping ? 'Behind schedule' : 'On or ahead of schedule'}
          icon={slipping ? TrendingDown : TrendingUp}
          tone={d.slippage < -10 ? 'red' : slipping ? 'yellow' : 'green'}
        />
        <StatCard label="Progress reports" value={reports.length} hint={reports[0] ? `Last: ${date(reports[0].report_date)}` : 'None yet'} icon={ClipboardList} tone="slate" />
      </div>
      {d.completion_label && !locked && (
        <Alert tone="info" title={d.completion_label}>
          Every completion requirement is met. The project shows at most 99% until both the Auditor and PACC verify its completion (Flag & audit tab).
        </Alert>
      )}

      <Card className="overflow-hidden">
        <CardHeader
          title="Construction phases"
          description="Each phase's weight is its share of the project in points. Its progress is the points done, proven by the photos of the reports; overall completion is the sum of the points."
          actions={
            (canEdit || canReport) && (
              <>
                {canEdit && <Button size="sm" variant="secondary" icon={Wrench} onClick={() => setPlanning(true)}>Edit phase plan</Button>}
                {canReport && <Button size="sm" icon={TrendingUp} onClick={() => setReporting(true)}>Submit progress update</Button>}
              </>
            )
          }
        />
        <p className="px-4 pt-3 text-xs text-slate-500 md:hidden" aria-hidden>Swipe sideways to see all columns →</p>
        <div className="relative overflow-x-auto">
          <table className="table-sticky-first min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">Phase</th>
                <th scope="col" className="px-4 py-3 text-right">Points done</th>
                <th scope="col" className="px-4 py-3 text-right">Planned today</th>
                <th scope="col" className="px-4 py-3">Planned</th>
                <th scope="col" className="px-4 py-3">Actual</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {d.phases.map((ph) => {
                const plannedPts = phasePlannedPoints(ph);
                const behind = plannedPts != null && ph.points < plannedPts;
                const done = ph.points >= ph.weight;
                return (
                  <tr key={ph.id} className="transition-colors hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {ph.sequence_no}. {ph.name}
                      {ph.remarks && <span className="block text-xs font-normal text-slate-500">{ph.remarks}</span>}
                    </td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${done ? 'text-emerald-700' : 'text-slate-900'}`}>{pointsText(ph.points, ph.weight)}</td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right tabular-nums ${behind ? 'font-semibold text-amber-700' : 'text-slate-600'}`}>{plannedPts == null ? '—' : pointsText(plannedPts, ph.weight)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{ph.planned_start ? `${date(ph.planned_start)} – ${date(ph.planned_end)}` : '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {ph.actual_start ? `${date(ph.actual_start)} – ${ph.actual_end ? date(ph.actual_end) : 'ongoing'}` : <span className="text-slate-400">Not started</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-50 font-semibold">
              <tr>
                <td className="px-4 py-3">Overall</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{pointsText(totalPoints, totalWeight)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600">{pct(d.planned_progress)}</td>
                <td colSpan={2} className="px-4 py-3 text-right tabular-nums">{pct(d.overall_progress)} complete</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Progress report history"
          description="Every update submitted by DPWH personnel, newest first. Open a row to see what was finished in each phase and the photos that prove it. Photo links open for one hour; reload the page for fresh links."
        />
        {reports.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">No progress reports yet.</p>
        ) : (
          <div className="relative max-h-[36rem] overflow-auto">
            <table className="table-sticky-first min-w-full divide-y divide-slate-200 text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-2.5">Report date</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Overall</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Change</th>
                  <th scope="col" className="px-4 py-2.5">Work done</th>
                  <th scope="col" className="px-4 py-2.5">Submitted by</th>
                  <th scope="col" className="px-4 py-2.5"><span className="sr-only">Details</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((u, i) => {
                  const change = Math.round(Number(u.overall_progress) - Number(reports[i + 1]?.overall_progress ?? 0));
                  const open = openRow === u.id;
                  const photos = u.photos || [];
                  const changes = u.phase_changes || [];
                  const summary = changes.length ? changes.map((c) => `${c.name}: ${c.note || `${c.from} → ${c.to}`}`).join(' · ') : u.description || u.remarks || '—';
                  return (
                    <Fragment key={u.id}>
                      <tr className="cursor-pointer transition-colors hover:bg-slate-50" onClick={() => setOpenRow(open ? null : u.id)}>
                        <td className="whitespace-nowrap px-4 py-2.5">{date(u.report_date)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{pct(u.overall_progress)}</td>
                        <td className={`px-4 py-2.5 text-right tabular-nums ${change > 0 ? 'text-emerald-700' : change < 0 ? 'text-red-700' : 'text-slate-400'}`}>
                          {change > 0 ? '+' : ''}{change}
                        </td>
                        <td className="max-w-xs px-4 py-2.5 text-slate-600">
                          <span className="line-clamp-2">{summary}</span>
                          {photos.length > 0 && <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500"><Images className="h-3.5 w-3.5" aria-hidden />{photos.length} photo{photos.length === 1 ? '' : 's'}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{byLabel(u.submitted_by_name, u.submitted_by_role)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button type="button" aria-expanded={open} aria-label="Show details" className="rounded p-1 text-slate-400 hover:bg-slate-100">
                            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={6} className="space-y-3 bg-slate-50 px-4 py-3">
                            {u.description && (
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Work done</p>
                                <p className="mt-0.5 whitespace-pre-line break-words text-slate-800">{u.description}</p>
                              </div>
                            )}
                            <PhaseChanges changes={changes} photos={photos} />
                            {u.remarks && (
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Remarks</p>
                                <p className="mt-0.5 whitespace-pre-line break-words text-slate-700">{u.remarks}</p>
                              </div>
                            )}
                            <div>
                              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">All phases at this date</p>
                              <SnapshotBreakdown phases={u.phase_snapshot || []} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ProgressModal open={reporting} onClose={() => setReporting(false)} project={project} phases={d.phases} lastReport={reports[0]} canConfirmCompletion={canConfirmCompletion} onSaved={(r) => saved(`Progress update saved. Overall completion is now ${pct(r.overall_progress)}.`)} />
      <PhasePlanModal open={planning} onClose={() => setPlanning(false)} project={project} phases={d.phases} onSaved={() => saved('Phase plan updated.')} />
    </div>
  );
}

/** The points a phase should have today according to its planned window (whole number), or null without planned dates. */
export function phasePlannedPoints(ph, today = todayIso()) {
  if (!ph.planned_start || !ph.planned_end) return null;
  const t = new Date(`${today}T00:00:00Z`);
  const s = new Date(`${ph.planned_start}T00:00:00Z`);
  const e = new Date(`${ph.planned_end}T00:00:00Z`);
  const share = t <= s ? 0 : t >= e ? 1 : (t - s) / (e - s);
  return Math.round(Number(ph.weight) * share);
}

/**
 * WEEK 2 — Progress update form for DPWH personnel (Tracy Ann Milaflores).
 * 035: points done per phase (whole numbers, 0 to the weight). Every phase whose points change needs a short note of
 * what was finished and 1–3 photos that prove it (multipart: the fields as JSON in "payload", the photos in
 * "photos_<phase id>").
 */
export function ProgressModal({ open, onClose, project, phases, lastReport, canConfirmCompletion = false, onSaved }) {
  const [rows, setRows] = useState(() => progressFormRows(phases));
  const [reportDate, setReportDate] = useState(todayIso());
  const [remarks, setRemarks] = useState('');
  const [completion, setCompletion] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!open) {
      setRows((rs) => rs.map((r) => ({ ...r, files: [] }))); // closing the form drops the photos (their previews are revoked)
      return;
    }
    setRows(progressFormRows(phases));
    setReportDate(todayIso());
    setRemarks('');
    setCompletion(project.actual_completion_date || '');
    setErr(null);
    setTried(false);
  }, [open, phases, project]);

  const valid = rows.every((r) => !pointsProblem(r));
  const computed = valid ? overallPoints(rows) : null;
  // What will be stored and shown: at most 99% until the Auditor and PACC verify (030).
  const overall = computed == null ? null : officialProgress(computed, project.completion_verified_at);
  const previous = officialProgress(overallPoints(rows.map((r) => ({ ...r, points: r.previous }))), project.completion_verified_at);
  const allDone = valid && rows.length > 0 && rows.every((r) => Number(r.points) >= r.weight);
  const completionDate = canConfirmCompletion && allDone ? completion : '';
  const decreased = progressDecreased(rows);
  const problem = progressFormProblem({ rows, completionDate });
  const setRow = (i, patch) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const submit = async (e) => {
    e.preventDefault();
    setTried(true);
    if (problem) {
      setErr({ message: problem });
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const fd = progressFormData({ report_date: reportDate, remarks: remarks.trim() || undefined, actual_completion_date: completionDate || undefined }, rows);
      const res = await api.post(`/projects/${project.id}/progress`, fd);
      onSaved(res.data);
    } catch (e2) {
      setErr(e2);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Submit progress update"
      description={lastReport ? `Last report: ${date(lastReport.report_date)} (${pct(lastReport.overall_progress)})` : 'First progress report for this project'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="progress-form" loading={saving}>Save progress update</Button>
        </>
      }
    >
      <form id="progress-form" onSubmit={submit} className="space-y-4">
        <ServerError err={err} title="The update was not saved" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Report date" required hint="Cannot be in the future or before the last report">
            {(a) => <Input {...a} type="date" value={reportDate} max={todayIso()} min={lastReport?.report_date || project.notice_to_proceed || undefined} onChange={(e) => setReportDate(e.target.value)} required />}
          </Field>
          <div className="flex items-end">
            <div className="w-full rounded-md bg-brand-50 px-3 py-2">
              <p className="text-xs text-brand-700">Overall completion (sum of the points)</p>
              <p className="text-xl font-bold tabular-nums text-brand-900">
                {overall == null ? '—' : `${overall}%`}
                {overall != null && overall !== previous && <span className={`ml-2 text-sm ${overall > previous ? 'text-emerald-700' : 'text-red-700'}`}>{overall > previous ? '+' : ''}{overall - previous}</span>}
              </p>
              {overall != null && overall < computed && <p className="text-[11px] text-brand-700">Computed {computed}%; shown as 99% until the Auditor and PACC verify the completion.</p>}
            </div>
          </div>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">Points done per phase</legend>
          <p className="mb-2 text-xs text-slate-500">
            Change only the phases with new work. Each changed phase needs a short note of what was finished and 1 to {MAX_PHOTOS_PER_PHASE} photos that prove the points.
          </p>
          <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {rows.map((r, i) => {
              const changed = valid && rowChanged(r);
              const bad = pointsProblem(r);
              const noteLen = String(r.note || '').trim().length;
              return (
                <div key={r.phase_id} className={`px-3 py-3 ${changed ? 'bg-brand-50/40' : ''}`}>
                  <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto]">
                    <label htmlFor={`pts-${r.phase_id}`} className="text-sm">
                      <span className="font-medium text-slate-900">{r.name}</span>
                      <span className="block text-xs text-slate-500">Weight {r.weight} points · last report {pointsText(r.previous, r.weight)}</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <Input
                        id={`pts-${r.phase_id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={r.weight}
                        step={1}
                        value={r.points}
                        onChange={(e) => setRow(i, { points: e.target.value })}
                        className="w-20 text-right"
                        invalid={Boolean(bad) || Number(r.points) < r.previous}
                        aria-describedby={bad ? `pts-${r.phase_id}-err` : undefined}
                      />
                      <span className="whitespace-nowrap text-sm tabular-nums text-slate-600">/ {r.weight}</span>
                    </div>
                  </div>
                  {bad && <p id={`pts-${r.phase_id}-err`} className="mt-1 text-xs font-medium text-red-700">{bad}</p>}
                  {changed && (
                    <div className="mt-3 space-y-3 border-l-2 border-brand-200 pl-3">
                      <Field label="What was finished" required hint={`${noteLen}/${PHASE_NOTE_MAX} · at least ${PHASE_NOTE_MIN} characters`}>
                        {(a) => (
                          <Textarea
                            {...a}
                            rows={2}
                            maxLength={PHASE_NOTE_MAX}
                            value={r.note}
                            onChange={(e) => setRow(i, { note: e.target.value })}
                            placeholder="e.g. Cleared and grubbed 1.2 km of the right of way."
                            invalid={tried && noteLen < PHASE_NOTE_MIN}
                          />
                        )}
                      </Field>
                      <ReferencePhotosInput
                        label={`Photos of ${r.name}`}
                        files={r.files}
                        onChange={(files) => setRow(i, { files })}
                        invalid={tried && (r.files.length < 1 || r.files.length > MAX_PHOTOS_PER_PHASE)}
                        disabled={saving}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
        {allDone && !canConfirmCompletion && (
          <Alert tone="info">Every phase has all its points done. DPWH Personnel confirm the actual completion date and the final as-built 360° image.</Alert>
        )}
        {allDone && canConfirmCompletion && (
          <Field label="Actual completion date" hint="Every phase has all its points done. Enter the completion date; the project becomes Completed once a final as-built 360° image is also uploaded.">
            {(a) => <Input {...a} type="date" value={completion} max={todayIso()} onChange={(e) => setCompletion(e.target.value)} />}
          </Field>
        )}
        <Field label="Remarks" required={decreased} hint={decreased ? 'A phase has fewer points than the last report: explain the correction (at least 10 characters).' : 'Issues, weather delays…'}>
          {/* not blocked here on purpose: the server rule (validationRules.js) answers if remarks are missing */}
          {(a) => <Textarea {...a} value={remarks} onChange={(e) => setRemarks(e.target.value)} invalid={decreased && remarks.trim().length < 10} />}
        </Field>
      </form>
    </Modal>
  );
}

/** Plan editor rows from the API phases (or the template). */
function planRows(phases) {
  return phases.map((ph) => ({
    id: ph.id,
    name: ph.name,
    weight: Number(ph.weight),
    points: Number(ph.points || 0),
    planned_start: ph.planned_start || '',
    planned_end: ph.planned_end || '',
  }));
}

/**
 * Set up or change the phase plan (names, weights in whole points, planned dates). The weights total 100 points; a
 * phase with points done cannot go below them or be removed. DPWH Personnel only.
 */
export function PhasePlanModal({ open, onClose, project, phases, isNew = false, onSaved }) {
  const [rows, setRows] = useState(() => planRows(phases));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (!open) return;
    setRows(planRows(phases));
    setErr(null);
  }, [open, phases]);
  const total = planWeightTotal(rows);
  const ready = phasePlanReady(rows);
  const set = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      await api.put(`/projects/${project.id}/phases`, phasePlanPayload(rows));
      onSaved();
    } catch (e) {
      setErr(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={isNew ? 'Set up construction phases' : 'Edit phase plan'}
      description={`Follow the approved program of work. Each weight is the phase's share of the project in whole points, and the weights total 100. Dates must fall between the Notice to Proceed (${date(project.notice_to_proceed)}) and the target completion (${date(project.target_completion_date)}).`}
      footer={
        <>
          <span className={`mr-auto self-center text-sm font-semibold ${total === 100 ? 'text-emerald-700' : 'text-red-700'}`}>Total weight: {total} / 100 points</span>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving} disabled={!ready}>Save plan</Button>
        </>
      }
    >
      <ServerError err={err} title="The plan was not saved" />
      <div className="mt-3 space-y-3">
        <div className="hidden grid-cols-[2fr_100px_1fr_1fr_auto] gap-2 px-3 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:grid">
          <span>Phase</span><span>Weight (pts)</span><span>Planned start</span><span>Planned end</span><span />
        </div>
        {rows.map((r, i) => {
          const weightProblem = planWeightProblem(r);
          return (
            <div key={r.id || `new-${i}`} className="rounded-md border border-slate-200 p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_100px_1fr_1fr_auto]">
                <Input aria-label="Phase name" value={r.name} onChange={(e) => set(i, 'name', e.target.value)} className="col-span-2 sm:col-span-1" invalid={String(r.name || '').trim().length < 2} />
                <Input aria-label="Weight in points" type="number" inputMode="numeric" min={Math.max(1, r.points)} max={100} step={1} value={r.weight} onChange={(e) => set(i, 'weight', e.target.value)} invalid={Boolean(weightProblem)} />
                <Input aria-label="Planned start" type="date" value={r.planned_start} onChange={(e) => set(i, 'planned_start', e.target.value)} />
                <Input aria-label="Planned end" type="date" value={r.planned_end} onChange={(e) => set(i, 'planned_end', e.target.value)} />
                <button
                  type="button"
                  onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                  className="justify-self-end rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-30"
                  aria-label={`Remove ${r.name}`}
                  disabled={rows.length === 1 || r.points > 0}
                  title={r.points > 0 ? 'This phase already has points done' : undefined}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {r.points > 0 && <p className="mt-1.5 text-xs text-slate-500">{pointsText(r.points, r.weight)} points done</p>}
              {weightProblem && <p className="mt-1 text-xs font-medium text-red-700">Weight: {weightProblem}</p>}
            </div>
          );
        })}
        <Button variant="secondary" size="sm" icon={Plus} onClick={() => setRows((rs) => [...rs, { name: 'New phase', weight: 0, points: 0, planned_start: '', planned_end: '' }])}>
          Add phase
        </Button>
      </div>
    </Modal>
  );
}
