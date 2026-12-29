import { episodeNumbers, markerKey } from '../core/episodeMarkers';
import { createTmdbService, resolveTmdbCredential } from '../core/tmdb';
import { useStore } from 'zustand';
import type { AppStore } from '../stores/appStore';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  CircleUserRound,
  Clock3,
  Download as DownloadIcon,
  Film,
  Info,
  RefreshCcwDotIcon,
  LoaderCircle,
  Play,
  Plus,
  Trash2,
  Tv, RotateCcw
} from 'lucide-react';
import type { Comment, Item, Selection, WatchRecord } from '../core/types/types.ts';
import { t, tn } from '../core/i18n';
import { clock, episodeKey, latestWatchRecord, resumePosition } from '../stores/store';
import { focus } from '../core/focus';
import { isTouch } from '../core/device';
import { TVButton } from '../components/TVButton';
import { useInitialFocus } from '../hooks/useInitialFocus';
import type { PageProps } from './types';
import { Loading } from '../components/Loading';

function availableTranslatorId(item: Item, preferred?: string) {
  const translators = item.translators?.filter(translator => !translator.premium) ?? [];
  return translators.find(translator => translator.id === preferred)?.id ??
    translators.find(translator => translator.selected)?.id ?? translators[0]?.id;
}

export function DetailScreen({
                        store,
                        item: initial,
                        source,
                        settings,
                        report,
                        open,
                        go,
                        history,
                        favorite,
                        save,
                        start,
                        download,
                        starting,
                        onBack,
                        audioChoices,
                        rememberAudio
                      }: PageProps & {
  store: AppStore;
  item: Item;
  history: WatchRecord[];
  favorite: boolean;
  save: (i: Item) => void;
  start: (i: Item, s: Selection, beginning?: boolean) => void;
  download: (i: Item, s: Selection) => void;
  starting: boolean;
  onBack: () => void
}) {
  const cached = useStore(store, s => initial.page && !initial.stream ? s.titles.get(initial.id) : undefined);
  const lastRecord = latestWatchRecord(history, initial.id);
  const savedTranslator = audioChoices[initial.id] || lastRecord?.translator;
  const historyItem = lastRecord && !lastRecord.completed && lastRecord.item.page === initial.page &&
    initial.page && !initial.stream && lastRecord.item.translators?.length ? lastRecord.item : undefined;
  const cachedItem = cached?.item ?? historyItem;
  const cachedSeason = cachedItem?.seasons?.find(season => season.id === lastRecord?.season) ?? cachedItem?.seasons?.[0];
  const cachedTranslator = cachedItem && availableTranslatorId(cachedItem,
    cachedItem.isSeries ? cached?.episodeTranslator ?? lastRecord?.translator ?? savedTranslator : savedTranslator);
  const cachedReady = Boolean(cachedTranslator && (!cachedItem?.isSeries || cachedSeason?.episodes.length));
  const [item, setItem] = useState<Item>(cachedItem ?? initial), [busy, setBusy] = useState(!cachedReady),
    [preferredSelection, setSelection] = useState<Selection>({
      translator:cachedTranslator, season:cachedSeason?.id, episode:cachedSeason?.id === lastRecord?.season ? lastRecord?.episode : undefined
    }), [tab, setTab] = useState(''), [moreOpen, setMoreOpen] = useState(false), [comments, setComments] = useState<Comment[]>([]), [commentPage, setCommentPage] = useState(1), [commentsMore, setCommentsMore] = useState(false), [commentsBusy, setCommentsBusy] = useState(false);
  const currentPreference = useRef(preferredSelection);
  currentPreference.current = preferredSelection;
  const selectedBySeason = useRef(new Map<string, string>());
  const manualSelection = useRef(false);
  const audioRevision = useRef(0);
  const cacheCleared = useRef(false);
  const removingWatchLater = useRef(false);
  const [removed, setRemoved] = useState(false);
  const [removing, setRemoving] = useState(false);
  const watchedEpisodes = useMemo(() => {
    const keys = new Set<string>();
    for (const marker of cached?.markers ?? []) if (marker.watched) keys.add(markerKey(marker.season, marker.episode));
    for (const entry of history) if (entry.item.id === initial.id && entry.completed && entry.season && entry.episode)
      keys.add(markerKey(entry.season, entry.episode));
    return keys;
  }, [cached, history, initial.id]);
  const websiteRecord = useStore(store, state => state.session.websiteHistory?.rows.find(row => row.item.id === initial.id));
  const historyInfo = websiteRecord?.info;
  const savedEpisode = historyInfo ? episodeNumbers(historyInfo) : undefined;

  function episodeStatus(season: string, episode: string) {
    if (watchedEpisodes.has(markerKey(season, episode))) return t('Watched');
    if (savedEpisode && Number(season) === Number(savedEpisode.season) && Number(episode) < Number(savedEpisode.episode))
      return true;
    return false;
  }

  const season = item.seasons?.find(s => s.id === preferredSelection.season);
  const selectedEpisode = season?.episodes.find(e => e.id === preferredSelection.episode) ??
    season?.episodes.find(e => !episodeStatus(e.season, e.id)) ?? season?.episodes[0];
  const selection = {...preferredSelection, episode: selectedEpisode?.id};
  useInitialFocus(!busy, initial.stream || selection.translator && (!item.isSeries || selection.episode) ? 'detail-play' : 'detail-save');
  useEffect(() => {
    let active = true;
    const refreshRevision = audioRevision.current;
    setBusy(!cachedReady);
    const mirror = source.settings.mirror;
    source.details(initial, {fresh: true}).then(async result => {
      if (!active) return;
      const {episodeMarkers, ...metadata} = result;
      const {titles, session} = store.getState();
      const stored = titles.get(initial.id);
      const saveMarkers = () => {
        if (!cacheCleared.current) store.getState().rememberTitle(mirror,
          {...(stored?.item ?? metadata), episodeMarkers}, stored?.episodeTranslator);
      };
      if (refreshRevision !== audioRevision.current) {
        saveMarkers();
        return;
      }
      let detailed: Item = metadata;
      const preferred = manualSelection.current ? currentPreference.current.translator :
        session.audioChoices[initial.id] ?? latestWatchRecord(session.history, initial.id)?.translator ?? savedTranslator;
      const translator = availableTranslatorId(detailed, preferred);
      const sourceTranslator = detailed.translators?.find(t => t.selected && !t.premium)?.id;
      if (detailed.isSeries && translator && (translator !== sourceTranslator || !detailed.seasons?.some(s => s.episodes.length))) {
        saveMarkers();
        if (!cachedReady) setItem(detailed);
        detailed = {...detailed, seasons: await source.episodes(detailed, translator)};
      }
      if (active && refreshRevision === audioRevision.current) {
        const anchor = manualSelection.current ? currentPreference.current : latestWatchRecord(store.getState().session.history, initial.id) ?? lastRecord;
        const season = detailed.seasons?.find(s => s.id === anchor?.season) || detailed.seasons?.[0];
        const episode = season?.id === anchor?.season ? anchor?.episode : undefined;
        if (!cacheCleared.current) store.getState().rememberTitle(mirror, {...detailed, episodeMarkers}, translator);
        setItem(detailed);
        setSelection({translator, season: season?.id, episode});
      }
    }).catch(error => {
      if (active && !cachedReady) report(error);
    }).finally(() => {
      if (active && refreshRevision === audioRevision.current) setBusy(false);
    });
    return () => {
      active = false;
    };
  }, [initial.id, source]);
  useEffect(() => {
    if (busy || manualSelection.current || !item.isSeries || !lastRecord) return;
    const translators = item.translators?.filter(t => !t.premium) || [],
      preferred = audioChoices[initial.id] || lastRecord.translator;
    const translator = translators.find(t => t.id === preferred)?.id || selection.translator;
    if (!translator) return;
    const matchingSeason = item.seasons?.find(s => s.id === lastRecord.season) || item.seasons?.[0];
    const matchingEpisode = matchingSeason?.id === lastRecord.season ? lastRecord.episode : undefined;
    const alreadyRestored = preferredSelection.translator === translator && preferredSelection.season === matchingSeason?.id &&
      preferredSelection.episode === matchingEpisode;
    if (alreadyRestored) return;
    let active = true;
    const restore = async () => {
      let seasons = item.seasons;
      if (translator !== selection.translator || !matchingSeason?.episodes.length) seasons = await source.episodes(item, translator);
      if (!active || manualSelection.current) return;
      const season = seasons?.find(s => s.id === lastRecord.season) || seasons?.[0],
        episode = season?.id === lastRecord.season ? lastRecord.episode : undefined;
      if (seasons !== item.seasons) {
        const stored = store.getState().titles.get(item.id);
        if (!cacheCleared.current) store.getState().rememberTitle(source.settings.mirror,
          {...(stored?.item ?? item), seasons, episodeMarkers:stored?.markers}, translator);
        setItem(previous => ({...previous, seasons}));
      }
      setSelection({translator, season: season?.id, episode});
    };
    restore().catch(report);
    return () => {
      active = false;
    };
  }, [audioChoices[initial.id], busy, history.length, lastRecord?.updatedAt, item.id, item.isSeries, item.seasons, item.translators, preferredSelection.translator, preferredSelection.season, preferredSelection.episode, source]);
  useEffect(() => {
    if (tab !== 'Comments') return;
    let active = true;
    setCommentsBusy(true);
    source.comments(item, 1).then(d => {
      if (active) {
        setComments(d.comments);
        setCommentsMore(d.hasNext);
        setCommentPage(1);
      }
    }).catch(report).finally(() => {
      if (active) setCommentsBusy(false);
    });
    return () => {
      active = false;
    };
  }, [tab, item.id]);
  useEffect(() => {
    if (!moreOpen) return;
    const closeOnBack = (event: KeyboardEvent) => {
      if (['Escape', 'BrowserBack', 'GoBack'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        setMoreOpen(false);
        setTimeout(() => focus('detail-more-open'), 30);
      }
    };
    window.addEventListener('keydown', closeOnBack, true);
    const timer = setTimeout(() => focus('detail-more-overview'), 30);
    return () => {
      window.removeEventListener('keydown', closeOnBack, true);
      clearTimeout(timer);
    };
  }, [moreOpen]);
  // Audio chips stay focusable while episodes load so the remote can keep moving; a press during a load is ignored.
  const chooseTranslator = async (translator: string, focusId: string) => {
    if (busy) return;
    audioRevision.current++;
    manualSelection.current = true;
    rememberAudio(item, translator);
    setBusy(true);
    try {
      const seasons = item.isSeries ? await source.episodes(item, translator) : item.seasons;
      const stored = store.getState().titles.get(item.id);
      if (item.isSeries && !cacheCleared.current) store.getState().rememberTitle(source.settings.mirror,
        {...(stored?.item ?? item), seasons, episodeMarkers:stored?.markers}, translator);
      setItem(p => ({...p, seasons}));
      const current = currentPreference.current;
      const season = seasons?.find(s => s.id === current.season) || seasons?.[0];
      setSelection({translator, season: season?.id, episode: season?.id === current.season ? current.episode : undefined});
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
      setTimeout(() => {
        if (!document.activeElement || document.activeElement === document.body) focus(focusId);
      }, 40);
    }
  };

  const removeFromWatchLater = async () => {
    if (removingWatchLater.current) return;
    removingWatchLater.current = true;
    setRemoving(true);
    try {
      const result = await source.removeWatchLater(item);
      if (result === 'signed-out' && !favorite) throw new Error(t('Sign in to Rezka to remove a title from Watch Later.'));
      cacheCleared.current = true;
      source.forgetDetails(initial);
      if (item.page !== initial.page) source.forgetDetails(item);
      store.getState().removeFromWatchlist(item.id);
      setRemoved(true);
      if (!favorite) setTimeout(() => {
        if (document.activeElement === document.body) focus('detail-save');
      }, 0);
    } catch (error) {
      report(error);
    } finally {
      removingWatchLater.current = false;
      setRemoving(false);
    }
  };
  const position = resumePosition(history, item, selection), hasResume = position >= 1,
    record = history.find(r => episodeKey(r.item, r) === episodeKey(item, selection));
  const tmdbCredential = resolveTmdbCredential(settings.tmdbReadAccessToken);
  const tmdb = useMemo(() => tmdbCredential ? createTmdbService(tmdbCredential) : null, [tmdbCredential]);
  const [artwork, setArtwork] = useState<{
    item: Item;
    season: typeof season;
    tmdb: typeof tmdb;
    urls: Map<string, string | null>;
  }>();
  useEffect(() => {
    if (!tmdb || settings.mode !== 'live' || busy || !item.isSeries || !season?.episodes.length) return;
    let active = true;
    void tmdb.findSeriesId(item).then(async seriesId => {
      if (!seriesId || !active) return;
      const urls = await Promise.all(season.episodes.map(async episode => [
        episode.id,
        await tmdb.getEpisodeThumbnail(seriesId, Number(episode.season), Number(episode.id)).catch(() => null)
      ] as const));
      if (active) setArtwork({ item, season, tmdb, urls: new Map(urls) });
    }).catch(() => {});
    return () => { active = false; };
  }, [busy, item, season, settings.mode, tmdb]);
  const episodeArtwork = settings.mode === 'live' && artwork?.item === item && artwork.season === season &&
    artwork.tmdb === tmdb ? artwork.urls : undefined;
  const seriesArtwork = item.backdrop || item.poster;
  const continueLabel = selection.season ? t('Continue S{season} E{episode} at {time}', {
    season: selection.season,
    episode: selection.episode || '',
    time: clock(position)
  }) : t('Continue at {time}', {time: clock(position)});
  const tabs = [...(item.actors?.length || item.directors?.length ? ['Cast'] : []), ...(item.schedule?.length ? ['Schedule'] : []), 'Comments'];
  const playable = Boolean(item.stream || selection.translator && (!item.isSeries || selection.episode));
  const canDownload = !item.stream || item.stream.startsWith('/') || /^https?:/i.test(item.stream);
  const audioSection = !!item.translators?.filter(t => !t.premium).length &&
    <section className="detail-section audio-section" data-focus-context="true" aria-busy={busy || undefined}>
      <h2>{t('Audio')}</h2>
      <div className="chip-row wrap" data-focus-group={`detail-audio-${item.id}`}
           data-focus-axis="row">{item.translators!.filter(t => !t.premium).map((t, index) => <TVButton
        key={`${index}-${t.id}`} id={`translator-${index}`} aria-pressed={selection.translator === t.id}
        aria-disabled={busy || undefined} className={selection.translator === t.id ? 'active' : ''}
        onClick={() => chooseTranslator(t.id, `translator-${index}`)}>{t.name}</TVButton>)}</div>
    </section>;
  function chooseSeason(id: string) {
    manualSelection.current = true;
    const lastPlayed = latestWatchRecord(history.filter(entry => entry.season === id), item);
    const episode = selectedBySeason.current.get(id) ?? lastPlayed?.episode;
    setSelection(previous => ({...previous, season: id, episode}));
  }

  const episodeTrack = useRef<HTMLDivElement>(null);
  const seasonId = season?.id;
  const selectedIndex = selectedEpisode && season ? season.episodes.indexOf(selectedEpisode) : -1;
  useLayoutEffect(() => {
    const track = episodeTrack.current;
    if (!track || track.contains(document.activeElement)) return;
    const first = track.children.item(0);
    const target = track.children.item(Math.max(0, selectedIndex));
    if (first instanceof HTMLElement && target instanceof HTMLElement) {
      track.scrollLeft = target.offsetLeft - first.offsetLeft;
    }
  }, [busy, seasonId, selectedIndex]);

  const episodeSection = item.isSeries &&
    <section className="detail-section episodes-section" data-focus-context="true" aria-busy={busy || undefined}>
      <div className="episode-heading">
        <div className="episode-heading-copy"><h2>{t('Episodes')}</h2>{season &&
          <p>{!isTouch ? season.title || t('Season {season}', {season: season.id}) : item.seasons?.length === 1 ? t('Season {season}', {season: season.id}) : null}<span>{tn(season.episodes.length, '{n} episode', '{n} episodes')}</span>
          </p>}</div>
        <>{isTouch ? (item.seasons && item.seasons.length > 1 &&
            <label className="touch-season-picker"><select aria-label={t('Season')} value={selection.season || ''}
                                                           disabled={busy} onChange={event => chooseSeason(event.target.value)}>
              {item.seasons.map(s => <option key={s.id}
                                              value={s.id}>{t('Season {season}', {season: s.id})}</option>)}</select><ChevronDown
              size={18} aria-hidden="true"/></label>) :
          <div className="chip-row" data-focus-group={`detail-seasons-${item.id}`}
               data-focus-axis="row">{item.seasons?.map(s => <TVButton key={s.id} id={`season-${s.id}`}
                                                                       aria-pressed={s.id === selection.season}
                                                                       className={s.id === selection.season ? 'active' : ''}
                                                                       disabled={busy} onClick={() => chooseSeason(s.id)}>
            {t('Season {season}', {season: s.id})}</TVButton>)}</div>}</>
      </div>
      {busy ? <div className="episode-loading"><LoaderCircle className="spinner"
                                                             size={19}/><span>{t('Loading episodes')}</span>
      </div> : !season?.episodes.length ?
        <p className="episode-empty">{t('Episodes are not available for this audio choice.')}</p> :
        <div ref={episodeTrack} className="episode-track" data-focus-group={`detail-episodes-${item.id}`}
             data-focus-axis="row">{season?.episodes.map(e => {
          const thumbnail = episodeArtwork?.get(e.id);
          const image = thumbnail || seriesArtwork;
          const r = history.find(entry => episodeKey(entry.item, entry) === episodeKey(item, {
            season: e.season,
            episode: e.id
          })), selected = selection.season === e.season && selection.episode === e.id;
          const marker = episodeStatus(e.season, e.id);
          const inferred = marker === true;
          const hasLocalProgress = r && (r.completed || r.position > 0);
          const watchedWithoutProgress = marker && !hasLocalProgress;
          const progressWidth = watchedWithoutProgress || r?.completed ? 100 :
            r?.duration ? Math.min(100, r.position / r.duration * 100) : 0;
          const status = marker || (r && r.position >= 1 ? r.duration ? t('Continue at {time} of {duration}', {
            time: clock(r.position),
            duration: clock(r.duration)
          }) : t('Continue at {time}', {time: clock(r.position)}) : '');
          const action = r && r.position >= 1 && !r.completed ? t('Continue season {season}, episode {episode} at {time}', {
            season: e.season,
            episode: e.id,
            time: clock(r.position)
          }) : t('Play season {season}, episode {episode}: {title}', {
            season: e.season,
            episode: e.id,
            title: e.title || t('episode {episode}', {episode: e.id})
          });
          return <button key={`${e.season}-${e.id}`} data-focus-id={`episode-${e.season}-${e.id}`}
                         aria-label={marker ? (inferred ? t('Watched') : marker) + ', ' + action : action}
                         aria-pressed={selected} disabled={busy}
                         className={`episode-card ${selected ? 'active' : ''} ${r && r.position >= 1 && !r.completed ? 'in-progress' : ''}`}
                         onClick={() => {
                           manualSelection.current = true;
                           selectedBySeason.current.set(e.season, e.id);
                           const next = {...selection, season: e.season, episode: e.id};
                           setSelection(next);
                           start(item, next);
                         }}>
            <div className="episode-art">{marker && !watchedWithoutProgress &&
              <span aria-hidden="true" className={inferred ? "watched-check inferred" : "watched-check"}><Check
                size={17} strokeWidth={3}/></span>}{image &&
              <img key={image} src={image} loading="lazy" decoding="async" fetchPriority="low" alt=""
                   onError={thumbnail && seriesArtwork && thumbnail !== seriesArtwork ? event => {
                     const img = event.currentTarget;
                     if (img.getAttribute('src') === thumbnail) img.src = seriesArtwork;
                   } : undefined}/>}<span
              className="episode-number">{e.id.padStart(2, '0')}</span>{(r || watchedWithoutProgress) &&
              <div className="watch-progress"><span style={{width: `${progressWidth}%`}}/>{!watchedWithoutProgress && r?.progress ?
                <span className="progress-text">{Math.round(r.progress)}%</span> : null}</div>}</div>
            <div className="episode-copy">
              <strong>{e.title || t('Episode {episode}', {episode: e.id})}</strong>{status && <span>{status}</span>}
            </div>
          </button>;
        })}</div>}
    </section>;
  const formatLabel = item.isSeries ? t('Series') : item.kind === 'anime' ? t('Anime film') : item.kind === 'animation' ? t('Animated film') : t('Film');
  const resumePercent = record?.duration ? Math.min(100, Math.max(0, position / record.duration * 100)) : 0;
  const detailFacts: Array<[string, string]> = [
    [t('Format'), formatLabel],
    ...(item.year ? [[t('Year'), String(item.year)] as [string, string]] : []),
    ...(item.genre ? [[t('Genre'), item.genre] as [string, string]] : []),
    ...(item.isSeries && item.seasons?.length ? [[t('Seasons'), String(item.seasons.length)] as [string, string]] : []),
    ...(!item.isSeries && item.duration ? [[t('Runtime'), tn(item.duration, '{n} minute', '{n} minutes')] as [string, string]] : [])
  ];
  const informationFacts = Object.entries(item.information || {}).filter(([label]) => !['Рейтинги', 'Жанр', 'Ratings', 'Genre', 'IMDb rating'].includes(label));
  const relatedGroups = [...(item.collections?.length ? ['detail-more-collections'] : []), ...(item.franchise?.length ? ['detail-more-franchise'] : []), ...(item.rankings?.length ? ['detail-more-rankings'] : [])];
  const nextDetailsGroup = (group: string) => relatedGroups[relatedGroups.indexOf(group) + 1] || 'detail-more-footer';
  const previousDetailsGroup = (group: string) => relatedGroups[relatedGroups.indexOf(group) - 1] || 'detail-more-facts';
  const description = item.synopsis || t('Choose your audio and start watching.');
  const closeMore = () => {
    setMoreOpen(false);
    setTimeout(() => focus('detail-more-open'), 30);
  };
  return <div className="detail-screen">
    <section className="detail-hero" data-focus-context="true" data-focus-top="true">
      <img className="hero-art" src={item.backdrop || item.poster} decoding="async" fetchPriority="high" alt=""/>
      <div className="hero-shade"/>
      <div className="detail-content">
        <TVButton id="detail-back" className="back-button" onClick={onBack}><ChevronLeft size={20}/>{t('Back')}
        </TVButton>
        <h1>{item.title}</h1>
        {item.originalTitle && <p className="original-title">{item.originalTitle}</p>}
        <div className="hero-meta">
          <span className="title-format">{item.isSeries ? <Tv size={16}/> : <Film size={16}/>} {formatLabel}</span>
          {item.year && <span>{item.year}</span>}
          {item.genre && <span>{item.genre.split(',').slice(0, 2).join(', ')}</span>}
          {item.isSeries && item.seasons?.length ?
            <span>{tn(item.seasons.length, '{n} season', '{n} seasons')}</span> : !item.isSeries && item.duration ?
              <span>{t('{n} min', {n: item.duration})}</span> : null}
          {item.rating && <span className="rating">IMDb {item.rating}</span>}
        </div>
        <div className="action-row" data-focus-group={`detail-actions-${item.id}`} data-focus-axis="row"
             data-focus-down="detail-description">
          <TVButton id="detail-play" className="primary" aria-label={hasResume ? continueLabel : undefined}
                    data-focus-default="true" disabled={busy || starting || !playable}
                    onClick={() => start(item, selection)}>{busy || starting ?
            <LoaderCircle className="spinner" size={20}/> : <Play fill="currentColor"
                                                                  size={20}/>}{busy ? t('Loading details') : !playable ? t('Not available') : hasResume ? t('Continue') : record?.completed ? t('Watch again') : t('Play')}</TVButton>
          <TVButton id="detail-save" disabled={removing} onClick={() => {
            if (favorite) void removeFromWatchLater();
            else save(item);
          }}>{favorite ? <Trash2 aria-hidden="true"/> : <Plus aria-hidden="true"/>}
            {favorite ? t('Remove from Watch Later') : t('Add to watchlist')}</TVButton>
          {!favorite && !removed && settings.mode === 'live' && item.page && !item.stream &&
            <TVButton id="detail-remove-watch-later" disabled={removing} aria-label={t('Remove from Watch Later')}
                      title={t('Remove from Watch Later')} onClick={() => void removeFromWatchLater()}>
              <Trash2 aria-hidden="true"/>
            </TVButton>}
          {canDownload && <TVButton id="detail-download" disabled={busy || !playable}
                                    onClick={() => download(item, selection)}><DownloadIcon/>{t('Download')}</TVButton>}
          {hasResume && <TVButton id="detail-restart" aria-label={t('Start from the beginning')} disabled={busy}
                                  onClick={() => start(item, selection, true)}><RotateCcw size={19}/></TVButton>}
          <TVButton id="detail-more-open" onClick={() => setMoreOpen(true)}><Info size={19}/>{t('More details')}
          </TVButton>
        </div>
        {hasResume && <div className="resume-status"><p className="resume-caption"><Clock3
          size={16}/><span>{selection.season ? t('Season {season}, episode {episode}', {
          season: selection.season,
          episode: selection.episode || ''
        }) : t('Saved position')}</span><strong>{record?.duration ? t('{time} of {duration}', {
          time: clock(position),
          duration: clock(record.duration)
        }) : clock(position)}</strong></p>{record?.duration && record.duration > 0 &&
          <div className="resume-progress" aria-hidden="true"><span style={{width: `${resumePercent}%`}}/></div>}</div>}
        {!hasResume && !record?.completed && !websiteRecord?.watched && historyInfo &&
          <div className="resume-status"><p className="resume-caption"><Clock3 size={16}/><span>{historyInfo}</span></p></div>}
        <p className="hero-description" tabIndex={isTouch ? undefined : 0}
           data-focus-id="detail-description" data-focus-group="detail-description" data-focus-context="true"
           data-focus-down={item.isSeries ? `detail-episodes-${item.id}` : `detail-audio-${item.id}`}>{description}</p>
      </div>
    </section>
    <div className="detail-body">
      {item.isSeries ? episodeSection : audioSection}
      {item.isSeries && audioSection}
      {tabs.length > 0 &&
        <div className="detail-tabs chip-row">{tabs.map(name => <TVButton key={name} id={`detail-tab-${name}`}
                                                                          className={tab === name ? 'active' : ''}
                                                                          onClick={() => setTab(name)}>{({
          Cast: t('Cast'),
          Schedule: t('Schedule'),
          Comments: t('Comments')
        } as Record<string, string>)[name]}</TVButton>)}</div>}
      {tab === 'Cast' && <section className="detail-section" data-focus-context="true"><h2>{t('Cast and crew')}</h2>
        <div className="people-track">{[...(item.directors || []), ...(item.actors || [])].map((p, i) => <button
          key={`${p.url}-${i}`} data-focus-id={`person-${i}`} className="person-card"
          onClick={() => go({type: 'person', url: p.url})}>{p.image ?
          <img src={p.image} loading="lazy" decoding="async" fetchPriority="low" alt=""/> : <CircleUserRound
            size={64}/>}<strong>{p.name}</strong><span>{item.directors?.some(d => d.url === p.url) ? t('Director') : t('Cast')}</span>
        </button>)}</div>
      </section>}
      {tab === 'Schedule' && item.schedule?.map((s, i) => <section key={i} className="detail-section"
                                                                   data-focus-context="true"
                                                                   data-focus-group={`schedule-${i}`}
                                                                   data-focus-axis="column">
        <h2>{s.title || t('Release schedule')}</h2>
        <table className="schedule-table">
          <thead>
          <tr>
            <th>{t('Episode')}</th>
            <th>{t('Title')}</th>
            <th>{t('Release date')}</th>
          </tr>
          </thead>
          <tbody>{s.rows.map((r, j) => <tr key={j} tabIndex={0} data-focus-id={`schedule-${i}-${j}`}>
            <td>{r.episode}{r.seasonId && r.episodeId && episodeStatus(r.seasonId, r.episodeId) &&
              <Check className="schedule-watched" size={18} aria-label={String(episodeStatus(r.seasonId, r.episodeId))}
                     strokeWidth={watchedEpisodes.has(markerKey(r.seasonId, r.episodeId)) ? 3 : 1.5}/>}</td>
            <td>{r.title}</td>
            <td>{r.date}</td>
          </tr>)}</tbody>
        </table>
      </section>)}
      {tab === 'Comments' && <section className="detail-section" data-focus-context="true">
        <h2>{t('Comments')}</h2>{commentsBusy && !comments.length ? <Loading/> : !comments.length ?
        <p className="secondary">{t('No comments available for this title.')}</p> :
        <div className="comment-list">{comments.map(c => <article key={c.id} tabIndex={0}
                                                                  data-focus-id={`comment-${c.id}`} className="comment"
                                                                  style={{marginLeft: Math.min(c.indent, 3) * 24}}>
          <header><strong>{c.author}</strong><span>{c.date}</span></header>
          <p>{c.text}</p>
          <span>{c.likes ? /^\d+$/.test(c.likes) ? tn(Number(c.likes), '{n} like', '{n} likes') : t('{likes} likes', {likes: c.likes}) : ''}</span>
        </article>)}</div>}{commentsMore && <TVButton id="comments-more" onClick={async () => {
        setCommentsBusy(true);
        try {
          const d = await source.comments(item, commentPage + 1);
          setComments(c => [...c, ...d.comments.filter(n => !c.some(r => r.id === n.id))]);
          setCommentPage(p => p + 1);
          setCommentsMore(d.hasNext && d.comments.length > 0);
        } catch (e) {
          report(e);
        } finally {
          setCommentsBusy(false);
        }
      }}>{t('More comments')}</TVButton>}</section>}
    </div>
    {moreOpen && <div className="modal-backdrop detail-more-backdrop">
      <section className="modal detail-more-modal" data-focus-scope="active" role="dialog" aria-modal="true"
               aria-labelledby="detail-more-title">
        <header className="detail-more-header">
          <div><p className="eyebrow">{t('Title details')}</p><h2
            id="detail-more-title">{item.title}</h2>{item.originalTitle &&
            <p className="detail-more-original">{item.originalTitle}</p>}</div>
        </header>
        <div className="detail-more-layout">
          <section className="detail-more-summary" tabIndex={0} data-focus-id="detail-more-overview"
                   data-focus-default="true" data-focus-group="detail-more-overview" data-focus-axis="column"
                   data-focus-pan="true" data-focus-right-id="detail-fact-0" data-focus-down-id="detail-more-done"
                   aria-label={t('Overview')}><h3>{t('Overview')}</h3>
            <p>{item.synopsis || t('No description is available for this title.')}</p></section>
          <div className="detail-more-scroll" data-focus-scroll="true" data-focus-context="true"
               aria-label={t('Title information')}>
            {!!item.ratings?.length && <section className="detail-more-ratings"><h3>{t('Ratings')}</h3>
              <div className="ratings-row">{item.ratings.map(r => <span
                key={r.name}>{r.name}{' '}<strong>{r.value}</strong></span>)}</div>
            </section>}
            <section><h3>{t('Details')}</h3>
              <div className="detail-facts" data-focus-group="detail-more-facts" data-focus-axis="column"
                   data-focus-down={relatedGroups[0] || 'detail-more-footer'}>{detailFacts.map(([label, value], i) =>
                <div key={label} tabIndex={0} data-focus-id={`detail-fact-${i}`}
                     data-focus-left-id="detail-more-overview"><span>{label}</span><strong>{value}</strong>
                </div>)}{informationFacts.map(([label, value], i) => <div key={label} tabIndex={0}
                                                                          data-focus-id={`detail-info-${i}`}
                                                                          data-focus-left-id="detail-more-overview">
                <span>{label}</span><strong>{value}</strong></div>)}</div>
            </section>
            {!!item.collections?.length && <section className="detail-more-related"><h3>{t('Collections')}</h3>
              <div className="chip-row wrap" data-focus-group="detail-more-collections" data-focus-axis="grid"
                   data-focus-left="detail-more-overview"
                   data-focus-up={previousDetailsGroup('detail-more-collections')}
                   data-focus-down={nextDetailsGroup('detail-more-collections')}>{item.collections.map((link, i) =>
                <TVButton key={link.url} id={`detail-collection-${i}`} onClick={() => go({
                  type: 'browse',
                  path: link.url,
                  name: link.name
                })}>{link.name}</TVButton>)}</div>
            </section>}
            {!!item.franchise?.length &&
              <section className="detail-more-related"><h3>{item.franchiseTitle || t('More in this story')}</h3>
                <div className="chip-row wrap" data-focus-group="detail-more-franchise" data-focus-axis="grid"
                     data-focus-left="detail-more-overview"
                     data-focus-up={previousDetailsGroup('detail-more-franchise')}
                     data-focus-down={nextDetailsGroup('detail-more-franchise')}>{item.franchise.map((link, i) =>
                  <TVButton key={link.url} id={`franchise-${i}`} onClick={() => open({
                    id: new URL(link.url).pathname.match(/\/(\d+)-/)?.[1] || link.url,
                    title: link.name,
                    kind: item.kind,
                    page: link.url,
                    genre: '',
                    synopsis: ''
                  })}>{link.name}</TVButton>)}</div>
              </section>}
            {!!item.rankings?.length && <section className="detail-more-related"><h3>{t('Featured lists')}</h3>
              <div className="chip-row wrap" data-focus-group="detail-more-rankings" data-focus-axis="grid"
                   data-focus-left="detail-more-overview" data-focus-up={previousDetailsGroup('detail-more-rankings')}
                   data-focus-down={nextDetailsGroup('detail-more-rankings')}>{item.rankings.map((link, i) => <TVButton
                key={link.url} id={`ranking-${i}`}
                onClick={() => go({type: 'browse', path: link.url, name: link.name})}>{link.name}</TVButton>)}</div>
            </section>}
          </div>
        </div>
        <footer className="detail-more-footer" data-focus-group="detail-more-footer" data-focus-axis="row"
                data-focus-up={relatedGroups.at(-1) || 'detail-more-facts'}><TVButton id="detail-more-done"
                                                                                      onClick={closeMore}>{t('Done')}</TVButton>
        </footer>
      </section>
    </div>}
  </div>;
}
