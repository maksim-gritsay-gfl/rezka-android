import type { Item, Selection, Source } from './types/types.ts';

export function playbackTranslator(item: Item, selection: Selection) {
  const available = item.translators?.filter(t => !t.premium) || [];
  return selection.translator || available.find(t => t.selected)?.id || available[0]?.id;
}

export function progressTarget(item: Item, selection: Selection, source: Source, mirror: string) {
  const referer = source.headers.Referer;
  if (item.stream || !item.page || !referer) return;
  try {
    const page = new URL(referer);
    if (page.protocol !== 'https:' || page.username || page.password || page.origin !== new URL(mirror).origin) return;
  } catch { return; }

  const id = item.rezkaID || item.id;
  const translator = playbackTranslator(item, selection);
  const positive = /^[1-9]\d*$/;
  if (!positive.test(id) || !translator || !positive.test(translator)) return;
  const season = item.isSeries ? selection.season : '0';
  const episode = item.isSeries ? selection.episode : '0';
  if (!season || !episode || (item.isSeries && (!positive.test(season) || !positive.test(episode)))) return;
  return {referer, id, translator, season, episode};
}

export type ProgressTarget = NonNullable<ReturnType<typeof progressTarget>>;

export function browserProgress(target?: ProgressTarget, refresh?: () => void) {
  let lastAt = Date.now(), lastPosition = -1;
  let pending = Promise.resolve();
  const save = (position: number, duration: number, force: boolean) => {
    if (!target || !Number.isFinite(position) || !Number.isFinite(duration) || position <= 0 || duration <= 0) return;
    if (lastPosition === position || (lastPosition >= 0 && !force && Date.now() - lastAt < 30000)) return;
    lastAt = Date.now();
    lastPosition = position;
    const {referer,id,translator,season,episode} = target;
    const url = new URL('/ajax/send_save/', referer);
    const body = new URLSearchParams({
      post_id:id, translator_id:translator, season, episode,
      current_time:Math.min(1,position/duration).toFixed(4), duration:duration.toFixed(4)
    });
    // The proxy checks its HttpOnly session and sends both POSTs in order.
    pending = pending.then(async () => {
      await fetch('/api/rezka?url=' + encodeURIComponent(url.href), {
        method:'POST', headers:{'X-Rezka-Referer':referer,'X-Rezka-Timeout':'5000'},
        body, keepalive:true, redirect:'error'
      });
    }).catch(() => { /* Local saves remain available offline. */ });
    return pending;
  };
  return Object.assign(save, {finish() {
    if (target) void pending.then(refresh);
  }});
}
