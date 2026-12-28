// Sign-in with Google, through Supabase. The session stays on this device only.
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

async function requestToken(type, body) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${type}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Object.assign(new Error('auth'), { refused: res.status >= 400 && res.status < 429 });
  const { access_token, refresh_token, expires_in } = await res.json();
  keep({ access_token, refresh_token, expires_at: Date.now() + expires_in * 1000 });
}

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
