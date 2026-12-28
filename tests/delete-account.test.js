import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://db';
process.env.SUPABASE_SECRET_KEY = 'test';
const { default: endpoint } = await import('../api/delete-account.js');
let deleted, refuse;
beforeEach(() => { deleted = []; refuse = false; });
globalThis.fetch = async (url, { method = 'GET', headers }) => {
  const { pathname } = new URL(url);
  if (pathname === '/auth/v1/user') {
    const id = headers.Authorization.slice(7);
    return id === 'bad' ? new Response('{}', { status: 401 }) : Response.json({ id });
  }
  assert.equal(method, 'DELETE');
  if (refuse) return new Response('{}', { status: 500 });
  deleted.push(pathname);
  return Response.json({});
};
async function call(who, body) {
  const out = {};
  const res = { setHeader() {}, end() {}, status(code) { out.code = code; return this; }, json(data) { out.body = data; } };
  await endpoint({ method: 'POST', headers: who ? { authorization: `Bearer ${who}` } : {}, body }, res);
  return out;
}

test('she deletes her own account, and no other', async () => {
  assert.equal((await call('dana', { confirm: true, id: 'noa' })).code, 200);
  assert.deepEqual(deleted, ['/auth/v1/admin/users/dana']);
});
test('nothing is deleted without a sign-in or without a clear yes', async () => {
  assert.equal((await call(null, { confirm: true })).code, 401);
  assert.equal((await call('bad', { confirm: true })).code, 401);
  assert.equal((await call('dana', {})).code, 400);
  assert.deepEqual(deleted, []);
});
test('a failed deletion is reported as failed', async () => {
  refuse = true;
  assert.equal((await call('dana', { confirm: true })).code, 500);
});
