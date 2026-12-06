// Supabase Auth + protected role resolution. Roles come only from STAFF.
import { getSupabase, getSession, getUser, ApiError } from './supabase.js';
import { savePersonalProfile } from './forms.js';

const PENDING_GOOGLE_PERSONAL_KEY = 'reliance-pending-google-personal';

export const PANEL_PATHS = {
  patient: '/patient/',
  staff: '/staff/',
  super_admin: '/super-admin/'
};

export function authPath(mode = 'login', redirect = '') {
  const params = new URLSearchParams();
  if (mode && mode !== 'login') params.set('mode', mode);
  if (redirect) params.set('redirect', redirect);
  const query = params.toString();
  return `/public/auth.html${query ? `?${query}` : ''}`;
}

export function safeRedirectTarget(candidate, allowedRole) {
  if (!candidate || !allowedRole) return PANEL_PATHS[allowedRole] || '/';
  try {
    const url = new URL(candidate, location.origin);
    if (url.origin !== location.origin) return PANEL_PATHS[allowedRole] || '/';
    const allowedPath = PANEL_PATHS[allowedRole]?.replace(/\/$/, '') || '';
    if (allowedPath && !url.pathname.startsWith(allowedPath)) return PANEL_PATHS[allowedRole] || '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return PANEL_PATHS[allowedRole] || '/';
  }
}

export async function loadRoleContext() {
  const client = await getSupabase();
  const user = await getUser();
  if (!user) return null;

  const [staffResult, patientResult] = await Promise.all([
    client.from('staff').select('staff_id,user_id,email,full_name,position,role,contact_number,account_status,permissions,last_login_at')
      .eq('user_id', user.id).maybeSingle(),
    client.from('patients').select('patient_id,user_id,email,full_name,date_of_birth,sex,sex_other,address,contact_number,account_status,profile_completed_at,created_at')
      .eq('user_id', user.id).maybeSingle()
  ]);
  if (staffResult.error) throw new ApiError(staffResult.error.message, staffResult.error);
  if (patientResult.error) throw new ApiError(patientResult.error.message, patientResult.error);

  const staff = staffResult.data || null;
  const patient = patientResult.data || null;
  let role = null;
  if (staff && staff.account_status === 'Active' && ['staff', 'super_admin'].includes(staff.role)) role = staff.role;
  else if (patient && patient.account_status === 'Active') role = 'patient';

  const displayName = role === 'patient' ? (patient?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Patient')
    : (staff?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Staff');

  return {
    user,
    role,
    staff,
    patient,
    displayName,
    email: user.email || staff?.email || patient?.email || '',
    patientId: patient?.patient_id || null,
    staffId: staff?.staff_id || null,
    permissions: staff?.permissions || {},
    isSuperAdmin: role === 'super_admin',
    isActive: Boolean(role)
  };
}

export async function guardRole(requiredRole, { redirectToAuth = true } = {}) {
  let context;
  try {
    context = await loadRoleContext();
  } catch (error) {
    if (redirectToAuth) {
      sessionStorage.setItem('reliance-auth-error', error.message || 'Unable to verify your session.');
      location.replace(authPath('login', location.pathname + location.search + location.hash));
    }
    throw error;
  }
  if (!context || context.role !== requiredRole) {
    if (redirectToAuth) {
      if (context?.role) location.replace(PANEL_PATHS[context.role]);
      else location.replace(authPath('login', location.pathname + location.search + location.hash));
    }
    throw new ApiError(context?.role ? `This area is restricted to ${requiredRole.replaceAll('_', ' ')} accounts.` : 'Please log in to continue.');
  }
  return context;
}

export async function redirectByRole(context, fallbackRedirect = '') {
  if (!context?.role) {
    location.replace(authPath());
    return;
  }
  location.replace(safeRedirectTarget(fallbackRedirect, context.role));
}

export async function registerPatient({ fullName, email, password, personal = null }) {
  const client = await getSupabase();
  const { data, error } = await client.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: { full_name: fullName.trim(), intended_role: 'patient', ...(personal ? { personal_profile: personal } : {}) },
      emailRedirectTo: `${location.origin}/public/auth.html?mode=login&confirmed=1`
    }
  });
  if (error) throw new ApiError(error.message, error);
  return data;
}

export async function signIn({ email, password }) {
  const client = await getSupabase();
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw new ApiError(error.message, error);
  return data;
}

