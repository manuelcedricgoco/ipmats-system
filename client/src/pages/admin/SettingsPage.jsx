import { RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import Button from '../../components/common/Button.jsx';
import { Card, CardBody, CardHeader, PageHeader } from '../../components/common/Card.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { Alert, ErrorState, PageLoader } from '../../components/common/Feedback.jsx';
import { Field, Input, fieldErrors } from '../../components/common/Form.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api } from '../../lib/api.js';
import { dateTime } from '../../lib/format.js';

/** The flag rules, grouped by the three automatic checks. Wording is kept to plain, everyday English. */
const GROUPS = [
  {
    title: 'Schedule check',
    text: 'Compares the work done so far with the work that should be done by today.',
    fields: [
      ['slippage_green_max', 'Green if behind by up to (% points)', 'Example: plan 60%, done 56% = 4 points behind. Up to this number the project stays Green.', '%'],
      ['slippage_yellow_max', 'Yellow if behind by up to (% points)', 'More than the Green number, up to this one = Yellow. More than this = Red.', '%'],
      ['late_completion_tolerance_days', 'Days a project may finish late', 'Finished more days after the target date than this = Yellow. 0 means no late days allowed.', 'days'],
    ],
  },
  {
    title: 'Photo check (360° photos)',
    text: 'Looks for site photos that are missing, too old, or taken in the wrong place.',
    fields: [
      ['image_max_age_days', 'Newest photo is older than (days) → Yellow', 'Each project needs a 360° photo at least this recent.', 'days'],
      ['gps_tolerance_m', 'Photo taken farther than (meters) → Yellow', 'Distance from where the photo was taken to the project site.', 'm'],
      ['gps_red_m', 'Photo taken farther than (meters) → Red', 'Must be bigger than the Yellow distance.', 'm'],
      ['image_date_tolerance_days', 'Photo date and inspection date differ by more than (days) → Yellow', 'The date saved in the photo should be close to the inspection date typed in.', 'days'],
    ],
  },
  {
    title: 'Payment check',
    text: 'Compares the money paid with the work done.',
    fields: [
      ['financial_variance_yellow', 'Paid ahead of the work by more than (% points) → Yellow', 'Example: 70% of the contract paid, 55% of the work done = 15 points ahead.', '%'],
      ['financial_variance_red', 'Paid ahead of the work by more than (% points) → Red', 'Must be bigger than the Yellow number.', '%'],
    ],
  },
];

/**
 * Gap fix (concept document §7.1 "Manage system configurations", §14 "thresholds … configurable by the
 * System Administrator"): the Admin changes the automatic flag thresholds; every project is re-checked at once.
 */
export default function SettingsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/settings/flag-rules', undefined, { select: (r) => r.data });
  const [form, setForm] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (data) setForm(Object.fromEntries(Object.entries(data.rules).map(([k, v]) => [k, String(v)])));
  }, [data]);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  // the form state is filled one render after the data arrives: keep the skeleton until then (no blank flash)
  if ((loading && !data) || !form) return <PageLoader />;
  const fe = fieldErrors(err);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // The numbers that differ from the saved ones, shown in the confirmation.
  const changes = GROUPS.flatMap((g) => g.fields)
    .filter(([key]) => Number(form[key]) !== Number(data.rules[key]))
    .map(([key, label, , unit]) => ({ key, label, from: data.rules[key], to: form[key], unit }));

  const askToSave = (e) => {
    e.preventDefault();
    setConfirming(true);
  };
  // Called by the confirmation. A refusal (e.g. "Red must be bigger than Yellow") closes it and is shown on the page, next to the fields.
  const save = async () => {
    setErr(null);
    setResult(null);
    try {
      const res = await api.put('/settings/flag-rules', Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)])));
      setResult(res.data.recheck);
      toast.success('Saved. All projects were checked again.');
      reload();
    } catch (e2) {
      setErr(e2);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <>
    <form onSubmit={askToSave}>
      <PageHeader
        eyebrow="System configuration"
        title="Automatic flag rules"
        description="The numbers the system uses to give each project a Green, Yellow or Red flag on its own. Base them on the approved project documents and DPWH rules."
        actions={
          <>
            <Button variant="secondary" icon={RotateCcw} onClick={() => setForm(Object.fromEntries(Object.entries(data.defaults).map(([k, v]) => [k, String(v)])))}>
              Defaults
            </Button>
            <Button type="submit" icon={Save}>Save and check all projects</Button>
          </>
        }
      />
      {data.updated_at && (
        <p className="-mt-3 mb-4 text-xs text-slate-500">
          Last changed {dateTime(data.updated_at)}{data.updated_by_name ? ` by ${data.updated_by_name}` : ''}.
        </p>
      )}
      <Alert tone="info" title="How it works" className="mb-4">
        The system checks every project by itself each day and after every change (progress, photos, payments). Each check gives Green
        (on track), Yellow (needs attention) or Red (for investigation). The project gets the worst of its results. Change a number,
        press <strong>Save and check all projects</strong>, and every flag is worked out again with the new numbers. An Auditor can
        still confirm or change any flag.
      </Alert>
      {err && (
        <Alert tone="error" title="Not saved" className="mb-4">
          {err.message}
          {err.details?.length > 0 && <ul className="mt-1 list-disc pl-4">{err.details.map((d, i) => <li key={i}>{d.message}</li>)}</ul>}
        </Alert>
      )}
      {result && (
        <Alert tone="info" title="All projects checked again" className="mb-4">
          {result.evaluated} project(s) checked — Green {result.green}, Yellow {result.yellow}, Red {result.red}. {result.changed} flag(s) changed
          {result.changes?.length > 0 && `: ${result.changes.map((c) => `${c.project_code} ${String(c.from || '—').toUpperCase()} → ${String(c.to).toUpperCase()}`).join(', ')}`}.
        </Alert>
      )}
      <div className="stagger grid grid-cols-1 gap-6 lg:grid-cols-3">
        {GROUPS.map((g) => (
          <Card key={g.title}>
            <CardHeader title={g.title} description={g.text} />
            <CardBody className="space-y-4">
              {g.fields.map(([key, label, hint, unit]) => (
                <Field key={key} label={label} hint={fe[key] || hint} error={fe[key]}>
                  {(a) => (
                    <div className="relative">
                      <Input {...a} type="number" inputMode="decimal" step="any" min="0" value={form[key] ?? ''} onChange={set(key)} required className="pr-14" />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">{unit}</span>
                    </div>
                  )}
                </Field>
              ))}
            </CardBody>
          </Card>
        ))}
      </div>
      <p className="mt-6 flex items-start gap-2 text-xs text-slate-500">
        <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        These rules cannot be changed and are always Red: the target date passed and the project is not finished, the same photo was used again,
        a photo was taken before the start order (Notice to Proceed), or the contract price is higher than the approved budget. Every change on this page
        is saved in the Activity Log.
      </p>
    </form>
    <ConfirmDialog
      open={confirming}
      onClose={() => setConfirming(false)}
      title="Save and check all projects?"
      confirmLabel="Save and check"
      confirmVariant="primary"
      confirmIcon={Save}
      onConfirm={save}
    >
      {changes.length ? (
        <>
          <p>{changes.length === 1 ? 'This number changes:' : `These ${changes.length} numbers change:`}</p>
          <ul className="divide-y divide-slate-200 rounded-md bg-slate-50 px-3 text-xs">
            {changes.map((c) => (
              <li key={c.key} className="flex items-start justify-between gap-3 py-2">
                <span className="text-slate-600">{c.label}</span>
                <span className="shrink-0 whitespace-nowrap font-semibold text-slate-900">
                  {c.from} → {c.to} <span className="font-normal text-slate-500">{c.unit}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>No number was changed. Every project is still checked again with the current numbers.</p>
      )}
      <p>Every project is checked again right away, and some flags may change. The change is saved in the Activity Log.</p>
    </ConfirmDialog>
    </>
  );
}
