// The browser sign-in, with a pretend browser and a pretend Supabase.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k),
};
globalThis.location = { hostname: 'womanfriendly.org', origin: 'https://womanfriendly.org', pathname: '/', search: '', assign(url) { this.went = new URL(url); } };
globalThis.history = { replaceState: () => { location.search = ''; } };
let answer, calls;
globalThis.fetch = async (url, options) => { calls.push({ url: String(url), body: options.body && JSON.parse(options.body) }); return answer(); };
const token = (name, expires_in = 3600) => () => Response.json({ access_token: name, refresh_token: 'r', expires_in });
const { accessToken, restore, signIn, signOut } = await import('../js/auth.js');

beforeEach(async () => {
  calls = []; answer = () => new Response(null, { status: 204 });
  await signOut();
  store.clear(); calls = []; location.search = '';
});

test('a full sign-in: the verifier matches, and the code leaves the address', async () => {
  await signIn();
  const sent = location.went.searchParams;
  assert.equal(sent.get('redirect_to'), 'https://womanfriendly.org/');
  location.search = '?code=abc'; answer = token('t1');
  await restore();
  assert.equal(location.search, '');
  const { auth_code, code_verifier } = calls[0].body;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code_verifier));
  assert.equal(auth_code, 'abc');
  assert.equal(Buffer.from(hash).toString('base64url'), sent.get('code_challenge'));
  assert.equal(await accessToken(), 't1');
});
test('no session means no token', async () => {
  await restore();
  assert.equal(await accessToken(), null);
});
test('an old token is refreshed once, also for two requests together', async () => {
  location.search = '?code=abc'; answer = token('old', 1);
  await restore();
  calls = []; answer = token('new');
  assert.deepEqual(await Promise.all([accessToken(), accessToken()]), ['new', 'new']);
  assert.equal(calls.length, 1);
});
test('a refused refresh signs out, a network problem does not', async () => {
  location.search = '?code=abc'; answer = token('old', 1);
  await restore();
  answer = () => { throw new Error('offline'); };
  await assert.rejects(accessToken());
  assert.ok(store.has('wf-session'));
  answer = () => Response.json({}, { status: 400 });
  assert.equal(await accessToken(), null);
  assert.ok(!store.has('wf-session'));
});
test('a refusal from Google is reported', async () => {
  location.search = '?error=access_denied';
  await assert.rejects(restore());
});
