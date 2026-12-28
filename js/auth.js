// Sign-in with Google, through Supabase. The session stays on this device only.
import { SUPABASE_KEY, SUPABASE_URL } from './settings.js';

const SESSION = 'wf-session';
const VERIFIER = 'wf-verifier';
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

/** Leaves for Google. She comes back to the site with a one-time code. */
export async function signIn() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  write(VERIFIER, verifier);
  const query = new URLSearchParams({
    provider: 'google', redirect_to: `${location.origin}/`,
    code_challenge: base64url(new Uint8Array(hash)), code_challenge_method: 's256',
  });
  location.assign(`${SUPABASE_URL}/auth/v1/authorize?${query}`);
}

/** Runs once when the site opens. Finishes a sign-in, or brings back a saved session. */
export async function restore() {
  const back = new URLSearchParams(location.search);
  const code = back.get('code');
  const failed = back.has('error');
  if (code || failed) history.replaceState(null, '', location.pathname);
  if (failed) throw new Error('auth');
  if (code) {
    const verifier = read(VERIFIER);
    write(VERIFIER, null);
    return requestToken('pkce', { auth_code: code, code_verifier: verifier });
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
