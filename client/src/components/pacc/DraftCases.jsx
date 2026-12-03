import { FilePlus2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../common/Button.jsx';
import { Card, CardBody, CardHeader } from '../common/Card.jsx';
import { Alert } from '../common/Feedback.jsx';
import { Textarea } from '../common/Form.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';

const CHARGES_MIN = 10;
const CHARGES_MAX = 4000;
const NOTE_MIN = 5;
const NOTE_MAX = 1000;

/**
 * Draft cases the system made when a project's flag turned Red. PACC opens a real case from a draft
 * (with the charges PACC writes) or dismisses it with a note. Nothing is public until a case is opened.
 */
export default function DraftCases({ drafts = [], onChanged }) {
  if (!drafts.length) return null;
  return (
    <Card className="border-red-200">
      <CardHeader
        title={`Draft cases (${drafts.length})`}
        description="The system made these drafts because a project's flag turned Red. Read each one, then open a case or dismiss it. No case exists until you open one."
      />
      <CardBody className="space-y-4">
        {drafts.map((d) => (
          <DraftRow key={d.id} draft={d} onChanged={onChanged} />
        ))}
      </CardBody>
    </Card>
  );
}

function DraftRow({ draft, onChanged }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState(null); // 'open' | 'dismiss' | null
  const [text, setText] = useState(`Automatic system flag: Red on ${draft.project_code}. Reasons found by the system:\n${draft.reasons}`);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const open = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await api.post(`/pacc/drafts/${draft.id}/accept`, { charges: text.trim() });
      toast.success('Case opened from the draft.');
      onChanged?.();
      navigate(`/app/pacc/cases/${res.data.case_id}`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post(`/pacc/drafts/${draft.id}/dismiss`, { note: note.trim() });
      toast.success('Draft dismissed.');
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <p className="font-semibold text-slate-900">
        <span className="font-mono text-xs text-brand-700">{draft.project_code}</span> {draft.project_name}
      </p>
      <p className="text-xs text-slate-500">
        {draft.municipality_name ? `${draft.municipality_name} · ` : ''}{draft.contractor_name || 'No contractor'} · made {new Date(draft.created_at).toLocaleDateString('en-PH')}
      </p>
      <pre className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-700">{draft.reasons}</pre>

      {err && <Alert tone="error" className="mt-3">{err}</Alert>}

      {mode === null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" icon={FilePlus2} onClick={() => setMode('open')}>Open case</Button>
          <Button size="sm" variant="secondary" onClick={() => setMode('dismiss')}>Dismiss</Button>
        </div>
      )}

      {mode === 'open' && (
        <div className="mt-3 space-y-2">
          <label className="block text-xs font-semibold text-slate-700" htmlFor={`charges-${draft.id}`}>
            What the case is about (written by PACC, {CHARGES_MIN}–{CHARGES_MAX} characters)
          </label>
          <Textarea id={`charges-${draft.id}`} rows={6} value={text} maxLength={CHARGES_MAX} onChange={(e) => setText(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" icon={FilePlus2} loading={busy} disabled={text.trim().length < CHARGES_MIN} onClick={open}>Open case</Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setMode(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {mode === 'dismiss' && (
        <div className="mt-3 space-y-2">
          <label className="block text-xs font-semibold text-slate-700" htmlFor={`note-${draft.id}`}>
            Why it is dismissed ({NOTE_MIN}–{NOTE_MAX} characters, saved in the PACC activity log)
          </label>
          <Textarea id={`note-${draft.id}`} rows={3} value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" variant="danger" loading={busy} disabled={note.trim().length < NOTE_MIN} onClick={dismiss}>Dismiss draft</Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setMode(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}
