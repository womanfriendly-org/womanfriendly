import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { areaOf } from '../api/_lib/areas.js';

process.env.SUPABASE_URL = 'http://db';
process.env.SUPABASE_SECRET_KEY = 'test';
process.env.GEMINI_API_KEY = 'key';
const { default: endpoint } = await import('../api/where.js');
let places, answer, sent, status, n = 0;
beforeEach((t) => {
  t.mock.method(console, 'error', () => {});
  sent = [];
  status = 200;
  answer = { reply: 'הנה רעיון', picks: [{ place: 1, why: 'תוסס, ביפו' }], needs_help: false };
  places = [
    { id: 'u1', google_place_id: 'gA', lat: 32.051, lng: 34.755, vibes: ['lively'], vibe_override: null, status: 'green' },
    { id: 'u2', google_place_id: 'gB', lat: 32.8, lng: 34.99, vibes: [], vibe_override: ['quiet'], status: 'green' },
    { id: 'u3', google_place_id: 'gDown', lat: 32.05, lng: 34.75, vibes: [], vibe_override: null, status: 'down' },
  ];
});
globalThis.fetch = async (address, { headers = {}, body } = {}) => {
  const url = new URL(address);
  if (url.hostname === 'generativelanguage.googleapis.com') {
    sent.push(body);
    return Response.json({ candidates: [{ content: { parts: [{ text: typeof answer === 'string' ? answer : JSON.stringify(answer) }] } }] }, { status });
  }
  if (url.pathname === '/auth/v1/user') return Response.json({ id: headers.Authorization.slice(7) });
  if (url.pathname.endsWith('members')) return Response.json(url.searchParams.get('id') === 'eq.stranger' ? [] : [{ id: url.searchParams.get('id'), gender: 'female' }]);
  return Response.json(places.filter((p) => p.status === url.searchParams.get('status').slice(3)));
};
const her = (text) => [{ from: 'her', text }];
async function where(body, who = `w${++n}`) {
  const out = {};
  const res = { setHeader() {}, end() {}, status(code) { out.code = code; return this; }, json(data) { out.body = data; } };
  await endpoint({ method: 'POST', headers: who ? { authorization: `Bearer ${who}` } : {}, body }, res);
  return out;
}

test('she gets places from the map, with the reason', async () => {
  const { code, body } = await where({ messages: her('יומולדת ל-8 בנות ביפו') });
  assert.equal(code, 200);
  assert.deepEqual(body, { reply: 'הנה רעיון', picks: [{ id: 'gA', why: 'תוסס, ביפו' }], needs_help: false });
});
test('the model gets only numbers, areas and vibes', async () => {
  await where({ messages: her('משהו') });
  assert.ok(sent[0].includes('1. תל אביב, יפו | תוסס') && sent[0].includes('2. חיפה | שקט'));
  assert.ok(!/gA|gB|gDown|u1|32\.0|34\.7/.test(sent[0]));
});
test('the model knows what it has already offered, by number', async () => {
  await where({ messages: [...her('שקט'), { from: 'guide', text: 'הנה', picks: ['gB', 'gone'] }, ...her('עוד')] });
  assert.ok(sent[0].includes('הנה [הוצעו: 2]') && !sent[0].includes('gone'));
});
test('numbers that are not on the list, and doubles, are thrown away', async () => {
  answer.picks = [{ place: 9, why: 'x' }, { place: 2, why: 'שקט' }, { place: 2, why: 'שוב' }, { place: 0, why: 'x' }, {}];
  assert.deepEqual((await where({ messages: her('שקט') })).body.picks, [{ id: 'gB', why: 'שקט' }]);
});
test('a promise of safety or a word about ratings never reaches her', async () => {
  answer = { reply: 'מקום בטוח לגמרי', picks: [{ place: 1, why: 'קיבל רק ירוק' }], needs_help: false };
  const { body } = await where({ messages: her('מקום בטוח') });
  assert.deepEqual([body.reply, body.picks[0].why], ['', '']);
});
test('when something hard happened there are no places', async () => {
  answer = { reply: 'אני מצטערת לשמוע', picks: [{ place: 1, why: 'x' }], needs_help: true };
  const { body } = await where({ messages: her('קרה לי משהו') });
  assert.equal(body.needs_help, true);
  assert.deepEqual(body.picks, []);
});
test('only: just the places of the type she wants', async () => {
  await where({ messages: her('בר'), only: ['gB', 'gDown'] });
  assert.ok(sent[0].includes('1. חיפה') && !sent[0].includes('יפו |'));
  assert.deepEqual((await where({ messages: her('בר'), only: [] })).body.picks, []);
  assert.equal(sent.length, 1);
});
test('strangers, long texts and broken talks do not reach the model', async () => {
  assert.equal((await where({ messages: her('היי') }, null)).code, 401);
  assert.equal((await where({ messages: her('היי') }, 'stranger')).code, 401);
  for (const messages of [undefined, [], her('x'.repeat(151)), her('  '), [{ from: 'guide', text: 'היי' }], Array(13).fill(her('א')[0]), [{ from: 'system', text: 'א' }]])
    assert.equal((await where({ messages })).code, 400);
  assert.equal(sent.length, 0);
});
test('there is a limit for an hour, and her words are never logged', async () => {
  let last;
  for (let i = 0; i < 41; i++) last = await where({ messages: her('סוד') }, 'busy');
  assert.equal(last.code, 429);
  status = 500;
  assert.equal((await where({ messages: her('סוד') })).code, 500);
  answer = 'not json'; status = 200;
  assert.equal((await where({ messages: her('סוד') })).code, 500);
  assert.deepEqual(console.error.mock.calls.map((c) => c.arguments[0]), ['gemini 500', 'gemini 0']);
});
test('areas', () => {
  assert.equal(areaOf({ lat: 32.18, lng: 34.8 }), 'הרצליה');
  assert.equal(areaOf({ lat: 32.08, lng: 34.81 }), 'גבעתיים ורמת גן');
  assert.equal(areaOf({ lat: 30.6, lng: 34.8 }), null);
  assert.equal(areaOf({ lat: null, lng: null }), null);
});
