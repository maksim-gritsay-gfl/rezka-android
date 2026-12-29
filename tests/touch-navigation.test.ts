import {act,createElement} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
vi.mock('../src/core/device',()=>({isTouch:true}));
vi.mock('../src/core/offline',()=>({downloads:async()=>[]}));
import App from '../src/App';
import {ContentSource} from '../src/core/source';
import {demoItems} from '../src/core/demo';
import {DetailScreen} from '../src/screens/DetailScreen';
import {createAppStore} from '../src/stores/appStore';
import {defaults,loadState,recordProgress,saveState} from '../src/stores/store';
import type {TitleDetails} from '../src/core/types/types';

let root:Root;
const button=(id:string)=>document.querySelector<HTMLElement>(`[data-focus-id="${id}"]`)!;
async function tap(id:string){await act(async()=>button(id).click());}
beforeEach(async()=>{
  vi.useFakeTimers();localStorage.clear();window.history.replaceState({},'', '/?preview=1');
  Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
  document.body.innerHTML='<div id="test-root"></div>';root=createRoot(document.getElementById('test-root')!);
});
afterEach(async()=>{await act(async()=>root.unmount());vi.restoreAllMocks();vi.useRealTimers();});
async function openSeries(){await act(async()=>root.render(createElement(App)));await tap('hero-play');}
describe('handheld title and search interactions',()=>{
  it('changes seasons with the system select and updates the episode list',async()=>{
    await openSeries();
    const selector=document.querySelector<HTMLSelectElement>('select[aria-label="Season"]')!;
    expect(selector.options.length).toBe(2);
    expect(document.querySelectorAll('.episode-card')).toHaveLength(2);
    await act(async()=>{selector.value='2';selector.dispatchEvent(new Event('change',{bubbles:true}));});
    expect(document.querySelectorAll('.episode-card')).toHaveLength(1);
    expect(button('episode-2-1').textContent).toContain('The way home');
    expect(document.querySelector('[data-focus-id="season-1"]')).toBeNull();
  });
  it('does not offer a redundant selector for a single-season series',async()=>{
    vi.spyOn(ContentSource.prototype,'details').mockResolvedValue({...demoItems[0],seasons:demoItems[0].seasons!.slice(0,1)});
    await openSeries();
    expect(document.querySelector('select[aria-label="Season"]')).toBeNull();
    expect(document.querySelector('[data-focus-id="season-1"]')).toBeNull();
    expect(document.querySelector('.episode-heading-copy')?.textContent).toContain('Season 1');
  });
  it('shows a full thumbnail progress line for a watched episode without local progress', async () => {
    const item = {...demoItems[0], page:'https://rezka.example/series/1.html', stream:undefined};
    const history = recordProgress([], item, {season:'1', episode:'2'}, 30, 120);
    const settings = {...defaults.settings, mode:'demo' as const};
    const store = createAppStore({...defaults, settings, history});
    const source = new ContentSource(settings);
    vi.spyOn(source,'details').mockResolvedValue({...item, episodeMarkers:[
      {season:'1', episode:'1', watched:true},
      {season:'1', episode:'2', watched:true}
    ]});

    await act(async () => root.render(createElement(DetailScreen, {
      store, source, settings, item, history, audioChoices:{}, favorite:false, starting:false,
      visible:async items => items, report:vi.fn(), open:vi.fn(), go:vi.fn(), rememberAudio:vi.fn(),
      save:vi.fn(), start:vi.fn(), download:vi.fn(), onBack:vi.fn()
    })));

    const watched = button('episode-1-1');
    expect(watched.querySelector<HTMLElement>('.watch-progress > span')?.style.width).toBe('100%');
    expect(watched.querySelector('.watched-check')).toBeNull();
    expect(watched.getAttribute('aria-label')).toContain('Watched');
    const withLocalProgress = button('episode-1-2');
    expect(withLocalProgress.querySelector<HTMLElement>('.watch-progress > span')?.style.width).toBe('25%');
    expect(withLocalProgress.querySelector('.watched-check')).not.toBeNull();
    expect(withLocalProgress.getAttribute('aria-pressed')).toBe('true');

    await tap('episode-1-1');
    const selector = document.querySelector<HTMLSelectElement>('select[aria-label="Season"]')!;
    for (const id of ['2', '1']) {
      await act(async () => {
        selector.value = id;
        selector.dispatchEvent(new Event('change', {bubbles:true}));
      });
    }
    expect(button('episode-1-1').getAttribute('aria-pressed')).toBe('true');
  });
  it('uses a search input and dismisses it on the system search action',async()=>{
    await act(async()=>root.render(createElement(App)));await tap('nav-search');
    const input=button('search-input') as HTMLInputElement;
    expect(input.type).toBe('search');expect(input.getAttribute('enterkeyhint')).toBe('search');
    input.focus();expect(document.activeElement).toBe(input);
    await act(async()=>input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})));
    expect(document.activeElement).not.toBe(input);
  });
  it('shows cached movie details and enables playback while the fresh request runs', async () => {
    const item = {...demoItems[2], page:'https://rezka.example/films/1.html', stream:undefined};
    const settings = defaults.settings;
    const source = new ContentSource(settings);
    const store = createAppStore(defaults);
    store.getState().rememberTitle(settings.mirror, {...item, synopsis:'Cached synopsis'});
    let finishRequest!: (detail: TitleDetails) => void;
    const details = vi.spyOn(source, 'details').mockReturnValue(new Promise(resolve => { finishRequest = resolve; }));

    await act(async () => root.render(createElement(DetailScreen, {
      store, source, settings, item, history:[], audioChoices:{}, favorite:false, starting:false,
      visible:async items => items, report:vi.fn(), open:vi.fn(), go:vi.fn(), rememberAudio:vi.fn(),
      save:vi.fn(), start:vi.fn(), download:vi.fn(), onBack:vi.fn()
    })));
    expect(button('detail-description').textContent).toBe('Cached synopsis');
    expect((button('detail-play') as HTMLButtonElement).disabled).toBe(false);
    expect(details).toHaveBeenCalledWith(item, {fresh:true});

    await act(async () => finishRequest({...item, synopsis:'Refreshed synopsis'}));
    expect(button('detail-description').textContent).toBe('Refreshed synopsis');
  });
  it('opens an active series from storage before updating its episode markers', async () => {
    const settings = {...defaults.settings, tmdbReadAccessToken:''};
    const synopsis = 'A stranger reaches the city after midnight. '.repeat(12) + 'A light is still on at the station.';
    const item = {...demoItems[0], synopsis, page:settings.mirror+'series/1-example.html', stream:undefined};
    const history = recordProgress([], item, {season:'1', episode:'2', translator:'original'}, 30, 120);
    saveState({...defaults, settings, history});
    const initialStore = createAppStore();
    initialStore.getState().rememberTitle(settings.mirror, {...item, episodeMarkers:[
      {season:'1', episode:'1', watched:true}
    ]}, 'original');
    const store = createAppStore();
    const source = new ContentSource(settings);
    let finishRequest!: (detail: TitleDetails) => void;
    vi.spyOn(source, 'details').mockReturnValue(new Promise(resolve => { finishRequest = resolve; }));

    await act(async () => root.render(createElement(DetailScreen, {
      store, source, settings, item, history:store.getState().session.history, audioChoices:{}, favorite:false, starting:false,
      visible:async items => items, report:vi.fn(), open:vi.fn(), go:vi.fn(), rememberAudio:vi.fn(),
      save:vi.fn(), start:vi.fn(), download:vi.fn(), onBack:vi.fn()
    })));

    expect(button('episode-1-1').querySelector<HTMLElement>('.watch-progress > span')?.style.width).toBe('100%');
    expect(button('episode-1-2').querySelector<HTMLElement>('.watch-progress > span')?.style.width).toBe('25%');
    expect((button('detail-play') as HTMLButtonElement).disabled).toBe(false);
    expect(button('detail-description').textContent).toBe(synopsis);
    expect(button('detail-description').dataset.focusDown).toBe(`detail-episodes-${item.id}`);

    await act(async () => finishRequest({...item, episodeMarkers:[{season:'1', episode:'1', watched:false}]}));
    expect(button('episode-1-1').querySelector('.watch-progress')).toBeNull();
    expect(createAppStore().getState().titles.get(item.id)?.markers).toEqual([{season:'1', episode:'1', watched:false}]);
  });
  it('keeps the watchlist and cache until removal succeeds, then preserves playback history', async () => {
    const settings = {...defaults.settings, tmdbReadAccessToken:''};
    const item = {...demoItems[2], page:settings.mirror+'films/42-example.html', stream:undefined};
    const history = recordProgress([], item, {translator:'original'}, 30, 120);
    saveState({...defaults, settings, favorites:[item], history});
    const store = createAppStore();
    store.getState().rememberTitle(settings.mirror, item);
    const source = new ContentSource(settings);
    vi.spyOn(source, 'details').mockResolvedValue(item);
    const remove = vi.spyOn(source, 'removeWatchLater').mockRejectedValueOnce(new Error('Network error')).mockResolvedValueOnce('done');
    const forget = vi.spyOn(source, 'forgetDetails');

    await act(async () => root.render(createElement(DetailScreen, {
      store, source, settings, item, history, audioChoices:{}, favorite:true, starting:false,
      visible:async items => items, report:vi.fn(), open:vi.fn(), go:vi.fn(), rememberAudio:vi.fn(),
      save:vi.fn(), start:vi.fn(), download:vi.fn(), onBack:vi.fn()
    })));
    expect(button('detail-save').querySelector('svg.lucide-trash-2')).toBeTruthy();
    await tap('detail-save');
    expect(loadState().favorites).toHaveLength(1);
    expect(createAppStore().getState().titles.has(item.id)).toBe(true);
    await tap('detail-save');
    expect(remove).toHaveBeenCalledTimes(2);
    expect(forget).toHaveBeenCalledWith(item);
    expect(loadState().favorites).toEqual([]);
    expect(loadState().history[0].position).toBe(30);
    expect(createAppStore().getState().titles.has(item.id)).toBe(false);
  });
});
