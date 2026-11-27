// Every minute: for each merchant, work out which time slot is active in its timezone.
// When it differs from the last one we pushed, bump all its cards so Wallet re-downloads
// the pass with the new proximity (relevantText) message.
import { db, logEvent } from './db.js';
import { listMerchants, getSlots, touchAllCards } from './store.js';
import { activeSlot } from './slots.js';
import { merchantChanged } from './notify.js';

export async function tick(date = new Date()) {
  const changed = [];
  for (const m of listMerchants()) {
    const slot = activeSlot(getSlots(m.id), date, m.timezone);
    const slotId = slot ? slot.id : 0; // 0 = default message
    if ((m.active_slot_id ?? -1) === slotId) continue;
    db.prepare('UPDATE merchants SET active_slot_id = ? WHERE id = ?').run(slotId, m.id);
    touchAllCards(m.id);
    logEvent(m.id, 'slot_change', null, slot ? `${slot.start_time}-${slot.end_time}` : 'default');
    changed.push(m.id);
    await merchantChanged({ ...m, active_slot_id: slotId });
  }
  return changed;
}

export function startScheduler() {
  const run = () => tick().catch((e) => console.error('[scheduler]', e));
  run();
  // align to the start of each minute
  setTimeout(() => { run(); setInterval(run, 60_000); }, 60_000 - (Date.now() % 60_000) + 500);
}
