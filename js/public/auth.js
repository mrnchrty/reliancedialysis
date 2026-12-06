// Public Supabase Auth: login, patient registration, forgot and reset password.
import { $, $$, esc, inputField, textareaField } from '../core/dom.js';
import { personalSignupFields, readPersonalForm, bindOtherFields, savePersonalProfile } from '../core/forms.js';
import { loadConfig } from '../core/config.js';
import { getSupabase, getSession } from '../core/supabase.js';
import {
  registerPatient, signIn, signInWithGoogle, sendPasswordReset, updatePassword,
  loadRoleContext, redirectByRole, safeRedirectTarget, PANEL_PATHS, completePendingPersonalProfile
} from '../core/auth.js';
import { googleSignInButtonHtml } from '../core/gmail.js';
import { toast, validateForm, setFormMessage, withButton } from '../core/ui.js';
import { t, applyTranslations, mountLanguageSwitch } from '../core/i18n.js';

const root = $('#auth-root');
const params = new URLSearchParams(location.search);
const redirect = params.get('redirect') || '';
const initialMode = params.get('mode') || 'login';
const oauthError = params.get('error_description') || params.get('error') || '';
let authError = sessionStorage.getItem('reliance-auth-error') || oauthError;
const ONBOARDING_KEY = 'reliance-onboarding';
let registerPersonal = null;
let isDemoMode = false;
// The view on screen. Re-rendered when the language changes.
let currentView = null;
sessionStorage.removeItem('reliance-auth-error');

function passwordField({ name, label, autocomplete }) {
  return `<div class="form-field">
    <label for="field-${name}">${esc(label)} <span class="required" title="Required">*</span></label>
    <div class="password-wrap">
      <input id="field-${name}" name="${name}" type="password" required autocomplete="${esc(autocomplete)}" minlength="8" placeholder="${t('auth.password_hint')}" />
      <button type="button" class="password-toggle" data-password-toggle="${name}" aria-label="${t('auth.show_aria')}">${t('auth.show')}</button>
    </div>
    <small class="field-error" aria-live="polite"></small>
  </div>`;
}

function bindPasswordToggles(scope = document) {
  $$('[data-password-toggle]', scope).forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById(`field-${button.dataset.passwordToggle}`);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = show ? t('auth.hide') : t('auth.show');
      button.setAttribute('aria-label', show ? t('auth.hide_aria') : t('auth.show_aria'));
    });
  });
}

function shell({ title, subtitle, body, tabs = '' }) {
  root.innerHTML = `
    <h1>${esc(title)}</h1>
    <p>${esc(subtitle)}</p>
    ${authError ? `<div class="form-message form-message-error">${esc(authError)}</div>` : ''}
    ${params.get('confirmed') === '1' ? '<div class="form-message form-message-success">Email confirmed. You can now log in.</div>' : ''}
    ${tabs}
    ${body}
    <div class="auth-note">Your password is encrypted and stored securely. Roles are resolved from protected center records.</div>`;
  bindPasswordToggles(root);
}

function forgotView() {
  currentView = forgotView;
  shell({ title: 'Forgot password', subtitle: 'Enter your account email to receive a secure password-reset link.', body: forgotBody() });
  $('#forgot-form').addEventListener('submit', (event) => { event.preventDefault(); handleForgot(event.currentTarget).catch((e) => setFormMessage(event.currentTarget, e.message, 'error')); });
}

function resetView() {
  currentView = resetView;
  shell({ title: 'Set new password', subtitle: 'Choose a new password for your Reliance Dialysis Center account.', body: resetBody() });
  $('#reset-form').addEventListener('submit', (event) => { event.preventDefault(); handleReset(event.currentTarget).catch((e) => setFormMessage(event.currentTarget, e.message, 'error')); });
}

function forgotBody() {
  return `<form class="auth-form" id="forgot-form" novalidate>
    ${inputField({ name: 'email', label: 'Email address', type: 'email', required: true, autocomplete: 'email', placeholder: 'name@example.com' })}
    <button class="btn btn-primary" type="submit">${t('auth.send_reset')}</button>
    <div class="auth-links"><a href="/public/auth.html?mode=login">${t('auth.back_login')}</a></div>
  </form>`;
}

function resetBody() {
  return `<form class="auth-form" id="reset-form" novalidate>
    ${passwordField({ name: 'password', label: t('auth.new_password'), autocomplete: 'new-password' })}
    ${passwordField({ name: 'confirm_password', label: t('auth.confirm_new'), autocomplete: 'new-password' })}
    <button class="btn btn-primary" type="submit">${t('auth.update_password')}</button>
    <div class="auth-links"><a href="/public/auth.html?mode=login">${t('auth.back_login')}</a></div>
  </form>`;
}

