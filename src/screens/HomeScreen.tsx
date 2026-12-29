import { useEffect, useState } from 'react';
import { Play, Shapes } from 'lucide-react';
import type { Catalogue, Item, WatchRecord } from '../core/types/types.ts';
import { t } from '../core/i18n';
import { mergeContinueWatching } from '../core/continueWatching';
import { Row } from '../components/Cards';
import { genreArtwork, uniqueCategories } from '../core/categories';
import { TVButton } from '../components/TVButton';
import { useInitialFocus } from '../hooks/useInitialFocus';
import type { PageProps, WebsiteView } from './types';
import { catalogueModeItem } from './catalogueModeItem';
import { PageTitle } from '../components/PageTitle';
import { Loading } from '../components/Loading';

export function HomeScreen({
                      website,
                      source,
                      visible,
                      report,
                      open,
                      go,
                      settings,
                      history,
                      favorites,
                      onContentSettled
                    }: PageProps & {
  website: WebsiteView;
  history: WatchRecord[];
  favorites: Item[];
  onContentSettled: () => void
}) {
  const [catalogue, setCatalogue] = useState<Catalogue>(), [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setCatalogue(undefined);
    source.catalogue().then(async data => ({...data, items: await visible(data.items)})).then(async data => {
      if (active) {
        setCatalogue(data);
        onContentSettled();
      }
      if (data.items[0]?.page) try {
        const featured = await source.details(data.items[0]);
        if (active) setCatalogue({...data, items: [featured, ...data.items.slice(1)]});
      } catch {/* The catalogue remains available if featured details fail. */
      }
    }).catch(e => {
      if (active) {
        setFailed(true);
        onContentSettled();
        report(e);
      }
    });
    return () => {
      active = false;
    };
  }, [source, visible, retry]);
  const {rows} = website;
  const saved = favorites.filter(i => catalogueModeItem(i, settings.mode));
  const continuing = mergeContinueWatching(history.filter(r => catalogueModeItem(r.item, settings.mode)), rows);
  const kept = new Set([...continuing.map(r => r.item.id), ...saved.map(i => i.id)]);
  const hero = catalogue?.items.find(i => !kept.has(i.id)) || catalogue?.items[0];
  const discover = catalogue?.items.filter(i => i.id !== hero?.id && !kept.has(i.id)) || [],
    eveningCount = discover.length > 20 ? 10 : 6,
    watchlist = saved.filter(i => !continuing.some(r => r.item.id === i.id));
  useInitialFocus(Boolean(hero), 'hero-play');
  return <div className="home-screen">
    {hero ? <section className="hero" data-focus-context="true" data-focus-top="true"><img className="hero-art"
                                                                                           src={hero.backdrop || hero.poster}
                                                                                           decoding="async"
                                                                                           fetchPriority="high" alt=""/>
      <div className="hero-shade"/>
      <div className="hero-content">{settings.mode === 'demo' && <p className="eyebrow">{t('Preview catalogue')}</p>}
        <h1>{hero.title}</h1>
        <div className="hero-meta">
          <span>{hero.year}</span><span>{hero.genre.split(',')[0]}</span><span>{hero.kind === 'series' ? t('Series') : t('Film')}</span>
        </div>
        {hero.synopsis && <p className="hero-description">{hero.synopsis}</p>}
        <div className="action-row" data-focus-group="hero" data-focus-axis="row"><TVButton id="hero-play"
                                                                                            className="primary"
                                                                                            data-focus-default="true"
                                                                                            onClick={() => open(hero)}><Play
          fill="currentColor" size={19}/>{t('View title')}</TVButton></div>
      </div>
    </section> : <div className="hero-placeholder"><PageTitle title={t('Home')}/>{!failed ? <Loading/> :
      <div className="action-row"><TVButton id="home-retry" data-focus-default="true"
                                            onClick={() => setRetry(r => r + 1)}>{t('Retry catalogue')}</TVButton><TVButton
        id="home-settings" onClick={() => go({type: 'settings'})}>{t('Open Settings')}</TVButton></div>}</div>}
    <div className="home-shelves">
      {!!continuing.length &&
        <Row title={t('Continue watching')} items={continuing.map(r => r.item)} progress={continuing} onOpen={open}
             prefix="continue"/>}
      {catalogue && <><Row title={t('Worth your evening')} items={discover.slice(0, eveningCount)} onOpen={open} poster
                           prefix="evening"/>
        <Row title={t('More to discover')} items={discover.slice(eveningCount, eveningCount + 10)} onOpen={open}
             prefix="discover"/>
        {!!watchlist.length &&
          <Row title={t('Your watchlist')} items={watchlist} onOpen={open} poster prefix="watchlist"/>}
        <section className="shelf" data-focus-context="true" data-focus-scroll-bias="36">
          <div className="shelf-title"><h2>{t('Browse by mood')}</h2></div>
          <div className="genre-track" data-focus-group="moods" data-focus-axis="row"><TVButton id="genres-all"
                                                                                                className="genre-tile genre-all"
                                                                                                onClick={() => go({type: 'categories'})}><Shapes
            size={32}/><span>{t('All categories')}</span></TVButton>{uniqueCategories(catalogue.categories).slice(0, 12).map((c, i) => {
            const artwork = genreArtwork(c);
            return <TVButton id={`genre-${i}`} key={c.url} className="genre-tile"
                             onClick={() => go({type: 'browse', path: c.url, name: c.name})}>{artwork &&
              <img src={artwork} loading="lazy" decoding="async" fetchPriority="low"
                   alt=""/>}<span>{c.name}</span></TVButton>;
          })}</div>
        </section>
      </>}
    </div>
  </div>;
}
