// Pure time-slot logic. No DB access here so it is easy to test.

const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!m) throw new Error(`Bad time "${hhmm}", expected HH:MM`);
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`Bad time "${hhmm}"`);
  return h * 60 + min;
};

export const isValidTime = (s) => { try { toMinutes(s); return true; } catch { return false; } };

/** Minutes since local midnight in the given IANA timezone. */
export function localMinutes(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return get('hour') * 60 + get('minute');
}

/**
 * Is `minute` inside [start, end)? Handles slots that cross midnight,
 * e.g. 21:00 -> 02:00. start === end is treated as "all day".
 */
export function inSlot(minute, start, end) {
  const s = toMinutes(start), e = toMinutes(end);
  if (s === e) return true;
  return s < e ? minute >= s && minute < e : minute >= s || minute < e;
}

/** First matching slot wins (dashboard order), or null => default message. */
export function activeSlot(slots, date, timeZone) {
  const minute = localMinutes(date, timeZone);
  return slots.find((sl) => inSlot(minute, sl.start_time, sl.end_time)) || null;
}

export function currentMessage(merchant, slots, date = new Date()) {
  const slot = activeSlot(slots, date, merchant.timezone);
  return { slot, message: slot ? slot.message : merchant.default_message };
}
