// The browser sign-in, with a pretend browser and a pretend Supabase.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k),
};
globalThis.location = { hostname: 'womanfriendly.org', origin: 'https://womanfriendly.org', pathname: '/', hash: '', assign(url) { this.went = new URL(url); } };
globalThis.history = { replaceState: () => { location.hash = ''; } };
let answer, calls;
globalThis.fetch = async (url, options) => { calls.push({ url: String(url), body: options.body && JSON.parse(options.body) }); return answer(); };
const token = (name, expires_in = 3600) => () => Response.json({ access_token: name, refresh_token: 'r', expires_in });
const { accessToken, restore, signIn, signOut } = await import('../js/auth.js');

beforeEach(async () => {
  calls = []; answer = () => new Response(null, { status: 204 });
  await signOut();
  store.clear(); calls = []; location.hash = '';
});

async function comeBack(state) {
  await signIn();
  location.hash = `#state=${state ?? location.went.searchParams.get('state')}&id_token=from-google`;
  await restore();
}

test('a full sign-in: Google returns to our address, and the token leaves it', async () => {
  answer = token('t1');
  await comeBack();
  const sent = location.went.searchParams;
  assert.equal(sent.get('redirect_uri'), 'https://womanfriendly.org/');
  assert.equal(location.hash, '');
  const { id_token, nonce } = calls[0].body;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  assert.equal(id_token, 'from-google');
  assert.equal(Buffer.from(hash).toString('hex'), sent.get('nonce'));
  assert.equal(await accessToken(), 't1');
});
test('an answer that this browser did not ask for is refused', async () => {
  answer = token('t1');
  await assert.rejects(comeBack('other'));
  assert.equal(calls.length, 0);
  assert.equal(await accessToken(), null);
});
test('the map address is not a sign-in', async () => {
  location.hash = '#map';
  await restore();
  assert.equal(location.hash, '#map');
});
test('no session means no token', async () => {
  await restore();
  assert.equal(await accessToken(), null);
});
test('an old token is refreshed once, also for two requests together', async () => {
  answer = token('old', 1);
  await comeBack();
  calls = []; answer = token('new');
  assert.deepEqual(await Promise.all([accessToken(), accessToken()]), ['new', 'new']);
  assert.equal(calls.length, 1);
});
test('a refused refresh signs out, a network problem does not', async () => {
  answer = token('old', 1);
  await comeBack();
  answer = () => { throw new Error('offline'); };
  await assert.rejects(accessToken());
  assert.ok(store.has('wf-session'));
  answer = () => Response.json({}, { status: 400 });
  assert.equal(await accessToken(), null);
  assert.ok(!store.has('wf-session'));
});
test('a refusal from Google is reported', async () => {
  location.hash = '#error=access_denied';
  await assert.rejects(restore());
});
