import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { numbers, summary } from '../api/_lib/summary.js';

process.env.SUPABASE_URL = 'http://db';
process.env.SUPABASE_SECRET_KEY = 'test';
const { default: endpoint } = await import('../api/admin.js');
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
let tables, mails, mailWorks;
beforeEach((t) => {
  t.mock.method(console, 'error', () => {});
  mails = [];
  mailWorks = true;
  const at = '2026-12-20T21:14:00.000Z';
  tables = {
    members: [
      { id: 'boss', name: 'M', email: 'boss@example.com', gender: 'female', status: 'approved', is_admin: true, rater_key: 'k0', joined_at: at },
      { id: 'dana', name: 'D', gender: 'female', status: 'approved', is_admin: false, rater_key: 'k1', joined_at: at },
    ],
    places: [{ id: A, status: 'down', drop_count: 1, dropped_at: at, vibes: [] }, { id: B, status: 'green', drop_count: 0, vibes: [] }],
    ratings: [
      { id: 'r1', place_id: A, rater_key: 'k1', color: 'green', vibes: ['date'], ignored: false, created_at: at, updated_at: at },
      { id: 'r2', place_id: A, rater_key: 'k0', color: 'red', vibes: [], ignored: false, created_at: at, updated_at: at },
    ],
    answers: [{ place_id: A, reasons: ['staff'] }],
  };
});
globalThis.fetch = async (address, { method = 'GET', headers = {}, body } = {}) => {
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
  const target = new URL(address);
  if (target.hostname === 'api.resend.com') { mails.push(JSON.parse(body)); return json({}, mailWorks ? 200 : 403); }
  if (target.hostname === 'places.googleapis.com') return json({ location: { latitude: 1, longitude: 2 }, displayName: { text: 'Bar' } });
  if (target.pathname === '/auth/v1/user') return json({ id: headers.Authorization.slice(7) });
  const wanted = target.searchParams.get('select')?.split(',');
  const found = tables[target.pathname.split('/').pop()].filter((row) => [...target.searchParams]
    .filter(([k]) => !['select', 'order', 'limit'].includes(k))
    .every(([k, v]) => (v.startsWith('gt.') ? row[k] > v.slice(3) : v.startsWith('in.') ? v.slice(4, -1).split(',').includes(String(row[k])) : String(row[k]) === v.slice(3))));
  if (method === 'PATCH') found.forEach((row) => Object.assign(row, JSON.parse(body)));
  return json(wanted ? found.map((row) => Object.fromEntries(wanted.map((k) => [k, row[k] ?? null]))) : found);
};
async function call(who, body) {
  const out = {};
  const res = { setHeader() {}, end() {}, status(code) { out.code = code; return this; }, json(data) { out.body = data; } };
  await endpoint({ method: 'POST', headers: who ? { authorization: `Bearer ${who}` } : {}, body }, res);
  return out;
}

test('only the admin gets in', async () => {
  assert.equal((await call(null, { action: 'overview' })).code, 401);
  assert.equal((await call('dana', { action: 'overview' })).code, 403);
  assert.equal((await call('dana', { action: 'restore', place: A })).code, 403);
  assert.equal(tables.places[0].status, 'down');
});
test('the overview never says who rated, or on what day', async () => {
  const { body } = await call('boss', { action: 'overview' });
  assert.deepEqual(body.ratings[0], { place_id: A, color: 'green', month: '2026-12' });
  assert.ok(!/rater_key|k0|k1|21:14|dropped_at/.test(JSON.stringify(body)));
  assert.equal(body.places[0].dropped, '2026-12');
  assert.equal(body.answers.all, null);
});
test('restore brings a place back, and only one that is down', async () => {
  const { body } = await call('boss', { action: 'restore', place: A });
  assert.deepEqual(body, { ok: true, on_map: true });
  assert.equal(tables.places[0].status, 'green');
  assert.equal(tables.ratings.length, 2);
  assert.equal((await call('boss', { action: 'restore', place: B })).code, 409);
});
test('a correction is saved, and can be taken back', async () => {
  await call('boss', { action: 'fix', place: B, type: 'bar', vibes: ['quiet'] });
  assert.equal(tables.places[1].type_override, 'bar');
  await call('boss', { action: 'fix', place: B });
  assert.equal(tables.places[1].type_override, null);
  assert.equal((await call('boss', { action: 'fix', place: B, type: 'bank' })).code, 400);
  assert.equal((await call('boss', { action: 'fix', place: 'x' })).code, 400);
});
test('answers are summed up only from three and up', () => {
  const one = { place_id: A, reasons: ['staff', 'venue'] };
  assert.deepEqual(summary([one, one]), { all: null, places: {} });
  const { all, places } = summary([one, one, one, { place_id: B, reasons: ['crowd'] }]);
  assert.deepEqual(all, { total: 4, reasons: { staff: 3, venue: 3, crowd: 1 } });
  assert.deepEqual(Object.keys(places), [A]);
});
test('the numbers of the pilot', () => {
  const members = [{ rater_key: 'a', joined_at: '2026-12-01T10:00:00Z' }, { rater_key: 'b', joined_at: '2026-12-01T10:00:00Z' }];
  const rating = (rater_key, color, created_at) => ({ rater_key, color, created_at });
  assert.deepEqual(numbers(members, [
    rating('a', 'green', '2026-12-02T10:00:00Z'), rating('a', 'red', '2026-12-09T10:00:00Z'),
    rating('b', 'green', '2026-12-05T10:00:00Z'), rating('gone', 'green', '2026-12-20T10:00:00Z'),
  ]), { members: 2, ratings: 4, greens: 3, returned: 1 });
});
test('the summary goes only to the admin, with totals and no names of women', async () => {
  tables.places[0].dropped_at = new Date().toISOString();
  tables.places[0].google_place_id = 'g';
  tables.members[1].invited_by = 'boss';
  assert.equal((await call('dana', { action: 'summary' })).code, 403);
  assert.equal(mails.length, 0);
  assert.equal((await call('boss', { action: 'summary' })).code, 200);
  assert.deepEqual(mails[0].to, ['boss@example.com']);
  assert.ok(mails[0].text.includes('50% (1 מתוך 2)') && mails[0].text.includes('Bar') && mails[0].text.includes('דרכך: 0'));
  assert.ok(!/k0|k1|dana/.test(mails[0].text));
  mailWorks = false;
  assert.equal((await call('boss', { action: 'summary' })).code, 502);
});