export async function signInWithGoogle({ email = '', fullName = '', personal = null, redirectTo = '', popup = null } = {}) {
  const client = await getSupabase();
  if (typeof client.auth.signInWithGoogleAccount === 'function') {
    if (popup && !popup.closed) popup.close();
    const { data, error } = await client.auth.signInWithGoogleAccount({
      email,
      fullName,
      personal
    });
    if (error) throw new ApiError(error.message, error);
    return { ...data, redirected: false };
  }
  if (typeof client.auth.signInWithOAuth === 'function') {
    if (personal && typeof personal === 'object') {
      sessionStorage.setItem(PENDING_GOOGLE_PERSONAL_KEY, JSON.stringify(personal));
    } else {
      sessionStorage.removeItem(PENDING_GOOGLE_PERSONAL_KEY);
    }
    const inIframe = (() => {
      try { return window.self !== window.top; } catch { return true; }
    })();
    const relayId = inIframe
      ? (crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
      : '';
    const targetUrl = new URL(inIframe ? '/api/oauth-callback' : '/public/auth.html', location.origin);
    if (inIframe) {
      targetUrl.searchParams.set('relay', relayId);
    } else {
      targetUrl.searchParams.set('mode', 'login');
      if (redirectTo) targetUrl.searchParams.set('redirect', redirectTo);
    }
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: targetUrl.toString(),
        queryParams: { prompt: 'select_account' },
        skipBrowserRedirect: inIframe
      }
    });
    if (error) {
      if (popup && !popup.closed) popup.close();
      sessionStorage.removeItem(PENDING_GOOGLE_PERSONAL_KEY);
      throw new ApiError(error.message, error);
    }
    if (!inIframe) {
      return { ...data, redirected: true };
    }
    if (!data?.url) {
      if (popup && !popup.closed) popup.close();
      throw new ApiError('Unable to start Google sign-in.');
    }

    const activePopup = popup && !popup.closed
      ? popup
      : window.open(data.url, 'reliance_google_oauth', 'width=520,height=660');
    if (!activePopup) {
      try {
        window.top.location.assign(data.url);
        return { ...data, redirected: true };
      } catch {
        throw new ApiError('Please allow pop-ups for this site to sign in with Google.');
      }
    }
    if (popup && activePopup === popup) {
      activePopup.location.replace(data.url);
    }

    const fetchRelay = async () => {
      try {
        const res = await fetch(`/api/oauth-result?relay=${encodeURIComponent(relayId)}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const json = await res.json();
        return json?.found ? json : null;
      } catch {
        return null;
      }
    };

    const callbackPayload = await new Promise((resolve, reject) => {
      let settled = false;
      let closedGraceTimer = null;
      const cleanup = () => {
        window.removeEventListener('message', onMessage);
        clearInterval(closeTimer);
        clearInterval(relayTimer);
        if (closedGraceTimer) clearTimeout(closedGraceTimer);
      };
      const finish = (payload) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(payload);
      };
      const onMessage = (event) => {
        if (event.origin !== location.origin) return;
        if (event.data?.type !== 'RELIANCE_OAUTH_CALLBACK') return;
        finish(event.data);
      };
      const relayTimer = setInterval(async () => {
        if (settled) return;
        const relayed = await fetchRelay();
        if (relayed) finish(relayed);
      }, 600);
      const closeTimer = setInterval(() => {
        if (activePopup.closed && !settled && !closedGraceTimer) {
          closedGraceTimer = setTimeout(async () => {
            if (settled) return;
            const relayed = await fetchRelay();
            if (relayed) {
              finish(relayed);
              return;
            }
            cleanup();
            reject(new ApiError('Google sign-in window was closed before completing.'));
          }, 450);
        }
      }, 300);
      window.addEventListener('message', onMessage);
    });

    const query = new URLSearchParams(callbackPayload.search || '');
    const hash = new URLSearchParams(String(callbackPayload.hash || '').replace(/^#/, ''));
    const errText = query.get('error_description') || query.get('error') || hash.get('error_description') || hash.get('error');
    if (errText) {
      sessionStorage.removeItem(PENDING_GOOGLE_PERSONAL_KEY);
      throw new ApiError(errText);
    }
    const code = query.get('code');
    if (code && typeof client.auth.exchangeCodeForSession === 'function') {
      const { data: exchanged, error: exchangeError } = await client.auth.exchangeCodeForSession(code);
      if (exchangeError) {
        sessionStorage.removeItem(PENDING_GOOGLE_PERSONAL_KEY);
        throw new ApiError(exchangeError.message, exchangeError);
      }
      return { ...exchanged, redirected: false };
    }
    const accessToken = hash.get('access_token');
    const refreshToken = hash.get('refresh_token');
    if (accessToken && refreshToken && typeof client.auth.setSession === 'function') {
      const { data: sessionData, error: sessionError } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken
      });
      if (sessionError) {
        sessionStorage.removeItem(PENDING_GOOGLE_PERSONAL_KEY);
        throw new ApiError(sessionError.message, sessionError);
      }
      return { ...sessionData, redirected: false };
    }
    throw new ApiError('Google sign-in did not return a valid session.');
  }
  throw new ApiError('Google sign-in is currently unavailable. Please contact Reliance Dialysis Center Web.');
}

export async function sendPasswordReset(email) {
  const client = await getSupabase();
  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${location.origin}/public/auth.html?mode=reset`
  });
  if (error) throw new ApiError(error.message, error);
}

export async function updatePassword(password) {
  const client = await getSupabase();
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new ApiError(error.message, error);
}

export async function signOut() {
  const client = await getSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw new ApiError(error.message, error);
  sessionStorage.removeItem('reliance-auth-error');
  sessionStorage.removeItem(PENDING_GOOGLE_PERSONAL_KEY);
  location.replace(authPath('login', ''));
}

export async function getActiveSession() {
  return getSession();
}

// Personal details entered during sign-up are kept in the account data (or sessionStorage across OAuth)
// until first login. Returns the onboarding step to open next ('medical' or 'personal') or null.
export async function completePendingPersonalProfile(context) {
  let pending = context?.user?.user_metadata?.personal_profile || null;
  if (!pending) {
    try {
      const raw = sessionStorage.getItem(PENDING_GOOGLE_PERSONAL_KEY);
      if (raw) pending = JSON.parse(raw);
    } catch {
      pending = null;
    }
  }
  sessionStorage.removeItem(PENDING_GOOGLE_PERSONAL_KEY);
  if (context?.role !== 'patient' || !pending || context.patient?.date_of_birth) return null;
  try {
    await savePersonalProfile(context, pending);
    return 'medical';
  } catch {
    return 'personal';
  }
}
