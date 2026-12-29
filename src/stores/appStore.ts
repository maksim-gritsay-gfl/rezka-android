import { createStore } from 'zustand/vanilla';
import { loadState, saveState, type SavedState } from './store';
import type { EpisodeMarker } from '../core/episodeMarkers';
import type { Item, TitleDetails } from '../core/types/types.ts';
import { mergeContinueWatching } from '../core/continueWatching';

export type SessionChange = (state: SavedState) => SavedState;
interface StoredTitle { item: Item; markers: EpisodeMarker[]; episodeTranslator?: string }
interface AppState {
  session: SavedState;
  titles: ReadonlyMap<string, StoredTitle>;
  commit: (change: SessionChange) => void;
  rememberTitle: (mirror: string, title: TitleDetails, episodeTranslator?: string) => void;
  removeFromWatchlist: (id: string) => void;
  isTitleEvicted: (id: string) => boolean;
  resetAccount: () => void;
}

const ACTIVE_DETAILS_KEY = 'rezka.active-details.v1';

export function activeTitles(session: SavedState) {
  if (session.settings.mode !== 'live') return [];
  const website = session.websiteHistory?.mirror === session.settings.mirror ? session.websiteHistory.rows : [];
  return mergeContinueWatching(session.history, website).filter(({item}) => item.page && !item.stream);
}

function loadActiveDetails(session: SavedState) {
  const titles = new Map<string, StoredTitle>();
  try {
    const saved = JSON.parse(localStorage.getItem(ACTIVE_DETAILS_KEY) || 'null');
    if (saved?.mirror !== session.settings.mirror || !Array.isArray(saved.titles)) return titles;
    const active = new Set(activeTitles(session).map(row => row.item.id));
    for (const entry of saved.titles as StoredTitle[]) {
      if (entry?.item?.page && !entry.item.stream && active.has(entry.item.id) && Array.isArray(entry.markers)) {
        titles.set(entry.item.id, entry);
      }
    }
  } catch { /* Storage is optional. */ }
  return titles;
}

// Detail snapshots are kept separately from viewing history and cloud sync.
export function createAppStore(initial = loadState(), onStorageError?: () => void) {
  const initialTitles = loadActiveDetails(initial);
  let persistedTitles = [...initialTitles.values()];
  let persistedMirror = initial.settings.mirror;
  let active = activeTitles(initial);
  const evictedTitles = new Set<string>();
  const store = createStore<AppState>()((set, get) => ({
    session: initial,
    titles: initialTitles,
    commit(change) {
      const previous = get().session;
      const session = change(previous);
      if (session === previous) return;
      if (previous.settings.mirror !== session.settings.mirror || previous.settings.mode !== session.settings.mode) {
        evictedTitles.clear();
        set({session: {...session, websiteHistory:undefined}, titles:new Map()});
      } else set({session});
    },
    rememberTitle(mirror, title, episodeTranslator) {
      const {session, titles} = get();
      if (mirror !== session.settings.mirror || !title.page || title.stream) return;
      evictedTitles.delete(title.id);
      const next = new Map(titles);
      next.delete(title.id);
      const {episodeMarkers = [], ...item} = title;
      next.set(title.id, {item, markers:episodeMarkers, episodeTranslator:episodeTranslator ??
        item.translators?.find(translator => translator.selected && !translator.premium)?.id});
      if (next.size > 50) {
        const activeIds = new Set(active.map(row => row.item.id));
        const inactive = [...next.keys()].filter(id => !activeIds.has(id));
        for (const id of inactive.slice(0, Math.max(0, inactive.length - 50))) next.delete(id);
      }
      set({titles:next});
    },
    removeFromWatchlist(id) {
      evictedTitles.add(id);
      const {session, titles} = get();
      const next = new Map(titles);
      next.delete(id);
      set({session:{...session, favorites:session.favorites.filter(item => item.id !== id)}, titles:next});
    },
    isTitleEvicted: id => evictedTitles.has(id),
    resetAccount() {
      evictedTitles.clear();
      set({titles:new Map(), session:{...get().session, websiteHistory:undefined}});
    }
  }));
  store.subscribe(({session, titles}, previous) => {
    if (session !== previous.session) {
      try { saveState(session); } catch { onStorageError?.(); }
    }
    const activeChanged = session.history !== previous.session.history || session.websiteHistory !== previous.session.websiteHistory ||
      session.settings.mirror !== previous.session.settings.mirror || session.settings.mode !== previous.session.settings.mode;
    if (activeChanged) active = activeTitles(session);
    if (!activeChanged && titles === previous.titles) return;
    const snapshots = active.flatMap(row => {
      const stored = titles.get(row.item.id);
      return stored ? [stored] : [];
    });
    const mirror = session.settings.mirror;
    if (mirror === persistedMirror && snapshots.length && snapshots.length === persistedTitles.length &&
      snapshots.every((entry, index) => entry === persistedTitles[index])) return;
    try {
      if (snapshots.length) localStorage.setItem(ACTIVE_DETAILS_KEY, JSON.stringify({mirror, titles:snapshots}));
      else localStorage.removeItem(ACTIVE_DETAILS_KEY);
      persistedTitles = snapshots;
      persistedMirror = mirror;
    } catch { /* A full detail cache must not prevent saving playback progress. */ }
  });
  return store;
}

export type AppStore = ReturnType<typeof createAppStore>;
