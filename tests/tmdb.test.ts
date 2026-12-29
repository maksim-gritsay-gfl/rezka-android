import { afterEach, expect, it, vi } from 'vitest';
import { createTmdbService, resolveTmdbCredential } from '../src/core/tmdb';

afterEach(() => vi.unstubAllGlobals());

it('skips TMDB requests when episode artwork is disabled in Settings', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const tmdb = createTmdbService(resolveTmdbCredential(''));

  await expect(tmdb.findSeriesId({ title: 'Honey', year: 2026 })).resolves.toBeNull();
  await expect(tmdb.getEpisodeThumbnail(287296, 1, 4)).resolves.toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it('uses an API key in the query string alongside existing search parameters', async () => {
  const apiKey = '0123456789abcdef0123456789abcdef';
  const fetch = vi.fn().mockResolvedValue(Response.json({ results: [] }));
  vi.stubGlobal('fetch', fetch);

  await createTmdbService(apiKey).findSeriesId({ title: 'Honey', year: 2026 });

  const [url, options] = fetch.mock.calls[0];
  expect(new URL(url).searchParams.get('api_key')).toBe(apiKey);
  expect(new URL(url).searchParams.get('first_air_date_year')).toBe('2026');
  expect(options.headers).not.toHaveProperty('Authorization');
});

it('shares the season and backdrop requests across episode cards', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ episodes: [
      { episode_number: 1, still_path: null },
      { episode_number: 3, still_path: '/episode.jpg' }
    ] }))
    .mockResolvedValueOnce(Response.json({ backdrop_path: '/series.jpg' }));
  vi.stubGlobal('fetch', fetch);
  const tmdb = createTmdbService(' test-token ');

  const thumbnails = await Promise.all([1, 2, 3].map(episode => tmdb.getEpisodeThumbnail(287296, 1, episode)));

  expect(thumbnails).toEqual([
    'https://image.tmdb.org/t/p/w780/series.jpg',
    'https://image.tmdb.org/t/p/w780/series.jpg',
    'https://image.tmdb.org/t/p/w300/episode.jpg'
  ]);
  expect(fetch.mock.calls.map(call => call[0])).toEqual([
    'https://api.themoviedb.org/3/tv/287296/season/1',
    'https://api.themoviedb.org/3/tv/287296'
  ]);
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer test-token');
});

it('matches a TV series by IMDb ID when it is available', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ tv_results: [{ id: 287296 }] }));
  vi.stubGlobal('fetch', fetch);

  await expect(createTmdbService('test-token').findSeriesId({
    title: 'Honey',
    ratings: [{ name: 'IMDb', value: '7.0', url: 'https://www.imdb.com/title/tt1234567/' }]
  })).resolves.toBe(287296);
  expect(fetch.mock.calls[0][0]).toBe('https://api.themoviedb.org/3/find/tt1234567?external_source=imdb_id');
});

it('uses title and premiere year for search and skips ambiguous matches', async () => {
  const honey = { name: 'Honey', original_name: 'Honey' };
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ results: [
    { ...honey, id: 1, first_air_date: '2020-01-02' },
    { ...honey, id: 287296, first_air_date: '2026-01-02' }
  ] }));
  vi.stubGlobal('fetch', fetch);
  const tmdb = createTmdbService('test-token');

  await expect(tmdb.findSeriesId({ title: 'Honey', year: 2026 })).resolves.toBe(287296);
  await expect(tmdb.findSeriesId({ title: 'Honey' })).resolves.toBeNull();
  expect(fetch.mock.calls[0][0]).toBe('https://api.themoviedb.org/3/search/tv?query=Honey&first_air_date_year=2026');
});

it('returns no thumbnail when TMDB has neither a season nor a backdrop', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ backdrop_path: null }));
  vi.stubGlobal('fetch', fetch);

  await expect(createTmdbService('test-token').getEpisodeThumbnail(287296, 1, 3)).resolves.toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});
