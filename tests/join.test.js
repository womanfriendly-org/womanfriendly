import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://db';
process.env.SUPABASE_SECRET_KEY = 'test';
const { default: endpoint } = await import('../api/join.js');
const ADMIN = 'aaaaaaaaaaaa', FRIEND = 'bbbbbbbbbbbb';
let members, users, mails, mailWorks;
beforeEach((t) => {
  t.mock.method(console, 'error', () => {});
  mails = [];
  mailWorks = true;
  members = [
    { id: 'boss', status: 'approved', is_admin: true, email: 'boss@example.com', invite_code: ADMIN },
    { id: 'dana', status: 'approved', is_admin: false, invite_code: FRIEND },
  ];
  users = {
    noa: { id: 'noa', phone: '972501234567', phone_confirmed_at: '2026-12-28' },
    'no-phone': { id: 'no-phone', phone: '' },
    unverified: { id: 'unverified', phone: '972501234567' },
  };
});
globalThis.fetch = async (url, { method = 'GET', headers, body } = {}) => {
  const target = new URL(url);
  if (target.hostname === 'api.resend.com') { mails.push(JSON.parse(body)); return new Response('{}', { status: mailWorks ? 200 : 403 }); }
  if (target.pathname === '/auth/v1/user') {
    const user = users[headers.Authorization.slice(7)];
    return user ? Response.json(user) : new Response('{}', { status: 401 });
  }
  if (method === 'POST') { members.push(JSON.parse(body)); return Response.json([{}], { status: 201 }); }
  return Response.json(members.filter((m) => [...target.searchParams]
    .filter(([k]) => k !== 'select').every(([k, v]) => String(m[k]) === v.slice(3))));
};
async function join(who, change = {}) {
  const out = {};
  const res = { setHeader() {}, end() {}, status(code) { out.code = code; return this; }, json(data) { out.error = data.error; } };
  const body = { invite: ADMIN, name: ' Noa ', gender: 'female', email: 'noa@example.com', social: '', updates: false, terms: true, ...change };
  await endpoint({ method: 'POST', headers: who ? { authorization: `Bearer ${who}` } : {}, body }, res);
  return out;
}

test('a woman with an invitation and a verified phone joins', async () => {
  assert.equal((await join('noa')).code, 200);
  const { name, status, invited_by, updates_consent, social_link, is_admin } = members[2];
  assert.deepEqual({ name, status, invited_by, updates_consent, social_link, is_admin },
    { name: 'Noa', status: 'approved', invited_by: 'boss', updates_consent: false, social_link: null, is_admin: undefined });
});
test('joining twice changes nothing', async () => {
  await join('noa');
  assert.equal((await join('noa', { name: 'Other' })).code, 200);
  assert.equal(members.length, 3);
});
test('no joining without a sign-in or a verified phone', async () => {
  assert.equal((await join(null)).code, 401);
  assert.equal((await join('no-phone')).error, 'phone');
  assert.equal((await join('unverified')).error, 'phone');
});
test('for now only the admin\'s link works', async () => {
  for (const invite of [FRIEND, undefined, '', 'cccccccccccc', 'x&is_admin=eq.true']) assert.equal((await join('noa', { invite })).error, 'invite');
  assert.equal(members.length, 2);
});
test('the required details are really required', async () => {
  for (const [field, value] of [['name', '  '], ['gender', 'x'], ['email', 'nope'], ['terms', 'yes']])
    assert.equal((await join('noa', { [field]: value })).error, field);
});
test('the trial stops at 30 members', async () => {
  while (members.length < 30) members.push({ id: `m${members.length}`, status: 'approved' });
  assert.equal((await join('noa')).error, 'full');
});
test('the admin gets one mail about a new member, and a failed mail does not stop the joining', async () => {
  await join('noa', { name: '<b>Noa</b>' });
  await join('noa');
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].to, ['boss@example.com']);
  assert.ok(mails[0].html.includes('&lt;b&gt;Noa') && !mails[0].html.includes('<b>'));
  members.pop();
  mailWorks = false;
  assert.equal((await join('noa')).code, 200);
});
