import type { WebsiteEntry } from './continueWatching';
import { playbackTranslator } from './rezkaProgress';
import { t } from './i18n';
import type { Catalogue, Collection, DetailOptions, Item, Selection, Settings, Source, TitleDetails } from './types/types.ts';
import { VerificationRequired, isChallenge } from './challenge';
import { isNative, TV } from './plugins/native';
import { demoCategories, demoItems } from './demo';
import { categoryRoot, categorySlug } from './categories';
import { HTTPFailure, InvalidCatalogue, MirrorManager } from './mirrors';
import { rezkaAccount } from './rezkaAccount';
import { VerificationCoordinator } from './verification';
import { webVerificationResponse } from './webVerification';
export { normalizeMirror } from './mirrors';
const verification=new VerificationCoordinator();
type WatchLaterRemoval = 'local' | 'signed-out' | 'done';

async function requestOnWeb(url: string, method: string, body: string | undefined, referer: string | undefined, timeout: number, useCompanion: boolean) {
  const verified = useCompanion ? await webVerificationResponse(url, body, referer, timeout) : undefined;
  if (verified) return verified;
  const response = await fetch(`/api/rezka?url=${encodeURIComponent(url)}`, {
    method, body,
    headers: {
      ...(body !== undefined ? {'Content-Type': 'application/x-www-form-urlencoded'} : {}),
      ...(referer ? {'X-Rezka-Referer': referer} : {}),
      'X-Rezka-Timeout': String(timeout)
    },
    signal: AbortSignal.timeout(timeout + 1000)
  });
  return { text: await response.text(), status: response.status, url: response.headers.get('X-Rezka-URL') || url };
}

