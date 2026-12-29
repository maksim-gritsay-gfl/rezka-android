import { useStore } from 'zustand';
import { createAppStore } from './stores/appStore';
import { browserProgress, progressTarget } from './core/rezkaProgress';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Film, FolderOpen, Home, Library, Search, Settings as SettingsIcon, Menu, Shapes, Shield, X } from 'lucide-react';
import type { Download, Item, Selection, Settings, Source } from './core/types/types.ts';
import { ContentSource } from './core/source';
import { resolveLanguage, setLanguage, t, translateMessage } from './core/i18n';
import { VerificationRequired } from './core/challenge';
import { openWebVerification, supportsWebVerification } from './core/webVerification';
import { adjacentEpisode, episodeKey, loadState, nextEpisode, recordProgress, resumePosition } from './stores/store';
import { playbackHeading } from './core/playbackHeading';
import { focus, installRemote, restoreFocus } from './core/focus';
import { isNative, makeRecord, TV } from './core/plugins/native';
import { isTouch } from './core/device';
import * as offline from './core/offline';
import {
  authenticate,
  clearSession,
  deleteHistory,
  mergeHistory,
  pullHistory,
  pushHistory,
  saveSession as saveSyncSession,
  signOut as signOutSync,
  storedSession,
  type SyncSession
} from './core/plugins/sync';
import { RatingsProvider } from './components/Ratings';
import { TVButton } from './components/TVButton';
import { BrowserPlayer } from './components/BrowserPlayer';
import { LoadingOverlay } from './components/LoadingOverlay';
import { UpdateDialog } from './components/Updates';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useWebsiteHistory } from './hooks/useWebsiteHistory';
import { useActiveTitleDetails } from './hooks/useActiveTitleDetails';
import type { Route } from './screens/types';
import { HomeScreen } from './screens/HomeScreen';
import { SearchScreen } from './screens/SearchScreen';
import { BrowseScreen, clearBrowseViews } from './screens/BrowseScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { CollectionsScreen } from './screens/CollectionsScreen';
import { PersonScreen } from './screens/PersonScreen';
import { DetailScreen } from './screens/DetailScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { SettingsScreen } from './screens/SettingsScreen';

type Playing = {
  upload: ReturnType<typeof browserProgress>;
  item: Item;
  selection: Selection;
  source: Source;
  position: number
};

const navigation = () => [{type: 'search', name: t('Search'), icon: Search}, {
  type: 'home',
  name: t('Home'),
  icon: Home
}, {type: 'browse', name: t('Browse'), icon: Film}, {
  type: 'categories',
  name: t('Categories'),
  icon: Shapes
}, {type: 'collections', name: t('Collections'), icon: FolderOpen}, {
  type: 'library',
  name: t('Library'),
  icon: Library
}, {type: 'settings', name: t('Settings'), icon: SettingsIcon}] as const;

function initialState() {
  const saved = loadState();
  if (new URLSearchParams(location.search).get('preview') === '1') saved.settings.mode = 'demo';
  return saved;
}

