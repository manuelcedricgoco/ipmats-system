import { Ban, Check, Clock3, RefreshCw, Search, Trash2, UserCheck, UserPlus, UserX, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Pill } from '../../components/common/Badges.jsx';
import Button from '../../components/common/Button.jsx';
import { Card, PageHeader } from '../../components/common/Card.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { Alert, ErrorState, PageLoader } from '../../components/common/Feedback.jsx';
import { Field, Input, Select, Textarea, fieldErrors, PasswordInput } from '../../components/common/Form.jsx';
import Modal from '../../components/common/Modal.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import RowActions from '../../components/common/RowActions.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useReference } from '../../hooks/useReference.js';
import { useRowBusy } from '../../hooks/useRowBusy.js';
import { api } from '../../lib/api.js';
import { notifyAccessRequestsChanged } from '../../lib/accessRequestEvents.js';
import { ROLE_LABELS } from '../../lib/constants.js';
import { activeImplementingOffices } from '../../lib/agency.js';
import { ASSIGNABLE_ROLES, userAccountPayload } from '../../lib/permissions.js';
import { date, dateTime } from '../../lib/format.js';
import { ViewerLink } from '../../context/ImageViewerContext.jsx';

const USER_ROLE_TABS = [
  { role: '', label: 'All' },
  { role: 'dpwh_personnel', label: 'Personnel' },
  { role: 'admin', label: 'Admin' },
  { role: 'pacc', label: 'PACC' },
  { role: 'auditor', label: 'Auditor' },
];

/** Only DPWH Personnel belong to an implementing office; the Office field is disabled for every other role. */
const usesOffice = (role) => role === 'dpwh_personnel';
/** The Office column is shown on the Personnel tab only. */
const showsOffice = (tab) => tab === 'dpwh_personnel';
/** Decline reasons are 5–500 characters (the server checks the same). */
const DECLINE_REASON_MIN = 5;

/**
 * WEEK 1 — User accounts and role-based access (admin). Approves sign-ups from the Register page.
 */
