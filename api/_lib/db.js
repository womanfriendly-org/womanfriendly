// Talks to Supabase with the secret key. Server only.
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

/** The approved member behind the request, or null. */
export async function approvedMember(req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) return null;
  const res = await fetch(`${url()}/auth/v1/user`, {
    headers: { apikey: key(), Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json();
  const [member] = await db(
    `members?id=eq.${encodeURIComponent(user.id)}&status=eq.approved&select=id,gender,is_admin,rater_key`,
  );
  return member ?? null;
}
