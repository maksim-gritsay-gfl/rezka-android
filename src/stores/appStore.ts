import { createStore } from 'zustand/vanilla';
import { loadState, saveState, type SavedState } from './store';
import type { EpisodeMarker } from '../core/episodeMarkers';
import type { Item, TitleDetails } from '../core/types/types.ts';

export type SessionChange = (state: SavedState) => SavedState;
interface StoredTitle { item: Item; markers: EpisodeMarker[] }
interface AppState {
  session: SavedState;
  titles: ReadonlyMap<string, StoredTitle>;
  commit: (change: SessionChange) => void;
  rememberTitle: (mirror: string, title: TitleDetails) => void;
  resetAccount: () => void;
}

// One instance per app mount. Only the existing session schema goes to disk.
// Detailed pages and account-specific markers stay out of synced watch records.
export function createAppStore(initial = loadState(), onStorageError?: () => void) {
  const store = createStore<AppState>()((set, get) => ({
    session: initial,
    titles: new Map(),
    commit(change) {
      const previous = get().session;
      const session = change(previous);
      if (session === previous) return;
      if (previous.settings.mirror !== session.settings.mirror || previous.settings.mode !== session.settings.mode) {
        set({session: {...session, websiteHistory:undefined}, titles:new Map()});
      } else set({session});
    },
    rememberTitle(mirror, title) {
      const {session, titles} = get();
      if (mirror !== session.settings.mirror || !title.page || title.stream) return;
      const next = new Map(titles);
      next.delete(title.id);
      const {episodeMarkers = [], ...item} = title;
      next.set(title.id, {item, markers:episodeMarkers});
      if (next.size > 50) next.delete(next.keys().next().value!);
      set({titles:next});
    },
    resetAccount() {
      set({titles:new Map(), session:{...get().session, websiteHistory:undefined}});
    }
  }));
  store.subscribe(({session}, previous) => {
    if (session === previous.session) return;
    try { saveState(session); } catch { onStorageError?.(); }
  });
  return store;
}

export type AppStore = ReturnType<typeof createAppStore>;
