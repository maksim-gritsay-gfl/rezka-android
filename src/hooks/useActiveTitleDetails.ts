import { useEffect, useMemo, useRef } from 'react';
import type { ContentSource } from '../core/source';
import { VerificationRequired } from '../core/challenge';
import { activeTitles, type AppStore } from '../stores/appStore';
import type { SavedState } from '../stores/store';

export function useActiveTitleDetails(source: ContentSource, store: AppStore, state: SavedState, enabled: boolean) {
  const attempted = useRef<{ source: ContentSource; titles: Set<string> } | undefined>(undefined);
  const currentSource = useRef(source);
  currentSource.current = source;
  const activeKey = useMemo(() => activeTitles(state).map(row => row.item.id).sort().join(','),
    [state.history, state.websiteHistory, state.settings.mode, state.settings.mirror]);
  useEffect(() => {
    if (!enabled || !activeKey) return;
    if (attempted.current?.source !== source) attempted.current = {source, titles:new Set()};
    const seen = attempted.current.titles;
    const mirror = source.settings.mirror;
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        for (const {item, record} of activeTitles(store.getState().session)) {
          if (!active || source.settings.mirror !== mirror) return;
          if (seen.has(item.id) || store.getState().titles.has(item.id) || store.getState().isTitleEvicted(item.id)) continue;
          seen.add(item.id);
          try {
            const preferred = store.getState().session.audioChoices[item.id] ?? record?.translator;
            const {title, episodeTranslator} = await source.prefetchDetails(item, preferred);
            if (currentSource.current !== source) return;
            // An open Details screen may have fetched a newer snapshot while this request ran.
            const current = store.getState();
            if (!current.titles.has(item.id) && !current.isTitleEvicted(item.id) &&
                activeTitles(current.session).some(row => row.item.id === item.id)) {
              current.rememberTitle(mirror, title, episodeTranslator);
            }
          } catch (error) {
            if (error instanceof VerificationRequired) return;
          }
        }
      })();
    }, 500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activeKey, enabled, source, store]);
}
