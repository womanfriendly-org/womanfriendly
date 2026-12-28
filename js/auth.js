// Sign-in with Google or with a phone, through Supabase. The session stays on this device only.
import { GOOGLE_CLIENT, SUPABASE_KEY, SUPABASE_URL } from './settings.js';

const SESSION = 'wf-session';
const STARTED = 'wf-sign-in';
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => {
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* private window */ }
};
const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

let session = null;
function keep(value) {
  session = value;
  write(SESSION, value && JSON.stringify(value));
}

async function ask(path, body, { method = 'POST', token } = {}) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method,
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Object.assign(new Error('auth'), { status: res.status, refused: res.status >= 400 && res.status < 429 });
  return res.json();
}
async function startSession(path, body) {
  const { access_token, refresh_token, expires_in } = await ask(path, body);
  keep({ access_token, refresh_token, expires_at: Date.now() + expires_in * 1000 });
}
const requestToken = (type, body) => startSession(`token?grant_type=${type}`, body);

/** The phone on her account, or '' when there is none. */
export function phone() {
  return claims().phone ?? '';
}
function claims() {
  if (!session) return {};
  const part = atob(session.access_token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(part, (c) => c.charCodeAt(0)))); // names may be in Hebrew
}
/** What Google told us, to fill in the joining form. */
export const profile = () => ({ name: claims().user_metadata?.full_name ?? '', email: claims().email ?? '' });
/**
 * Sends a code. link: adds this number to the account she is in. Otherwise she signs in with it.
 * invite: the code of the friend who invited her. Without it a new number cannot join.
 */
export async function sendCode(number, { link = false, invite } = {}) {
  if (link) await ask('user', { phone: number, ...(invite && { data: { invite } }) }, { method: 'PUT', token: await accessToken() });
  else await ask('otp', { phone: number, create_user: Boolean(invite), ...(invite && { data: { invite } }) });
}
export const enterCode = (number, code, { link = false } = {}) =>
  startSession('verify', { type: link ? 'phone_change' : 'sms', phone: number, token: code });

const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Leaves for Google. She comes back straight to our own address, so that is the name Google shows her. */
export async function signIn() {
  const state = random(), nonce = random();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  write(STARTED, JSON.stringify({ state, nonce }));
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: GOOGLE_CLIENT, redirect_uri: `${location.origin}/`, response_type: 'id_token',
    scope: 'openid email profile', state, hl: 'he',
    nonce: [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join(''),
  })}`);
}

/** True when this page was opened by Google, at the end of a sign-in. */
export const returning = () => /[#&](id_token|error)=/.test(location.hash);

/** Runs once when the site opens. Finishes a sign-in, or brings back a saved session. */
export async function restore() {
  if (returning()) {
    const back = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname);
    const started = JSON.parse(read(STARTED) ?? 'null');
    write(STARTED, null);
    if (!back.has('id_token') || !started || back.get('state') !== started.state) throw new Error('auth');
    return requestToken('id_token', { provider: 'google', id_token: back.get('id_token'), nonce: started.nonce });
  }
  try { session = JSON.parse(read(SESSION)); } catch { session = null; }
}

let refreshing = null;
/** A valid access token, or null when she is not signed in. */
export async function accessToken() {
  if (session && session.expires_at - Date.now() < 60_000) {
    refreshing ??= requestToken('refresh_token', { refresh_token: session.refresh_token })
      .catch((error) => { if (error.refused) keep(null); else throw error; })
      .finally(() => { refreshing = null; });
    await refreshing;
  }
  return session?.access_token ?? null;
}

export async function signOut() {
  const token = session?.access_token;
  keep(null);
  if (token) {
    await fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
      method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
}
