import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classify, lang, parseSlot } from '../agent.js';

test('STOP overrides an unconfirmed action', () => {
  const result = classify('STOP', {
    pending: { type: 'reattempt' },
  });

  assert.equal(result.type, 'stop');
});

test('only a pending action can be confirmed', () => {
  assert.equal(
    classify('yes', { pending: { type: 'rto' } }).type,
    'confirm',
  );
  assert.notEqual(classify('yes', {}).type, 'confirm');
});

test('detects supported languages and extracts a six-digit pincode', () => {
  assert.equal(lang('मुझे कल चाहिए'), 'hi');
  assert.equal(lang('நாளை காலை'), 'ta');
  assert.equal(lang('mujhe kal chahiye'), 'hinglish');

  const address = classify('12 MG Road, Bengaluru, 560019');
  assert.equal(address.type, 'address');
  assert.equal(address.data.pincode, '560019');
});

test('accepts dates within the delivery window except Sunday', () => {
  const today = new Date(2026, 11, 26, 9);

  assert.deepEqual(parseSlot('2026-12-28 morning', today), {
    date: '2026-12-28',
    slot: 'morning',
    note: 'Customer confirmed via rescue chat',
  });
  assert.equal(parseSlot('2026-12-27 morning', today), null);
  assert.equal(parseSlot('2026-12-30 evening', today), null);
});

test('a replacement address is parsed afresh and retains a landmark after the pin', () => {
  const intent = classify('12 Test Street, Bengaluru, 560019, near City Library', {
    city: 'Bengaluru',
    addressDraft: { line1: 'Old address', pincode: '560001', city: 'Bengaluru', landmark: '' },
  });
  assert.deepEqual(intent.data, { line1: '12 Test Street', city: 'Bengaluru', pincode: '560019', landmark: 'City Library' });
});
