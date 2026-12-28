import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { CookieJar } from 'tough-cookie';
import { load } from 'cheerio';
import { isChallenge } from '../src/core/isChallenge.ts';

const {REZKA_MIRROR:root, REZKA_LOGIN:login, REZKA_PASSWORD:password} =
  parseEnv(readFileSync('.tools/.env.rezka.local', 'utf8'));
if (root !== 'https://rezka.ag/' || !login || !password) throw new Error('Missing local rezka.ag test configuration');
const jar = new CookieJar();

function fixture(name, value) {
  const data = JSON.stringify(value, null, 2) + '\n';
  if ([login, password, encodeURIComponent(login)].some(secret => data.includes(secret))) throw new Error('Private fixture data');
  mkdirSync('tests/fixtures/rezka', {recursive:true});
  writeFileSync('tests/fixtures/rezka/' + name + '.json', data);
}

async function request(path, body) {
  const url = new URL(path, root);
  if (url.origin !== new URL(root).origin) throw new Error('Unexpected origin');
  const cookie = jar.getCookieStringSync(url.href);
  const response = await fetch(url, {
    method:body ? 'POST':'GET', body, redirect:'error', signal:AbortSignal.timeout(18000),
    headers:{
      'User-Agent':'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language':'ru-RU,ru;q=0.9,en;q=0.7', Referer:root,
      ...(cookie ? {Cookie:cookie}:{}),
      ...(body ? {'X-Requested-With':'XMLHttpRequest',Origin:url.origin}:{}),
    }
  });
  for (const header of response.headers.getSetCookie()) jar.setCookieSync(header,url.href,{ignoreError:true});
  const text = await response.text();
  console.log(path, response.status, isChallenge(text) ? 'verification required' : response.headers.get('content-type')?.split(';')[0]);
  if (isChallenge(text)) {
    // Capture only the observed page marker. Never save challenge scripts, IDs or cookies.
    const marker = text.match(/anubis_challenge|cf-turnstile|challenge-platform|cf-browser-verification|just a moment|\.within\.website/i)?.[0];
    if (marker) fixture('verification',{path,status:response.status,marker});
    throw new Error('Verification required');
  }
  if (!response.ok) throw new Error('HTTP failure');
  return text;
}

try {
  const raw = await request('/ajax/login/',new URLSearchParams({login_name:login,login_password:password,login_not_save:'0'}));
  const success = [true,1,'1','true'].includes(JSON.parse(raw).success);
  const session = jar.getCookiesSync(root).some(c=>c.key==='dle_user_id' && /^[1-9]\d*$/.test(c.value));
  fixture('login',{success,session});
  if (!success || !session) throw new Error('Sign-in failed');
  const $ = load(await request('/films/'));
  const cards = $('.b-content__inline_item').toArray().flatMap(node=>{
    const card=$(node), id=card.attr('data-id'), link=card.find('.b-content__inline_item-link a').first();
    const title=link.text().trim(), path=new URL(link.attr('href') || '/',root).pathname;
    if (!id || !/^\d+$/.test(id) || !title || !path.startsWith('/films/')) return [];
    return [{id,title,path,info:card.find('.b-content__inline_item-link div').first().text().trim()}];
  }).slice(0,8);
  if (!cards.length) throw new Error('Empty catalogue');
  fixture('films',cards);
  console.log('Saved',cards.length,'public film records');
} catch (error) {
  const safe=['Verification required','HTTP failure','Sign-in failed','Empty catalogue','Private fixture data'];
  console.error(safe.includes(error.message) ? error.message : 'Recording failed without writing raw response data.');
  process.exitCode=1;
}