export function catalogueURL(base: string, page=1, filter?: string) {
  const url=new URL(base);url.searchParams.delete('page');url.searchParams.delete('filter');
  if(page>1)url.pathname=url.pathname.replace(/\/page\/\d+\/?$/,'/').replace(/\/?$/,'/')+`page/${page}/`;
  if(filter)url.searchParams.set('filter',filter);return url.href;
}
export class ContentSource {
  private mirrors:MirrorManager;
  private catalogueCache=new Map<string,{time:number;value:Promise<Catalogue>}>();
  private searchCache=new Map<string,{time:number;value:Promise<Catalogue>}>();
  private detailCache=new Map<string,Promise<TitleDetails>>();
  private pendingDetails=new Map<string,Promise<TitleDetails>>();
  private pendingWatchLaterRemovals=new Map<string,Promise<WatchLaterRemoval>>();
  private collectionIndexPending?:Promise<Collection[]>;
  constructor(public settings:Settings, public onMirror?:(url:string)=>void) {
    this.mirrors=new MirrorManager((...args)=>this.request(...args),()=>this.settings.mirror,url=>{this.settings={...this.settings,mirror:url};this.onMirror?.(url);});
  }
  async request(url: string, form?: Record<string,string>, referer?: string, timeout=18000, background=false, useCompanion=true) {
    const method=form?'POST':'GET',body=form?new URLSearchParams(form).toString():undefined;
    const options={url,method,body,referer,timeout};
    // Background requests must never launch a verification activity over playback.
    const quiet = background || (!form && new URL(url).pathname === '/continue/');
    const response=isNative?quiet?await TV.request(options):await verification.request(options,options=>TV.request(options),(url,request)=>TV.verify({url,request}),isChallenge)
      :await requestOnWeb(url,method,body,referer,timeout,useCompanion);
    if(isChallenge(response.text))throw new VerificationRequired(response.url);
    if(response.status<200||response.status>=300)throw new HTTPFailure(response.status);
    return response;
  }
  rebase(raw: string, base=this.settings.mirror) { const url=new URL(raw,base),origin=new URL(base);url.protocol=origin.protocol;url.host=origin.host;return url.href; }
  async withMirror<T>(operation:(base:string)=>Promise<T>):Promise<T> {
    return this.mirrors.run(operation);
  }
  async continueWatching(onSignedIn?:()=>void): Promise<WebsiteEntry[]> {
    const {mode, mirror} = this.settings;
    // Private history belongs only to the selected mirror. Do not fail over.
    if (mode !== 'live' || !await rezkaAccount(mirror)) return [];
    onSignedIn?.();
    const client = await import('./rezka');
    return client.continueList(this.request.bind(this), mirror);
  }
  async catalogue(path?: string,page=1,filter?:string):Promise<Catalogue> {
    if(this.settings.mode==='demo'){const root=path?categoryRoot(path):'',slug=path?categorySlug(path):'',genre=slug&&slug!==root?slug.replaceAll('-',' '):'';return {items:demoItems.filter(i=>(!root||i.kind===({films:'movie',series:'series',cartoons:'animation',animation:'anime'} as Record<string,string>)[root])&&(!genre||i.genre.toLowerCase()===genre)),hasNext:false,categories:demoCategories};}
    const key=`${path||''}:${page}:${filter||''}`,cached=this.catalogueCache.get(key);if(cached&&Date.now()-cached.time<60000){this.catalogueCache.delete(key);this.catalogueCache.set(key,cached);return cached.value;}
    const value=this.withMirror(async base=>{const client=await import('./rezka');
      const url=catalogueURL(path?this.rebase(path,base):base);
      const data=await client.catalogue(this.request.bind(this),base,page,{url,filter});
      if(!data.items.length&&page===1)throw new InvalidCatalogue('The catalogue could not be read. Choose another mirror.');return data;});this.catalogueCache.set(key,{time:Date.now(),value});while(this.catalogueCache.size>80)this.catalogueCache.delete(this.catalogueCache.keys().next().value!);value.catch(()=>{if(this.catalogueCache.get(key)?.value===value)this.catalogueCache.delete(key);});return value;
  }
  async search(query:string,page=1):Promise<Catalogue> {
    if(this.settings.mode==='demo')return {items:demoItems.filter(i=>(i.title+' '+i.genre).toLowerCase().includes(query.toLowerCase())),hasNext:false,categories:[]};
    const term=query.trim(),key=`${term.toLocaleLowerCase('ru-RU')}:${page}`,cached=this.searchCache.get(key);if(cached&&Date.now()-cached.time<60000){this.searchCache.delete(key);this.searchCache.set(key,cached);return cached.value;}
    const value=this.withMirror(async base=>{const client=await import('./rezka');
      return client.catalogue(this.request.bind(this),base,page,{query:term});
    });this.searchCache.set(key,{time:Date.now(),value});while(this.searchCache.size>40)this.searchCache.delete(this.searchCache.keys().next().value!);value.catch(()=>{if(this.searchCache.get(key)?.value===value)this.searchCache.delete(key);});return value;
  }
  async details(item:Item, options:DetailOptions={}):Promise<TitleDetails> {
    if(!item.page)return item;
    const key=item.page;
    const inFlight=this.pendingDetails.get(key);
    if(options.fresh&&inFlight)return inFlight;
    const cached=this.detailCache.get(key);
    if(!options.fresh&&cached){
      this.detailCache.delete(key);
      this.detailCache.set(key,cached);
      return cached;
    }
    if(inFlight)return inFlight.then(({episodeMarkers,...detail})=>detail);
    const pending=this.withMirror(async base=>{
      const client=await import('./rezka');
      const detail=await client.details(this.request.bind(this),base,this.rebase(key,base),item);
      if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('rezka-rating',{detail:{id:detail.id,rating:detail.rating||null}}));
      return detail;
    });
    this.pendingDetails.set(key,pending);
    const clearPending=()=>{if(this.pendingDetails.get(key)===pending)this.pendingDetails.delete(key);};
    void pending.then(clearPending,clearPending);
    // Keep private markers on the fresh response only. Catalogue and rating
    // lookups share the public metadata without propagating account state.
    const metadata=pending.then(({episodeMarkers,...detail})=>detail);
    this.detailCache.set(key,metadata);
    while(this.detailCache.size>100)this.detailCache.delete(this.detailCache.keys().next().value!);
    metadata.catch(()=>{if(this.detailCache.get(key)===metadata)this.detailCache.delete(key);});
    return options.fresh?pending:metadata;
  }
  forgetDetails(item: Item) {
    if (!item.page) return;
    const path = new URL(item.page, this.settings.mirror).pathname;
    for (const cache of [this.detailCache, this.pendingDetails]) {
      for (const key of cache.keys()) {
        if (new URL(key, this.settings.mirror).pathname === path) cache.delete(key);
      }
    }
  }

  async removeWatchLater(item: Item): Promise<WatchLaterRemoval> {
    if (this.settings.mode !== 'live' || !item.page || item.stream) return 'local';
    const mirror = this.settings.mirror;
    const titlePage = this.rebase(item.page, mirror);
    const postId = item.rezkaID || item.id;
    const key = `${mirror}:${postId}`;
    const pending = this.pendingWatchLaterRemovals.get(key);
    if (pending) return pending;
    const removal = this.removeWatchLaterFromAccount(mirror, titlePage, postId);
    this.pendingWatchLaterRemovals.set(key, removal);
    const settled = () => this.pendingWatchLaterRemovals.delete(key);
    void removal.then(settled, settled);
    return removal;
  }

  private async removeWatchLaterFromAccount(mirror: string, titlePage: string, postId: string): Promise<WatchLaterRemoval> {
    if (!await rezkaAccount(mirror)) return 'signed-out';

    const foldersPage = new URL('/favorites/', mirror);
    const {parseWatchLaterFolders, parseBookmarkMembership} = await import('./parser');
    // Both reads must use the same signed-in session as the mutation.
    const folders = await this.request(foldersPage.href, undefined, undefined, 8000, false, false);
    const failure = () => new Error(t('Could not remove this title from Rezka Watch Later.'));
    if (new URL(folders.url).origin !== foldersPage.origin ||
        new URL(folders.url).pathname.replace(/\/$/, '') !== '/favorites') throw failure();
    const watchLater = parseWatchLaterFolders(folders.text, folders.url);
    if (!watchLater.length) return 'done';

    const page = await this.request(titlePage, undefined, undefined, 8000, false, false);
    if (new URL(page.url).origin !== foldersPage.origin) throw failure();
    const membership = parseBookmarkMembership(page.text, page.url);
    if (!membership || !/^[1-9]\d*$/.test(postId) || (membership.postId && membership.postId !== postId)) throw failure();

    for (const folderId of watchLater) {
      if (!membership.folderIds.has(folderId)) continue;
      // Rezka uses a toggle. Check fresh membership so repeated removals cannot add a bookmark.
      const endpoint = new URL('/ajax/favorites/', mirror);
      try {
        const response = await this.request(endpoint.href,
          {post_id:postId, cat_id:folderId, action:'add_post'}, page.url, 8000, true, false);
        const result = JSON.parse(response.text);
        if (response.url === endpoint.href && [true, 1, '1', 'true'].includes(result?.success)) continue;
      } catch { /* A failed toggle must be retried only after checking membership again. */ }
      throw failure();
    }
    return 'done';
  }

  async prefetchDetails(item: Item, preferredTranslator?: string): Promise<{title:TitleDetails; episodeTranslator?:string}> {
    if (!item.page) return {title:item};
    const mirror = this.settings.mirror;
    const client = await import('./rezka');
    const title = await (this.pendingDetails.get(item.page) ?? client.details(
      (url, form, referer) => this.request(url, form, referer, 8000, true),
      mirror, this.rebase(item.page, mirror), item));
    const translators = title.translators?.filter(translator => !translator.premium);
    const defaultTranslator = translators?.find(translator => translator.selected)?.id;
    const episodeTranslator = translators?.find(translator => translator.id === preferredTranslator)?.id ??
      defaultTranslator ?? translators?.[0]?.id;
    if (title.isSeries && episodeTranslator &&
        (episodeTranslator !== defaultTranslator || !title.seasons?.some(season => season.episodes.length))) {
      const seasons = await this.readEpisodes(title, episodeTranslator, mirror, true).catch(() => undefined);
      if (seasons?.some(season => season.episodes.length)) return {title:{...title, seasons}, episodeTranslator};
      return {title, episodeTranslator:defaultTranslator};
    }
    return {title, episodeTranslator};
  }
  async rating(item:Item):Promise<string|null>{
    if(item.rating)return item.rating;if(!item.page)return null;
    if(isNative){await verification.idle();const result=await TV.rating({url:this.rebase(item.page!)});return result.rating;}
    const detail=await this.details(item);return detail.ratings?.find(r=>r.name==='IMDb')?.value||detail.rating||null;
  }
  async episodes(item:Item,translator:string) {
    if(!item.page)return item.seasons||[];
    return this.withMirror(base=>this.readEpisodes(item,translator,base));
  }
  private async readEpisodes(item: Item, translator: string, base: string, background=false) {
    const r = await this.ajax(base,{id:item.rezkaID||item.id,translator_id:translator,action:'get_episodes'},item.page!,background);
    const {parseSeasons} = await import('./parser');
    return parseSeasons(r.seasons||'',r.episodes||'',item.schedule);
  }
  async ajax(base:string,form:Record<string,string>,page:string,background=false) {
    const r=await this.request(new URL(`ajax/get_cdn_series/?t=${Date.now()}`,base).href,form,this.rebase(page,base),
      background ? 8000 : undefined,background);
    const data=JSON.parse(r.text);if(![true,1,'1','true'].includes(data.success))throw new Error(data.message||t('This title is unavailable.'));return data;
  }
  async playback(item:Item,selection:Selection):Promise<Source> {
    if(item.stream)return {streams:[{quality:'Original',url:item.stream,alternatives:[]}],subtitles:[],headers:{}};
    const translator=playbackTranslator(item,selection);
    if(!translator||item.translators?.find(t=>t.id===translator)?.premium)throw new Error(t('Choose an available translation.'));
    if(item.isSeries&&(!selection.season||!selection.episode))throw new Error(t('Choose a season and episode.'));
    return this.withMirror(async base=>{
      const client=await import('./rezka');
      const referer=this.rebase(item.page!,base);
      const result=await client.playback(this.request.bind(this),base,referer,item,translator,selection);
      return {...result,headers:{Referer:referer,'User-Agent':'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'}};
    });
  }
  async collections(page=1) {
    if(this.settings.mode==='demo')return [{name:'An evening elsewhere',url:'preview:collection',image:'/artwork/scifi.jpg',count:'12 stories'}];
    return this.withMirror(async base=>{const r=await this.request(catalogueURL(new URL('collections/',base).href,page));const {parseCollections}=await import('./parser');return parseCollections(r.text,r.url);});
  }
  async collectionIndex():Promise<Collection[]>{
    if(this.settings.mode==='demo')return this.collections();
    if(this.collectionIndexPending)return this.collectionIndexPending;
    const cacheKey=`rezka.collections.index.v1:${new URL(this.settings.mirror).host}`;
    try{const saved=JSON.parse(localStorage.getItem(cacheKey)||'null');if(saved&&Date.now()-saved.time<6*60*60*1000&&Array.isArray(saved.items)&&saved.items.every((item:Collection)=>typeof item.name==='string'&&typeof item.url==='string'&&typeof item.count==='string'))return saved.items;}catch{}
    const pending=this.withMirror(async base=>{
      const {parseCollectionPage}=await import('./parser'),items:Collection[]=[],seen=new Set<string>();
      for(let page=1;page<=100;page++){
        const response=await this.request(catalogueURL(new URL('collections/',base).href,page));
        const data=parseCollectionPage(response.text,response.url,page),fresh=data.items.filter(item=>!seen.has(new URL(item.url).pathname));
        if(!fresh.length&&data.hasNext)throw new Error(t('Collections could not be loaded completely. Try again.'));
        for(const item of fresh){seen.add(new URL(item.url).pathname);items.push(item);}
        if(!data.hasNext){if(!items.length)throw new Error(t('No collections are available on this mirror.'));try{localStorage.setItem(cacheKey,JSON.stringify({time:Date.now(),items}));}catch{}return items;}
      }
      throw new Error(t('The collection list could not be completed. Try another mirror.'));
    });
    this.collectionIndexPending=pending;
    try{return await pending;}finally{if(this.collectionIndexPending===pending)this.collectionIndexPending=undefined;}
  }
  async comments(item:Item,page=1) {
    if(!item.page)return {comments:[],hasNext:false};
    return this.withMirror(async base=>{
      const client=await import('./rezka');
      return client.comments(this.request.bind(this),base,this.rebase(item.page!,base),item.id,page);
    });
  }
  async person(url:string) {
    return this.withMirror(async base=>{
      const client=await import('./rezka');
      return client.person(this.request.bind(this),base,this.rebase(url,base));
    });
  }
}
