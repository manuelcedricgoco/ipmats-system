import { ArrowDown, ArrowUp, Ban, Check, CheckCircle2, Circle, ListChecks, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Pill } from '../common/Badges.jsx';
import Button from '../common/Button.jsx';
import { Alert } from '../common/Feedback.jsx';
import { Field, Input, Textarea } from '../common/Form.jsx';
import Modal from '../common/Modal.jsx';
import ReferencePhotosInput from '../progress/ReferencePhotosInput.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';
import {
  COMPLETE_WARNING,
  ITEM_MAX,
  MAX_ITEM_PHOTOS,
  NOTE_MAX,
  UNCHECK_REASON_MAX,
  UNCHECK_REASON_MIN,
  checklistProblem,
  checklistTotal,
  completesPhase,
} from '../../lib/checklist.js';
import { date, todayIso } from '../../lib/format.js';
import { ViewerLink } from '../../context/ImageViewerContext.jsx';

/** The phase's progress line: points done of its weight, a bar, and the lock pill once complete. */
export function PhaseProgress({ phase }) {
  const pctDone = phase.weight ? Math.round((phase.points * 100) / phase.weight) : 0;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-sm font-semibold tabular-nums text-slate-900">{phase.points} / {phase.weight} pts</span>
      <div className="h-2 w-32 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`${pctDone}% done`}>
        <div className={`h-full rounded-full ${phase.complete ? 'bg-emerald-600' : 'bg-brand-600'}`} style={{ width: `${pctDone}%` }} />
      </div>
      <span className="text-xs tabular-nums text-slate-500">{pctDone}%</span>
      {phase.complete && (
        <Pill className="bg-emerald-700 text-white">
          <Lock className="mr-1 inline h-3 w-3" aria-hidden />Complete · locked
        </Pill>
      )}
    </div>
  );
}

/**
 * A phase's checklist of completed activities (048). Each ticked item shows when, by whom and its proof photos.
 * `canReport`: Mark done / Undo; `canEdit`: Edit checklist; `canRemoveScope` (System Administrator, 054): close an
 * open item whose work was removed from the contract. A complete phase (100%) offers none of them.
 */
