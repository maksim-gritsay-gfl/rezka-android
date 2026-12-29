import { t } from './i18n';
import type { Item, Selection } from './types/types';

export function playbackHeading(item: Item, selection: Selection) {
  const episode = selection.season && selection.episode
    ? t('Season {season}, episode {episode}', {season: selection.season, episode: selection.episode})
    : undefined;
  const release = item.information?.['Дата выхода'] || item.year;
  const ratings = item.ratings?.map(({name, value}) => `${name} ${value}`) ?? [];
  const metadata = [release && `${t('Release date')} ${release}`, ...ratings, item.information?.['Страна']]
    .filter(Boolean).join(' · ');
  return { title: episode ? `${item.title} · ${episode}` : item.title, metadata };
}
