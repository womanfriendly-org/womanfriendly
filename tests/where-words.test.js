import test from 'node:test';
import assert from 'node:assert/strict';
import { typeIn } from '../js/where.js';

test('the type she names', () => {
  for (const [text, type] of [['בא לי בר תוסס', 'bar'], ['לחגוג בבר ביפו', 'bar'], ['פאב', 'bar'], ['בית קפה שקט', 'cafe'], ['איזו מסעדה', 'restaurant'],
    ['ערב עם חברות', null], ['מקום מגניב', null], ['כבר אכלנו', null], ['מסעדה או בר', null], ['ברמת גן', null], ['דבר נחמד', null]])
    assert.equal(typeIn(text), type, text);
});