export default function PhaseChecklist({ project, phase, canEdit = false, canReport = false, canRemoveScope = false, onChanged }) {
  const [ticking, setTicking] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [undoing, setUndoing] = useState(null);
  const [editing, setEditing] = useState(false);
  const open = !phase.complete;

  return (
    <div className="border-b border-slate-100 bg-slate-50/60 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <ListChecks className="h-4 w-4 text-brand-700" aria-hidden /> Completed activities
        </h4>
        {canEdit && open && (
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Edit checklist</Button>
        )}
      </div>
      <ul className="mt-3 space-y-2">
        {phase.items.map((item) => (
          <li key={item.id} className="flex flex-col gap-2 rounded-lg bg-white p-3 ring-1 ring-slate-200 sm:flex-row sm:items-start">
            {item.removed_from_scope ? (
              <Ban className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-label="Removed from scope" />
            ) : item.checked_at ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-label="Done" />
            ) : (
              <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" aria-label="Not done" />
            )}
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${item.is_legacy ? 'italic text-slate-600' : 'text-slate-800'}`}>{item.description}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                <span className="font-semibold tabular-nums">{item.points} pts</span>
                {item.checked_at && (item.removed_from_scope ? ` · Closed ${date(item.checked_at)}` : ` · Done ${date(item.checked_at)}`)}
                {item.checked_by_name && ` · ${item.checked_by_name}`}
              </p>
              {item.removed_from_scope && (
                <p className="mt-1 rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">
                  <Pill className="mr-1.5 bg-slate-700 text-white">Removed from scope</Pill>
                  Points counted, no work done: {item.removed_reason}
                </p>
              )}
              {item.note && <p className="mt-1 text-xs text-slate-600">{item.note}</p>}
              {item.photos?.some((p) => p.url) && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.photos.filter((p) => p.url).map((p, i, list) => (
                    <ViewerLink key={p.id} images={list.map((x) => ({ url: x.url, alt: `Proof of: ${item.description}`, caption: item.description }))} index={i} title="View photo">
                      <img src={p.url} alt={`Proof of: ${item.description}`} className="h-16 w-24 rounded-md object-cover ring-1 ring-slate-200 transition hover:ring-brand-400" />
                    </ViewerLink>
                  ))}
                </div>
              )}
            </div>
            {canRemoveScope && open && !item.checked_at && (
              <div className="shrink-0">
                <button type="button" onClick={() => setRemoving(item)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
                  <Ban className="h-3.5 w-3.5" aria-hidden /><span>Remove from scope</span>
                </button>
              </div>
            )}
            {canReport && open && (
              <div className="shrink-0">
                {item.checked_at ? (
                  <button type="button" onClick={() => setUndoing(item)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-200 hover:bg-red-50">
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden /><span>Undo</span>
                  </button>
                ) : (
                  <Button size="sm" icon={Check} onClick={() => setTicking(item)}>Mark done</Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {ticking && <TickModal project={project} phase={phase} item={ticking} onClose={() => setTicking(null)} onSaved={() => { setTicking(null); onChanged?.(); }} />}
      {removing && <RemoveScopeModal project={project} item={removing} onClose={() => setRemoving(null)} onSaved={() => { setRemoving(null); onChanged?.(); }} />}
      {undoing && <UndoModal project={project} item={undoing} onClose={() => setUndoing(null)} onSaved={() => { setUndoing(null); onChanged?.(); }} />}
      {editing && <ChecklistEditor project={project} phase={phase} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged?.(); }} />}
    </div>
  );
}

function TickModal({ project, phase, item, onClose, onSaved }) {
  const toast = useToast();
  const [reportDate, setReportDate] = useState(todayIso());
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const finishing = completesPhase(phase, item);
  const ready = files.length >= 1 && files.length <= MAX_ITEM_PHOTOS && reportDate && note.length <= NOTE_MAX;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('report_date', reportDate);
      if (note.trim()) form.append('note', note.trim());
      files.forEach((f) => form.append('photos', f));
      await api.post(`/projects/${project.id}/checklist/${item.id}/check`, form);
      toast.success(finishing ? 'Item done. The phase is complete and now locked.' : 'Item marked done. The phase progress is updated.');
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Mark item done"
      description={item.description}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon={Check} onClick={save} disabled={!ready || saving}>{saving ? 'Saving…' : `Mark done (+${item.points} pts)`}</Button></>}
    >
      <div className="space-y-4">
        {finishing && <Alert tone="warning" title="Last item of this phase">{COMPLETE_WARNING}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Date the work was finished" required>
          {(a) => <Input {...a} type="date" value={reportDate} max={todayIso()} onChange={(e) => setReportDate(e.target.value)} />}
        </Field>
        <ReferencePhotosInput label="Photos that prove this item" files={files} onChange={setFiles} max={MAX_ITEM_PHOTOS} />
        <Field label="Note" hint={`Optional · ${note.length}/${NOTE_MAX}`}>
          {(a) => <Textarea {...a} rows={2} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  );
}

function UndoModal({ project, item, onClose, onSaved }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const len = reason.trim().length;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.post(`/projects/${project.id}/checklist/${item.id}/uncheck`, { reason: reason.trim() });
      toast.success('Tick undone. The phase progress is updated.');
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Undo this tick?"
      description={item.description}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" icon={RotateCcw} onClick={save} disabled={len < UNCHECK_REASON_MIN || saving}>Undo</Button></>}
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Reason" required hint={`${len}/${UNCHECK_REASON_MAX} · at least ${UNCHECK_REASON_MIN} characters. Recorded as a correction report.`}>
        {(a) => <Textarea {...a} rows={3} maxLength={UNCHECK_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />}
      </Field>
    </Modal>
  );
}

/** System Administrator (054): close an open item whose work was removed from the contract, with a reason. */
function RemoveScopeModal({ project, item, onClose, onSaved }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const len = reason.trim().length;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.post(`/projects/${project.id}/checklist/${item.id}/remove-from-scope`, { reason: reason.trim() });
      toast.success('Item removed from scope. Its points count and it is labelled in the reports.');
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Remove this item from scope?"
      description={`${item.description} · ${item.points} pts`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon={Ban} onClick={save} disabled={len < UNCHECK_REASON_MIN || saving} loading={saving}>Remove from scope</Button></>}
    >
      {error && <Alert tone="error">{error}</Alert>}
      <p className="mb-3 text-sm text-slate-600">
        Use this only when the work was taken out of the contract (for example by a deductive variation order). The item is closed and its
        points count, so the phase can complete; it is labelled &quot;Removed from scope&quot; in the checklist, the progress history and the audit
        report, and the reason is logged for the Auditor.
      </p>
      <Field label="Reason" required hint={`${len}/${UNCHECK_REASON_MAX} · at least ${UNCHECK_REASON_MIN} characters, e.g. the variation order number.`}>
        {(a) => <Textarea {...a} rows={3} maxLength={UNCHECK_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />}
      </Field>
    </Modal>
  );
}

function ChecklistEditor({ project, phase, onClose, onSaved }) {
  const toast = useToast();
  const [rows, setRows] = useState(() => phase.items.map((i) => ({ id: i.id, description: i.description, points: i.points, ticked: Boolean(i.checked_at) })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const problem = checklistProblem(rows, phase.weight);
  const set = (i, patch) => setRows((cur) => cur.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const move = (i, d) => setRows((cur) => {
    const next = [...cur];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    return next;
  });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.put(`/projects/${project.id}/phases/${phase.id}/checklist`, {
        items: rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), description: r.description.trim(), points: Number(r.points) })),
      });
      toast.success('Checklist saved.');
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Checklist of ${phase.sequence_no}. ${phase.name}`}
      description={`The items must total the phase weight (${phase.weight} points). Ticked items cannot be changed.`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={Boolean(problem) || saving}>Save checklist</Button></>}
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        {rows.map((r, i) => (
          <div key={r.id || `new-${i}`} className="flex items-start gap-2">
            <div className="flex flex-col">
              <button type="button" className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
              <button type="button" className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
            </div>
            <Textarea aria-label={`Item ${i + 1}`} rows={2} maxLength={ITEM_MAX} value={r.description} disabled={r.ticked} onChange={(e) => set(i, { description: e.target.value })} className="flex-1" />
            <Input aria-label={`Points of item ${i + 1}`} type="number" min={1} step={1} value={r.points} disabled={r.ticked} onChange={(e) => set(i, { points: e.target.value })} className="w-20" />
            <button type="button" className="mt-1 rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-30" disabled={r.ticked || rows.length === 1} onClick={() => setRows((cur) => cur.filter((_, k) => k !== i))} aria-label={`Remove item ${i + 1}`}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button size="sm" variant="secondary" icon={Plus} onClick={() => setRows((cur) => [...cur, { description: '', points: 1, ticked: false }])}>Add item</Button>
          <span className={`text-sm font-semibold tabular-nums ${problem ? 'text-amber-700' : 'text-emerald-700'}`}>
            {checklistTotal(rows)} / {phase.weight} points
          </span>
        </div>
        {problem && <p className="text-xs text-amber-800">{problem}</p>}
      </div>
    </Modal>
  );
}
