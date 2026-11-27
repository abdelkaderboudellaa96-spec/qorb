import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inSlot, activeSlot, localMinutes } from '../src/slots.js';

const m = (h, mm = 0) => h * 60 + mm;

test('normal slot is start-inclusive, end-exclusive', () => {
  assert.equal(inSlot(m(7), '07:00', '11:00'), true);
  assert.equal(inSlot(m(10, 59), '07:00', '11:00'), true);
  assert.equal(inSlot(m(11), '07:00', '11:00'), false);
  assert.equal(inSlot(m(6, 59), '07:00', '11:00'), false);
});

test('slot crossing midnight (21:00 -> 02:00)', () => {
  assert.equal(inSlot(m(21), '21:00', '02:00'), true);
  assert.equal(inSlot(m(23, 59), '21:00', '02:00'), true);
  assert.equal(inSlot(m(0, 30), '21:00', '02:00'), true);
  assert.equal(inSlot(m(2), '21:00', '02:00'), false);
  assert.equal(inSlot(m(12), '21:00', '02:00'), false);
});

test('equal start and end means all day', () => {
  assert.equal(inSlot(m(15), '00:00', '00:00'), true);
});

test('timezone is respected', () => {
  const d = new Date('2026-11-27T06:30:00Z');
  assert.equal(localMinutes(d, 'Asia/Riyadh'), m(9, 30));     // UTC+3
  assert.equal(localMinutes(d, 'Africa/Algiers'), m(7, 30));  // UTC+1
});

test('first matching slot wins, null when none', () => {
  const slots = [
    { id: 1, start_time: '07:00', end_time: '11:00' },
    { id: 2, start_time: '10:00', end_time: '14:00' },
  ];
  const at = (iso) => activeSlot(slots, new Date(iso), 'UTC')?.id ?? null;
  assert.equal(at('2026-11-27T10:30:00Z'), 1);
  assert.equal(at('2026-11-27T12:00:00Z'), 2);
  assert.equal(at('2026-11-27T20:00:00Z'), null);
});
