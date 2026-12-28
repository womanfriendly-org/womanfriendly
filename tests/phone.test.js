import test from 'node:test';
import assert from 'node:assert/strict';
import { israeliMobile } from '../js/phone.js';

test('the usual ways to write an Israeli mobile number', () => {
  for (const text of ['0501234567', '050-1234567', '+972 50-123-4567', '972501234567', '00972501234567', '501234567'])
    assert.equal(israeliMobile(text), '+972501234567', text);
});
test('anything else is refused', () => {
  for (const text of ['', '031234567', '05012345', '05012345678', '+15551234567', 'abc']) assert.equal(israeliMobile(text), null, text);
});
