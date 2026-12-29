import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { defaults, loadState, saveState } from '../src/stores/store';
import { ContentSource } from '../src/core/source';
import { rezkaAccount } from '../src/core/rezkaAccount';
import { mergeViewingHistory } from '../src/core/continueWatching';

vi.mock('../src/core/offline',()=>({downloads:async()=>[]}));
vi.mock('../src/core/rezkaAccount',()=>({rezkaAccount:vi.fn()}));
const mirror=defaults.settings.mirror;
const item={id:'42',title:'Website title',kind:'movie' as const,genre:'Drama',synopsis:'',page:mirror+'films/42-film.html'};
const row={item,updatedAt:Date.now(),info:'10 min'};
const completed={item:{...item,id:'7',title:'Finished title'},updatedAt:1000,position:60,duration:60,completed:true};

afterEach(()=>{
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('removes only a checked Watch Later bookmark and skips the toggle on retry', async () => {
  vi.mocked(rezkaAccount).mockResolvedValue(true);
  const source = new ContentSource(defaults.settings);
  let checked = true;
  const request = vi.spyOn(source, 'request').mockImplementation(async (url, form) => {
    if (new URL(url).pathname === '/favorites/') return {url, status:200, text:`
      <a class="b-favorites_content__cats_list_link" href="/favorites/10/"><span class="name">Watching</span></a>
      <a class="b-favorites_content__cats_list_link" href="/favorites/20/"><span class="name">Watch Later</span></a>`};
    if (form) {
      checked = false;
      return {url, status:200, text:'{"success":true}'};
    }
    return {url, status:200, text:`<div id="user-favorites-holder" data-post_id="42">
      <input class="user-fav-check" value="10" checked>
      <input class="user-fav-check" value="20" ${checked ? 'checked' : ''}>
    </div>`};
  });

  await expect(Promise.all([source.removeWatchLater(item), source.removeWatchLater(item)])).resolves.toEqual(['done', 'done']);
  await expect(source.removeWatchLater(item)).resolves.toBe('done');
  expect(request.mock.calls.filter(call=>call[1]).map(([url, form])=>[new URL(url).pathname, form])).toEqual([
    ['/ajax/favorites/', {post_id:'42', cat_id:'20', action:'add_post'}]
  ]);
});

it('keeps complete local history alongside website progress without duplicating titles',()=>{
  const rows=mergeViewingHistory([completed],[row,row,{item:completed.item,updatedAt:500}]);
  expect(rows.map(r=>r.item.id)).toEqual(['42','7']);
  expect(rows[1].record?.completed).toBe(true);
});

it('shares Home history with Library and reloads from the store only while signed in',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('IntersectionObserver',class {observe(){} disconnect(){}});
  vi.mocked(rezkaAccount).mockResolvedValue(true);
  vi.spyOn(ContentSource.prototype,'catalogue').mockResolvedValue({items:[],categories:[],hasNext:false});
  const request=vi.spyOn(ContentSource.prototype,'request').mockImplementation(async url=>({url,status:200,text:`
    <div class="b-videosaves__list_item" id="videosave-34">
      <div class="td title"><a href="/films/42-film.html" data-cover_url="/cover.jpg">Website title</a><small>2024, UK, Drama</small></div>
      <div class="td info">10 min</div><div class="td date">01-01-2025</div>
    </div>`}));
  saveState({...defaults,history:[completed]});
  async function visit(signedIn:boolean) {
    const container=document.createElement('div');
    document.body.append(container);
    const root=createRoot(container);
    const button=(id:string)=>container.querySelector<HTMLButtonElement>(`[data-focus-id="${id}"]`);
    try {
      await act(async()=>root.render(createElement(App)));
      await act(async()=>{await vi.dynamicImportSettled();});
      expect(!!button('continue-42')).toBe(signedIn);
      await act(async()=>button('nav-library')!.click());
      expect(button('library-History')?.classList.contains('active')).toBe(true);
      expect(button('library-History')?.getAttribute('aria-pressed')).toBe('true');
      expect(button('library-Watchlist')?.getAttribute('aria-pressed')).toBe('false');
      expect(!!button('history-42')).toBe(signedIn);
      expect(button('history-7')).toBeTruthy();
      expect(loadState().history.map(r=>r.item.id)).toEqual(['7']);
    } finally {
      await act(async()=>root.unmount());
      container.remove();
    }
  }
  await visit(true);
  expect(loadState().websiteHistory?.rows[0].item.id).toBe('42');
  await visit(true);
  expect(request).toHaveBeenCalledTimes(2);
  vi.mocked(rezkaAccount).mockResolvedValue(false);
  await visit(false);
  expect(loadState().websiteHistory).toBeUndefined();
});

it('refreshes on app open and resume but not title entry or back navigation',async()=>{
  vi.stubGlobal('CSS',{escape:(value:string)=>value});
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('IntersectionObserver',class {observe(){} disconnect(){}});
  vi.mocked(rezkaAccount).mockResolvedValue(true);
  vi.spyOn(ContentSource.prototype,'catalogue').mockResolvedValue({items:[],categories:[],hasNext:false});
  vi.spyOn(ContentSource.prototype,'details').mockResolvedValue(item);
  let release!:()=>void;
  const request=vi.spyOn(ContentSource.prototype,'request')
    .mockImplementationOnce(()=>new Promise((_,reject)=>{release=()=>reject(new Error('offline'));}))
    .mockRejectedValueOnce(new Error('offline'));
  saveState({...defaults,websiteHistory:{mirror,fetchedAt:Date.now(),rows:[row]}});
  const container=document.createElement('div');
  document.body.append(container);
  const root=createRoot(container);
  const button=(id:string)=>container.querySelector<HTMLButtonElement>(`[data-focus-id="${id}"]`);
  try {
    await act(async()=>root.render(createElement(App)));
    await act(async()=>{await vi.dynamicImportSettled();});
    expect(request).toHaveBeenCalledTimes(1);
    await act(async()=>button('continue-42')!.click());
    await act(async()=>{await vi.dynamicImportSettled();});
    expect(request).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.loading-overlay')).toBeNull();
    await act(async()=>button('detail-back')!.click());
    expect(button('continue-42')).toBeTruthy();
    await act(async()=>{release();await vi.dynamicImportSettled();});
    expect(request).toHaveBeenCalledTimes(1);
    await act(async()=>{document.dispatchEvent(new Event('visibilitychange'));await vi.dynamicImportSettled();});
    expect(request).toHaveBeenCalledTimes(2);
    expect(container.querySelector('.loading-overlay,[role=dialog]')).toBeNull();
    expect(loadState().websiteHistory?.rows).toEqual([row]);
  } finally {
    await act(async()=>root.unmount());
    container.remove();
  }
});

it('shows full episode progress for website watch status and scrolls to the first unseen episode',async()=>{
  vi.stubGlobal('CSS',{escape:(value:string)=>value});
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('IntersectionObserver',class {observe(){} disconnect(){}});
  vi.mocked(rezkaAccount).mockResolvedValue(true);
  const series={...item,isSeries:true,kind:'series' as const,translators:[{id:'1',name:'Dub',selected:true,premium:false}],
    seasons:[{id:'1',title:'Season 1',episodes:[{id:'1',season:'1',title:'First'},{id:'2',season:'1',title:'Second'},{id:'3',season:'1',title:'Third'}]}]};
  vi.spyOn(ContentSource.prototype,'catalogue').mockResolvedValue({items:[],categories:[],hasNext:false});
  vi.spyOn(ContentSource.prototype,'continueWatching').mockImplementation(async signedIn=>{signedIn?.();return [{...row,item:series,info:'1 сезон 3 серия (LostFilm)',watched:true}];});
  const details=vi.spyOn(ContentSource.prototype,'details').mockResolvedValue({...series,episodeMarkers:[{season:'1',episode:'2',watched:true}]});
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    const episode = this.dataset.focusId?.match(/^episode-1-(\d+)$/);
    return episode ? 24 + (Number(episode[1]) - 1) * 250 : 0;
  });
  const container=document.createElement('div');
  document.body.append(container);
  const root=createRoot(container);
  const button=(id:string)=>container.querySelector<HTMLButtonElement>(`[data-focus-id="${id}"]`);
  try {
    await act(async()=>root.render(createElement(App)));
    await act(async()=>button('nav-library')!.click());
    expect(button('library-History')?.getAttribute('aria-pressed')).toBe('true');
    expect(button('history-42')?.querySelector('.watched-check')).toBeTruthy();
    await act(async()=>button('history-42')!.click());
    expect(details).toHaveBeenCalledWith(series,{fresh:true});
    for (const id of ['episode-1-1', 'episode-1-2']) {
      expect(button(id)?.getAttribute('aria-label')).toContain('Watched');
      expect(button(id)?.querySelector('.watched-check')).toBeNull();
      expect(button(id)?.querySelector<HTMLElement>('.watch-progress > span')?.style.width).toBe('100%');
    }
    expect(button('episode-1-3')?.querySelector('.watch-progress')).toBeNull();
    expect(button('episode-1-3')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.episode-track')?.scrollLeft).toBe(500);
  }finally{
    await act(async()=>root.unmount());
    container.remove();
  }
});
