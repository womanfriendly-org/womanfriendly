import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

const KEY = Buffer.from('a test secret').toString('base64');
Object.assign(process.env, {
  SUPABASE_URL: 'http://db', SUPABASE_SECRET_KEY: 'test', SEND_SMS_HOOK_SECRET: `v1,whsec_${KEY}`,
  SMS4FREE_KEY: 'k', SMS4FREE_USER: '0500000000', SMS4FREE_PASS: 'p',
});
const { POST } = await import('../api/send-sms.js');
let sent, status, log;
beforeEach((t) => { sent = []; status = 1; log = []; t.mock.method(console, 'error', (x) => log.push(String(x))); });
globalThis.fetch = async (url, { body }) => {
  if (String(url).startsWith('http://db')) return Response.json(/eq\.dana|eq\.aaaaaaaaaaaa.*is_admin=eq\.true/.test(url) ? [{ id: 'x' }] : []);
  sent.push(JSON.parse(body));
  return Response.json({ status, message: 'secret detail' });
};
function call(data, { at = Math.floor(Date.now() / 1000), key = KEY } = {}) {
  const body = JSON.stringify(data);
  const signature = createHmac('sha256', Buffer.from(key, 'base64')).update(`id.${at}.${body}`).digest('base64');
  return POST(new Request('http://x', { method: 'POST', body, headers: { 'webhook-id': 'id', 'webhook-timestamp': String(at), 'webhook-signature': `v1,${signature}` } }));
}
const DANA = { user: { id: 'dana', phone: '972501234567' }, sms: { otp: '482913' } };

test('a member gets her code', async () => {
  assert.equal((await call(DANA)).status, 200);
  assert.equal(sent[0].recipient, '0501234567');
  assert.match(sent[0].msg, /482913\n\n@womanfriendly\.org #482913$/);
  assert.ok(sent[0].msg.length <= 134);
});
test('a new number on her account gets the code, not the old one', async () => {
  await call({ user: { ...DANA.user, new_phone: '972509999999' }, sms: { otp: '482913' } });
  assert.equal(sent[0].recipient, '0509999999');
});
test('a woman with an invitation gets a code before she is a member', async () => {
  const user = { id: 'new', phone: '972501234567', user_metadata: { invite: 'aaaaaaaaaaaa' } };
  assert.equal((await call({ ...DANA, user })).status, 200);
  assert.equal((await call({ ...DANA, user: { ...user, user_metadata: { invite: 'bbbbbbbbbbbb' } } })).status, 403);
});
test('nothing is sent without the right signature, or with an old one', async () => {
  assert.equal((await call(DANA, { key: 'AAAA' })).status, 401);
  assert.equal((await call(DANA, { at: 1000 })).status, 401);
  assert.equal((await POST(new Request('http://x', { method: 'POST', body: '{}' }))).status, 401);
  assert.equal(sent.length, 0);
});
test('strangers and foreign numbers do not use up messages', async () => {
  assert.equal((await call({ ...DANA, user: { id: 'stranger', phone: '972501234567' } })).status, 403);
  assert.equal((await call({ ...DANA, user: { id: 'dana', phone: '15551234567' } })).status, 400);
  assert.equal(sent.length, 0);
});
test('a refusal is reported, and the log holds only its number', async () => {
  status = -4;
  assert.equal((await call(DANA)).status, 500);
  assert.deepEqual(log, ['sms -4']);
});
