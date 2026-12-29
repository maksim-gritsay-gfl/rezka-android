import { useEffect, useState } from 'react';
import { LoaderCircle, Search, X } from 'lucide-react';
import type { Catalogue } from '../core/types/types.ts';
import { t } from '../core/i18n';
import { focus } from '../core/focus';
import { isTouch } from '../core/device';
import { Card } from '../components/Cards';
import { TVButton } from '../components/TVButton';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import type { PageProps } from './types';
import { PageTitle } from '../components/PageTitle';
import { Loading } from '../components/Loading';
import { Empty } from '../components/Empty';

export function SearchScreen({source, visible, report, open}: PageProps) {
  const [query, setQuery] = useState(''), [data, setData] = useState<Catalogue>(), [busy, setBusy] = useState(false), [page, setPage] = useState(1), [cyrillic, setCyrillic] = useState(false);
  useEffect(() => {
    let active = true;
    setPage(1);
    setData(undefined);
    setBusy(true);
    const timer = setTimeout(() => {
      (query.trim() ? source.search(query) : source.catalogue()).then(async d => ({
        ...d,
        items: await visible(d.items)
      })).then(d => {
        if (active) setData(d);
      }).catch(e => {
        if (active) report(e);
      }).finally(() => {
        if (active) setBusy(false);
      });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, source, visible]);
  const more = async () => {
    if (busy || !data?.hasNext) return;
    setBusy(true);
    try {
      const d = await (query.trim() ? source.search(query, page + 1) : source.catalogue(undefined, page + 1));
      d.items = await visible(d.items);
      setData(p => ({
        ...d,
        items: [...(p?.items || []), ...d.items.filter(i => !p?.items.some(j => j.id === i.id))],
        hasNext: d.items.some(i => !p?.items.some(j => j.id === i.id)) ? d.hasNext : false
      }));
      setPage(page + 1);
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  };
  const sentinel = useInfiniteScroll(Boolean(data?.hasNext) && !busy, more);
  const showTitles = () => {
    const first = data?.items[0];
    if (first) focus(`search-${first.id}`);
  };
  const letters = (cyrillic ? 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ0123456789' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789').split('');
  return <div className="page search-page"><PageTitle title={t('Search')}/>
    <div className="search-layout">
      <section className="search-controls" data-focus-context="true"><label className="search-field"><Search size={25}/><input
        data-focus-id="search-input" value={query} onChange={e => setQuery(e.target.value)}
        aria-label={t('Search titles')} placeholder={t('Search titles')} type={isTouch ? 'search' : 'text'}
        enterKeyHint="search" autoComplete="off" onKeyDown={e => {
        if (isTouch && e.key === 'Enter') e.currentTarget.blur();
      }}/>{isTouch && busy && <LoaderCircle className="spinner search-busy" size={20}
                                            aria-label={t('Searching titles')}/>}{isTouch && query && !busy &&
        <button className="search-clear" aria-label={t('Clear search')} onClick={() => setQuery('')}><X size={20}/>
        </button>}</label>
        <div className="keyboard-mode"><TVButton id="keyboard-latin" className={!cyrillic ? 'active' : ''}
                                                 onClick={() => setCyrillic(false)}>ABC</TVButton><TVButton
          id="keyboard-cyrillic" className={cyrillic ? 'active' : ''} onClick={() => setCyrillic(true)}>АБВ</TVButton>
        </div>
        <div className={`tv-keyboard${cyrillic ? ' keyboard-cyrillic' : ''}`} data-focus-group="search-keyboard"
             data-focus-axis="grid" data-focus-down="search-actions" data-focus-right="search"
             data-focus-wrap="false">{letters.map(letter => <TVButton id={`key-${letter}`} key={letter}
                                                                      onClick={() => setQuery(q => q + letter)}>{letter.toLowerCase()}</TVButton>)}</div>
        <div className="keyboard-actions" data-focus-group="search-actions" data-focus-axis="row"><TVButton
          id="key-space" onClick={() => setQuery(q => q + ' ')}>{t('Space')}</TVButton><TVButton id="key-delete"
                                                                                                 onClick={() => setQuery(q => q.slice(0, -1))}>{t('Delete')}</TVButton><TVButton
          id="key-clear" onClick={() => setQuery('')}>{t('Clear')}</TVButton><TVButton id="search-show-titles"
                                                                                       disabled={!data?.items.length}
                                                                                       onClick={showTitles}>{t('Show titles')}</TVButton>
        </div>
      </section>
      <section className="search-results" data-focus-context="true">
        <h2>{query ? t('Search results') : t('Explore')}</h2>{busy && !data ? <Loading/> : data?.items.length ?
        <div className="media-grid" data-focus-group="search" data-focus-axis="grid" data-focus-up="search-keyboard"
             data-focus-left="search-keyboard" data-focus-wrap="false">{data.items.map(item => <Card key={item.id}
                                                                                                     item={item}
                                                                                                     id={`search-${item.id}`}
                                                                                                     onOpen={() => open(item)}
                                                                                                     poster/>)}</div> :
        <Empty title={t('No titles found')} caption={t('Try a different name or a shorter search.')}/>}{data?.hasNext &&
        <div ref={sentinel} className="infinite-sentinel" aria-hidden="true">{busy &&
          <LoaderCircle className="spinner" size={18}/>}</div>}</section>
    </div>
  </div>;
}