export default function App() {
  const [notice, setNotice] = useState('');
  const [store] = useState(() => createAppStore(initialState(), () => setNotice(t('Device storage is full. Free some space to save your viewing progress.'))));
  const state = useStore(store, s => s.session);
  const commit = store.getState().commit;
  const [, setDeviceLanguage] = useState(0), uiLanguage = resolveLanguage(state.settings.language);
  // Set before the screens render, so every string below is read in the chosen language.
  setLanguage(uiLanguage);
  const nav = navigation();
  useEffect(() => {
    const changed = () => setDeviceLanguage(n => n + 1);
    window.addEventListener('languagechange', changed);
    return () => window.removeEventListener('languagechange', changed);
  }, []);
  useEffect(() => {
    if (isNative) void TV.setLanguage({language: uiLanguage}).catch(() => undefined);
  }, [uiLanguage]);
  const [route, setRoute] = useState<Route>({type: 'home'}),
    stack = useRef<{ route: Route; focus?: string; scroll: number }[]>([]);
  const [reload, setReload] = useState(0), [touchMenu, setTouchMenu] = useState(false);
  const [syncSession, setSyncSession] = useState<SyncSession | null>(null), [syncReady, setSyncReady] = useState(''), [syncStatus, setSyncStatus] = useState('');
  const appUpdate = useAppUpdate();
  const [verification, setVerification] = useState<string>(), [playing, setPlaying] = useState<Playing>(), [starting, setStarting] = useState(false);
  const [webVerification, setWebVerification] = useState<'opening' | 'opened' | 'unavailable'>();
  const [initialContentPending, setInitialContentPending] = useState(true), [verificationWorking, setVerificationWorking] = useState(false);
  const holdLoadingPreview = import.meta.env.DEV && new URLSearchParams(location.search).get('loading') === '1';
  const [savedDownloads, setSavedDownloads] = useState<Download[]>([]), [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const countryCache = useRef(new Map<string, string[]>()), fileInput = useRef<HTMLInputElement>(null),
    nativeGeneration = useRef(0), nativeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    syncTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const syncServer = state.settings.syncServer, syncEnabled = !!syncServer;
  useEffect(() => {
    let live = true;
    setSyncSession(null);
    setSyncReady('');
    setSyncStatus('');
    if (!syncServer) return;
    void (async () => {
      try {
        const saved = await storedSession(syncServer);
        if (!live) return;
        if (saved?.token) {
          if (saved.expiresAt > Date.now()) setSyncSession(saved); else await clearSession();
        }
      } catch {
        if (live) setSyncStatus(t('Sync is unavailable on this device.'));
      }
    })();
    return () => {
      live = false;
    }
  }, [syncServer]);
  const authenticateAccount = useCallback(async (mode: 'login' | 'register', email: string, password: string) => {
    const session = await authenticate(syncServer, mode, email, password);
    await saveSyncSession(session);
    setSyncSession(session);
    setSyncReady('');
    setSyncStatus(t('Connecting your viewing history.'));
  }, [syncServer]);
  const signOutAccount = useCallback(async () => {
    if (syncTimer.current) {
      clearTimeout(syncTimer.current);
      syncTimer.current = undefined;
    }
    if (syncSession) await signOutSync(syncSession); else await clearSession();
    setSyncSession(null);
    setSyncReady('');
    setSyncStatus(t('Viewing history remains saved on this device.'));
  }, [syncSession]);
  const refreshCloudHistory = useCallback(async (session: SyncSession) => {
    const snapshot = await pullHistory(session);
    const merged = mergeHistory(store.getState().session.history, snapshot.records, snapshot.clearedAt);
    if (JSON.stringify(merged) !== JSON.stringify(store.getState().session.history)) commit(s => ({
      ...s,
      history: merged
    }));
    const saved = await pushHistory(session, merged);
    const final = mergeHistory(merged, saved.records, saved.clearedAt);
    if (JSON.stringify(final) !== JSON.stringify(store.getState().session.history)) commit(s => ({
      ...s,
      history: final
    }));
    setSyncStatus(t('Viewing history is up to date.'));
    return final;
  }, [commit]);
  const flushCloudHistory = useCallback(() => {
    if (!syncEnabled || !syncSession || syncReady !== syncSession.token) return;
    const records = store.getState().session.history;
    if (!records.length) return;
    if (syncTimer.current) {
      clearTimeout(syncTimer.current);
      syncTimer.current = undefined;
    }
    void pushHistory(syncSession, records).then(snapshot => {
      const merged = mergeHistory(store.getState().session.history, snapshot.records, snapshot.clearedAt);
      if (JSON.stringify(merged) !== JSON.stringify(store.getState().session.history)) commit(s => ({
        ...s,
        history: merged
      }));
      setSyncStatus(t('Viewing history is up to date.'));
    }).catch(() => setSyncStatus(t('Sync is offline. Your history is still saved on this device.')));
  }, [syncEnabled, syncSession, syncReady, commit]);
  const latestCloudHistory = () => syncEnabled && syncSession && syncReady === syncSession.token ? refreshCloudHistory(syncSession).catch(() => undefined) : Promise.resolve(undefined);
  useEffect(() => {
    if (!syncEnabled || !syncSession) return;
    let live = true;
    setSyncReady('');
    void refreshCloudHistory(syncSession).then(() => {
      if (live) setSyncReady(syncSession.token);
    }).catch(error => {
      if (live) {
        setSyncReady(syncSession.token);
        setSyncStatus(error instanceof Error ? `${translateMessage(error.message)} ${t('Your history is still saved on this device.')}` : t('Sync is offline. Your history is still saved on this device.'));
      }
    });
    return () => {
      live = false;
    }
  }, [syncEnabled, syncSession?.token, refreshCloudHistory]);
  useEffect(() => {
    if (!syncEnabled || !syncSession || syncReady !== syncSession.token) return;
    if (syncTimer.current) return;
    syncTimer.current = setTimeout(() => {
      syncTimer.current = undefined;
      const records = store.getState().session.history;
      const operation = records.length ? pushHistory(syncSession, records) : deleteHistory(syncSession);
      void operation.then(snapshot => {
        const merged = mergeHistory(store.getState().session.history, snapshot.records, snapshot.clearedAt);
        if (JSON.stringify(merged) !== JSON.stringify(store.getState().session.history)) commit(s => ({
          ...s,
          history: merged
        }));
        setSyncStatus(t('Viewing history is up to date.'));
      }).catch(error => setSyncStatus(error instanceof Error ? `${translateMessage(error.message)} ${t('Your history is still saved on this device.')}` : t('Sync is offline. Your history is still saved on this device.')));
    }, state.history.length ? 15000 : 300);
  }, [state.history, syncEnabled, syncSession, syncReady, commit]);
  useEffect(() => {
    if (!syncEnabled || !syncSession || syncReady !== syncSession.token) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void refreshCloudHistory(syncSession).catch(() => setSyncStatus(t('Sync is offline. Your history is still saved on this device.'))); else flushCloudHistory();
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [syncEnabled, syncSession, syncReady, refreshCloudHistory, flushCloudHistory]);
  const updateSettings = (patch: Partial<Settings>) => commit(s => ({...s, settings: {...s.settings, ...patch}}));
  const source = useMemo(() => new ContentSource(state.settings, url => commit(s => ({
    ...s,
    settings: {...s.settings, mirror: url}
  }))), [state.settings.mode, state.settings.mirror, commit, reload]);
  const website = useWebsiteHistory(source, !!playing || (isNative && starting), state, commit);
  useActiveTitleDetails(source, store, state, !initialContentPending && !playing && !starting && !verification);
  const {refreshOnOpen} = website;
  useEffect(() => {
    if (route.type !== 'detail' || !route.item?.page || route.item.stream || source.settings.mode !== 'live') return;
    refreshOnOpen();
  }, [route.type, route.item, source, refreshOnOpen]);
  useEffect(() => {
    if (route.type !== 'detail' || !syncEnabled || !syncSession || syncReady !== syncSession.token) return;
    let active = true;
    void pullHistory(syncSession).then(snapshot => {
      if (!active) return;
      commit(current => {
        const history = mergeHistory(current.history, snapshot.records, snapshot.clearedAt);
        return JSON.stringify(history) === JSON.stringify(current.history) ? current : {...current, history};
      });
    }).catch(() => {});
    return () => { active = false; };
  }, [route.type, route.item?.id, syncEnabled, syncSession, syncReady, commit]);
  useEffect(() => () => {
    // Let BrowserPlayer flush its last position before waiting for the upload.
    if (playing) queueMicrotask(() => playing.upload.finish());
  }, [playing]);
  useEffect(() => {
    if (!isNative) return;
    let running = false;
    const audit = async () => {
      if (running || !(await TV.debugStatus()).enabled) return;
      running = true;
      const history = structuredClone(store.getState().session.history.filter(r => r.item.id !== 'audit-offline'));
      try {
        const {auditLive} = await import('./core/live-audit');
        await auditLive(new ContentSource({...store.getState().session.settings, mode: 'live'}));
      } finally {
        await TV.drainProgress();
        commit(s => ({...s, history}));
        running = false;
      }
    };
    window.addEventListener('rezka-test-live', audit);
    return () => window.removeEventListener('rezka-test-live', audit);
  }, [commit]);
  const report = useCallback((error: unknown) => {
    if (error instanceof VerificationRequired) setVerification(error.url); else setNotice(error instanceof Error ? translateMessage(error.message) : t('Something could not be loaded. Try again.'));
  }, []);
  const go = (next: Route) => {
    stack.current.push({
      route,
      focus: (document.activeElement as HTMLElement)?.dataset.focusId,
      scroll: document.querySelector('.main-scroll')?.scrollTop || 0
    });
    setRoute(next);
  };
  const switchTab = (type: Route['type']) => {
    setTouchMenu(false);
    stack.current = [];
    setRoute({type});
  };
  const backRef = useRef(() => {
  });
  backRef.current = () => {
    if (touchMenu) {
      setTouchMenu(false);
      return;
    }
    if (appUpdate.prompt) {
      appUpdate.dismiss();
      return;
    }
    if (verification) {
      setVerification(undefined);
      return;
    }
    if (notice) {
      clearTimeout(nativeTimer.current);
      nativeGeneration.current++;
      setNotice('');
      return;
    }
    if (playing) {
      setPlaying(undefined);
      return;
    }
    clearTimeout(nativeTimer.current);
    nativeGeneration.current++;
    const previous = stack.current.pop();
    if (previous) {
      document.documentElement.dataset.restoringFocus = previous.focus || '';
      setRoute(previous.route);
      setTimeout(() => {
        const scroller = document.querySelector('.main-scroll');
        if (scroller) scroller.scrollTop = previous.scroll;
        restoreFocus(previous.focus);
      }, 80);
    } else if (route.type !== 'home') switchTab('home');
    else {
      if (isNative) TV.exit(); else focus('nav-home');
    }
  };
  useEffect(() => installRemote(() => backRef.current()), []);
  useEffect(() => {
    const restoring = Boolean(document.documentElement.dataset.restoringFocus),
      screenChoosesFocus = ['home', 'detail', 'categories', 'collections'].includes(route.type);
    const timer = setTimeout(() => {
      if (!restoring && !screenChoosesFocus && document.querySelector<HTMLElement>('.app-shell')?.dataset.interactionBlocked !== 'true') focus();
    }, 80);
    return () => clearTimeout(timer);
  }, [route.type, route.item?.id, route.url]);
  useEffect(() => {
    if (notice || verification) {
      const timer = setTimeout(() => focus(), 30);
      return () => clearTimeout(timer);
    }
  }, [notice, verification]);
  const blockingLoading = initialContentPending || verificationWorking || starting && isNative || holdLoadingPreview;
  useEffect(() => {
    if (blockingLoading) {
      document.documentElement.dataset.interactionBlocked = 'true';
      document.querySelector<HTMLElement>('[data-focus-id="blocking-loader"]')?.focus({preventScroll: true});
      return;
    }
    delete document.documentElement.dataset.interactionBlocked;
    restoreFocus();
    return () => {
      delete document.documentElement.dataset.interactionBlocked;
    };
  }, [blockingLoading]);
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = String(state.settings.reducedMotion);
  }, [state.settings.reducedMotion]);
  const progress = useCallback((item: Item, selection: Selection, position: number, duration: number) => commit(s => ({
    ...s,
    history: recordProgress(s.history, item, selection, position, duration)
  })), [commit]);
  const rememberAudio = useCallback((item: Item, translator: string) => commit(s => s.audioChoices[item.id] === translator ? s : {
    ...s,
    audioChoices: {...s.audioChoices, [item.id]: translator}
  }), [commit]);
  useEffect(() => {
    if (!isNative) return;
    const restore = async () => {
      try {
        const {records} = await TV.drainProgress();
        if (records.length) commit(s => {
          let history = s.history;
          for (const r of records.sort((a, b) => a.updatedAt - b.updatedAt)) history = recordProgress(history, r.item, r, r.position, r.duration);
          return {...s, history};
        });
      } catch (error) {
        report(error);
      }
    };
    restore();
    const listener = () => {
      if (!document.hidden) restore();
    };
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  }, [commit, report]);
  const refreshDownloads = useCallback(async () => {
    try {
      setSavedDownloads(await offline.downloads());
    } catch (e) {
      report(e);
    }
  }, [report]);
  useEffect(() => {
    refreshDownloads();
  }, [refreshDownloads]);
  useEffect(() => {
    if (!isNative || route.type !== 'library') return;
    const timer = setInterval(refreshDownloads, 2000);
    return () => clearInterval(timer);
  }, [route.type, refreshDownloads]);
  const visible = useCallback(async (items: Item[]) => {
    const excluded = store.getState().session.settings.excludedCountries;
    if (!excluded.length) return items;
    const enriched: Item[] = [];
    for (let i = 0; i < items.length; i += 4) enriched.push(...await Promise.all(items.slice(i, i + 4).map(async item => {
      if (item.countries?.length) return item;
      let countries = countryCache.current.get(item.id);
      if (!countries) {
        try {
          countries = (await source.details(item)).countries || [];
          countryCache.current.set(item.id, countries);
        } catch {
          return item;
        }
      }
      return {...item, countries};
    })));
    return enriched.filter(i => !i.countries?.some(c => excluded.includes(c)));
  }, [source, state.settings.excludedCountries.join(',')]);
  const save = (item: Item) => commit(s => s.favorites.some(i => i.id === item.id) ? s : ({
    ...s,
    favorites: [item, ...s.favorites]
  }));
  const open = (item: Item) => {
    if (item.stream?.startsWith('blob:') || item.stream?.startsWith('rezka-offline:')) {
      const download = savedDownloads.find(r => r.item.id === item.id || `offline-${r.id}` === item.id);
      if (!download) {
        setNotice(t('This saved video is no longer available. Find another video in Library.'));
        return;
      }
      item = {...item, stream: download.url};
    }
    go({type: 'detail', item});
  };
  const start = async (item: Item, selection: Selection, fromBeginning = false) => {
    if (selection.translator) rememberAudio(item, selection.translator);
    const generation = ++nativeGeneration.current;
    clearTimeout(nativeTimer.current);
    setStarting(true);
    try {
      // Another device may have saved a later position since this one last synced.
      const cloud = fromBeginning ? Promise.resolve(undefined) : latestCloudHistory();
      const playback = await source.playback(item, selection);
      if (generation !== nativeGeneration.current) return;
      const latest = await cloud;
      if (generation !== nativeGeneration.current) return;
      const position = fromBeginning ? 0 : resumePosition(latest ? mergeHistory(store.getState().session.history, latest, 0) : store.getState().session.history, item, selection);
      const target = source.settings.mode === 'live' ? progressTarget(item, selection, playback, source.settings.mirror) : undefined;
      if (!isNative) {
        setPlaying({item, selection, source: playback, position, upload: browserProgress(target, website.refresh)});
        return;
      }
      const result = await TV.play({
        source: playback,
        progressTarget: target,
        quality: store.getState().session.settings.quality,
        position,
        record: makeRecord(item, selection, position),
        heading: playbackHeading(item, selection),
        hasPreviousEpisode: !!adjacentEpisode(item, selection, 'previous'),
        hasNextEpisode: !!nextEpisode(item, selection)
      });
      progress(item, selection, result.ended ? result.duration : result.position, result.duration);
      setTimeout(flushCloudHistory, 300);
      if (result.error) throw new Error(result.error);
      if (result.episodeDirection && generation === nativeGeneration.current) {
        const episode = adjacentEpisode(item, selection, result.episodeDirection);
        if (episode) {
          await start(item, episode);
          return;
        }
      }
      const next = nextEpisode(item, selection);
      if (result.ended && next && store.getState().session.settings.autoplay && generation === nativeGeneration.current) {
        setNotice(t('Next episode starts in five seconds. Press Back to stay on this title.'));
        nativeTimer.current = setTimeout(() => {
          if (generation === nativeGeneration.current) {
            setNotice('');
            start(item, next);
          }
        }, 5000);
      }
    } catch (error) {
      report(error);
    } finally {
      setStarting(false);
    }
  };
  const download = async (item: Item, selection: Selection) => {
    const id = episodeKey(item, selection);
    if (savedDownloads.some(d => d.id === id) || downloadProgress[id] !== undefined) return;
    setDownloadProgress(p => ({...p, [id]: 0}));
    try {
      const playback = await source.playback(item, selection),
        stream = playback.streams.find(s => s.quality === store.getState().session.settings.quality) || playback.streams[0];
      await offline.saveDownload({
        id,
        item,
        selection,
        url: stream.url,
        headers: playback.headers,
        progress: 0,
        state: 'queued'
      }, p => setDownloadProgress(s => ({...s, [id]: p})));
      await refreshDownloads();
      setNotice(isNative ? t('Download added. Check Library for its progress.') : t('Video saved. Find it in Downloads.'));
    } catch (e) {
      report(e);
    } finally {
      setDownloadProgress(p => {
        const result = {...p};
        delete result[id];
        return result;
      });
    }
  };
  const addFile = async () => {
    if (!isNative) {
      fileInput.current?.click();
      return;
    }
    try {
      const file = await TV.pickFile();
      commit(s => ({
        ...s,
        custom: [{
          id: `local-${crypto.randomUUID()}`,
          title: file.name,
          kind: 'movie',
          genre: t('Personal video'),
          synopsis: t('Saved on this device.'),
          stream: file.url
        }, ...s.custom]
      }));
    } catch (e) {
      report(e);
    }
  };
  const verify = async () => {
    if (!verification) return;
    if (!isNative) {
      if (supportsWebVerification(verification)) {
        setWebVerification('opening');
        setWebVerification(await openWebVerification() ? 'opened' : 'unavailable');
        return;
      }
      setVerification(undefined);
      setNotice(isTouch ? t('Complete protected website verification in the Android app.') : t('Complete protected website verification in the TV app. You can use Preview mode on this Mac to test navigation and playback.'));
      return;
    }
    setVerificationWorking(true);
    try {
      await TV.verify({url: verification});
      setVerification(undefined);
      setReload(r => r + 1);
    } catch (e) {
      setVerification(undefined);
      setVerificationWorking(false);
      report(e);
    }
  };
  const canVerifyOnWeb = Boolean(!isNative && verification && supportsWebVerification(verification));
  const verificationCaption = canVerifyOnWeb && webVerification === 'opened'
    ? t('Complete the website check in the browser tab, then return here and retry.')
    : canVerifyOnWeb && webVerification === 'unavailable'
      ? t('Load the Rezka Local Web Companion in Chrome and try again.')
      : t('The content source needs you to complete its verification before continuing. Your pending screen can be retried afterward.');
  const pageProps = {
    source,
    visible,
    report,
    open,
    go,
    settings: state.settings,
    audioChoices: state.audioChoices,
    rememberAudio
  };
  return <RatingsProvider source={source}>
    <div className="app-shell" data-interaction-blocked={blockingLoading ? 'true' : undefined}
         data-focus-scope={blockingLoading || !playing && !verification && !notice ? 'active' : 'inactive'}>
      <aside className="navigation">
        <div className="brand"><img className="brand-mark" src="/brand-mark.svg" width={38} height={38}
                                    alt="Rezka"/><span className="brand-name">rezka</span></div>
        <div className="nav-items">{nav.map(({type, name, icon: Icon}) => <button key={type}
                                                                                  data-focus-id={`nav-${type}`}
                                                                                  aria-label={name}
                                                                                  aria-current={route.type === type ? 'page' : undefined}
                                                                                  className={`nav-item ${route.type === type ? 'selected' : ''} ${['categories', 'collections', 'settings'].includes(type) ? 'touch-secondary' : ''}`}
                                                                                  onClick={() => switchTab(type)}><Icon
          size={24}/><span>{name}</span></button>)}{isTouch && <button
          className={`nav-item touch-more ${['categories', 'collections', 'settings'].includes(route.type) ? 'selected' : ''}`}
          aria-label={t('More')} aria-expanded={touchMenu} onClick={() => setTouchMenu(true)}><Menu
          size={24}/><span>{t('More')}</span></button>}</div>
      </aside>
      <main className="main-scroll" data-focus-page={route.type}
            key={`${route.type}-${route.item?.id || route.url || route.path || ''}`}>
        {route.type === 'home' &&
          <HomeScreen website={website} {...pageProps} history={state.history} favorites={state.favorites}
                      onContentSettled={() => {
                        setInitialContentPending(false);
                        setVerificationWorking(false);
                      }}/>}
        {route.type === 'search' && <SearchScreen {...pageProps}/>}
        {route.type === 'browse' && <BrowseScreen {...pageProps} route={route}/>}
        {route.type === 'categories' && <CategoriesScreen {...pageProps}/>}
        {route.type === 'collections' && <CollectionsScreen {...pageProps}/>}
        {route.type === 'person' && <PersonScreen {...pageProps} url={route.url!}/>}
        {route.type === 'detail' && route.item &&
          <DetailScreen store={store} {...pageProps} item={route.item} history={state.history}
                        favorite={state.favorites.some(i => i.id === route.item!.id)} save={save} start={start}
                        download={download} starting={starting} onBack={() => backRef.current()}/>}
        {route.type === 'library' &&
          <LibraryScreen website={website} state={state} records={savedDownloads} progress={downloadProgress}
                         open={open} go={go} addFile={addFile} remove={async (id) => {
            try {
              await offline.removeDownload(id);
              await refreshDownloads();
            } catch (e) {
              report(e);
            }
          }} clear={() => commit(s => ({...s, history: []}))} commit={commit}/>}
        {route.type === 'settings' && <SettingsScreen onAccountChange={() => {
          clearBrowseViews();
          store.getState().resetAccount();
          setReload(value => value + 1);
        }} settings={state.settings} update={updateSettings} report={report} appUpdate={appUpdate}
                                                      syncSession={syncSession} syncStatus={syncStatus}
                                                      onAuthenticate={authenticateAccount} onSignOut={signOutAccount}/>}
      </main>
      {isTouch && touchMenu && <div className="modal-backdrop touch-menu-backdrop" onClick={() => setTouchMenu(false)}>
        <section className="modal touch-menu" role="dialog" aria-modal="true" aria-label={t('More destinations')}
                 onClick={e => e.stopPropagation()}>
          <div className="picker-heading"><h2>{t('Explore Rezka')}</h2><TVButton id="touch-menu-close"
                                                                                 aria-label={t('Close menu')}
                                                                                 onClick={() => setTouchMenu(false)}><X/></TVButton>
          </div>
          {nav.filter(n => ['categories', 'collections', 'settings'].includes(n.type)).map(({type, name, icon: Icon}) =>
            <button key={type} className="touch-menu-item" onClick={() => switchTab(type)}><Icon
              size={22}/><span>{name}</span></button>)}</section>
      </div>}
      <input ref={fileInput} type="file" hidden accept="video/*" onChange={async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          await offline.importFile(file);
          await refreshDownloads();
        } catch (error) {
          report(error);
        }
        e.target.value = '';
      }}/>
      {playing &&
        <BrowserPlayer key={`${playing.item.id}-${playing.selection.season}-${playing.selection.episode}`} {...playing}
                       quality={state.settings.quality} autoplay={state.settings.autoplay}
                       onProgress={(p, d, force) => {
                         progress(playing.item, playing.selection, p, d);
                         void playing.upload(p, d, force);
                       }} onClose={() => {
          setPlaying(undefined);
          setTimeout(() => focus('detail-play'), 80);
        }} onEpisode={selection => {
          setPlaying(undefined);
          start(playing.item, selection);
        }}/>}
      {(notice || verification) && <div className="modal-backdrop">
        <section className="modal" data-focus-scope="active" role="dialog" aria-modal="true"
                 aria-labelledby="notice-title"><p
          className="eyebrow">{verification ? t('Content source') : 'Rezka'}</p><h2
          id="notice-title">{verification ? t('Website verification') : notice === t('Next episode starts in five seconds. Press Back to stay on this title.') ? t('Up next') : t('Notice')}</h2>
          <p>{verification ? verificationCaption : notice}</p>
          <div className="action-row">{verification && <TVButton id="verify" data-focus-default="true"
                                                                 disabled={canVerifyOnWeb && webVerification === 'opening'}
                                                                 onClick={verify}>{t('Continue verification')}</TVButton>}
            {canVerifyOnWeb && webVerification === 'opened' && <TVButton id="verify-retry" onClick={() => {
              setVerification(undefined);
              setReload(value => value + 1);
            }}>{t('Try again')}</TVButton>}<TVButton
            id="notice-close" data-focus-default={!verification ? 'true' : undefined} onClick={() => {
            clearTimeout(nativeTimer.current);
            nativeGeneration.current++;
            setNotice('');
            setVerification(undefined);
            setTimeout(() => focus(), 0);
          }}>{t('Close')}</TVButton>{verification && <TVButton id="verify-settings" onClick={() => {
            setVerification(undefined);
            switchTab('settings');
          }}>{t('Choose another mirror')}</TVButton>}</div>
        </section>
      </div>}
      {!notice && !verification && <UpdateDialog update={appUpdate}/>}
      {blockingLoading && <LoadingOverlay icon={verificationWorking ? Shield : Film}
                                          title={verificationWorking ? t('Checking website access') : starting ? t('Preparing your video') : t('Loading your catalogue')}
                                          caption={verificationWorking ? t('Please wait while titles reconnect.') : starting ? t('Getting your video ready.') : t('Preparing titles and artwork.')}/>}
    </div>
  </RatingsProvider>;
}
