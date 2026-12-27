import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeStatus, topVibes } from '../api/_lib/place-status.js';

const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
const at = (day) => new Date(Date.UTC(2027, 0, 1) + day * 86400000).toISOString();
let id = 0;
const rate = (woman, color, day, extra = {}) => ({
  id: ++id, rater_key: woman, color, ignored: false, created_at: at(day), updated_at: at(day), ...extra,
});
const check = (ratings, day, raters = 20) =>
  placeStatus({ ratings, raters, now: Date.parse(at(day)), config });

test('no ratings: not on the map', () => assert.equal(check([], 0).status, 'none'));
test('one green shows the place', () => assert.equal(check([rate('a', 'green', 0)], 0).status, 'green'));
test('green does not expire', () => assert.equal(check([rate('a', 'green', 0)], 2000).status, 'green'));

for (const color of ['orange', 'red']) {
  test(`one ${color} drops a place with many greens`, () => {
    const list = [rate('a', 'green', 0), rate('b', 'green', 0), rate('c', 'green', 0), rate('d', color, 5)];
    const result = check(list, 5);
    assert.equal(result.status, 'down');
    assert.equal(result.droppedAt, at(5));
  });
}

test('returns after 90 days and 2 new greens, and the red stops counting', () => {
  const red = rate('d', 'red', 0);
  const list = [red, rate('a', 'green', 10), rate('b', 'green', 20)];
  assert.equal(check(list, 89).status, 'down');
  const back = check(list, 90);
  assert.equal(back.status, 'green');
  assert.deepEqual(back.ignoreIds, [red.id]);
  assert.equal(check([{ ...red, ignored: true }, ...list.slice(1)], 91).status, 'green');
});

test('90 days without 2 greens is not enough', () =>
  assert.equal(check([rate('d', 'red', 0), rate('a', 'green', 10)], 200).status, 'down'));
test('two greens from the same woman count once', () =>
  assert.equal(check([rate('d', 'red', 0), rate('a', 'green', 10), rate('a', 'green', 20)], 200).status, 'down'));
test('greens from before the drop do not count', () =>
  assert.equal(check([rate('a', 'green', 0), rate('b', 'green', 0), rate('d', 'red', 1)], 200).status, 'down'));

test('a bad rating while down restarts the 90 days', () => {
  const list = [rate('d', 'red', 0), rate('a', 'green', 10), rate('b', 'green', 20), rate('e', 'orange', 80)];
  assert.equal(check(list, 100).status, 'down');
  const more = [...list, rate('a', 'green', 100), rate('b', 'green', 101)];
  assert.equal(check(more, 169).status, 'down');
  assert.equal(check(more, 170).status, 'green');
});

test('after the community grows past 50, 30 days are enough', () => {
  const list = [rate('d', 'red', 0), rate('a', 'green', 1), rate('b', 'green', 2)];
  assert.equal(check(list, 30, 50).status, 'down');
  assert.equal(check(list, 29, 51).status, 'down');
  assert.equal(check(list, 30, 51).status, 'green');
});

test('a corrected red brings the place back at once', () => {
  const list = [rate('a', 'green', 0), rate('d', 'green', 5, { updated_at: at(5.5) })];
  assert.equal(check(list, 5.5).status, 'green');
});
test('a green on another day does not erase her own red', () =>
  assert.equal(check([rate('a', 'green', 0), rate('d', 'red', 5), rate('d', 'green', 8)], 9).status, 'down'));
test('a place that returned drops again on a new red', () => {
  const list = [rate('d', 'red', 0, { ignored: true }), rate('a', 'green', 10), rate('b', 'green', 20), rate('e', 'red', 120)];
  assert.equal(check(list, 120).status, 'down');
});

test('two most common vibes, from the last green of each woman', () => {
  const list = [
    rate('a', 'green', 0, { vibes: ['lively'] }), rate('a', 'green', 9, { vibes: ['quiet', 'date'] }),
    rate('b', 'green', 1, { vibes: ['date', 'friends'] }), rate('c', 'green', 1, { vibes: ['quiet', 'date'] }),
  ];
  assert.deepEqual(topVibes(list), ['date', 'quiet']);
});
