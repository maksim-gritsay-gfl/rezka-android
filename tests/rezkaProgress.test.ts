import { afterEach, describe, it, expect, vi } from 'vitest';
import { browserProgress, progressTarget } from '../src/core/rezkaProgress';
import type { Item } from '../src/core/types/types.ts';

const mirror='https://example.com/', referer=mirror+'films/123-test.html';
const item:Item={id:'123',rezkaID:'42',title:'Test',kind:'movie',genre:'',synopsis:'',page:referer,
  translators:[{name:'First',id:'1',premium:false,selected:false},{name:'Selected',id:'7',premium:false,selected:true}]};
const source={headers:{Referer:referer},streams:[],subtitles:[]};

describe('progressTarget',()=>{
  it('matches the player ID and selected non-premium translator for movies',()=>{
    expect(progressTarget(item,{},source,mirror)).toEqual({referer,id:'42',translator:'7',season:'0',episode:'0'});
  });
  it('uses the episode and explicit translator for series',()=>{
    const series={...item,isSeries:true};
    expect(progressTarget(series,{},source,mirror)).toBeUndefined();
    expect(progressTarget(series,{translator:'1',season:'2',episode:'4'},source,mirror))
      .toMatchObject({translator:'1',season:'2',episode:'4'});
  });
  it('skips unrelated streams, invalid IDs and wrong origins',()=>{
    for(const patch of [{stream:'blob:local'},{page:undefined},{rezkaID:'invalid'},{translators:[]}]){
      expect(progressTarget({...item,...patch},{},source,mirror)).toBeUndefined();
    }
    expect(progressTarget(item,{},source,'https://other.example/')).toBeUndefined();
    expect(progressTarget(item,{}, {...source,headers:{}},mirror)).toBeUndefined();
  });
});

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it('throttles, flushes on pause and ignores duplicate exits even after network failures',async()=>{
  vi.useFakeTimers();
  const fetch=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
  vi.stubGlobal('fetch',fetch);
  const save=browserProgress(progressTarget(item,{},source,mirror));
  await save(5,120,false);
  await save(10,120,false);
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(30000);
  await save(30,120,false);
  expect(Object.fromEntries(fetch.mock.calls[1][1].body)).toEqual({
    post_id:'42',translator_id:'7',season:'0',episode:'0',current_time:'0.2500',duration:'120.0000'
  });
  await save(31,120,true);
  await save(31,120,true);
  await save(32,NaN,true);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('only refreshes on exit after the last write, never at periodic saves',async()=>{
  vi.useFakeTimers();
  const refresh=vi.fn();
  const fetch=vi.fn().mockResolvedValue({ok:true,status:200});
  vi.stubGlobal('fetch',fetch);
  const save=browserProgress(progressTarget(item,{},source,mirror),refresh);
  await save(0,120,false);
  expect(fetch).not.toHaveBeenCalled();
  await save(5,120,false);
  expect(refresh).not.toHaveBeenCalled();
  vi.advanceTimersByTime(30000);
  await save(35,120,false);
  expect(fetch).toHaveBeenCalledTimes(2);
  let release!:()=>void;
  fetch.mockImplementationOnce(()=>new Promise<void>(resolve=>{release=resolve;}));
  const final=save(9,120,true);
  save.finish();
  await Promise.resolve();
  expect(refresh).not.toHaveBeenCalled();
  release();
  await final;
  expect(refresh).toHaveBeenCalledTimes(1);
});