export default function UsersPage() {
  const { profile } = useAuth();
  const [role, setRole] = useState(''); // '' = all roles
  const [status, setStatus] = useState(''); // '' = all accounts, 'suspended' = suspended only
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounce(search);
  const { data, loading, error, reload } = useApi('/users', { role, status, search: q, page, pageSize: 50 });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [suspending, setSuspending] = useState(null);
  const [lifting, setLifting] = useState(null);
  const rows = useRowBusy();
  /** Edit for every account; Suspend / Reactivate and Delete for everyone but yourself. */
  const rowActions = (u) => {
    const self = u.id === profile.id;
    return (
      <RowActions
        name={u.email}
        busy={rows.isBusy(u.id)}
        suspended={isSuspended(u)}
        suspendIcon={UserX}
        reactivateIcon={UserCheck}
        onEdit={() => setEditing(u)}
        onSuspend={self ? undefined : () => setSuspending(u)}
        onReactivate={self ? undefined : () => setLifting(u)}
        onDelete={self ? undefined : () => setDeleting(u)}
      />
    );
  };
  const requests = useApi('/users', { approval_status: 'pending', pageSize: 100 });
  useEffect(() => {
    const refreshVisiblePage = () => {
      if (document.visibilityState !== 'visible') return;
      reload();
      requests.reload();
    };
    const timer = window.setInterval(refreshVisiblePage, 15_000);
    document.addEventListener('visibilitychange', refreshVisiblePage);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisiblePage);
    };
  }, [reload, requests.reload]);
  const [approving, setApproving] = useState(null);
  const [declining, setDeclining] = useState(null);
  const reloadAll = () => {
    reload();
    requests.reload();
    notifyAccessRequestsChanged();
  };
  const pending = requests.data?.data || [];
  // Keep the open approval dialog in sync when an applicant uploads their ID after the
  // administrator opened the page. The row object captured by the click can be stale.
  const currentApproving = approving ? pending.find((u) => u.id === approving.id) || approving : null;

  return (
    <>
      <PageHeader eyebrow="User Management" title="Accounts, roles and access" description="Manage staff and PACC accounts, and approve staff access requests. PACC operational activity logs remain restricted to PACC." actions={<Button icon={UserPlus} onClick={() => setEditing({})}>Create account</Button>} />
      {pending.length > 0 && (
        <Card className="mb-6 overflow-hidden border-amber-200">
          <div className="flex items-center gap-2 border-b border-amber-100 bg-amber-50 px-5 py-3">
            <Clock3 className="h-4 w-4 text-amber-600" aria-hidden />
            <h2 className="text-sm font-semibold text-amber-900">Access requests</h2>
            <span className="rounded-full bg-amber-200 px-2 text-xs font-semibold text-amber-900">{pending.length}</span>
            <span className="ml-auto hidden text-xs text-amber-800 sm:block">No requested role is granted until approved.</span>
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={requests.loading} onClick={reloadAll}>Refresh requests</Button>
          </div>
          <div className="relative overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Name</th>
                  <th scope="col" className="px-4 py-3">Email</th>
                  <th scope="col" className="px-4 py-3">Requested role</th>
                  <th scope="col" className="px-4 py-3">Office, position & ID</th>
                  <th scope="col" className="px-4 py-3">Requested</th>
                  <th scope="col" className="w-px whitespace-nowrap px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pending.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-900">{u.full_name || '—'}</span>
                    </td>
                    <td className="break-all px-4 py-3 text-xs text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      {ROLE_LABELS[u.requested_role] || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {u.requested_role === 'dpwh_personnel' && <span className="block text-slate-700">{u.agency?.name || 'No office selected'}</span>}
                      <span className="block text-slate-500">{u.position || 'No designation provided'}</span>
                      {['dpwh_personnel', 'auditor', 'pacc'].includes(u.requested_role) && (
                        <>
                        {u.verification_document_url ? (
                          <ViewerLink images={[{ url: u.verification_document_url, alt: `${u.full_name || u.email} government ID`, caption: `Government ID of ${u.full_name || u.email}` }]} referrerPolicy="no-referrer" className="mt-2 inline-flex flex-col gap-1 font-semibold text-brand-700 hover:underline">
                            <img src={u.verification_document_url} alt={`${u.full_name || u.email} government ID`} className="h-16 w-24 rounded border border-slate-200 bg-slate-50 object-cover object-center" loading="lazy" />
                            View submitted ID{u.verification_document_uploaded_at ? ` · ${dateTime(u.verification_document_uploaded_at)}` : ''}
                          </ViewerLink>
                        ) : <span className="mt-1 block font-medium text-amber-700">ID not uploaded</span>}
                        <span className="mt-2 block text-slate-500">A Gemini ID name check is available when reviewing this request.</span>
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{dateTime(u.requested_at)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <RowActions name={u.email} busy={rows.isBusy(u.id)} onApprove={() => setApproving(u)} onReject={() => setDeclining(u)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <div role="tablist" aria-label="Accounts by role" className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {USER_ROLE_TABS.map(({ role: tabRole, label }) => (
          <button
            key={tabRole || 'all'}
            type="button"
            role="tab"
            aria-selected={role === tabRole}
            onClick={() => { setRole(tabRole); setPage(1); }}
            className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${role === tabRole ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <Card className="mb-4 flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input type="search" aria-label="Search users" placeholder="Search by name or email" className="pl-9" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <button
          type="button"
          aria-pressed={status === 'suspended'}
          onClick={() => { setStatus((x) => (x === 'suspended' ? '' : 'suspended')); setPage(1); }}
          className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold ring-1 ring-inset transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 ${status === 'suspended' ? 'bg-amber-100 text-amber-900 ring-amber-300' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'}`}
        >
          <Ban className="h-4 w-4" aria-hidden />
          Suspended only
        </button>
      </Card>
      {loading && !data && <PageLoader withHeader={false} />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <Card className="overflow-hidden">
          {/* Phones: one card per account. */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {data.data.length === 0 && <li className="px-4 py-10 text-center text-sm text-slate-500">No accounts found.</li>}
            {data.data.map((u) => (
              <li key={u.id} className={`px-4 py-4 ${u.is_active ? '' : 'bg-slate-50 text-slate-500'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{u.full_name || '—'}{u.id === profile.id && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}</p>
                    <p className="break-all text-xs text-slate-500">{u.email}</p>
                  </div>
                  <div className="-mr-2 shrink-0">{rowActions(u)}</div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <AccountStatus user={u} />
                  <PresenceStatus user={u} />
                  <span className="text-slate-700">{ROLE_LABELS[u.role] || 'No role'}{u.position ? ` · ${u.position}` : ''}</span>
                </div>
                <SuspensionNote user={u} />
                <p className="mt-1 text-xs text-slate-500">{showsOffice(role) && usesOffice(u.role) && <>{u.agency?.name || 'No office'} · </>}Created {date(u.created_at)}</p>
              </li>
            ))}
          </ul>
          <div className="relative hidden overflow-x-auto md:block">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Name</th>
                  <th scope="col" className="px-4 py-3">Role</th>
                  {showsOffice(role) && <th scope="col" className="px-4 py-3">Office</th>}
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Presence</th>
                  <th scope="col" className="px-4 py-3">Created</th>
                  <th scope="col" className="w-px whitespace-nowrap px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.data.length === 0 && (
                  <tr>
                    <td colSpan={showsOffice(role) ? 7 : 6} className="px-4 py-10 text-center text-sm text-slate-500">No accounts found.</td>
                  </tr>
                )}
                {data.data.map((u) => (
                  <tr key={u.id} className={u.is_active ? '' : 'bg-slate-50 text-slate-500'}>
                    <td className="px-4 py-3"><span className="font-semibold text-slate-900">{u.full_name || '—'}</span>{u.id === profile.id && <span className="ml-1 text-xs text-slate-500">(you)</span>}<span className="block text-xs text-slate-500">{u.email}</span></td>
                    <td className="px-4 py-3">
                      {ROLE_LABELS[u.role] || 'No role'}
                      <span className="block text-xs text-slate-500">{u.position}</span>
                    </td>
                    {showsOffice(role) && <td className="px-4 py-3 text-xs">{usesOffice(u.role) ? u.agency?.name || '—' : '—'}</td>}
                    <td className="px-4 py-3"><AccountStatus user={u} /><SuspensionNote user={u} /></td>
                    <td className="px-4 py-3"><PresenceStatus user={u} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{date(u.created_at)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{rowActions(u)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </Card>
      )}
      <UserModal value={editing} self={profile} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reloadAll(); }} />
      <ApproveModal user={currentApproving} run={rows.run} onRefresh={requests.reload} refreshing={requests.loading} onClose={() => setApproving(null)} onSaved={() => { setApproving(null); reloadAll(); }} />
      <DeclineModal user={declining} run={rows.run} onClose={() => setDeclining(null)} onSaved={() => { setDeclining(null); reloadAll(); }} />
      <DeleteUserModal
        user={deleting}
        run={rows.run}
        onClose={() => setDeleting(null)}
        onDeleted={() => { setDeleting(null); reloadAll(); }}
        onSuspendInstead={(u) => { setDeleting(null); setSuspending(u); }}
      />
      <SuspendModal user={suspending} run={rows.run} onClose={() => setSuspending(null)} onDone={() => { setSuspending(null); reloadAll(); }} />
      <LiftSuspensionModal user={lifting} run={rows.run} onClose={() => setLifting(null)} onDone={() => { setLifting(null); reloadAll(); }} />
    </>
  );
}

function UserModal({ value, self, onClose, onSaved }) {
  const toast = useToast();
  const { ref } = useReference();
  const open = value !== null;
  const editing = Boolean(value?.id);
  const isSelf = value?.id === self?.id;
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (open) {
      setForm({
        email: value.email || '',
        password: '',
        full_name: value.full_name || '',
        role: value.role || 'dpwh_personnel',
        agency_id: value.agency_id || '',
        position: value.position || '',
      });
      setErr(null);
    }
  }, [open, value]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setRoleClearingOffice = (e) => {
    const next = e.target.value;
    setForm((f) => ({ ...f, role: next, agency_id: usesOffice(next) ? f.agency_id : '' }));
  };
  const offices = officeOptions(ref?.agencies, form.agency_id);
  const fe = fieldErrors(err);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      const { role, ...rest } = userAccountPayload({ ...form, agency_id: usesOffice(form.role) ? form.agency_id : '' });
      if (editing) {
        // Suspension is done only with the Suspend / Lift suspension buttons, not from this form.
        await api.patch(`/users/${value.id}`, { full_name: form.full_name, ...(value.approval_status === 'approved' ? { role } : {}), ...rest });
      } else {
        await api.post('/users', { email: form.email, password: form.password, full_name: form.full_name, role, ...rest });
      }
      toast.success(editing ? 'Account updated.' : 'Account created.');
      onSaved();
    } catch (e2) {
      setErr(e2);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit account' : 'Create account'} description={editing ? value.email : 'The account is confirmed immediately; share the temporary password securely.'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="user-form" loading={saving}>Save</Button></>}>
      <form id="user-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {err && (!err.details || err.details.some((d) => !SHOWN_FIELDS.includes(d.field))) && <Alert tone="error" className="sm:col-span-2">{err.message}</Alert>}
        {!editing && (
          <>
            <Field label="Email" required error={fe.email}>{(a) => <Input {...a} type="email" value={form.email} onChange={set('email')} required autoComplete="off" />}</Field>
            <Field label="Temporary password" required error={fe.password} hint="At least 8 characters">{(a) => <PasswordInput {...a} value={form.password} onChange={set('password')} required minLength={8} autoComplete="new-password" />}</Field>
          </>
        )}
        <Field label="Full name" required error={fe.full_name} className="sm:col-span-2">{(a) => <Input {...a} value={form.full_name} onChange={set('full_name')} required minLength={2} />}</Field>
        <Field label="Role" required hint={isSelf ? 'You cannot change your own role.' : editing && value.approval_status !== 'approved' ? 'Approve the access request to grant a role.' : undefined}>
          {(a) => (
            <Select {...a} value={form.role} onChange={setRoleClearingOffice} disabled={isSelf || (editing && value.approval_status !== 'approved')}>
              {ASSIGNABLE_ROLES.map((k) => <option key={k} value={k}>{ROLE_LABELS[k]}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Office" hint={usesOffice(form.role) ? undefined : 'Only DPWH Personnel belong to an office.'}>
          {(a) => <Select {...a} value={usesOffice(form.role) ? form.agency_id : ''} onChange={set('agency_id')} disabled={!usesOffice(form.role)}><option value="">None</option>{offices.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}
        </Field>
        <Field label="Position" className="sm:col-span-2">{(a) => <Input {...a} value={form.position} onChange={set('position')} />}</Field>
      </form>
    </Modal>
  );
}

function ApproveModal({ user, run, onRefresh, refreshing, onClose, onSaved }) {
  const toast = useToast();
  const { ref } = useReference();
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [screening, setScreening] = useState(null);
  useEffect(() => {
    if (user) {
      const requested = user.requested_role || 'dpwh_personnel';
      setForm({ role: requested, agency_id: usesOffice(requested) ? user.agency_id || '' : '', position: user.position || '' });
      setErr(null);
      setOverrideReason('');
      setScreening(null);
    }
    // only when another applicant is opened: the access requests reload every 15 s with new objects,
    // which must not wipe the role chosen, the override reason or the Gemini ID check
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setRoleClearingOffice = (e) => {
    const next = e.target.value;
    setForm((f) => ({ ...f, role: next, agency_id: usesOffice(next) ? f.agency_id : '' }));
  };
  const officeEnabled = usesOffice(form.role);
  const offices = officeOptions(ref?.agencies, form.agency_id);
  const needsOverride = Boolean(user && ['dpwh_personnel', 'auditor', 'pacc'].includes(user.requested_role) && screening?.status !== 'name_match');
  // why the approve button is off, shown on hover so a greyed-out button is never a dead end
  const blockedReason = needsOverride && overrideReason.trim().length < 5 ? 'Write an override reason of at least 5 characters above, then approve.' : '';
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await run(user.id, () => api.post(`/users/${user.id}/approve`, {
        ...userAccountPayload({ ...form, agency_id: officeEnabled ? form.agency_id : '' }),
        ...(screening?.token ? { screening_token: screening.token } : {}),
        ...(needsOverride ? { override_reason: overrideReason.trim() } : {}),
      }));
      toast.success(`${user.full_name || user.email} approved as ${ROLE_LABELS[form.role]}.`);
      onSaved();
    } catch (e2) {
      setErr(e2);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={Boolean(user)}
      onClose={onClose}
      title="Approve access request"
      description={user ? `${user.full_name || ''} · ${user.email}` : ''}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="approve-form" icon={Check} loading={saving} disabled={blockedReason !== ''} title={blockedReason || undefined}>Approve and grant access</Button></>}
    >
      <form id="approve-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {err && (!err.details || err.details.some((d) => !SHOWN_FIELDS.includes(d.field))) && <Alert tone="error" className="sm:col-span-2">{err.message}</Alert>}
        {user && (
          <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
            {['dpwh_personnel', 'auditor', 'pacc'].includes(user.requested_role) && (
              <div className="mb-3 flex justify-end">
                <Button type="button" size="sm" variant="secondary" icon={RefreshCw} loading={refreshing} onClick={onRefresh}>Refresh ID details</Button>
              </div>
            )}
            <p><strong>Office:</strong> {user.agency?.name || 'Not provided'}</p>
            <p className="mt-1"><strong>Position / designation:</strong> {user.position || 'Not provided'}</p>
            {['dpwh_personnel', 'auditor', 'pacc'].includes(user.requested_role) && (
              <>
              <IdentityDocumentReview user={user} onScreened={setScreening} />
              {needsOverride && (
                <div className="mt-3">
                  <Alert tone="warning" title="This approval needs an override reason" className="mb-2">
                    {screening?.status === 'failed'
                      ? 'The Gemini check could not run, so it cannot confirm the name. You can still approve: look at the ID image above yourself and write below how you verified it.'
                      : screening
                        ? 'Gemini did not confirm a name match. You can still approve: look at the ID image above yourself and write below how you verified it.'
                        : 'Approval needs either a Gemini name match or an override reason. Run the check above, or write below how you verified this ID.'}
                  </Alert>
                  <Field label="Override reason" required hint="At least 5 characters. It is saved in the activity log.">
                    {(a) => <Textarea {...a} value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} maxLength={500} rows={2} placeholder="e.g. Checked the ID in person and confirmed with the DEO" />}
                  </Field>
                </div>
              )}
              </>
            )}
          </div>
        )}
        <Field label="Role to grant" required hint={user?.requested_role ? `Requested: ${ROLE_LABELS[user.requested_role]}` : undefined}>
          {(a) => (
            <Select {...a} value={form.role} onChange={setRoleClearingOffice}>
              {user?.requested_role === 'pacc' ? (
                <option value="pacc">PACC Investigator</option>
              ) : (
                <>
                  <option value="dpwh_personnel">DPWH Personnel</option>
                  <option value="auditor">Auditor</option>
                  <option value="admin">System Administrator</option>
                </>
              )}
            </Select>
          )}
        </Field>
        <Field label="Office" required={officeEnabled} hint={officeEnabled ? undefined : 'Auditor, PACC and Administrator accounts have no office. Only DPWH Personnel choose one.'}>
          {(a) => (
            <Select {...a} value={officeEnabled ? form.agency_id : ''} onChange={set('agency_id')} disabled={!officeEnabled} required={officeEnabled}>
              <option value="">{officeEnabled ? 'Select an office' : 'None'}</option>
              {offices.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Position" className="sm:col-span-2">{(a) => <Input {...a} value={form.position} onChange={set('position')} />}</Field>
        <Alert className="sm:col-span-2">
          {user?.requested_role === 'pacc'
            ? 'Verify the applicant’s ID and PACC designation before granting access.'
            : 'Verify the person’s identity and designation with their office before granting access.'}
        </Alert>
      </form>
    </Modal>
  );
}

/**
 * Offices an account can be placed in: the active DPWH District Engineering and Field Offices. An account's
 * current office stays listed even if it was retired, so editing it does not silently drop the value.
 */
function officeOptions(agencies = [], currentId = '') {
  const active = activeImplementingOffices(agencies);
  const current = currentId ? agencies.find((x) => String(x.id) === String(currentId)) : null;
  return current && !active.includes(current) ? [...active, current] : active;
}

/** Fields of the account form the page shows a field error under; other errors are shown at the top. */
const SHOWN_FIELDS = ['email', 'password', 'full_name'];
function DeclineModal({ user, run, onClose, onSaved }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (user) {
      setNote('');
      setErr(null);
    }
  }, [user]);
  const reasonLength = note.trim().length;
  const reasonValid = reasonLength >= DECLINE_REASON_MIN && reasonLength <= 500;
  const submit = async () => {
    if (!reasonValid) return;
    setSaving(true);
    try {
      await run(user.id, () => api.post(`/users/${user.id}/reject`, { note: note.trim() }));
      toast.success('Access request declined. The account was deleted.');
      onSaved();
    } catch (e2) {
      setErr(e2);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={Boolean(user)}
      onClose={onClose}
      size="sm"
      title="Decline access request?"
      description={user ? `${user.full_name || ''} · ${user.email}` : ''}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" icon={X} loading={saving} disabled={!reasonValid} onClick={submit}>Decline request</Button></>}
    >
      {err && <Alert tone="error" className="mb-3">{err.message}</Alert>}
      {user && (
        <>
          <UserSummary user={user} />
          {['dpwh_personnel', 'auditor', 'pacc'].includes(user.requested_role) && <IdentityDocumentReview user={user} />}
        </>
      )}
      <Field label="Reason (saved in the Activity Log)" required hint={`${DECLINE_REASON_MIN}–500 characters (${reasonLength}/500). Required before the request can be declined.`}>
        {(a) => <Textarea {...a} value={note} onChange={(e) => setNote(e.target.value)} required minLength={DECLINE_REASON_MIN} maxLength={500} placeholder="e.g. Not listed as staff of the Occidental Mindoro DEO" />}
      </Field>
      <p className="mt-2 text-xs text-slate-500"><strong>This cannot be undone.</strong> The account, its sign-in and its uploaded ID are deleted. The person can register again with the same email.</p>
    </Modal>
  );
}

function IdentityDocumentReview({ user, onScreened }) {
  const [screening, setScreening] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setScreening(null);
    setError('');
    onScreened?.(null);
    // The callback is intentionally omitted; the state resets only when switching applicants.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const runScreening = async () => {
    setBusy(true);
    setError('');
    setScreening(null);
    onScreened?.(null);
    try {
      const { data } = await api.post(`/users/${user.id}/identity-screening`);
      setScreening(data);
      onScreened?.(data);
    } catch (cause) {
      const message = cause.message || 'The Gemini ID check failed. Review the image manually.';
      setError(message);
      // the parent must know the check ran and failed, so it asks for an override reason in the right words
      onScreened?.({ status: 'failed', summary: message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 rounded-md border border-slate-200 bg-white p-3 text-xs">
      {user.verification_document_url ? (
        <ViewerLink images={[{ url: user.verification_document_url, alt: `${user.full_name || user.email} government ID`, caption: `Government ID of ${user.full_name || user.email}` }]} referrerPolicy="no-referrer" className="inline-block">
          <img src={user.verification_document_url} alt={`${user.full_name || user.email} government ID`} className="max-h-72 max-w-full rounded-md border border-slate-300 bg-slate-50 object-contain" />
          <span className="mt-1 block font-semibold text-brand-700">View full-size ID image</span>
        </ViewerLink>
      ) : <p className="font-semibold text-amber-700">No ID image submitted. Approval is blocked until it is uploaded.</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-800">Gemini ID name check</p>
        <Button type="button" size="sm" variant="secondary" loading={busy} disabled={!user.verification_document_url || busy} onClick={runScreening}>
          {screening || error ? 'Check again' : 'Check ID with Gemini'}
        </Button>
      </div>
      {error && <p className="mt-2 text-red-700">{error}</p>}
      {screening && <p className={`mt-2 font-medium ${screening.status === 'name_match' ? 'text-emerald-700' : screening.status === 'name_mismatch' ? 'text-red-700' : 'text-amber-700'}`}>{screening.summary}</p>}
      {!screening && <p className="mt-2 text-slate-600">Runs only when you press the button. The server sends this ID image (not the applicant&rsquo;s name or email) to Google&rsquo;s Gemini API on its free tier, where Google may use it to improve its products. Only the result is shown here; the text read from the ID is not shown or saved.</p>}
      <p className="mt-1 text-slate-500">A name match does not prove ID authenticity. Verify the image and office details before deciding.</p>
    </div>
  );
}

/** Suspended (new) or deactivated with the old "Account active" switch: both are lifted the same way. */
const isSuspended = (u) => Boolean(u?.suspended_at) || u?.is_active === false;

/** Name, email and role of the account an action applies to. */
function UserSummary({ user: u }) {
  return (
    <dl className="rounded-md bg-slate-50 px-3 py-2">
      <dt className="sr-only">Name</dt>
      <dd className="break-words font-semibold text-slate-900">{u.full_name || '—'}</dd>
      <dt className="sr-only">Email</dt>
      <dd className="break-all text-xs text-slate-600">{u.email}</dd>
      <dt className="sr-only">Role</dt>
      <dd className="text-xs text-slate-600">{ROLE_LABELS[u.role] || u.role}</dd>
    </dl>
  );
}

/** "Since 22 Nov 2026 by … · reason" under the Suspended badge. */
function SuspensionNote({ user: u }) {
  if (!u.suspended_at) return null;
  const by = u.suspender ? ` by ${u.suspender.full_name || u.suspender.email}` : '';
  return (
    <p className="mt-1 max-w-xs break-words text-xs text-slate-500" title={u.suspension_reason || undefined}>
      Since {date(u.suspended_at)}{by}
      {u.suspension_reason && <span className="block italic text-slate-600">&ldquo;{u.suspension_reason}&rdquo;</span>}
    </p>
  );
}

function DeleteUserModal({ user, run, onClose, onDeleted, onSuspendInstead }) {
  const toast = useToast();
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (user) setTyped('');
  }, [user]);
  const matches = Boolean(user) && typed.trim().toLowerCase() === String(user.email || '').toLowerCase();
  return (
    <ConfirmDialog
      open={Boolean(user)}
      onClose={onClose}
      title="Delete account?"
      confirmLabel="Delete account"
      confirmIcon={Trash2}
      confirmDisabled={!matches}
      onConfirm={async () => {
        await run(user.id, () => api.del(`/users/${user.id}`));
        toast.success(`Account ${user.email} deleted.`);
        onDeleted();
      }}
      errorActions={(err) =>
        err.status === 409 && !isSuspended(user) ? (
          <Button size="sm" variant="warning" icon={UserX} className="mt-2" onClick={() => onSuspendInstead(user)}>Suspend instead</Button>
        ) : null
      }
    >
      {user && (
        <>
          <UserSummary user={user} />
          <p><strong>This cannot be undone.</strong> The account and its sign-in are removed permanently.</p>
          <p className="text-xs text-slate-500">Accounts with linked records—including PACC case notes, cases, or documents—cannot be deleted. Suspend them instead so the history stays intact.</p>
          <Field label="Type the email address to confirm" required>
            {(a) => <Input {...a} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={user.email} autoComplete="off" autoCapitalize="none" spellCheck={false} />}
          </Field>
        </>
      )}
    </ConfirmDialog>
  );
}

function SuspendModal({ user, run, onClose, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (user) setReason('');
  }, [user]);
  const len = reason.trim().length;
  return (
    <ConfirmDialog
      open={Boolean(user)}
      onClose={onClose}
      title="Suspend account?"
      confirmLabel="Suspend"
      confirmVariant="warning"
      confirmIcon={UserX}
      confirmDisabled={len < 5 || len > 500}
      onConfirm={async () => {
        await run(user.id, () => api.post(`/users/${user.id}/suspend`, { reason: reason.trim() }));
        toast.success(`${user.full_name || user.email} has been suspended.`);
        onDone();
      }}
    >
      {user && (
        <>
          <UserSummary user={user} />
          <Alert tone="warning">The person is signed out and cannot sign in until a System Administrator lifts the suspension. Their records stay in the system.</Alert>
          <Field label="Reason" required hint={`5–500 characters (${len}/500). Kept with the account and in the activity log.`}>
            {(a) => <Textarea {...a} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={5} maxLength={500} placeholder="e.g. Transferred to another district office" />}
          </Field>
        </>
      )}
    </ConfirmDialog>
  );
}

function LiftSuspensionModal({ user, run, onClose, onDone }) {
  const toast = useToast();
  return (
    <ConfirmDialog
      open={Boolean(user)}
      onClose={onClose}
      title="Reactivate account?"
      confirmLabel="Reactivate (lift suspension)"
      confirmVariant="primary"
      confirmIcon={UserCheck}
      onConfirm={async () => {
        await run(user.id, () => api.post(`/users/${user.id}/unsuspend`));
        toast.success(`The suspension of ${user.full_name || user.email} has been lifted.`);
        onDone();
      }}
    >
      {user && (
        <>
          <UserSummary user={user} />
          <SuspensionNote user={user} />
          <p>The person can sign in again with their existing password and gets back the access of their role.</p>
        </>
      )}
    </ConfirmDialog>
  );
}

function AccountStatus({ user: u }) {
  if (u.suspended_at) return <Pill className="bg-red-50 text-red-800">Suspended</Pill>;
  if (!u.is_active) return <Pill className="bg-slate-800 text-white">Deactivated</Pill>;
  if (u.approval_status === 'pending') return <Pill className="bg-amber-50 text-amber-800">Awaiting approval</Pill>;
  if (u.approval_status === 'rejected') return <Pill className="bg-red-50 text-red-800">Declined</Pill>;
  return <Pill className="bg-emerald-50 text-emerald-800">Active</Pill>;
}

function PresenceStatus({ user: u }) {
  const online = Boolean(u.is_online);
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium ${online ? 'text-emerald-700' : 'text-slate-500'}`}>
      <span className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-400'}`} aria-hidden />
      {online ? 'Online' : 'Offline'}
    </span>
  );
}
