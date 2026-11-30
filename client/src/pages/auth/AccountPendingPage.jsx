import { Camera, Clock3, IdCard, ImagePlus, LogOut, Upload, XCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import { PageLoader } from '../../components/common/Feedback.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { ROLE_LABELS } from '../../lib/constants.js';
import { homePathForRole } from '../../lib/pacc.js';
import { dateTime } from '../../lib/format.js';
import AuthShell from './AuthShell.jsx';
import { api } from '../../lib/api.js';
import { Alert } from '../../components/common/Feedback.jsx';

/** Shown to signed-in accounts whose staff access request is pending or declined. */
export default function AccountPendingPage() {
  const { loading, isAuthenticated, profile, isStaff, isPending, signOut, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [document, setDocument] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const filePickerRef = useRef(null);
  const cameraPickerRef = useRef(null);
  const selectDocument = (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = '';
    setUploadError('');
    if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)) {
      setDocument(null);
      setUploadError('Choose a JPEG, PNG or WebP image smaller than 10 MB.');
      return;
    }
    setDocument(file);
  };
  if (loading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (isStaff) return <Navigate to="/app" replace />;
  if (!isPending) return <Navigate to={homePathForRole(profile.role)} replace />;

  const declined = profile.approval_status === 'rejected';
  return (
    <AuthShell title={declined ? 'Access request declined' : 'Awaiting approval'} subtitle={profile.email}>
      <div className={`animate-scale-in rounded-lg border p-5 text-sm ${declined ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
        {declined ? <XCircle className="h-6 w-6 text-red-600" aria-hidden /> : <Clock3 className="h-6 w-6 text-amber-600" aria-hidden />}
        {declined ? (
          <>
            <p className="mt-2 font-semibold">The System Administrator declined your request.</p>
            {profile.review_note && <p className="mt-1">Reason: {profile.review_note}</p>}
            <p className="mt-2">Contact your DPWH office if you believe this is a mistake. You can still browse the public portal, as anyone can.</p>
          </>
        ) : (
          <>
            <p className="mt-2 font-semibold">Your request for {ROLE_LABELS[profile.requested_role] || 'account'} access is being reviewed.</p>
            <p className="mt-1">You&rsquo;ll be able to use the requested portal once the System Administrator approves it; until then you can browse the public portal only. Requested {dateTime(profile.requested_at)}.</p>
          </>
        )}
      </div>
      {!declined && ['dpwh_personnel', 'auditor', 'pacc'].includes(profile.requested_role) && (
        <section className="mt-5 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <IdCard className="h-4 w-4 text-brand-700" aria-hidden /> Identity verification
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {profile.verification_document_uploaded_at
              ? 'Your ID image has been received and stored privately. The System Administrator can review it with your request; you do not need to upload it again.'
              : 'Your ID image has not been received yet. Upload a clear government ID image so the System Administrator can verify your request.'}
            {' '}JPEG, PNG or WebP, up to 10 MB. The image is stored privately. The System Administrator may ask Google's Gemini API to check that the name on the ID matches your registration; this check cannot authenticate the ID.
          </p>
          {!profile.verification_document_uploaded_at && <>
            {uploadError && <Alert tone="error" className="mt-3">{uploadError}</Alert>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input ref={filePickerRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={selectDocument} className="sr-only" />
              <input ref={cameraPickerRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={selectDocument} className="sr-only" />
              <Button type="button" variant="secondary" icon={ImagePlus} onClick={() => filePickerRef.current?.click()}>Choose from device</Button>
              <Button type="button" variant="secondary" icon={Camera} onClick={() => cameraPickerRef.current?.click()}>Take a photo</Button>
              {document && <span className="w-full text-xs text-slate-600">Selected: {document.name}</span>}
              <Button
                icon={Upload}
                loading={uploading}
                disabled={!document}
                onClick={async () => {
                  if (!document) return;
                  setUploading(true);
                  setUploadError('');
                  const body = new FormData();
                  body.append('document', document, document.name);
                  try {
                    await api.post('/me/verification-document', body);
                    setDocument(null);
                    await refreshProfile();
                  } catch (error) {
                    setUploadError(error.message);
                  } finally {
                    setUploading(false);
                  }
                }}
              >Upload ID image</Button>
            </div>
          </>}
        </section>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button to="/" variant="secondary">Public portal</Button>
        <Button
          variant="ghost"
          icon={LogOut}
          onClick={async () => {
            await signOut();
            navigate('/login');
          }}
        >
          Sign out
        </Button>
      </div>
    </AuthShell>
  );
}
