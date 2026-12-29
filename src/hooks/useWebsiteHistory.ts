import { useCallback, useEffect, useRef, useState } from 'react';
import { isNative, TV } from '../core/plugins/native';
import type { ContentSource } from '../core/source';
import type { SavedState } from '../stores/store';

export function useWebsiteHistory(source:ContentSource,playing:boolean,state:SavedState,commit:(change:(s:SavedState)=>SavedState)=>void) {
  const [failed,setFailed]=useState(false);
  const [verified,setVerified]=useState<ContentSource>();
  const {mirror,mode}=state.settings;
  const cache=state.websiteHistory?.mirror===mirror?state.websiteHistory:undefined;
  const inPlayer=useRef(playing);
  inPlayer.current=playing;
  const current=useRef(cache);
  current.current=cache;
  const request=useRef<(afterExit?:boolean)=>void>(()=>{});
  const refresh=useCallback(()=>request.current(true),[]);
  const refreshOnOpen=useCallback(()=>request.current(),[]);
  useEffect(()=>{
    if(mode!=='live')return;
    let active=true, pending=false, queued=false;
    const load=async(afterExit=false)=>{
      // If a progress save finishes during a read, one trailing read sees it.
      if(pending){queued ||= afterExit;return;}
      pending=true;
      try {
        const rows=await source.continueWatching(()=>{
          if(active)setVerified(source);
        });
        if(!active)return;
        setFailed(false);
        if(rows===current.current?.rows)return;
        const websiteHistory=rows.length?{mirror,fetchedAt:Date.now(),rows:rows.slice(0,500)}:undefined;
        if(websiteHistory||current.current){
          current.current=websiteHistory;
          commit(s=>s.settings.mirror===mirror?{...s,websiteHistory}:s);
        }
      } catch { if(active&&!current.current)setFailed(true); }
      finally {
        pending=false;
        if(active&&queued){queued=false;void load(true);}
      }
    };
    request.current=afterExit=>void load(afterExit);
    void load();
    // Returning from native playback has its own notification after the final POST.
    let hiddenForPlayer=false;
    const visible=()=>{
      if(document.hidden){hiddenForPlayer=inPlayer.current;return;}
      if(!hiddenForPlayer&&!inPlayer.current)void load();
      hiddenForPlayer=false;
    };
    document.addEventListener('visibilitychange',visible);
    const listener=isNative?TV.addListener('historyChanged',refresh):undefined;
    return ()=>{
      active=false;request.current=()=>{};
      document.removeEventListener('visibilitychange',visible);
      void listener?.then(handle=>handle.remove());
    };
  },[source,mode,mirror,commit,refresh]);

  return {rows:mode==='live'&&verified===source?cache?.rows||[]:[],failed:mode==='live'&&failed,refresh,refreshOnOpen};
}
