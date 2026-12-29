import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { Collection } from '../core/types/types.ts';
import { t, tn } from '../core/i18n';
import { TVButton } from '../components/TVButton';
import {
  collectionLabel,
  collectionSortLabel,
  collectionSorts,
  loadCollectionSort,
  sortCollections,
  type CollectionSort
} from '../core/collections';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { useInitialFocus } from '../hooks/useInitialFocus';
import type { PageProps } from './types';
import { PageTitle } from '../components/PageTitle';

const collectionLimits = new Map<CollectionSort, number>();

export function CollectionsScreen({source, report, go}: PageProps) {
  const [items, setItems] = useState<Collection[]>(), [sort, setSort] = useState<CollectionSort>(loadCollectionSort), [limit, setLimit] = useState(() => collectionLimits.get(loadCollectionSort()) || 36), [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    source.collectionIndex().then(data => {
      if (active) setItems(data);
    }).catch(error => {
      if (active) {
        setFailed(true);
        report(error);
      }
    });
    return () => {
      active = false;
    };
  }, [source, retry, report]);
  const ordered = useMemo(() => sortCollections(items || [], sort), [items, sort]);
  useEffect(() => {
    collectionLimits.set(sort, limit);
  }, [sort, limit]);
  const chooseSort = (value: CollectionSort) => {
    setSort(value);
    setLimit(collectionLimits.get(value) || 36);
    try {
      localStorage.setItem('rezka.collections.sort', value);
    } catch {
    }
  };
  const loadMore = () => setLimit(value => Math.min(value + 36, ordered.length));
  const sentinel = useInfiniteScroll(Boolean(items && limit < ordered.length), loadMore);
  useInitialFocus(Boolean(items?.length), 'collection-0');
  return <div className="page collections-page"><PageTitle title={t('Collections')}/>
    <div className="collections-toolbar" data-focus-context="true" data-focus-top="true">
      <div className="chip-row" data-focus-group="collection-sorts" data-focus-axis="row"
           data-focus-down="collections-grid">{collectionSorts.map(option => <TVButton key={option.id}
                                                                                       id={`collection-sort-${option.id}`}
                                                                                       className={sort === option.id ? 'active' : ''}
                                                                                       aria-pressed={sort === option.id}
                                                                                       onClick={() => chooseSort(option.id)}>{collectionSortLabel(option.id)}</TVButton>)}</div>
      {items && <span className="collection-total">{tn(items.length, '{n} collection', '{n} collections')}</span>}</div>
    {!items ? (failed ?
        <TVButton id="collections-retry" onClick={() => setRetry(r => r + 1)}>{t('Retry collections')}</TVButton> :
        <div className="loading"><LoaderCircle className="spinner"/><span>{t('Loading collections')}</span></div>) :
      <div className="collection-grid" data-focus-group="collections-grid" data-focus-axis="grid"
           data-focus-up="collection-sorts" data-focus-memory={sort}>{ordered.slice(0, limit).map((collection, index) =>
        <button key={collection.url} className="collection-card" data-focus-id={`collection-${index}`}
                onClick={() => go({type: 'browse', path: collection.url, name: collection.name})}><img
          src={collection.image || '/artwork/arthouse.jpg'} loading="lazy" decoding="async" fetchPriority="low" alt=""/>
          <div><h2>{collection.name}</h2><p>{collectionLabel(collection.count)}</p></div>
        </button>)}</div>}{items && limit < ordered.length &&
      <div ref={sentinel} className="infinite-sentinel" aria-hidden="true"/>}</div>;
}
