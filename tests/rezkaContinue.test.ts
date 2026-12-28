import { beforeEach, expect, it, vi } from 'vitest';
import { ContentSource } from '../src/core/source';
import { defaults } from '../src/stores/store';
import { rezkaAccount } from '../src/core/rezkaAccount';

vi.mock('../src/core/rezkaAccount', () => ({rezkaAccount:vi.fn()}));
const mirror='https://rezka.example/';
const html=`<div class="b-videosaves__list_item" id="videosave-900">
  <div class="td title"><a href="/series/drama/42-example.html?session=discard" data-cover_url="/img/42.jpg">Example</a>
    <small>2023, USA, Drama</small></div>
  <div class="td info">Season 2, episode 3 <button>Remove</button></div>
  <div class="td date">05-04-2025</div>
</div>`;

beforeEach(()=>vi.resetAllMocks());

it('reads saved titles on the signed-in mirror and uses the catalogue ID',async()=>{
  vi.mocked(rezkaAccount).mockResolvedValue(true);
  const source=new ContentSource({...defaults.settings,mirror});
  const request=vi.spyOn(source,'request').mockImplementation(async url=>({url,text:html,status:200}));
  const rows=await source.continueWatching();
  expect(rezkaAccount).toHaveBeenCalledWith(mirror);
  expect(request).toHaveBeenCalledExactlyOnceWith(mirror+'continue/');
  expect(rows).toMatchObject([{item:{id:'42',kind:'series',isSeries:true,title:'Example',year:2023,
    page:mirror+'series/drama/42-example.html',poster:mirror+'img/42.jpg'},
    info:'Season 2, episode 3',updatedAt:Date.parse('2025-04-05')}]);
});

it('skips the history endpoint in preview and while signed out',async()=>{
  const source=new ContentSource({...defaults.settings,mode:'demo',mirror});
  const request=vi.spyOn(source,'request');
  expect(await source.continueWatching()).toEqual([]);
  expect(rezkaAccount).not.toHaveBeenCalled();
  source.settings.mode='live';
  vi.mocked(rezkaAccount).mockResolvedValue(false);
  expect(await source.continueWatching()).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});

it('never falls back to another mirror for private history',async()=>{
  vi.mocked(rezkaAccount).mockResolvedValue(true);
  const source=new ContentSource({...defaults.settings,mirror});
  const request=vi.spyOn(source,'request').mockRejectedValueOnce(new Error('network failure'))
    .mockResolvedValue({url:'https://another.example/continue/',text:html,status:200});
  await expect(source.continueWatching()).rejects.toThrow('network failure');
  expect(request).toHaveBeenCalledTimes(1);
  expect(await source.continueWatching()).toEqual([]);
});
