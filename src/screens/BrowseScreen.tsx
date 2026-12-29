import { useEffect, useState } from 'react';
import { Check, LoaderCircle, Shapes, SlidersHorizontal, X } from 'lucide-react';
import type { Catalogue, Kind, Link } from '../core/types/types.ts';
import { t } from '../core/i18n';
import { focus } from '../core/focus';
import { Card } from '../components/Cards';
import { categoryPaths, categoryRoot, categorySlug, kindLabel, kinds, uniqueCategories } from '../core/categories';
import { TVButton } from '../components/TVButton';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import type { PageProps, Route } from './types';
import { PageTitle } from '../components/PageTitle';
import { Loading } from '../components/Loading';
import { Empty } from '../components/Empty';

const browseQueries = new Map<string, { data: Catalogue; page: number }>();

const browseViews = new Map<string, { root: string; genre: string; sort: string; data?: Catalogue; page: number }>();

export function clearBrowseViews() {
  browseViews.clear();
}

export function BrowseScreen({source, visible, report, open, route}: PageProps & { route: Route }) {
  const viewKey = `${source.settings.mode}:${source.settings.mirror}:${route.path || ''}:${route.categoryKind || ''}`,
    saved = browseViews.get(viewKey),
    initialGenre = route.path && categoryRoot(route.path) && categorySlug(route.path) !== categoryRoot(route.path) ? categorySlug(route.path) : '',
    kindRoot: Record<Kind, string> = {movie: 'films', series: 'series', animation: 'cartoons', anime: 'animation'};
  const initialRoot = route.categoryKind ? `${kindRoot[route.categoryKind]}/` : !initialGenre && categoryRoot(route.path || '') ? `${categoryRoot(route.path!)}/` : '';
  const [root, setRoot] = useState(saved?.root ?? initialRoot), [genre, setGenre] = useState(saved?.genre ?? initialGenre), [sort, setSort] = useState(saved?.sort || 'last'), [data, setData] = useState<Catalogue | undefined>(saved?.data), [page, setPage] = useState(saved?.page || 1), [busy, setBusy] = useState(false), [categories, setCategories] = useState<Link[]>(saved?.data?.categories || []), [picker, setPicker] = useState<'genre' | 'sort'>();
  const collection = route.path && !categoryRoot(route.path) ? route.path : undefined;
  const memory = `browse-${root}-${genre}-${sort}`,
    genreName = uniqueCategories(categories).find(c => categorySlug(c.url) === genre)?.name || route.name || t('Genre');
  const request = async (number: number) => {
    const links = categories.length ? categories : (await source.catalogue()).categories;
    if (!categories.length) setCategories(links);
    const paths = collection && root === '' && !genre ? [collection] : categoryPaths(links, genre, root);
    if (!paths.length) return {items: [], categories: links as Catalogue['categories'], hasNext: false} as Catalogue;
    const results = await Promise.all(paths.map(path => source.catalogue(path, number, sort)));
    const items = results.flatMap(r => r.items).filter((i, index, all) => all.findIndex(n => n.id === i.id) === index);
    return {
      items: await visible(items),
      categories: links as Catalogue['categories'],
      hasNext: results.some(r => r.hasNext)
    };
  };
  useEffect(() => {
    let active = true;
    const cached = browseQueries.get(`${viewKey}:${memory}`);
    setData(cached?.data);
    setPage(cached?.page || 1);
    if (cached) {
      setBusy(false);
      return;
    }
    setBusy(true);
    request(1).then(d => {
      if (active) {
        browseQueries.set(`${viewKey}:${memory}`, {data: d, page: 1});
        setData(d);
        setPage(1);
      }
    }).catch(e => {
      if (active) report(e);
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => {
      active = false;
    };
  }, [source, visible, root, genre, sort]);
  useEffect(() => {
    browseViews.set(viewKey, {root, genre, sort, data, page});
  }, [viewKey, root, genre, sort, data, page]);
  useEffect(() => {
    if (picker) {
      setTimeout(() => focus(picker === 'genre' ? `choose-genre-${genre || 'all'}` : `choose-sort-${sort}`), 30);
    }
  }, [picker]);
  useEffect(() => {
    if (!picker) return;
    const handler = (event: KeyboardEvent) => {
      if (['Escape', 'BrowserBack', 'GoBack'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        const id = picker === 'genre' ? 'browse-genres' : 'browse-sort';
        setPicker(undefined);
        setTimeout(() => focus(id), 30);
      }
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [picker]);
  const closePicker = () => {
    const id = picker === 'genre' ? 'browse-genres' : 'browse-sort';
    setPicker(undefined);
    setTimeout(() => focus(id), 30);
  };
  const more = async () => {
    if (busy || !data?.hasNext) return;
    setBusy(true);
    try {
      const d = await request(page + 1);
      setData(p => {
        const added = d.items.filter(i => !p?.items.some(j => j.id === i.id)),
          next = {...d, items: [...(p?.items || []), ...added], hasNext: added.length ? d.hasNext : false};
        browseQueries.set(`${viewKey}:${memory}`, {data: next, page: page + 1});
        return next;
      });
      setPage(page + 1);
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  };
  const sentinel = useInfiniteScroll(Boolean(data?.hasNext) && !busy && !picker, more);
  return <div className="page browse-page"><PageTitle
    title={collection ? route.name || t('Catalogue') : t('Catalogue')}/>
    <div className="browse-controls" data-focus-context="true" data-focus-top="true">
      <div className="browse-toolbar chip-row" data-focus-group="browse-filters" data-focus-axis="row"
           data-focus-down="grid">{kinds.map(([path, name]) => <TVButton key={path} id={`kind-${name}`}
                                                                         aria-pressed={root === path}
                                                                         className={root === path ? 'active' : ''}
                                                                         onClick={() => setRoot(path)}>{kindLabel(path)}</TVButton>)}<TVButton
        id="browse-genres" className={genre ? 'active filter-button' : 'filter-button'}
        onClick={() => setPicker('genre')}><Shapes size={18}/>{genre ? genreName : t('Genres')}</TVButton><TVButton
        id="browse-sort" className="filter-button" onClick={() => setPicker('sort')}><SlidersHorizontal size={18}/>{({
        last: t('Latest'),
        popular: t('Popular'),
        watching: t('Watching now')
      } as Record<string, string>)[sort]}</TVButton></div>
    </div>
    <div data-focus-memory={memory}>{busy && !data ? <Loading/> : data?.items.length ?
      <div className="media-grid" data-focus-group="grid" data-focus-axis="grid" data-focus-memory={memory}
           data-focus-up="browse-filters">{data.items.map(item => <Card key={item.id} item={item} id={`grid-${item.id}`}
                                                                        onOpen={() => open(item)} poster/>)}</div> :
      <Empty title={t('No titles to show')} caption={t('Try another genre or content type.')}/>}</div>
    {data?.hasNext && <div ref={sentinel} className="infinite-sentinel" aria-hidden="true">{busy &&
      <LoaderCircle className="spinner" size={18}/>}</div>}
    {picker && <div className="modal-backdrop">
      <section className="modal filter-modal" data-focus-scope="active" role="dialog" aria-modal="true">
        <div className="picker-heading"><h2>{picker === 'genre' ? t('Genres') : t('Sort titles')}</h2><TVButton
          id="picker-close" onClick={closePicker} aria-label={t('Close')}><X size={20}/></TVButton></div>
        <div className="picker-grid" data-focus-group="picker" data-focus-axis="grid">{(picker === 'genre' ? [{
          name: t('All genres'),
          url: ''
        }, ...uniqueCategories(categories)] : [{name: t('Latest'), url: 'last'}, {
          name: t('Popular'),
          url: 'popular'
        }, {name: t('Watching now'), url: 'watching'}]).map(c => {
          const value = picker === 'genre' ? categorySlug(c.url) : c.url,
            selected = picker === 'genre' ? genre === value : sort === value;
          return <TVButton id={`choose-${picker}-${value || 'all'}`} key={value} className={selected ? 'active' : ''}
                           aria-pressed={selected} onClick={() => {
            if (picker === 'genre') setGenre(value); else setSort(value);
            closePicker();
          }}>{c.name}{selected && <Check size={18}/>}</TVButton>;
        })}</div>
      </section>
    </div>}
  </div>;
}
