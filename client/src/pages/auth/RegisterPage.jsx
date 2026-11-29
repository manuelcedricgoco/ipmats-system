import { ArrowLeft, ArrowRight, Camera, ClipboardCheck, HardHat, IdCard, ImagePlus, MailCheck, UserPlus } from 'lucide-react';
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
import { removePendingVerification, savePendingVerification } from '../../lib/pendingVerification.js';

const ID_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const FIXED_ROLE_DETAILS = {
  auditor: { officeCode: 'COMMISSION-ON-AUDIT', position: 'Auditor' },
  pacc: { officeCode: 'NATIONAL-GOVERNMENT-OFFICES', position: 'Investigator' },
  dpwh_personnel: { position: 'Engineer' },
};
const isDpwhOffice = (agency) => agency?.is_active && ['district_engineering_office', 'field_office'].includes(agency.office_type);

async function createVerificationUploadCapability() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { token, hash };
}

async function uploadRegistrationIdentity(userId, token, file) {
  const body = new FormData();
  body.append('user_id', userId);
  body.append('upload_token', token);
  body.append('document', file, file.name || 'identity.jpg');
  return api.post('/auth/verification-document', body, { anonymous: true });
}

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
  const [needsConfirmation, setNeedsConfirmation] = useState(true);
  const [loading, setLoading] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [photoError, setPhotoError] = useState(null);
  const [identityDocument, setIdentityDocument] = useState(null);
  const [identityError, setIdentityError] = useState(null);
  const [identityUpload, setIdentityUpload] = useState({ uploadedAt: null, error: null });
  const [identityRetry, setIdentityRetry] = useState(null);
  const [step, setStep] = useState(1);
  const formRef = useRef(null);
  const identityFileRef = useRef(null);
  const identityCameraRef = useRef(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const selectIdentityDocument = (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = '';
    setIdentityError(null);
    if (file && (!ID_IMAGE_TYPES.includes(file.type) || file.size > 10 * 1024 * 1024)) {
      setIdentityDocument(null);
      setIdentityError('Choose a JPEG, PNG or WebP image smaller than 10 MB.');
      return;
    }
    setIdentityDocument(file);
  };

  const retryIdentityUpload = async () => {
    if (!identityRetry) return;
    setLoading(true);
    try {
      const response = await uploadRegistrationIdentity(identityRetry.userId, identityRetry.token, identityRetry.file);
      const uploadedAt = response.data?.uploaded_at || new Date().toISOString();
      await removePendingVerification(identityRetry.userId).catch(() => {});
      setIdentityUpload({ uploadedAt, error: null });
      setIdentityRetry(null);
    } catch (uploadError) {
      setIdentityUpload({ uploadedAt: null, error: uploadError.message || 'The ID could not be uploaded. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!ref?.agencies?.length) return;
    const role = form.requested_role;
    const fixed = FIXED_ROLE_DETAILS[role];
    const office = fixed?.officeCode ? ref.agencies.find((agency) => agency.code === fixed.officeCode && agency.is_active) : null;
    setForm((current) => {
      if (role === 'dpwh_personnel') {
        const currentOffice = ref.agencies.find((agency) => String(agency.id) === current.agency_id && isDpwhOffice(agency));
        const nextAgencyId = currentOffice ? current.agency_id : '';
        return current.position === 'Engineer' && current.agency_id === nextAgencyId
          ? current
          : { ...current, agency_id: nextAgencyId, position: 'Engineer' };
      }
      const nextAgencyId = office ? String(office.id) : '';
      return current.position === fixed.position && current.agency_id === nextAgencyId
        ? current
        : { ...current, agency_id: nextAgencyId, position: fixed.position };
    });
  }, [ref?.agencies, form.requested_role]);

  const officeChoices = (ref?.agencies || []).filter((agency) => {
    if (!agency.is_active) return false;
    if (form.requested_role === 'dpwh_personnel') return isDpwhOffice(agency);
    const fixedOfficeCode = FIXED_ROLE_DETAILS[form.requested_role]?.officeCode;
    return agency.code === fixedOfficeCode;
  });
  const officeLocked = form.requested_role !== 'dpwh_personnel';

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
      const capability = await createVerificationUploadCapability();
      const res = await signUp({
        email: form.email.trim(),
        password: form.password,
        full_name: form.full_name.trim(),
        requested_role: form.requested_role,
        agency_id: form.agency_id,
        position: form.position.trim(),
        verificationUploadHash: capability.hash,
      });
      if (identityDocument && res.userId) {
        await savePendingVerification(res.userId, identityDocument).catch(() => {});
        try {
          const response = await uploadRegistrationIdentity(res.userId, capability.token, identityDocument);
          const uploadedAt = response.data?.uploaded_at || new Date().toISOString();
          await removePendingVerification(res.userId).catch(() => {});
          setIdentityUpload({ uploadedAt, error: null });
        } catch (uploadError) {
          setIdentityUpload({ uploadedAt: null, error: uploadError.message || 'The ID could not be uploaded yet.' });
          setIdentityRetry({ userId: res.userId, token: capability.token, file: identityDocument });
        }
      }
      // Kept on this device; uploaded automatically the first time the person signs in.
      if (photo && res.userId) await savePendingAvatar(res.userId, photo);
      setNeedsConfirmation(res.needsConfirmation);
      setDone(true);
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
          <p className="mt-2 font-semibold">{needsConfirmation ? 'Check your email' : 'Request submitted'}</p>
          <p className="mt-1">
            {needsConfirmation ? <>We sent a confirmation link to <strong>{form.email}</strong>. Confirm your email to finish creating your account. </> : <>Your account request has been created. </>}
            Your access remains <strong>awaiting administrator approval</strong> until the System Administrator grants it.
          </p>
          {identityUpload.uploadedAt ? (
            <p role="status" className="mt-4 rounded-lg border border-emerald-300 bg-white p-3 font-medium text-emerald-800">Government ID received and stored privately. The administrator can review it with your request; you do not need to upload it again.</p>
          ) : (
            <div role="alert" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
              <p className="font-semibold">Your account request was created, but the ID has not reached the server yet.</p>
              <p className="mt-1">{identityUpload.error || 'Retry the ID upload now. If it still fails, sign in after confirming your email and upload it once from Awaiting approval.'}</p>
              {identityRetry && <Button className="mt-3" size="sm" variant="secondary" icon={ImagePlus} loading={loading} onClick={retryIdentityUpload}>Retry ID upload</Button>}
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
                    <input type="radio" name="requested_role" value={value} checked={active} onChange={(event) => {
                      const requested_role = event.target.value;
                      const details = FIXED_ROLE_DETAILS[requested_role];
                      const fixedOffice = details.officeCode && ref?.agencies?.find((agency) => agency.code === details.officeCode && agency.is_active);
                      setForm((current) => ({
                        ...current,
                        requested_role,
                        agency_id: requested_role === 'dpwh_personnel' ? '' : fixedOffice ? String(fixedOffice.id) : '',
                        position: details.position,
                      }));
                    }} required className="sr-only" />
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
            <Field label="Office" required className="sm:col-span-2">{(a) => <Select {...a} value={form.agency_id} onChange={set('agency_id')} required disabled={officeLocked && officeChoices.length > 0}>
              <option value="">{officeLocked ? 'Loading required office…' : 'Select your DPWH office'}</option>
              {officeChoices.map((agency) => <option key={agency.id} value={agency.id}>{agency.name}</option>)}
            </Select>}</Field>
            <Field label="Position / designation" required className="sm:col-span-2">{(a) => <Input {...a} value={form.position} disabled readOnly required maxLength={120} />}</Field>
          </>}
          {step === 3 && <>
            <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              <p className="mb-3 text-sm font-medium text-slate-700">Profile photo <span className="font-normal text-slate-500">(optional)</span></p>
              <PhotoPicker name={form.full_name} email={form.email} size="h-20 w-20" onChange={(file, err) => { setPhoto(file); setPhotoError(err); }} />
              <p className="mt-2 text-xs text-slate-600">Your profile photo is added after approval.</p>
              {photoError && <p className="mt-2 text-xs font-medium text-red-700">{photoError}</p>}
            </div>
            <Field label="Government ID image" required hint="Required for all account types · JPEG, PNG or WebP · up to 10 MB. Kept private for Admin review. PaddleOCR checks the name locally in the Admin's browser; it cannot authenticate an ID." className="sm:col-span-2">
              {(a) => <div>
                <input {...a} id={a.id} ref={identityFileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={selectIdentityDocument} className="sr-only" />
                <input ref={identityCameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={selectIdentityDocument} className="sr-only" />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" icon={ImagePlus} onClick={() => identityFileRef.current?.click()}>Choose from device</Button>
                  <Button type="button" variant="secondary" icon={Camera} onClick={() => identityCameraRef.current?.click()}>Take a photo</Button>
                </div>
                {identityDocument && <p className="mt-2 text-xs text-slate-600">Selected: {identityDocument.name}</p>}
              </div>}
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
