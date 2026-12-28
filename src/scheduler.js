// Time-slot switcher. For each merchant, work out which time slot is active in its timezone.
// When it differs from the last one pushed, bump all its cards so Wallet re-downloads the pass
// with the new proximity (relevantText) message.
//
// On Vercel there is no long-running process: Supabase pg_cron calls GET /api/cron/tick every
// minute (see supabase/cron.sql). Locally, `npm start` runs the same tick on a timer.
import { logEvent } from './db.js';
import { listMerchants, slotsByMerchant, touchAllCards, setActiveSlot } from './store.js';
import { activeSlot } from './slots.js';
import { merchantChanged } from './notify.js';

/** `onlyMerchantId` limits the run to one shop (used right after its settings are saved). */
export async function tick(date = new Date(), onlyMerchantId = null) {
  const changed = [];
  const allSlots = await slotsByMerchant();
  for (const m of await listMerchants()) {
    if (onlyMerchantId != null && m.id !== onlyMerchantId) continue;
    const slots = allSlots.get(m.id) || [];
    const slot = activeSlot(slots, date, m.timezone);
    const slotId = slot ? slot.id : 0; // 0 = default message
    if ((m.active_slot_id ?? -1) === slotId) continue;
    await setActiveSlot(m.id, slotId);
    await touchAllCards(m.id);
    await logEvent(m.id, 'slot_change', null, slot ? `${slot.start_time}-${slot.end_time}` : 'default');
    changed.push(m.id);
    await merchantChanged({ ...m, active_slot_id: slotId }, { slots });
  }
  return changed;
}

/** Local/long-running servers only. */
export function startScheduler() {
  const run = () => tick().catch((e) => console.error('[scheduler]', e));
  run();
  // align to the start of each minute
  setTimeout(() => { run(); setInterval(run, 60_000); }, 60_000 - (Date.now() % 60_000) + 500);
}
