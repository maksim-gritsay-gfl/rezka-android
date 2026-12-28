import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContentSource } from '../src/core/source';
import { defaults } from '../src/stores/store';
import type { Item } from '../src/core/types/types.ts';

const film: Item = { id: '42', title: 'A film', kind: 'movie', genre: 'Drama', synopsis: '', page: 'https://rezka.example/films/42-a-film.html' };

function liveSource(html: string) {
  const source = new ContentSource({ ...structuredClone(defaults.settings), mode: 'live', mirror: 'https://rezka.example/' });
  vi.spyOn(source, 'withMirror').mockImplementation(operation => operation('https://rezka.example/'));
  const request = vi.spyOn(source, 'request').mockImplementation(async url => ({ status: 200, url, text: html }));
  return { source, request };
}

describe('Rezka ContentSource', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('catalogue fetches correct data with pagination', async () => {
    const html = `
      <div class="b-content__inline_item" data-id="42">
        <div class="b-content__inline_item-cover">
          <a href="/films/42-a-film.html"><img src="/images/42.jpg"/></a>
        </div>
        <div class="cat"><i class="entity">movie</i></div>
        <div class="b-content__inline_item-link">
          <a>A film</a>
          <div>2025, США, Драма</div>
        </div>
        <div class="info">2025, США, Драма</div>
      </div>
      <div class="b-content__inline_item" data-id="43">
        <div class="b-content__inline_item-cover">
          <a href="/films/43-another-film.html"><img src="/images/43.jpg"/></a>
        </div>
        <div class="cat"><i class="entity">movie</i></div>
        <div class="b-content__inline_item-link">
          <a href="/films/43-another-film.html">Another film</a>
          <div>2024, РФ, Комедия</div>
        </div>
        <div class="info">2024, РФ, Комедия</div>
      </div>
      <div class="b-navigation">
        <a href="/films/page/3/?filter=popular">3</a>
      </div>
    `;

    const { source, request } = liveSource(html);

    const result = await source.catalogue('/films/', 2, 'popular');

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      id: '42',
      title: 'A film',
      kind: 'movie',
      genre: 'Драма',
      synopsis: '',
      page: 'https://rezka.example/films/42-a-film.html',
      poster: 'https://rezka.example/images/42.jpg',
      year: 2025,
      countries: ['US']
    });
    expect(result.hasNext).toBe(true);
    expect(request.mock.calls[0][0]).toBe('https://rezka.example/films/page/2/?filter=popular');
  });

  it('keeps playback alternatives and subtitle metadata on the selected mirror', async () => {
    const {source, request} = liveSource(JSON.stringify({
      success:true, url:'#h'+btoa('[720p]https://cdn.example/a or https://cdn.example/b'),
      subtitle:'[English]https://cdn.example/en.vtt', subtitle_lns:{English:'en'}, subtitle_def:'en'
    }));
    const result = await source.playback({...film,page:'https://old.example/films/42-a-film.html'}, {translator:'5'});
    expect(result.streams[0].alternatives).toEqual(['https://cdn.example/b']);
    expect(result.defaultSubtitle).toBe('en');
    expect(result.subtitles).toEqual([{language:'en',label:'English',url:'https://cdn.example/en.vtt'}]);
    expect(request.mock.calls[0][2]).toBe(film.page);
    expect(new URL(request.mock.calls[0][0]).searchParams.has('translator_id')).toBe(false);
  });

  it('maps nested comments and pagination', async () => {
    const {source, request} = liveSource(JSON.stringify({
      comments: '<ol><li data-id="7"><span class="name">A</span><div class="text">Parent</div><ol><li data-id="8"><div class="text">Child</div></li></ol></li></ol>',
      navigation: '<div class="b-navigation"><a>3</a></div>'
    }));
    const result = await source.comments(film, 2);
    expect(request.mock.calls[0][1]).toMatchObject({news_id:'42', cstart:'2'});
    expect(result.hasNext).toBe(true);
    expect(result.comments[1]).toMatchObject({id:'8', parentID:'7', indent:1, text:'Child'});
  });

  it('reads title metadata without executing mirror scripts', async () => {
    const {source} = liveSource(`
      <div class="b-post__title"><h1>A film</h1></div>
      <div class="b-sidecover"><img src="/images/42.jpg"/></div>
      <table class="b-post__info">
        <tr><td>Дата выхода</td><td>1 мая 2025</td></tr>
        <tr><td>Страна</td><td>США</td></tr>
        <tr><td>В качестве</td><td>HD</td></tr>
        <tr><td>Время</td><td>95 мин</td></tr>
      </table>
      <div class="b-post__description_text">Synopsis here</div>
      <script>initCDNSeriesEvents(42,5,1,1,globalThis.__unsafe=1);</script>
    `);
    const details = await source.details(film);
    expect(globalThis).not.toHaveProperty('__unsafe');
    expect(details).toMatchObject({title:'A film',synopsis:'Synopsis here',isSeries:true,duration:95});
  });
});