function loginView() {
  currentView = loginView;
  const redirectSuffix = redirect ? `&redirect=${encodeURIComponent(redirect)}` : '';
  root.innerHTML = `
    <h1>${t('auth.welcome')}</h1>
    <p class="auth-sub">${t('auth.welcome_sub')}</p>
    ${authError ? `<div class="form-message form-message-error">${esc(authError)}</div>` : ''}
    ${params.get('confirmed') === '1' ? '<div class="form-message form-message-success">Email confirmed. You can now log in.</div>' : ''}
    <form class="auth-form" id="login-form" novalidate>
      <div class="form-field">
        <label for="field-email">${t('auth.email')} <span class="required" title="Required">*</span></label>
        <input id="field-email" name="email" type="email" required autocomplete="email" placeholder="you@example.com" />
        <small class="field-error" aria-live="polite"></small>
      </div>
      <div class="form-field">
        <label for="field-password">${t('auth.password')} <span class="required" title="Required">*</span></label>
        <div class="password-wrap">
          <input id="field-password" name="password" type="password" required autocomplete="current-password" placeholder="${t('auth.password_ph')}" />
          <button type="button" class="password-toggle" data-password-toggle="password" aria-label="${t('auth.show_aria')}">${t('auth.show')}</button>
        </div>
        <small class="field-error" aria-live="polite"></small>
      </div>
      <div class="auth-row"><a href="/public/auth.html?mode=forgot">${t('auth.forgot')}</a></div>
      <button class="btn btn-primary auth-submit" type="submit">${t('auth.login_btn')}</button>
      <div class="auth-divider"><span>${t('auth.or')}</span></div>
      <div class="auth-google-wrap">${googleSignInButtonHtml({ label: t('auth.google_login'), attrs: 'data-google-login' })}</div>
      <p class="auth-alt">${t('auth.no_account')} <a href="/public/auth.html?mode=register${redirectSuffix}">${t('auth.create_one')}</a></p>
    </form>`;
  bindPasswordToggles(root);
  const form = $('#login-form', root);
  form.addEventListener('submit', (event) => { event.preventDefault(); handleLogin(event.currentTarget).catch((e) => setFormMessage(event.currentTarget, e.message, 'error')); });
  $('[data-google-login]', root).addEventListener('click', (event) => {
    handleGoogleAuth({ button: event.currentTarget, form, mode: 'login' });
  });
}

async function finishGoogleSession({ email = '', fullName = '', personal = null, form = null, popup = null }) {
  const result = await signInWithGoogle({ email, fullName, personal, redirectTo: redirect, popup });
  if (result?.redirected) return result;
  const context = await loadRoleContext();
  if (!context?.role) {
    const client = await getSupabase();
    await client.auth.signOut();
    throw new Error('No active patient or staff record was found for this account. Contact the center administrator.');
  }
  const onboarding = await completePendingPersonalProfile(context);
  if (onboarding) sessionStorage.setItem(ONBOARDING_KEY, onboarding);
  else if (context.role === 'patient' && !context.patient?.date_of_birth) {
    sessionStorage.setItem(ONBOARDING_KEY, 'personal');
  }
  registerPersonal = null;
  toast(
    result?.created
      ? 'Account created with Google. Complete your profile to get started.'
      : `Welcome, ${context.displayName}.`,
    'success'
  );
  await redirectByRole(context, redirect || (context.role === 'patient' ? PANEL_PATHS.patient : ''));
  return result;
}

async function handleGoogleAuth({ button, personal = null, form = null }) {
  if (!button || button.disabled) return;
  if (form) form.querySelectorAll('.form-message').forEach((el) => el.remove());
  if (isDemoMode) {
    const message = 'Google sign-in redirect requires live backend authentication credentials and an enabled Google provider in the server environment.';
    if (form) setFormMessage(form, message, 'error');
    else toast(message, 'error');
    return;
  }
  const inIframe = (() => {
    try { return window.self !== window.top; } catch { return true; }
  })();
  const popup = inIframe ? window.open('about:blank', 'reliance_google_oauth', 'width=520,height=660') : null;
  if (popup) {
    try {
      popup.document.title = 'Reliance Dialysis Center Web — Google Sign-In';
      popup.document.body.innerHTML = '<p style="font-family:system-ui,sans-serif;padding:24px;color:#16243b">Connecting to Google…</p>';
    } catch { /* ignore */ }
  }
  const labelEl = button.querySelector('.gsi-material-button-contents');
  const originalLabel = labelEl ? labelEl.textContent : '';
  button.disabled = true;
  if (labelEl) labelEl.textContent = 'Connecting to Google…';
  try {
    await finishGoogleSession({ personal, form, popup });
  } catch (error) {
    if (popup && !popup.closed) popup.close();
    button.disabled = false;
    if (labelEl) labelEl.textContent = originalLabel;
    if (form) setFormMessage(form, error.message, 'error');
    else toast(error.message, 'error');
  }
}

