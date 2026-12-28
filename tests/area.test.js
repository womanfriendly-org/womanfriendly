import test from 'node:test';
import assert from 'node:assert/strict';
import { around, distance, holding, inside, middle } from '../js/area.js';

const telAviv = { lat: 32.0745, lng: 34.7755 }, haifa = { lat: 32.794, lng: 34.9896 };
test('a square around a point holds what is near and not what is far', () => {
  const area = around(telAviv, 1);
  assert.ok(inside({ lat: 32.08, lng: 34.78 }, area));
  assert.ok(!inside({ lat: 32.09, lng: 34.7755 }, area));
  assert.ok(!inside(haifa, area));
  assert.ok(Math.abs(middle(area).lat - telAviv.lat) < 1e-9);
});
test('distance is right to within one percent', () => {
  assert.ok(Math.abs(distance(telAviv, haifa) - 82.6) < 0.9);
});
test('a place without a location stays in the list, at the end', () => {
  assert.ok(inside({ lat: null }, around(telAviv, 1)));
  assert.equal(distance({ lat: null }, telAviv), Infinity);
});
test('one square can hold every place, and no area means everywhere', () => {
  const area = holding([telAviv, haifa]);
  assert.ok(inside(telAviv, area) && inside(haifa, area));
  assert.ok(inside(haifa, null));
});
