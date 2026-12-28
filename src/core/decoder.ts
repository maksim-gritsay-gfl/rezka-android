import { parseStreams as readStreams, parseSubtitles as readSubtitles } from 'rezka.js/parsers/utils';
import { t } from './i18n';
import { load } from 'cheerio';
import type { Stream, Subtitle } from './types/types.ts';
import { Buffer } from 'buffer';

export function encodedPayload(payload: string): string {
  const value = payload.trim();
  return value.startsWith('[') ? Buffer.from(value).toString('base64') : value;
}

function valid(url: string) {
  try { return ['https:', 'http:'].includes(new URL(url).protocol); }
  catch { return false; }
}

export function groupStreams(rows: ReturnType<typeof readStreams>): Stream[] {
  const streams = new Map<string, Stream>();
  for (const { quality: label, url } of rows) {
    if (!valid(url) || label.includes('pjs-prem-quality')) continue;
    const quality = load(label).text();
    const existing = streams.get(quality);
    if (existing) {
      if (url !== existing.url && !existing.alternatives.includes(url)) existing.alternatives.push(url);
    } else {
      streams.set(quality, { quality, url, alternatives: [] });
    }
  }
  if (!streams.size) throw new Error(t('No playable video was returned.'));
  return [...streams.values()]
    .sort((a, b) => (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0));
}

export function mapSubtitles(rows: ReturnType<typeof readSubtitles>, languages: Record<string,string> = {}): Subtitle[] {
  return rows
    .filter(({ url }) => valid(url))
    .map(({ language, url }) => ({
      label: language,
      url,
      language: languages[language] || language
    }));
}

export function parseStreams(payload: string): Stream[] {
  return groupStreams(readStreams(encodedPayload(payload)));
}

export function parseSubtitles(payload: string, languages: Record<string,string> = {}): Subtitle[] {
  return mapSubtitles(readSubtitles(payload), languages);
}
