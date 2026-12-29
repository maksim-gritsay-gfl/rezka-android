import { episodeNumbers, markerKey, parseEpisodeMarker, type EpisodeMarker } from './episodeMarkers';
import type { Movie, MovieDetails, PersonDetails } from 'rezka.js/types';
import { t } from './i18n';
import * as cheerio from 'cheerio';
import { isChallenge, VerificationRequired } from './challenge';
import { countryCodes } from './countries';
import type { Catalogue, Comment, Item, Kind, Link, Person, Season, TitleDetails, EpisodeSchedule } from './types/types.ts';
export { isChallenge, VerificationRequired } from './challenge';
export { countryCodes } from './countries';
function document(html: string, base: string) {
  if (isChallenge(html)) throw new VerificationRequired(base);
  return cheerio.load(html);
}
export function resolve(raw: string | undefined, base: string): string | undefined {
  if (!raw || raw.startsWith('data:')) return;
  try { const url = new URL(raw,base); return ['https:','http:'].includes(url.protocol)?url.href:undefined; } catch { return; }
}
export function kindFor(url: string): Kind {
  const path = new URL(url).pathname;
  return path.includes('/cartoons/')?'animation':path.includes('/animation/') || path.includes('/anime/')?'anime':path.includes('/series/')?'series':'movie';
}
function image($: cheerio.CheerioAPI, node: ReturnType<cheerio.CheerioAPI>, base: string) {
  const img = node.is('img,meta')?node:node.find('img').first();
  const srcset = img.attr('data-srcset') || img.attr('srcset');
  if(srcset) {
    const best = srcset.split(',').map(s=>s.trim().split(/\s+/)).sort((a,b)=>(parseFloat(b[1])||1)*(b[1]?.endsWith('x')?1000:1)-(parseFloat(a[1])||1)*(a[1]?.endsWith('x')?1000:1))[0];
    const result = resolve(best[0],base); if(result) return result;
  }
  for(const attr of ['data-original','data-lazy-src','data-src','src','content']) { const url=resolve(img.attr(attr),base);if(url)return url; }
}
function links($: cheerio.CheerioAPI, selector: string, base: string): Link[] {
  const seen=new Set<string>();
  return $(selector).toArray().flatMap(n=>{ const a=$(n);const url=resolve(a.attr('href'),base);if(!url||seen.has(url))return [];seen.add(url);return [{name:a.text().trim(),url,image:image($,a,base)}]; });
}
function people($:cheerio.CheerioAPI,role:string,base:string):Link[] {
  const seen=new Set<string>();return $(`[itemprop=${role}]`).toArray().flatMap(n=>{
    const node=$(n),a=node.is('a')?node:node.find('a').first(),url=resolve(a.attr('href'),base);
    if(!url||seen.has(url))return [];seen.add(url);
    return [{name:node.find('[itemprop=name]').first().text().trim()||a.text().trim(),url,image:resolve(node.attr('data-photo'),base)||image($,node,base)}];
  });
}
export function parseCatalogue(html: string, base: string, page=1, movies?: Movie[]): Catalogue {
  const $=document(html,base), seen=new Set<string>();
  const cards = new Map(movies?.map(movie=>[String(movie.id),movie]));
  const items = $('.b-content__inline_item').toArray().flatMap(node=>{
    const card=$(node),anchor=card.find('.b-content__inline_item-link a').first();
    const movie=cards.get(card.attr('data-id')||'');
    const title=movie?.title||anchor.text().trim(), url=resolve(card.attr('data-url')||movie?.url||anchor.attr('href'),base);
    if(!title||!url) return [];
    const id=card.attr('data-id')||new URL(url).pathname.match(/(?:^|\/)(\d+)-/)?.[1];
    if(!id||seen.has(id)) return [];seen.add(id);
    const info=movie?.details||card.find('.b-content__inline_item-link div').text().trim();
    const countries=countryCodes(info);
    return [{id,title,kind:kindFor(url),year:Number(info.match(/\b((?:19|20)\d{2})\b/)?.[1])||undefined,genre:info.split(',').slice(2).join(',').trim()||info,synopsis:'',poster:image($,card,base)||resolve(movie?.imageUrl,base),page:url,countries:countries.length?countries:undefined,isSeries:kindFor(url)==='series'} satisfies Item];
  });
  const paths=new Set<string>();
  const categories=links($,'a[href]',base).flatMap(link=>{
    const path=new URL(link.url).pathname;
    if(!/^\/(films|series|cartoons|animation)\/[a-z-]+\/?$/.test(path)||path.includes('/best')||!link.name||paths.has(path))return [];
    paths.add(path);return [{...link,kind:kindFor(link.url)}];
  });
  const hasNext=$('.b-navigation a').toArray().some(n=> Number($(n).text())>page||($(n).attr('href')||'').includes(`/page/${page+1}/`)||($(n).attr('href')||'').includes(`page=${page+1}`));
  return {items,hasNext,categories};
}
export function parseSeasons(seasonsHTML: string, episodesHTML=seasonsHTML, schedule: EpisodeSchedule[] = []): Season[] {
  const $=cheerio.load(seasonsHTML), e$=cheerio.load(episodesHTML);
  const titles = new Map<string, string>();
  for (const { rows } of schedule) {
    for (const { seasonId, episodeId, title } of rows) {
      if (seasonId && episodeId && title.trim()) titles.set(markerKey(seasonId, episodeId), title.trim());
    }
  }
  const seasons: Season[]=$('.b-simple_season__item').toArray().flatMap(n=>$(n).attr('data-tab_id')?[{id:$(n).attr('data-tab_id')!,title:$(n).text().trim(),episodes:[]}]:[]);
  for(const n of e$('.b-simple_episode__item').toArray()) {
    const node=e$(n), id=node.attr('data-episode_id');if(!id)continue;
    const season=node.attr('data-season_id')||node.parents('[id^="simple-episodes-list-"]').first().attr('id')?.replace('simple-episodes-list-','')||(seasons.length===1?seasons[0].id:undefined);
    if(!season)continue;
    if(!seasons.some(s=>s.id===season))seasons.push({id:season,title:`Season ${season}`,episodes:[]});
    const target=seasons.find(s=>s.id===season)!;
    if(!target.episodes.some(e=>e.id===id))target.episodes.push({id,title:titles.get(markerKey(season,id))||node.text().trim(),season});
  }
  return seasons;
}
export function parseDetails(html: string, base: string, item: Item, movie?: MovieDetails): TitleDetails {
  const $=document(html,base), text=(s:string)=>$(s).first().text().trim();
  const title=movie?.title||text('.b-post__title [itemprop=name], .b-post__title h1');if(!title)throw new Error(t('The title page could not be read. Try another mirror.'));
  const information: Record<string,string>={};
  $('table.b-post__info tr').each((_,n)=>{const row=$(n),label=(row.find('td.l h2').text()||row.find('td.l').text()).trim().replace(/[: ]+$/,'');const value=row.find('td:not(.l)').text().trim();if(label&&value)information[label]=value;});
  const args=html.match(/initCDN(?:Movies|Series)Events\((.*?)\);/s)?.[1].split(',').map(s=>s.trim())||[];
  const initial=args[1]?.match(/^\d+$/)?.[0];
  const translators=$('.b-translator__item').toArray().flatMap(n=>{const node=$(n),id=node.attr('data-translator_id');return id?[{id,name:node.text().trim()||movie?.translators?.find(row=>String(row.id)===id)?.name||t('Original translation'),selected:node.hasClass('active')||id===initial,premium:node.hasClass('b-prem_translator')}]:[];});
  if(!translators.length&&initial)translators.push({id:initial,name:t('Original translation'),selected:true,premium:false});
  const genres=$('[itemprop=genre]').toArray().map(n=>$(n).text().trim());
  const countries=countryCodes(information['Страна']||'');
  const ratings=['imdb','kp'].flatMap(name=>{const node=$(`.b-post__info_rates.${name}`),value=node.find('.bold').first().text().trim();return value?[{name:name==='imdb'?'IMDb':'Kinopoisk',value,url:resolve(node.find('a').attr('href'),base)}]:[];});
  const episodeMarkers: EpisodeMarker[] = [];
  const schedule: EpisodeSchedule[] = $('table.b-post__schedule_table, table.b-post__schedule_list, .b-post__schedule_list table').toArray().map(table => ({
    title: $(table).closest('.b-post__schedule_block').find('.b-post__schedule_block_title .title').text().trim(),
    rows: $(table).find('tr').toArray().flatMap(node => {
      const row = $(node), cell = row.find('.td-1'), episode = cell.text().trim();
      if (!episode) return [];
      const action = row.find('.watch-episode-action').first();
      const marker = parseEpisodeMarker(episode, cell.attr('data-id'), action.length ? action.hasClass('watched') : undefined);
      if (marker) episodeMarkers.push(marker);
      const numbers = marker ?? episodeNumbers(episode);
      return [{episode, seasonId:numbers?.season, episodeId:numbers?.episode,
        title:row.find('.td-2 b').text().trim(), date:row.find('.td-4').text().trim()}];
    })
  }));
  return {...item,title,originalTitle:movie?.originalTitle||text('.b-post__origtitle')||undefined,synopsis:movie?.description||text('.b-post__description_text'),poster:resolve($('.b-sidecover a[data-imagelightbox=cover]').attr('href'),base)||image($,$('.b-sidecover'),base)||item.poster,page:base,
    year:Number(information['Дата выхода']?.match(/\b((?:19|20)\d{2})\b/)?.[1])||item.year,
    duration:movie?.duration||Number(information['Время']?.match(/\d+/)?.[0])||item.duration,
    genre:genres.join(', ')||item.genre,rating:text('.b-post__info_rates.imdb .bold')||undefined,
    countries:countries.length?countries:item.countries,translators,seasons:parseSeasons(html,html,schedule),isSeries:html.includes('initCDNSeriesEvents')||$('.b-simple_season__item').length>0,
    rezkaID:args[0]?.match(/^\d+$/)?.[0]||item.id,ratings,
    actors:people($,'actor',base),directors:people($,'director',base),collections:links($,'tr td a[href*="/collections/"]',base),rankings:links($,'tr td a[href*="/best/"]',base),information,
    franchiseTitle:text('.b-post__franchise_link_title'),franchise:$('.b-post__partcontent_item').toArray().flatMap(n=>{const row=$(n),a=row.find('.td.title a').first(),url=resolve(a.attr('href'),base);return url?[{name:a.text().trim(),url,year:row.find('.td.year').text().trim(),rating:row.find('.td.rating i').text().trim()}]:[];}),schedule,episodeMarkers};

}
export function parseCollections(html: string, base: string) {
  const $=document(html,base);
  return $('.b-content__collections_item').toArray().flatMap(n=>{const card=$(n),url=resolve(card.attr('data-url')||card.find('a').attr('href'),base);return url?[{name:card.find('.title').text().trim(),url,image:image($,card,base),count:card.find('.num').text().trim()}]:[];});
}
export function parseWatchLaterFolders(html: string, base: string): string[] {
  const $ = document(html, base);
  const names = new Set(['watch later', 'later', 'смотреть позже', 'посмотреть позже', 'посмотрю позже',
    'позже', 'дивитися пізніше', 'переглянути пізніше', 'подивитися пізніше', 'подивлюся пізніше', 'пізніше']);
  const folders = $('.b-favorites_content__cats_list_link').toArray().flatMap(link => {
    const name = $(link).find('.name').text().trim().replace(/\s+/g, ' ').toLowerCase();
    const href = resolve($(link).attr('href'), base);
    const url = href ? new URL(href) : undefined;
    const id = url?.origin === new URL(base).origin ? url.pathname.match(/^\/favorites\/([1-9]\d*)\/?$/)?.[1] : undefined;
    return id ? [{id, name}] : [];
  });
  const exact = folders.filter(folder => names.has(folder.name));
  const alternatives = new Set(['want to watch', 'хочу посмотреть', 'буду смотреть', 'хочу подивитися', 'буду дивитися']);
  return [...new Set((exact.length ? exact : folders.filter(folder => alternatives.has(folder.name))).map(folder => folder.id))];
}

