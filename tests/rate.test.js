// Runs api/rate against a small in-memory copy of Supabase and Google.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://db';
process.env.SUPABASE_SECRET_KEY = 'te\nst ';
process.env.GOOGLE_MAPS_SERVER_KEY = 'test';
const { default: endpoint } = await import('../api/rate.js');

const PLACE = 'ChIJtestplace01';
let tables, googleAnswer, seq, mails;
beforeEach(() => {
  seq = 0;
  mails = [];
  googleAnswer = {
    location: { latitude: 32, longitude: 34 }, types: ['bar'],
    addressComponents: [{ types: ['country'], shortText: 'IL' }],
  };
  tables = {
    members: [
      { id: 'dana', gender: 'female', status: 'approved', rater_key: 'k1' },
      { id: 'noa', gender: 'female', status: 'approved', rater_key: 'k2' },
      { id: 'gil', gender: 'male', status: 'approved', rater_key: 'k3' },
      { id: 'new', gender: 'female', status: 'pending', rater_key: 'k4' },
    ],
    places: [], ratings: [], answers: [],
  };
});

globalThis.fetch = async (address, { method = 'GET', headers = {}, body } = {}) => {
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
  const target = new URL(address);
  if (headers.apikey) assert.equal(headers.apikey, 'test');
  if (target.hostname === 'api.resend.com') { mails.push(JSON.parse(body)); return json({}); }
  if (target.hostname === 'places.googleapis.com') return json(googleAnswer);
  if (target.pathname === '/auth/v1/user') {
    const id = headers.Authorization.slice(7);
    return tables.members.some((m) => m.id === id) ? json({ id }) : json({}, 401);
  }
  const rows = tables[target.pathname.split('/').pop()];
  const filters = [...target.searchParams].filter(([k]) => !['select', 'order', 'limit', 'on_conflict'].includes(k));
  const found = rows.filter((row) => filters.every(([k, v]) => {
    const [, op, value] = /^(\w+)\.(.*)$/.exec(v);
    if (op === 'eq') return String(row[k]) === value;
    if (op === 'gte') return row[k] >= value;
    if (op === 'in') return value.slice(1, -1).split(',').includes(String(row[k]));
    throw new Error(op);
  }));
  if (method === 'POST') {
    const stamp = new Date().toISOString();
    const row = { id: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`, ...(rows === tables.answers ? {} : { created_at: stamp, updated_at: stamp }), ...JSON.parse(body) };
    if (rows === tables.places) Object.assign(row, { status: 'none', drop_count: 0 });
    if (rows === tables.ratings) Object.assign(row, { ignored: false, vibes: [] });
    rows.push(row);
    return json([row], 201);
  }
  if (method === 'DELETE') found.forEach((row) => rows.splice(rows.indexOf(row), 1));
  if (method === 'PATCH') found.forEach((row) => Object.assign(row, JSON.parse(body)));
  if (target.searchParams.get('order')) found.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return json(found);
};

async function call(who, body) {
  const out = {};
  const res = {
    setHeader() {}, end() {},
    status(code) { out.code = code; return this; },
    json(data) { out.body = data; },
  };
  await endpoint({ method: 'POST', headers: who ? { authorization: `Bearer ${who}` } : {}, body: { google_place_id: PLACE, ...body } }, res);
  return out;
}
const rate = (who, color) => call(who, { action: 'rate', color });

test('green puts a new place on the map', async () => {
  assert.equal((await rate('dana', 'green')).code, 200);
  assert.equal(tables.places[0].status, 'green');
});
test('guest, pending member and man cannot rate', async () => {
  assert.equal((await rate(null, 'green')).code, 401);
  assert.equal((await rate('new', 'green')).code, 401);
  assert.equal((await rate('gil', 'green')).code, 403);
  assert.equal(tables.ratings.length, 0);
});
test('red drops the place, and a correction brings it back without a second row', async () => {
  await rate('dana', 'green');
  await rate('noa', 'red');
  assert.equal(tables.places[0].status, 'down');
  assert.equal(tables.places[0].drop_count, 1);
  await rate('noa', 'green');
  assert.equal(tables.places[0].status, 'green');
  assert.equal(tables.ratings.length, 2);
});
test('the answer does not reveal that a place is down', async () => {
  const before = await rate('dana', 'green');
  await rate('noa', 'red');
  assert.deepEqual(await rate('dana', 'green'), before);
});
test('the anonymous answer holds nothing about her', async () => {
  await rate('noa', 'red');
  assert.equal((await call('noa', { action: 'reasons', reasons: ['staff', 'venue'] })).code, 200);
  const { id, ...saved } = tables.answers[0];
  assert.deepEqual(Object.keys(saved).sort(), ['color', 'month', 'place_id', 'reasons']);
  assert.match(saved.month, /^\d{4}-\d{2}-01$/);
});
test('vibes only after green, reasons only after orange or red', async () => {
  await rate('dana', 'green');
  assert.equal((await call('dana', { action: 'reasons', reasons: ['staff'] })).code, 409);
  assert.equal((await call('dana', { action: 'vibes', vibes: ['date'] })).code, 200);
  assert.deepEqual(tables.places[0].vibes, ['date']);
  assert.equal((await call('dana', { action: 'vibes', vibes: [] })).code, 200);
  assert.deepEqual(tables.places[0].vibes, []);
  assert.equal((await call('dana', { action: 'vibes', vibes: ['other'] })).code, 400);
  assert.equal((await call('noa', { action: 'vibes', vibes: ['date'] })).code, 409);
});
test('a place outside Israel or of another type is refused', async () => {
  googleAnswer.types = ['bank'];
  assert.equal((await rate('dana', 'green')).code, 400);
  googleAnswer.types = ['bar'];
  googleAnswer.addressComponents[0].shortText = 'GR';
  assert.equal((await rate('dana', 'green')).code, 400);
  assert.equal(tables.places.length, 0);
});
test('cancel deletes the rating and the anonymous answer, and the place returns', async () => {
  await rate('dana', 'green');
  await rate('noa', 'red');
  const { body } = await call('noa', { action: 'reasons', reasons: ['staff'] });
  assert.equal((await call('noa', { action: 'mine' })).body.color, 'red');
  assert.equal((await call('noa', { action: 'cancel', answer_id: body.answer_id })).code, 200);
  assert.equal(tables.ratings.length, 1);
  assert.equal(tables.answers.length, 0);
  assert.equal(tables.places[0].status, 'green');
  assert.equal(tables.places[0].drop_count, 0);
  assert.equal((await call('noa', { action: 'mine' })).body.color, null);
  assert.equal((await call('noa', { action: 'cancel' })).code, 409);
});
test('a changed rating takes its old answer with it', async () => {
  await rate('noa', 'red');
  const { body } = await call('noa', { action: 'reasons', reasons: ['staff'] });
  await call('noa', { action: 'rate', color: 'green', answer_id: body.answer_id });
  assert.equal(tables.answers.length, 0);
  assert.equal(tables.places[0].status, 'green');
});
test('after 24 hours a rating can no longer be cancelled', async () => {
  await rate('dana', 'green');
  tables.ratings[0].created_at = new Date(Date.now() - 25 * 3600000).toISOString();
  assert.equal((await call('dana', { action: 'mine' })).body.color, null);
  assert.equal((await call('dana', { action: 'cancel' })).code, 409);
  assert.equal(tables.ratings.length, 1);
});
test('a broken answer id does not stop the cancelling', async () => {
  await rate('dana', 'green');
  await rate('noa', 'red');
  assert.equal((await call('noa', { action: 'cancel', answer_id: 'x&color=eq.red' })).code, 200);
  assert.equal(tables.places[0].status, 'green');
});
test('nobody can cancel the rating of another woman', async () => {
  await rate('dana', 'green');
  assert.equal((await call('noa', { action: 'cancel' })).code, 409);
  assert.equal((await call('noa', { action: 'mine' })).body.color, null);
  assert.equal(tables.ratings.length, 1);
});
test('bad input is refused', async () => {
  assert.equal((await rate('dana', 'blue')).code, 400);
  assert.equal((await call('dana', { action: 'rate', color: 'green', google_place_id: 'x&status=eq.down' })).code, 400);
});
test('an unexpected error never reaches the log with its text', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const works = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('sb_secret_x is an invalid header value'); };
  t.after(() => { globalThis.fetch = works; });
  assert.equal((await rate('dana', 'green')).code, 500);
  assert.deepEqual(log.mock.calls[0].arguments, ['TypeError']);
});
test('the admin hears that a place went down, not in what colour or by whom', async () => {
  tables.members.push({ id: 'boss', gender: 'female', status: 'approved', is_admin: true, email: 'boss@example.com' });
  googleAnswer.displayName = { text: 'Bar' };
  await rate('dana', 'green');
  assert.equal(mails.length, 0);
  await rate('noa', 'red');
  await rate('dana', 'orange');
  assert.equal(mails.length, 1); // once, not for every rating of a place that is already down
  assert.ok(mails[0].text.includes('Bar'));
  assert.ok(!/noa|k2|אדום|כתום|red|orange/.test(mails[0].text));
});