async function handleLogin(form) {
  if (!validateForm(form)) return;
  const data = new FormData(form);
  const button = form.querySelector('button[type="submit"]');
  await withButton(button, async () => {
    await signIn({ email: String(data.get('email')), password: String(data.get('password')) });
    const context = await loadRoleContext();
    if (!context?.role) {
      const client = await getSupabase();
      await client.auth.signOut();
      throw new Error('No active patient or staff record was found for this account. Contact the center administrator.');
    }
    const onboarding = await completePendingPersonalProfile(context);
    if (onboarding) sessionStorage.setItem(ONBOARDING_KEY, onboarding);
    toast(`Welcome, ${context.displayName}.`, 'success');
    await redirectByRole(context, redirect);
  }, { label: t('auth.logging_in'), errorPrefix: '' });
}

function registerHeading() {
  return `<h1>${t('auth.create_title')}</h1>`;
}

function registerPersonalView() {
  currentView = registerPersonalView;
  document.body.classList.add('auth-register');
  const loginHref = `/public/auth.html?mode=login${redirect ? `&redirect=${encodeURIComponent(redirect)}` : ''}`;
  root.innerHTML = `
    ${registerHeading()}
    <form class="auth-form reg-form" id="register-personal-form" novalidate>
      <p class="reg-step-title">${t('auth.step1')}</p>
      ${personalSignupFields(registerPersonal || {})}
      <div class="auth-actions"><button class="btn btn-primary" type="submit">${t('auth.continue')}</button></div>
      <div class="auth-divider"><span>${t('auth.or')}</span></div>
      <div class="auth-google-wrap">${googleSignInButtonHtml({ label: t('auth.google_register'), attrs: 'data-google-register' })}</div>
    </form>
    <div class="auth-links"><span>${t('auth.already')}</span><a href="${loginHref}">${t('auth.log_in_link')}</a></div>`;
  bindOtherFields(root);

  const form = $('#register-personal-form', root);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!validateForm(form)) return;
    registerPersonal = readPersonalForm(form);
    registerAccountView();
  });
  $('[data-google-register]', root).addEventListener('click', (event) => {
    const draft = readPersonalForm(form);
    const hasBasicPersonal = Boolean(draft.full_name && draft.date_of_birth);
    handleGoogleAuth({
      button: event.currentTarget,
      personal: hasBasicPersonal ? draft : null,
      form,
      mode: 'register'
    });
  });
}

function registerAccountView() {
  currentView = registerAccountView;
  document.body.classList.add('auth-register');
  root.innerHTML = `
    ${registerHeading()}
    <form class="auth-form" id="register-form" novalidate>
      <p class="reg-step-title">${t('auth.step2')} <span>${t('auth.step2_hint')}</span></p>
      ${inputField({ name: 'email', label: t('auth.email'), type: 'email', required: true, autocomplete: 'email', placeholder: 'you@example.com' })}
      ${passwordField({ name: 'password', label: t('auth.password'), autocomplete: 'new-password' })}
      ${passwordField({ name: 'confirm_password', label: t('auth.confirm_password'), autocomplete: 'new-password' })}
      <div class="auth-actions">
        <button type="button" class="btn btn-secondary" data-back-personal>${t('auth.back')}</button>
        <button class="btn btn-primary" type="submit">${t('auth.create_account')}</button>
      </div>
      <div class="auth-divider"><span>${t('auth.or')}</span></div>
      <div class="auth-google-wrap">${googleSignInButtonHtml({ label: t('auth.google_register'), attrs: 'data-google-register-step2' })}</div>
    </form>
    <div class="auth-note">${t('auth.passwords_note')}</div>`;
  bindPasswordToggles(root);
  const form = $('#register-form', root);
  $('[data-back-personal]', root).addEventListener('click', () => registerPersonalView());
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    handleRegister(event.currentTarget).catch((e) => setFormMessage(event.currentTarget, e.message, 'error'));
  });
  $('[data-google-register-step2]', root).addEventListener('click', (event) => {
    handleGoogleAuth({
      button: event.currentTarget,
      personal: registerPersonal,
      form,
      mode: 'register'
    });
  });
}

