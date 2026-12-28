import type { WebsiteEntry } from './continueWatching';
import type { TitleDetails } from './types/types.ts';
import { load } from 'cheerio';
import { Movies } from 'rezka.js/parsers/movies';
import { Movie } from 'rezka.js/parsers/movie';
import { Search } from 'rezka.js/parsers/search';
import { Person } from 'rezka.js/parsers/person';
import { Continue } from 'rezka.js/parsers/continue';
import { Comments } from 'rezka.js/parsers/comments';
import { StreamParser } from 'rezka.js/parsers/stream';
import { ParsingError } from 'rezka.js/errors';
import type { Filter, Comment as Reply } from 'rezka.js/types';
import { transport } from './rezkaTransport';
import { kindFor, parseCatalogue, parseComments, parseDetails, parsePerson, resolve } from './parser';
import { encodedPayload, groupStreams, mapSubtitles } from './decoder';
import type { Item, Selection, Comment } from './types/types.ts';
import { t } from './i18n';

type Request = Parameters<typeof transport>[1];

// Some mirrors omit attributes required by rezka.js. Reuse the same response
// for those layouts, without swallowing network or verification failures.
async function optionalFields<T>(operation: Promise<T>) {
  try { return await operation; }
  catch (error) {
    if (!(error instanceof ParsingError)) throw error;
  }
}

export async function catalogue(request: Request, base: string, page: number, options: {url: string; filter?: string} | {query: string}) {
  const url = new URL('url' in options ? options.url : base);
  if (page > 1) url.pathname = url.pathname.replace(/\/page\/\d+\/?$/, '/').replace(/\/?$/, '/');
  const client = transport(base, address => {
    const target = new URL(address);
    url.searchParams.forEach((value, key) => target.searchParams.set(key, value));
    return request(target.href);
  });
  // The mirror already paginates the response. Avoid the SDK default limit of 36.
  const pageSize = Number.MAX_SAFE_INTEGER;
  const results = await optionalFields('query' in options
    ? new Search(client.core).get({query: options.query, page, pageSize})
    : new Movies(client.core).get({genreUrl: url.pathname, filter: options.filter as Filter, page, pageSize}));
  const {text, url: finalURL} = client.response();
  return parseCatalogue(text, finalURL, page, results?.data);
}

export async function details(request: Request, base: string, address: string, item: Item): Promise<TitleDetails> {
  const client = transport(base, request);
  const movie = await optionalFields(new Movie(client.core).get(address));
  const {text, url} = client.response();
  return parseDetails(text, url, item, movie);
}

export async function person(request: Request, base: string, address: string) {
  const client = transport(base, request);
  const profile = await optionalFields(new Person(client.core).get(address));
  const {text, url} = client.response();
  return parsePerson(text, url, profile);
}

export async function playback(request: Request, base: string, referer: string, item: Item, translator: string, selection: Selection) {
  let languages: Record<string,string> = {}, defaultSubtitle = '';
  const client = transport(base, (url, form) => request(url, {
    ...form, action: item.isSeries ? 'get_stream' : 'get_movie'
  }, referer), referer, text => {
    const data = JSON.parse(text);
    if (![true,1,'1','true'].includes(data.success)) throw new Error(data.message || t('This title is unavailable.'));
    languages = data.subtitle_lns || {};
    defaultSubtitle = String(data.subtitle_def || '');
    return JSON.stringify({...data, url: encodedPayload(data.url || '')});
  });
  const result = await new StreamParser(client.core).get(Number(item.rezkaID || item.id), Number(translator),
    Number(selection.season || 1), Number(selection.episode || 1));
  return {streams: groupStreams(result.streams), subtitles: mapSubtitles(result.subtitles, languages), defaultSubtitle};
}

export async function comments(request: Request, base: string, referer: string, id: string, page: number) {
  let html = '';
  const client = transport(base, request, referer, text => {
    const data = text.trim().startsWith('<') ? {comments:text} : JSON.parse(text);
    if (data.success === false) throw new Error(data.message || t('Comments are unavailable.'));
    const comments = data.comments || data.html || '', navigation = data.navigation || '';
    html = comments + navigation;
    return JSON.stringify({comments, navigation});
  });
  const result = await new Comments(client.core).get(Number(id), page);
  const comments: Comment[] = [];
  function append(reply: Reply, indent = 0, parentID?: string) {
    const id = String(reply.id);
    comments.push({id, indent, parentID, author: reply.author.name, avatar: resolve(reply.author.avatar, base),
      date: reply.date, text: reply.text, likes: String(reply.likes)});
    for (const child of reply.replies) append(child, indent + 1, id);
  }
  for (const reply of result.data) append(reply);
  if (!comments.length || comments.some(c => !Number(c.id) || !c.text)) return parseComments(html, base);
  return {comments, hasNext: (result.meta.totalPages || page) > page};
}

// The videosave ID identifies the save, not necessarily the catalogue title.
// Use the canonical page ID to match the app's existing per-episode records.
export async function continueList(request: Request, base: string): Promise<WebsiteEntry[]> {
  const client = transport(base, request);
  const rows = await new Continue(client.core).extract();
  const final = new URL(client.response().url);
  if (final.origin !== new URL(base).origin || final.pathname.replace(/\/$/, '') !== '/continue') return [];
  const $ = load(client.response().text);
  const watched = new Set($('.b-videosaves__list_item.watched-row').toArray().map(node => $(node).attr('id')));
  return rows.flatMap(row => {
    const address = resolve(row.url, base);
    if (!address) return [];
    const path = new URL(address).pathname;
    const id = path.match(/^\/(?:films|series|cartoons|animation|anime)\/(?:[^/]+\/)*(\d+)-[^/]+/)?.[1];
    if (!id || !row.title) return [];
    const page = new URL(path, base).href;
    const kind = kindFor(page);
    const item: Item = {
      id, title: row.title, page, kind, isSeries: kind === 'series',
      poster: resolve(row.imageUrl, base), synopsis: '',
      year: Number(row.details.match(/\b(?:19|20)\d{2}\b/)?.[0]) || undefined,
      genre: row.details.split(',').slice(2).join(',').trim()
    };
    // The SDK provides only a calendar date and a human-readable progress
    // label. Never turn those into a guessed playback position.
    return [{item, updatedAt: Date.parse(row.lastWatchedAt) || 0, info: row.lastWatchedInfo, watched: watched.has('videosave-' + row.id)}];
  });
}
