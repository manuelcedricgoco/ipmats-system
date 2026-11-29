import { ArrowLeft, ArrowRight, ClipboardCheck, HardHat, IdCard, MailCheck, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import { Alert } from '../../components/common/Feedback.jsx';
import { Field, Input, Select, PasswordInput } from '../../components/common/Form.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useReference } from '../../hooks/useReference.js';
import AuthShell from './AuthShell.jsx';
import PhotoPicker from '../../components/common/PhotoPicker.jsx';
import { savePendingAvatar } from '../../lib/pendingAvatar.js';
import { api } from '../../lib/api.js';
import { savePendingVerification } from '../../lib/pendingVerification.js';

const ACCESS = [
  { value: 'dpwh_personnel', label: 'DPWH Personnel', icon: HardHat, hint: 'Register projects and submit progress. Needs administrator approval.' },
  { value: 'auditor', label: 'Auditor', icon: ClipboardCheck, hint: 'Review project records. Needs administrator approval.' },
  { value: 'pacc', label: 'PACC Investigator', icon: IdCard, hint: 'Investigate reports and cases. Needs identity verification and administrator approval.' },
];

/**
 * WEEK 1 — Register page (Jonalyn Pagilagan, front-end).
 * DPWH Personnel, Auditors and PACC register (the public portal needs no account; contractors are companies, not accounts). Every
 * registration is a request: the account has no role and can only browse the public portal
 * until the System Administrator approves it. The database never grants a role from the
 * sign-up form (trigger handle_new_user, migration 017).
 */
export default function RegisterPage() {
  const { signUp, isAuthenticated } = useAuth();
  const { ref } = useReference();
  const [form, setForm] = useState({ full_name: '', email: '', requested_role: 'dpwh_personnel', agency_id: '', position: '', password: '', confirm: '' });
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [photoError, setPhotoError] = useState(null);
  const [identityDocument, setIdentityDocument] = useState(null);
  const [identityError, setIdentityError] = useState(null);
  const [step, setStep] = useState(1);
  const formRef = useRef(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (!ref?.agencies?.length || form.agency_id) return;
    const nationalOffice = ref.agencies.find((agency) => agency.code === 'NATIONAL-GOVERNMENT-OFFICES');
    if (nationalOffice && ['auditor', 'pacc'].includes(form.requested_role)) {
      setForm((current) => current.agency_id ? current : { ...current, agency_id: String(nationalOffice.id) });
    }
  }, [ref, form.agency_id, form.requested_role]);

  if (isAuthenticated) return <Navigate to="/login" replace />;

  const continueStep = () => {
    setError(null);
    setIdentityError(null);
    if (!formRef.current?.reportValidity()) return;
    if (step === 3 && !identityDocument) {
      setIdentityError('Government ID image is required for every account request.');
      return;
    }
    setStep((current) => Math.min(4, current + 1));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (step < 4) {
      continueStep();
      return;
    }
    setError(null);
    if (form.password !== form.confirm) return setError('Passwords do not match.');
    if (!identityDocument) return setIdentityError('Upload a clear image of your government ID to request an account.');
    setLoading(true);
    try {
      const res = await signUp({
        email: form.email.trim(),
        password: form.password,
        full_name: form.full_name.trim(),
        requested_role: form.requested_role,
        agency_id: form.agency_id,
        position: form.position.trim(),
      });
      if (identityDocument && res.userId) {
        if (res.hasSession) {
          const fd = new FormData();
          fd.append('document', identityDocument, identityDocument.name || 'identity.jpg');
          await api.post('/me/verification-document', fd);
        } else {
          await savePendingVerification(res.userId, identityDocument);
        }
      }
      // Kept on this device; uploaded automatically the first time the person signs in.
      if (photo && res.userId) await savePendingAvatar(res.userId, photo);
      if (res.needsConfirmation) setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      wide
      title="Request an account"
      subtitle="For DPWH personnel, Auditors and PACC Investigators. Browsing the public portal needs no account. Your access starts once the System Administrator approves it."
    >
      {done ? (
        <div className="animate-scale-in rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
          <MailCheck className="h-6 w-6 text-emerald-600" aria-hidden />
          <p className="mt-2 font-semibold">Check your email</p>
          <p className="mt-1">
            We sent a confirmation link to <strong>{form.email}</strong>. After confirming, sign in. Your account shows as{' '}
            <strong>awaiting approval</strong> until the System Administrator grants access; until then you can browse the public portal only.
          </p>
          {identityDocument && (
            <div role="status" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
              <p className="font-semibold">Your ID has not been sent to the administrator yet.</p>
              <p className="mt-1">It is saved only in this browser for now. After confirming your email, sign in on this same device and it will upload automatically. If you sign in on another device, upload the ID again from the Awaiting approval page. The administrator can review it only after the upload is received.</p>
            </div>
          )}
        </div>
      ) : (
        <form ref={formRef} onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {error && <Alert tone="error" className="sm:col-span-2">{error}</Alert>}
          {identityError && <Alert tone="error" className="sm:col-span-2">{identityError}</Alert>}
          <ol aria-label="Registration steps" className="sm:col-span-2 grid grid-cols-4 gap-2">
            {['Account type', 'Information', 'Photo and ID', 'Password'].map((label, index) => {
              const number = index + 1;
              const active = number === step;
              const completed = number < step;
              return <li key={label} className={`rounded-lg border px-2 py-2 text-center text-[11px] font-semibold sm:text-xs ${active ? 'border-brand-700 bg-brand-50 text-brand-800' : completed ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-500'}`}><span className="mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-white">{number}</span>{label}</li>;
            })}
          </ol>
          {step === 1 && (
            <fieldset className="sm:col-span-2">
              <legend className="mb-2 text-sm font-medium text-slate-700">Choose account type <span className="text-red-600">*</span></legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup">
                {ACCESS.map(({ value, label, icon: Icon, hint }) => {
                  const active = form.requested_role === value;
                  return <label key={value} className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm transition-all ${active ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50'}`}>
                    <input type="radio" name="requested_role" value={value} checked={active} onChange={set('requested_role')} required className="sr-only" />
                    <span className="flex items-center gap-2 font-semibold text-slate-900"><Icon className={`h-4 w-4 ${active ? 'text-brand-700' : 'text-slate-400'}`} aria-hidden />{label}</span>
                    <span className="text-xs text-slate-500">{hint}</span>
                  </label>;
                })}
              </div>
            </fieldset>
          )}
          {step === 2 && <>
            <Field label="Email" required className="sm:col-span-2">{(a) => <Input {...a} type="email" value={form.email} onChange={set('email')} required autoComplete="email" />}</Field>
            <Field label="Full name" required className="sm:col-span-2">{(a) => <Input {...a} value={form.full_name} onChange={set('full_name')} required minLength={2} autoComplete="name" />}</Field>
            <Field label="Office" required className="sm:col-span-2">{(a) => <Select {...a} value={form.agency_id} onChange={set('agency_id')} required><option value="">Select your office</option>{ref?.agencies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
            <Field label="Position / designation" className="sm:col-span-2">{(a) => <Input {...a} value={form.position} onChange={set('position')} placeholder="e.g. Project Engineer II" maxLength={120} />}</Field>
          </>}
          {step === 3 && <>
            <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              <p className="mb-3 text-sm font-medium text-slate-700">Profile photo <span className="font-normal text-slate-500">(optional)</span></p>
              <PhotoPicker name={form.full_name} email={form.email} size="h-20 w-20" onChange={(file, err) => { setPhoto(file); setPhotoError(err); }} />
              <p className="mt-2 text-xs text-slate-600">Your profile photo is added after approval.</p>
              {photoError && <p className="mt-2 text-xs font-medium text-red-700">{photoError}</p>}
            </div>
            <Field label="Government ID image" required hint="Required for all account types · JPEG, PNG or WebP · up to 10 MB. Kept private for Admin review. PaddleOCR checks the name locally in the Admin's browser; it cannot authenticate an ID." className="sm:col-span-2">
              {(a) => <div><Input {...a} type="file" accept="image/jpeg,image/png,image/webp" required={!identityDocument} onChange={(event) => {
                const file = event.target.files?.[0] || null;
                setIdentityError(null);
                if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)) {
                  setIdentityDocument(null);
                  setIdentityError('Choose a JPEG, PNG or WebP image smaller than 10 MB.');
                } else setIdentityDocument(file);
              }} />{identityDocument && <p className="mt-2 text-xs text-slate-600">Selected: {identityDocument.name}</p>}</div>}
            </Field>
          </>}
          {step === 4 && <>
            <Field label="Password" required hint="At least 8 characters">{(a) => <PasswordInput {...a} value={form.password} onChange={set('password')} required minLength={8} autoComplete="new-password" />}</Field>
            <Field label="Confirm password" required>{(a) => <PasswordInput {...a} value={form.confirm} onChange={set('confirm')} required minLength={8} autoComplete="new-password" />}</Field>
          </>}
          <div className="sm:col-span-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <Button type="button" variant="secondary" icon={ArrowLeft} disabled={step === 1 || loading} onClick={() => { setError(null); setIdentityError(null); setStep((current) => Math.max(1, current - 1)); }}>Back</Button>
            {step < 4 ? <Button type="button" icon={ArrowRight} onClick={continueStep}>Continue</Button> : <Button type="submit" icon={UserPlus} loading={loading}>Submit request</Button>}
          </div>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-slate-600">
        Already have an account? <Link to="/login" className="font-semibold text-brand-700 hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  );
}
