// Talks to Supabase with the secret key. Server only.
import config from '../../config.json' with { type: 'json' };
import { secret } from './secret.js';

const url = () => process.env.SUPABASE_URL;
const key = () => secret('SUPABASE_SECRET_KEY');

export async function db(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(`${url()}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key(),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // The body of a failed answer may hold rating details, so it is never logged.
  if (!res.ok) throw new Error(`database ${res.status}`);
  return res.status === 204 ? null : res.json();
}

/** Whoever is signed in, as Supabase confirms it, or null. */
export async function signedIn(req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) return null;
  const res = await fetch(`${url()}/auth/v1/user`, {
    headers: { apikey: key(), Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json();
  return user.id ? user : null;
}

/** Deletes the sign-in itself. The database then deletes her row in members too. */
export async function deleteUser(id) {
  const res = await fetch(`${url()}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    method: 'DELETE', headers: { apikey: key(), Authorization: `Bearer ${key()}` },
  });
  if (!res.ok) throw new Error(`database ${res.status}`);
}

/** The approved member behind the request, or null. */
export async function approvedMember(req) {
  const user = await signedIn(req);
  if (!user) return null;
  const [member] = await db(
    `members?id=eq.${encodeURIComponent(user.id)}&status=eq.approved&select=id,gender,is_admin,rater_key`,
  );
  return member ?? null;
}

/** The member whose personal link this is, if she may invite. For now only the admin may. */
export async function inviter(code) {
  if (typeof code !== 'string' || !/^[0-9a-f]{12}$/.test(code)) return null;
  const who = config.everyone_invites ? '' : '&is_admin=eq.true';
  return (await db(`members?invite_code=eq.${code}&status=eq.approved${who}&select=id`))[0] ?? null;
}
