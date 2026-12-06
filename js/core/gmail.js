// Client-side Google Workspace Gmail integration using Firebase Auth (in-memory token cache only).
import {
  initializeApp, getApps, getApp,
  getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut
} from '../vendor/firebase.esm.js';
import { esc } from './dom.js';

export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly'
];

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

let initPromise = null;
let firebaseAuth = null;
let googleProvider = null;
let isSigningIn = false;
let cachedAccessToken = null;
let currentGoogleUser = null;
const authListeners = new Set();

function notifyListeners() {
  const snapshot = getGmailAuthState();
  for (const cb of authListeners) {
    try { cb(snapshot); } catch { /* ignore listener errors */ }
  }
}

export function getGmailAuthState() {
  const authenticated = Boolean(currentGoogleUser && cachedAccessToken);
  return {
    needsAuth: !authenticated,
    authenticated,
    user: currentGoogleUser,
    accessToken: cachedAccessToken
  };
}

export function onGmailAuthChange(callback) {
  authListeners.add(callback);
  return () => authListeners.delete(callback);
}

export async function initGmailAuth() {
  if (!initPromise) {
    initPromise = (async () => {
      const res = await fetch('/firebase-applet-config.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('Unable to load Google sign-in configuration.');
      const config = await res.json();
      const app = getApps().length ? getApp() : initializeApp(config);
      firebaseAuth = getAuth(app);
      googleProvider = new GoogleAuthProvider();
      SCOPES.forEach((scope) => googleProvider.addScope(scope));
      googleProvider.setCustomParameters({ prompt: 'select_account' });

      onAuthStateChanged(firebaseAuth, (user) => {
        if (user) {
          currentGoogleUser = user;
          if (!cachedAccessToken && !isSigningIn) {
            cachedAccessToken = null;
          }
        } else {
          currentGoogleUser = null;
          cachedAccessToken = null;
        }
        notifyListeners();
      });

      return firebaseAuth;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
  return getGmailAuthState();
}

function formatGoogleAuthError(error) {
  switch (error?.code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Another Google sign-in window is already open. Please complete or close it and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google Sign-In in Firebase Authentication settings.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled in Firebase Authentication settings.';
    default:
      return error?.message || 'Google sign-in failed.';
  }
}

export async function googleSignIn() {
  await initGmailAuth();
  isSigningIn = true;
  try {
    const result = await signInWithPopup(firebaseAuth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Unable to obtain Gmail access permission. Please try signing in with Google again.');
    }
    cachedAccessToken = credential.accessToken;
    currentGoogleUser = result.user;
    notifyListeners();
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error) {
    throw new Error(formatGoogleAuthError(error));
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignOut() {
  await initGmailAuth();
  await signOut(firebaseAuth);
  cachedAccessToken = null;
  currentGoogleUser = null;
  notifyListeners();
}

export function getAccessToken() {
  return cachedAccessToken;
}

function clearExpiredToken() {
  cachedAccessToken = null;
  notifyListeners();
}

async function gmailFetch(path, options = {}) {
  const token = getAccessToken();
  if (!token) {
    const err = new Error('Please sign in with Google to access Gmail.');
    err.needsAuth = true;
    throw err;
  }
  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  if (res.status === 401) {
    clearExpiredToken();
    const err = new Error('Your Google session expired. Please sign in with Google again.');
    err.needsAuth = true;
    throw err;
  }
  const payload = await res.json().catch(() => ({}));
  if (res.status === 403) {
    throw new Error(payload?.error?.message || 'Gmail permission was not granted for this action. Disconnect Google and sign in again to approve Gmail permissions.');
  }
  if (!res.ok) {
    throw new Error(payload?.error?.message || `Gmail request failed (${res.status}).`);
  }
  return payload;
}

export async function fetchGmailProfile() {
  return gmailFetch('/profile');
}

function decodeBase64Url(data) {
  if (!data) return '';
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 ? '='.repeat(4 - (base64.length % 4)) : '';
  const bin = atob(base64 + pad);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function encodeBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stripHtmlToText(html) {
  if (!html) return '';
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body?.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  } catch {
    return String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function extractBody(payload) {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
    }
    for (const part of payload.parts) {
      const nested = extractBody(part);
      if (nested) return nested;
    }
  }
  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtmlToText(decodeBase64Url(payload.body.data));
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  return '';
}

function headerValue(headers = [], name) {
  const target = name.toLowerCase();
  return headers.find((h) => String(h.name || '').toLowerCase() === target)?.value || '';
}

export function parseGmailMessage(raw) {
  const headers = raw?.payload?.headers || [];
  const labelIds = raw?.labelIds || [];
  return {
    id: raw.id,
    threadId: raw.threadId,
    snippet: raw.snippet || '',
    internalDate: raw.internalDate ? new Date(Number(raw.internalDate)).toISOString() : '',
    labelIds,
    isUnread: labelIds.includes('UNREAD'),
    isSent: labelIds.includes('SENT'),
    subject: headerValue(headers, 'Subject') || '(No subject)',
    from: headerValue(headers, 'From') || '—',
    to: headerValue(headers, 'To') || '—',
    date: headerValue(headers, 'Date') || '',
    messageIdHeader: headerValue(headers, 'Message-ID') || '',
    references: headerValue(headers, 'References') || '',
    bodyText: extractBody(raw.payload) || raw.snippet || ''
  };
}

export async function listGmailMessages({ query = '', maxResults = 15, labelIds = [] } = {}) {
  const params = new URLSearchParams();
  params.set('maxResults', String(maxResults));
  if (query && query.trim()) params.set('q', query.trim());
  for (const label of labelIds) params.append('labelIds', label);
  const list = await gmailFetch(`/messages?${params.toString()}`);
  const refs = list.messages || [];
  if (!refs.length) return [];
  const details = await Promise.all(
    refs.map((m) => gmailFetch(`/messages/${encodeURIComponent(m.id)}?format=full`).catch(() => null))
  );
  return details.filter(Boolean).map(parseGmailMessage);
}

export async function getGmailMessage(messageId) {
  const raw = await gmailFetch(`/messages/${encodeURIComponent(messageId)}?format=full`);
  return parseGmailMessage(raw);
}

function cleanHeader(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function encodeMimeSubject(subject) {
  const clean = cleanHeader(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${bytesToBase64(new TextEncoder().encode(clean))}?=`;
}

export async function sendGmailMessage({ to, subject, body, replyToMessageId = '', references = '', threadId = '' }) {
  const cleanTo = cleanHeader(to);
  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo.replace(/^.*<([^>]+)>$/, '$1').trim())) {
    throw new Error('Enter a valid recipient email address.');
  }
  const cleanSubject = encodeMimeSubject(subject || '(No subject)');
  const lines = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64'
  ];
  if (replyToMessageId) {
    lines.push(`In-Reply-To: ${cleanHeader(replyToMessageId)}`);
    lines.push(`References: ${cleanHeader(references ? `${references} ${replyToMessageId}` : replyToMessageId)}`);
  }
  const encodedBody = bytesToBase64(new TextEncoder().encode(String(body || '')));
  lines.push('', encodedBody);
  const raw = encodeBase64Url(lines.join('\r\n'));

  const payload = threadId ? { raw, threadId } : { raw };
  return gmailFetch('/messages/send', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function extractEmailAddress(headerStr) {
  const match = String(headerStr || '').match(/<([^>]+)>/);
  return (match ? match[1] : String(headerStr || '')).trim();
}

export function googleSignInButtonHtml({ label = 'Sign in with Google', attrs = '' } = {}) {
  return `<button type="button" class="gsi-material-button" ${attrs}>
    <div class="gsi-material-button-state"></div>
    <div class="gsi-material-button-content-wrapper">
      <div class="gsi-material-button-icon">
        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display: block;">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
          <path fill="none" d="M0 0h48v48H0z"></path>
        </svg>
      </div>
      <span class="gsi-material-button-contents">${esc(label)}</span>
      <span style="display: none;">${esc(label)}</span>
    </div>
  </button>`;
}
