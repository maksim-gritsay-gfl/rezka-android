import { useEffect, useState } from 'react';
import { Film, Shapes, Tv } from 'lucide-react';
import type { Catalogue, Kind } from '../core/types/types.ts';
import { t, tn } from '../core/i18n';
import { genreArtwork, uniqueCategories } from '../core/categories';
import { TVButton } from '../components/TVButton';
import { useInitialFocus } from '../hooks/useInitialFocus';
import type { PageProps } from './types';
import { PageTitle } from '../components/PageTitle';
import { Loading } from '../components/Loading';
import { Empty } from '../components/Empty';

export function CategoriesScreen({source, go, report}: PageProps) {
  const [links, setLinks] = useState<Catalogue['categories']>(), [selectedKind, setSelectedKind] = useState<Kind>('movie');
  useEffect(() => {
    let active = true;
    source.catalogue().then(d => {
      if (active) setLinks(d.categories);
    }).catch(report);
    return () => {
      active = false;
    };
  }, [source, report]);
  const kindOptions: { kind: Kind; label: string; icon: typeof Film }[] = [{
    kind: 'movie',
    label: t('Movies'),
    icon: Film
  }, {kind: 'series', label: t('TV series'), icon: Tv}, {
    kind: 'animation',
    label: t('Animation'),
    icon: Shapes
  }, {kind: 'anime', label: t('Anime'), icon: Shapes}];
  const availableKinds = kindOptions.filter(option => links?.some(category => category.kind === option.kind));
  const activeKind = availableKinds.some(option => option.kind === selectedKind) ? selectedKind : availableKinds[0]?.kind || 'movie';
  const categories = links ? uniqueCategories(links.filter(category => category.kind === activeKind)) : [];
  useInitialFocus(Boolean(links?.length), 'category-tile-0');
  return <div className="categories-page">
    <div className="categories-heading"><PageTitle title={t('Categories')}/></div>
    {!links ? <Loading/> : <>
      <div className="categories-tools">
        <div className="category-kind-tabs" data-focus-group="category-kinds" data-focus-axis="row"
             data-focus-down="category-grid">{availableKinds.map(({kind, label, icon: Icon}) => <TVButton key={kind}
                                                                                                          id={`category-kind-${kind}`}
                                                                                                          className={activeKind === kind ? 'active' : ''}
                                                                                                          aria-pressed={activeKind === kind}
                                                                                                          onClick={() => setSelectedKind(kind)}><Icon
          size={19}/>{label}</TVButton>)}</div>
        <span className="category-count">{tn(categories.length, '{n} category', '{n} categories')}</span></div>
      {categories.length ?
        <div className="category-grid" data-focus-context="true" data-focus-group="category-grid" data-focus-axis="grid"
             data-focus-up="category-kinds">{categories.map((category, index) => {
          const artwork = genreArtwork(category);
          return <TVButton key={category.url} id={`category-tile-${index}`} className="category-card"
                           aria-label={category.name} onClick={() => go({
            type: 'browse',
            path: category.url,
            name: category.name,
            categoryKind: activeKind
          })}>{artwork &&
            <img src={artwork} loading="lazy" decoding="async" fetchPriority="low" alt=""/>}<span>{category.name}</span></TVButton>;
        })}</div> : <Empty title={t('No categories to show')} caption={t('Choose another content type.')}/>}
    </>}</div>;
}
