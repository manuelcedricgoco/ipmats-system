import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { invalidateReference } from '../hooks/useReference.js';
import { ACCOUNT_SUSPENDED_EVENT, api } from '../lib/api.js';
import { STAFF_ROLES, isSuspensionError, suspensionNotice } from '../lib/constants.js';
import { signUpMetadata } from '../lib/permissions.js';
import { supabase } from '../lib/supabaseClient.js';
import { friendlyAuthError } from '../lib/imageFile.js';
import { shouldUploadPendingPhoto, takePendingAvatar } from '../lib/pendingAvatar.js';
import { getPendingVerification, removePendingVerification } from '../lib/pendingVerification.js';

const AuthContext = createContext(null);

/** Upload a photo chosen during sign-up (kept on this device until the account is approved). */
async function uploadPendingPhoto(userId) {
  const file = await takePendingAvatar(userId);
  if (!file) return;
  try {
    const fd = new FormData();
    fd.append('avatar', file, file.name || 'photo.jpg');
    await api.post('/me/avatar', fd);
  } catch {
    /* non-critical: the photo can be added later in My account */
  }
}

/** Upload an ID saved on this device after email confirmation; keep it locally if the network fails. */
const identityUploadJobs = new Map();
function uploadPendingIdentity(userId) {
  if (identityUploadJobs.has(userId)) return identityUploadJobs.get(userId);
  const job = (async () => {
    const file = await getPendingVerification(userId).catch(() => null);
    if (!file) return null;
    const fd = new FormData();
    fd.append('document', file, file.name || 'identity.jpg');
    try {
      const response = await api.post('/me/verification-document', fd);
      await removePendingVerification(userId);
      return response.data?.uploaded_at || new Date().toISOString();
    } catch {
      // The applicant can retry from Account Pending. Do not discard their only local copy.
      return null;
    }
  })();
  identityUploadJobs.set(userId, job);
  return job.finally(() => identityUploadJobs.delete(userId));
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState(null);
  // Why the user was signed out without asking (shown on the sign-in page), e.g. a suspension.
  const [signOutNotice, setSignOutNotice] = useState(null);
  // AuthProvider sits inside <BrowserRouter> (main.jsx). Kept in a ref so the auth listener below is not
  // re-subscribed on every navigation (useNavigate returns a new function when the location changes).
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const loadProfile = useCallback(async (s) => {
    if (!s) {
      setProfile(null);
      return;
    }
    try {
      const res = await api.get('/me');
      setProfile(res.data);
      setProfileError(null);
      if (res.data.approval_status === 'pending' && ['dpwh_personnel', 'auditor', 'pacc'].includes(res.data.requested_role)) {
        const uploadedAt = await uploadPendingIdentity(res.data.id);
        if (uploadedAt) setProfile((current) => current?.id === res.data.id ? { ...current, verification_document_uploaded_at: uploadedAt } : current);
      }
      if (shouldUploadPendingPhoto(res.data)) await uploadPendingPhoto(res.data.id);
    } catch (err) {
      setProfile(null);
      setProfileError(err.message);
      if (err.status === 401 || err.status === 403) {
        if (isSuspensionError(err.message)) setSignOutNotice(suspensionNotice(err.message));
        await supabase.auth.signOut();
      }
    }
  }, []);

  // Any API call answered "account suspended" (an Admin suspended this account mid-session) → sign out.
  useEffect(() => {
    const onSuspended = async (e) => {
      setSignOutNotice(suspensionNotice(e.detail?.message));
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
    };
    window.addEventListener(ACCOUNT_SUSPENDED_EVENT, onSuspended);
    return () => window.removeEventListener(ACCOUNT_SUSPENDED_EVENT, onSuspended);
  }, []);

  // A short heartbeat marks this account online only while the signed-in site is visible.
  // If the browser closes or loses connectivity, the Admin treats the last heartbeat as stale.
  useEffect(() => {
    if (!session?.user?.id || !profile?.id) return undefined;
    let disposed = false;
    const heartbeat = () => {
      if (!disposed && document.visibilityState === 'visible') api.post('/me/presence').catch(() => {});
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 15_000);
    document.addEventListener('visibilitychange', heartbeat);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', heartbeat);
    };
  }, [session?.user?.id, profile?.id]);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      await loadProfile(data.session);
      if (active) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // The reference lists depend on who is signed in (contractors are for staff and PACC only), so a list cached on the
      // public portal while signed out must not be reused after sign-in, and vice versa.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') invalidateReference();
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') loadProfile(s);
      if (event === 'SIGNED_OUT') setProfile(null);
      // Opened a set-password (recovery) link: supabase-js has signed in from the link (the profile is loaded by
      // getSession above, which waits for that) and wherever the link landed, ask for the new password.
      if (event === 'PASSWORD_RECOVERY') navigateRef.current('/set-password', { replace: true });
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(
    async (email, password) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : friendlyAuthError(error.message));
      setSignOutNotice(null);
      setSession(data.session);
      try {
        const res = await api.get('/me');
        setProfile(res.data);
        return res.data;
      } catch (err) {
        // Signed in to Supabase but refused by the API (deactivated / suspended): do not keep a half session.
        if (err.status === 401 || err.status === 403) {
          await supabase.auth.signOut();
          setSession(null);
        }
        throw err;
      }
    },
    [],
  );

  /**
   * Access request (DPWH Personnel, Auditor or PACC): the account starts with no role until an admin approves it. The
   * metadata keys are the ones public.handle_new_user() reads (lib/permissions.js).
   */
  const signUp = useCallback(async ({ email, password, verificationUploadHash, ...form }) => {
    // Supabase falls back to its configured Site URL when the requested redirect is
    // not allow-listed. Prefer the explicit deployed site URL so signup emails never
    // inherit a stale localhost Site URL from the Supabase dashboard.
    const siteOrigin = (import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/+$/, '');
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { ...signUpMetadata(form), verification_upload_key_hash: verificationUploadHash },
        emailRedirectTo: `${siteOrigin}/login`,
      },
    });
    if (error) throw new Error(friendlyAuthError(error.message));
    // Supabase returns an empty identities list when the email is already registered.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('An account with this email already exists. Sign in instead.');
    }
    return { needsConfirmation: !data.session, hasSession: Boolean(data.session), userId: data.user?.id ?? null };
  }, []);

  const signOut = useCallback(async () => {
    await api.del('/me/presence').catch(() => {});
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }, []);

  const value = useMemo(() => {
    const role = profile?.role ?? null;
    return {
      session,
      profile,
      role,
      loading,
      profileError,
      signOutNotice,
      clearSignOutNotice: () => setSignOutNotice(null),
      isAuthenticated: Boolean(session && profile),
      isStaff: STAFF_ROLES.includes(role),
      isPending: ['pending', 'rejected'].includes(profile?.approval_status),
      hasRole: (...roles) => roles.flat().includes(role),
      signIn,
      signUp,
      signOut,
      refreshProfile: () => loadProfile(session),
    };
  }, [session, profile, loading, profileError, signOutNotice, signIn, signUp, signOut, loadProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