async function handleRegister(form) {
  if (!validateForm(form)) return;
  if (!registerPersonal) { registerPersonalView(); return; }
  const data = new FormData(form);
  if (String(data.get('password')) !== String(data.get('confirm_password'))) {
    setFormMessage(form, 'Passwords do not match.', 'error');
    return;
  }
  const personal = registerPersonal;
  const button = form.querySelector('button[type="submit"]');
  await withButton(button, async () => {
    const result = await registerPatient({
      fullName: personal.full_name,
      email: String(data.get('email')),
      password: String(data.get('password')),
      personal
    });
    if (result.session) {
      const context = await loadRoleContext();
      if (context?.role === 'patient') {
        let onboarding = 'medical';
        try {
          await savePersonalProfile(context, personal);
        } catch {
          onboarding = 'personal';
        }
        sessionStorage.setItem(ONBOARDING_KEY, onboarding);
        registerPersonal = null;
        toast('Account created. Next, complete your medical information.', 'success');
        await redirectByRole(context, redirect || PANEL_PATHS.patient);
        return;
      }
    }
    registerPersonal = null;
    shell({
      title: 'Account created',
      subtitle: 'Your Reliance Dialysis Center patient account was created.',
      body: `<div class="auth-success"><span class="state-icon" aria-hidden="true">✓</span><h2>Check your email</h2><p>If email confirmation is enabled, confirm your account and then log in. After login, you will complete your medical information inside your patient account before booking.</p><a class="btn btn-primary" href="/public/auth.html?mode=login">Go to Log In</a></div>`
    });
  }, { label: 'Creating account…' });
}

async function handleForgot(form) {
  if (!validateForm(form)) return;
  const data = new FormData(form);
  const button = form.querySelector('button[type="submit"]');
  await withButton(button, async () => {
    await sendPasswordReset(String(data.get('email')));
    shell({
      title: 'Reset link sent',
      subtitle: 'We will email a secure password-reset link to your inbox.',
      body: `<div class="auth-success"><span class="state-icon" aria-hidden="true">✓</span><h2>Check your inbox</h2><p>The reset link returns to this page in reset mode. It does not expose your password.</p><a class="btn btn-primary" href="/public/auth.html?mode=login">Back to Log In</a></div>`
    });
  }, { label: 'Sending…' });
}

async function handleReset(form) {
  if (!validateForm(form)) return;
  const data = new FormData(form);
  if (String(data.get('password')) !== String(data.get('confirm_password'))) {
    setFormMessage(form, 'Passwords do not match.', 'error');
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  await withButton(button, async () => {
    await updatePassword(String(data.get('password')));
    shell({
      title: 'Password updated',
      subtitle: 'Your Reliance Dialysis Center password has been changed.',
      body: `<div class="auth-success"><span class="state-icon" aria-hidden="true">✓</span><h2>Password updated</h2><p>You can now log in with your new password.</p><a class="btn btn-primary" href="/public/auth.html?mode=login">Log In</a></div>`
    });
  }, { label: 'Updating…' });
}

async function init() {
  try {
    const cfg = await loadConfig();
    isDemoMode = Boolean(cfg.demoMode);
    const session = await getSession();
    if (session && initialMode !== 'reset') {
      const context = await loadRoleContext();
      if (context?.role) {
        const onboarding = await completePendingPersonalProfile(context);
        if (onboarding) sessionStorage.setItem(ONBOARDING_KEY, onboarding);
        else if (context.role === 'patient' && !context.patient?.date_of_birth) {
          sessionStorage.setItem(ONBOARDING_KEY, 'personal');
        }
        await redirectByRole(context, redirect);
        return;
      }
      const client = await getSupabase();
      await client.auth.signOut();
      if (!authError) {
        authError = 'No active patient or staff record was found for this account. Contact Reliance Dialysis Center Web.';
      }
    }

    if (initialMode === 'register') {
      registerPersonalView();
    } else if (initialMode === 'forgot') {
      forgotView();
    } else if (initialMode === 'reset') {
      if (!session) {
        shell({ title: 'Reset link unavailable', subtitle: 'This reset link is expired or invalid.', body: `<div class="state-card state-error"><h3>Unable to reset password</h3><p>Request a new reset link from Forgot Password.</p><a class="btn btn-primary" href="/public/auth.html?mode=forgot">Request new link</a></div>` });
        return;
      }
      resetView();
    } else {
      loginView();
    }
  } catch (error) {
    shell({ title: 'Unable to load sign-in', subtitle: 'Please refresh and try again, or contact Reliance Dialysis Center Web.', body: `<div class="state-card state-error"><h3>Authentication unavailable</h3><p>${esc(error.message)}</p><button class="btn btn-secondary" type="button" onclick="location.reload()">Try again</button></div>` });
  }
}

mountLanguageSwitch($('#lang-switch'));
applyTranslations(document);
// Language change: refresh static labels, then re-render the open form and keep what was typed.
window.addEventListener('reliance:langchange', () => {
  applyTranslations(document);
  if (!currentView) return;
  const form = root.querySelector('form');
  const saved = form ? Object.fromEntries(new FormData(form)) : {};
  currentView();
  Object.entries(saved).forEach(([name, value]) => {
    const input = root.querySelector(`[name="${name}"]`);
    if (input) input.value = value;
  });
});
init();