export function parseBookmarkMembership(html: string, base: string) {
  const $ = document(html, base);
  const holder = $('#user-favorites-holder');
  if (!holder.length) return undefined;
  return {
    postId: holder.attr('data-post_id'),
    folderIds: new Set(holder.find('.user-fav-check[checked]').toArray().map(input => $(input).attr('value')))
  };
}
export function parseCollectionPage(html:string,base:string,page=1){
  const $=document(html,base);
  const hasNext=$('.b-navigation a[href]').toArray().some(node=>{const href=$(node).attr('href')||'',number=Number(href.match(/\/page\/(\d+)/)?.[1]||new URL(href,base).searchParams.get('page'));return number>page;});
  return {items:parseCollections(html,base),hasNext};
}
export function parseComments(html: string, base: string): {comments: Comment[]; hasNext: boolean} {
  const $=document(html,base),seen=new Set<string>();
  const parents:{id:string;indent:number}[]=[];
  return {comments:$('.b-comment, li.comments-tree-item, div[id^="comment-id-"]').toArray().flatMap(n=>{
    const node=$(n),message=node.find('.message').first();if(!message.length)return [];
    const id=node.attr('data-id')||node.find('div[id^="comment-id-"]').attr('id')?.replace('comment-id-','')||node.attr('id')?.replace('comment-id-','');
    if(!id||seen.has(id))return [];seen.add(id);
    const indent=Number(node.attr('data-indent'))||0;while(parents.length&&parents[parents.length-1].indent>=indent)parents.pop();const parentID=parents[parents.length-1]?.id;parents.push({id,indent});
    return [{id,author:message.find('.info .name').text().trim(),date:message.find('.info .date').text().trim(),text:message.find('.text div[id^="comm-id-"]').text().trim()||message.find('.text').text().trim(),likes:node.find('.b-comment__likes_count i').text().trim(),indent,parentID,avatar:image($,node.find('.ava'),base)}];
  }),hasNext:$('.b-navigation a').length>0};
}
export function parsePerson(html: string, base: string, profile?: PersonDetails): Person {
  const $=document(html,base),name=profile?.name||$('.b-post__title [itemprop=name], .b-post__title .t1').first().text().trim();
  if(!name)throw new Error(t('This person page could not be read.'));
  return {name,originalName:profile?.originalName||$('.b-post__title [itemprop=alternativeHeadline]').text().trim(),image:image($,$('.b-post__infotable_left [itemprop=image]'),base)||resolve(profile?.photo,base),birthDate:$('[itemprop=birthDate]').text().trim(),jobs:$('[itemprop=jobTitle]').toArray().map(n=>$(n).text().trim()),filmography:parseCatalogue(html,base,1,Object.values(profile?.filmography||{}).flat()).items,careers:links($,'.b-person__career a',base).filter(link=>new URL(link.url).pathname.startsWith('/person/'))};
}
