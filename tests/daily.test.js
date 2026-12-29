import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://db';
process.env.SUPABASE_SECRET_KEY = 'test';
const { GET } = await import('../api/daily.js');
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
let places, ratings, google, asked, mails;
beforeEach((t) => {
  t.mock.method(console, 'error', () => {});
  asked = [];
  mails = [];
  google = () => ({ location: { latitude: 2, longitude: 3 }, businessStatus: 'OPERATIONAL' });
  places = [{ id: 'old', google_place_id: 'g-old', status: 'green', lat: 1, lng: 1, drop_count: 0, location_fetched_at: ago(28) },
    { id: 'new', google_place_id: 'g-new', status: 'green', lat: 1, lng: 1, drop_count: 0, location_fetched_at: ago(5) }];
  ratings = [];
});
globalThis.fetch = async (address, { method = 'GET', body } = {}) => {
  const url = new URL(address);
  if (url.hostname === 'api.resend.com') { mails.push(JSON.parse(body)); return Response.json({}); }
  if (url.pathname.endsWith('members')) return Response.json([{ email: 'boss@example.com' }]);
  if (url.hostname === 'places.googleapis.com') {
    asked.push(url.pathname.split('/').pop());
    const answer = google();
    return typeof answer === 'number' ? new Response('{}', { status: answer }) : Response.json(answer);
  }
  const rows = (url.pathname.endsWith('places') ? places : ratings).filter((row) => [...url.searchParams].every(([k, v]) => {
    if (['select', 'order', 'limit'].includes(k)) return true;
    if (v === 'not.is.null') return row[k] != null;
    if (v.startsWith('lt.')) return row[k] < v.slice(3);
    if (v.startsWith('in.')) return v.slice(4, -1).split(',').includes(row[k]);
    return String(row[k]) === v.slice(3);
  }));
  if (method === 'PATCH') rows.forEach((row) => Object.assign(row, JSON.parse(body)));
  return Response.json(rows);
};
const down = (greensAgo) => {
  places = [{ id: 'd', google_place_id: 'g', status: 'down', lat: 1, lng: 1, drop_count: 1, location_fetched_at: ago(1) }];
  const rating = (id, rater_key, color, days) => ({ id, place_id: 'd', rater_key, color, vibes: [], ignored: false, created_at: ago(days), updated_at: ago(days) });
  ratings = [rating('r1', 'a', 'red', 91), rating('r2', 'b', 'green', greensAgo), rating('r3', 'c', 'green', greensAgo)];
};

test('a place comes back by itself after 90 days and two new greens', async () => {
  down(10);
  assert.equal((await GET()).status, 200);
  assert.equal(places[0].status, 'green');
  assert.equal(ratings[0].ignored, true);
});
test('greens from before the drop do not bring it back', async () => {
  down(95);
  await GET();
  assert.equal(places[0].status, 'down');
});
test('only an old location is asked for again, and a second run asks nothing', async () => {
  await GET();
  await GET();
  assert.deepEqual(asked, ['g-old']);
  assert.equal(places[0].lat, 2);
});
test('a place that closed for good leaves the map', async () => {
  google = () => ({ location: { latitude: 2, longitude: 3 }, businessStatus: 'CLOSED_PERMANENTLY', displayName: { text: 'Cafe' } });
  await GET();
  assert.equal(places[0].status, 'closed');
  assert.ok(mails[0].subject.includes('Cafe'));
  places[0].location_fetched_at = ago(28);
  await GET();
  assert.equal(mails.length, 1); // only once
});
test('when Google fails the location stays, but never past 30 days', async () => {
  google = () => 500;
  assert.equal((await GET()).status, 500);
  assert.equal(places[0].lat, 1);
  places[0].location_fetched_at = ago(31);
  await GET();
  assert.equal(places[0].lat, null);
});
test('a place that Google no longer knows loses its location', async () => {
  google = () => 404;
  await GET();
  assert.equal(places[0].lat, null);
});
