import { afterEach, expect, it, vi } from 'vitest';
import { createAppStore } from '../src/stores/appStore';
import { ContentSource } from '../src/core/source';
import { defaults, loadState, recordProgress, saveState } from '../src/stores/store';
import type { Item } from '../src/core/types/types.ts';

const mirror='https://rezka.example/';
const item:Item={id:'77',title:'Example',genre:'Drama',synopsis:'',kind:'series',page:mirror+'series/77-example.html'};
const settings={...defaults.settings,mirror};
afterEach(()=>localStorage.clear());

it('hydrates the existing session, persists changes and isolates item markers from account changes',()=>{
  saveState({...defaults,settings,websiteHistory:{mirror,fetchedAt:10,rows:[{item,updatedAt:8}]}});
  const store=createAppStore();
  expect(store.getState().session.websiteHistory?.rows[0].item.id).toBe('77');
  store.getState().rememberTitle(mirror,{...item,episodeMarkers:[{season:'1',episode:'2',watched:true}]});
  expect(store.getState().titles.get('77')?.markers[0].watched).toBe(true);
  store.getState().commit(s=>({...s,favorites:[item]}));
  expect(loadState().favorites).toEqual([item]);
  expect(loadState().history).toEqual([]);
  store.getState().resetAccount();
  expect(store.getState().titles.size).toBe(0);
  expect(loadState().websiteHistory).toBeUndefined();
  store.getState().commit(s=>({...s,settings:{...settings,mirror:'https://other.example/'}}));
  store.getState().rememberTitle(mirror,item);
  expect(store.getState().titles.size).toBe(0);
});

it('bypasses prefetched details and reads changed markers on every entry',async()=>{
  const source=new ContentSource(settings);
  let watched=false;
  const request=vi.spyOn(source,'request').mockImplementation(async url=>({url,status:200,text:`
    <div class="b-post__title"><h1>Example</h1></div>
    <table class="b-post__schedule_table">
      <tr><td class="td-1" data-id="599">1 сезон 2 серия</td>
      <td class="td-3"><i class="watch-episode-action ${watched?'watched':''}"></i></td></tr>
      <tr><td class="td-1">1 сезон 3 серия</td></tr>
    </table>`}));
  await source.details(item);
  watched=true;
  const fresh=await source.details(item,{fresh:true});
  expect(fresh.episodeMarkers).toEqual([{season:'1',episode:'2',scheduleId:'599',watched:true}]);
  expect((await source.details(item)).episodeMarkers).toBeUndefined();
  watched=false;
  expect((await source.details(item,{fresh:true})).episodeMarkers?.[0].watched).toBe(false);
  expect(request).toHaveBeenCalledTimes(3);
});

it('persists active details with their markers, updates them and removes finished titles', () => {
  const saved = {season:'1', episode:'2', translator:'dub'};
  const history = recordProgress([], item, saved, 30, 120);
  const websiteItem = {...item, id:'78', page:mirror+'series/78-example.html'};
  saveState({...defaults, settings, history,
    websiteHistory:{mirror, fetchedAt:100, rows:[{item:websiteItem, updatedAt:100}]}});
  const store = createAppStore();
  store.getState().rememberTitle(mirror, {...item, synopsis:'Cached details',
    episodeMarkers:[{season:'1', episode:'1', watched:true}]}, 'dub');
  store.getState().rememberTitle(mirror, {...websiteItem, synopsis:'Website details'});
  store.getState().rememberTitle(mirror, {...item, id:'79', synopsis:'Never watched'});

  const reopened = createAppStore();
  expect(reopened.getState().titles.get('77')).toMatchObject({
    item:{synopsis:'Cached details'}, markers:[{season:'1', episode:'1', watched:true}], episodeTranslator:'dub'
  });
  expect(reopened.getState().titles.get('78')?.item.synopsis).toBe('Website details');
  expect(reopened.getState().titles.has('79')).toBe(false);
  reopened.getState().rememberTitle(mirror, {...item, synopsis:'Fresh details', episodeMarkers:[]}, 'dub');
  expect(createAppStore().getState().titles.get('77')).toMatchObject({item:{synopsis:'Fresh details'}, markers:[]});
  reopened.getState().commit(state=>({...state, history:recordProgress(state.history,item,saved,120,120)}));
  expect(createAppStore().getState().titles.has('77')).toBe(false);
  reopened.getState().resetAccount();
  expect(createAppStore().getState().titles.size).toBe(0);
});
