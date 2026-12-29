import type { Item } from './types/types';

declare const __TMDB_DEFAULT_CREDENTIAL__: string;

type Series = { id: number; name: string; original_name: string; first_air_date?: string };
type SeriesMetadata = Pick<Item, 'title' | 'originalTitle' | 'year' | 'ratings'>;

const API = 'https://api.themoviedb.org/3';
const IMAGES = 'https://image.tmdb.org/t/p';
const normalizeTitle = (title: string) => title.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

export function resolveTmdbCredential(savedCredential?: string): string {
  return savedCredential?.trim() ?? __TMDB_DEFAULT_CREDENTIAL__;
}

export function createTmdbService(credential: string) {
  const value = credential.trim();
  const apiKey = /^[a-f0-9]{32}$/i.test(value) ? value : '';
  const requests = new Map<string, Promise<unknown>>();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (!apiKey && value) headers.Authorization = `Bearer ${value}`;

  function get<T>(path: string): Promise<T | null> {
    if (!value) return Promise.resolve(null);

    const cached = requests.get(path);
    if (cached) return cached as Promise<T | null>;

    const url = new URL(API + path);
    if (apiKey) url.searchParams.set('api_key', apiKey);
    const request = fetch(url.href, { headers, redirect: 'error' }).then(response => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`TMDB request failed (${response.status})`);
      return response.json() as Promise<T>;
    }).catch(error => {
      requests.delete(path);
      throw error;
    });
    requests.set(path, request);
    return request;
  }

  async function findSeriesId(item: SeriesMetadata): Promise<number | null> {
    const imdbUrl = item.ratings?.find(rating => rating.name === 'IMDb')?.url;
    const imdbId = imdbUrl?.match(/^https?:\/\/(?:www\.)?imdb\.com\/title\/(tt\d+)(?:[/?#]|$)/i)?.[1];
    if (imdbId) {
      const found = await get<{ tv_results: Series[] }>(`/find/${imdbId}?external_source=imdb_id`);
      if (found?.tv_results.length === 1) return found.tv_results[0].id;
    }

    const titles = [...new Set([item.originalTitle, item.title].flatMap(title => title?.trim() ? [title.trim()] : []))];
    const names = titles.map(normalizeTitle);
    for (const title of titles) {
      const params = new URLSearchParams({ query: title });
      if (item.year) params.set('first_air_date_year', String(item.year));
      const found = await get<{ results: Series[] }>(`/search/tv?${params}`);
      const matches = found?.results.filter(show =>
        (!item.year || show.first_air_date?.slice(0, 4) === String(item.year)) &&
        [show.name, show.original_name].some(name => names.includes(normalizeTitle(name)))
      );
      if (matches?.length === 1) return matches[0].id;
    }
    return null;
  }

  async function getEpisodeThumbnail(seriesId: number, season: number, episode: number): Promise<string | null> {
    if (!Number.isSafeInteger(seriesId) || seriesId < 1 ||
        !Number.isSafeInteger(season) || season < 0 ||
        !Number.isSafeInteger(episode) || episode < 1) return null;

    // Season details include each episode's still and let all cards share one request.
    const seriesPath = `/tv/${seriesId}`;
    const data = await get<{ episodes: { episode_number: number; still_path: string | null }[] }>(`${seriesPath}/season/${season}`);
    const still = data?.episodes.find(entry => entry.episode_number === episode)?.still_path;
    if (still) return `${IMAGES}/w300${still}`;

    const show = await get<{ backdrop_path: string | null }>(seriesPath);
    return show?.backdrop_path ? `${IMAGES}/w780${show.backdrop_path}` : null;
  }

  return { findSeriesId, getEpisodeThumbnail };
}
