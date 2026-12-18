// Live updates for the web card.
// With Supabase Realtime configured, the server broadcasts a small event on `card:<serial>` and the
// page reloads the card at once. Without it (or if the socket drops) the page polls while visible.
import { getConfig } from '/static/auth.js';

const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';

/** `refresh(payload)` is called with the broadcast payload, or with null on a poll. */
export async function watchCard(channel, refresh) {
  const cfg = await getConfig().catch(() => ({}));
  let pollMs = 6000;
  if (cfg.realtime) {
    try {
      const { createClient } = await import(SUPABASE_JS);
      const sb = createClient(cfg.realtime.url, cfg.realtime.anonKey, { auth: { persistSession: false } });
      sb.channel(channel)
        .on('broadcast', { event: 'update' }, ({ payload }) => refresh(payload || {}))
        .subscribe((status) => { pollMs = status === 'SUBSCRIBED' ? 60000 : 6000; });
    } catch (e) {
      console.warn('Realtime unavailable, polling instead', e);
    }
  }
  const loop = () => setTimeout(async () => {
    if (document.visibilityState === 'visible') await refresh(null).catch(() => {});
    loop();
  }, pollMs);
  loop();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(null).catch(() => {}); });
}
