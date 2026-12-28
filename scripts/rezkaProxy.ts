import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { CookieJar } from 'tough-cookie';
import { isChallenge } from '../src/core/isChallenge.ts';

// Only the development server sees mirror cookies. Different browser profiles
// and different mirror origins never share a jar.
export function createRezkaProxy() {
  const clients = new Map<string, Map<string, CookieJar>>();
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const url = new URL(new URL(req.url || '', 'http://localhost').searchParams.get('url') || '');
      const action = req.headers['x-rezka-account'];
      if (url.protocol !== 'https:' || url.username || url.password || url.port || isIP(url.hostname) ||
          url.hostname.startsWith('[') || url.hostname === 'localhost' || url.hostname.endsWith('.local') ||
          (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) ||
          (action && (req.method !== 'POST' || !['status','login','logout'].includes(String(action)) || url.href !== url.origin + '/'))) {
        res.statusCode = 403;
        return res.end();
      }
      const id = req.headers.cookie?.match(/(?:^|;\s*)rezkaPreview=([\da-f-]+)/)?.[1];
      let mirrors = id && clients.get(id);
      if (!mirrors) {
        const token = randomUUID();
        mirrors = new Map();
        if (clients.size >= 64) clients.delete(clients.keys().next().value!);
        clients.set(token, mirrors);
        res.setHeader('Set-Cookie', `rezkaPreview=${token}; HttpOnly; SameSite=Strict; Path=/api/rezka`);
      }

      const jar = mirrors.get(url.origin) ?? new CookieJar();
      mirrors.set(url.origin, jar);
      const signedIn = () => jar.getCookiesSync(url.origin).some(c => c.key === 'dle_user_id' && /^[1-9]\d*$/.test(c.value));
      if (action) res.setHeader('Content-Type', 'application/json');
      if (action === 'logout') {
        mirrors.delete(url.origin);
        return res.end(JSON.stringify({ signedIn: false }));
      }
      if (action === 'status') return res.end(JSON.stringify({ signedIn: signedIn() }));
      if (action === 'login') url.pathname = '/ajax/login/';

      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 65536) throw new Error();
        chunks.push(chunk);
      }
      const post = req.method === 'POST';
      const send = async (address: URL, body?: string | URLSearchParams) => {
        const cookie = jar.getCookieStringSync(address.href);
        const response = await fetch(address, {
          method: req.method, body,
          redirect: post ? 'error' : 'follow',
          signal: AbortSignal.timeout(Math.min(18000, Math.max(3000, Number(req.headers['x-rezka-timeout']) || 15000))),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
            Accept: '*/*', 'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.7',
            Referer: String(req.headers['x-rezka-referer'] || url.origin + '/'),
            ...(post ? {'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8','X-Requested-With':'XMLHttpRequest',Origin:url.origin} : {}),
            ...(cookie ? { Cookie: cookie } : {})
          }
        });
        const bytes = await response.arrayBuffer();
        let text: string;
        try { text = new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
        catch { text = new TextDecoder('windows-1251').decode(bytes); }
        return {response,text};
      };
      const body = post ? Buffer.concat(chunks).toString('utf8') : undefined;
      // Send both writes for a single keepalive request, even if the tab closes.
      if (post && url.pathname === '/ajax/send_save/' && body) {
        if (!signedIn()) { res.statusCode=204; return res.end(); }
        const save = new URLSearchParams(body);
        const watching = new URLSearchParams({action:'add',id:save.get('post_id') || '',translator_id:save.get('translator_id') || ''});
        const first = await send(new URL('/ajax/send_watching/',url),watching);
        if (!first.response.ok || isChallenge(first.text) || first.text.trim().startsWith('<')) throw new Error();
        for (const header of first.response.headers.getSetCookie()) jar.setCookieSync(header,first.response.url,{ignoreError:true});
        if (mirrors.get(url.origin)!==jar || !signedIn()) { res.statusCode=204; return res.end(); }
      }
      const {response,text} = await send(url,body);
      if (action === 'login') {
        if (isChallenge(text)) return res.end(JSON.stringify({ signedIn:false, challenge:true }));
        if (!response.ok || ![true,1,'1','true'].includes(JSON.parse(text).success)) {
          return res.end(JSON.stringify({ signedIn:false }));
        }
      }
      if (new URL(response.url).origin === url.origin) {
        for (const header of response.headers.getSetCookie()) jar.setCookieSync(header, response.url, { ignoreError:true });
      }
      if (action) return res.end(JSON.stringify({ signedIn:signedIn() }));
      res.statusCode = response.status;
      res.setHeader('Content-Type','text/plain; charset=utf-8');
      res.setHeader('X-Rezka-URL',response.url);
      res.end(text);
    } catch {
      res.statusCode = 502;
      res.end('Content request failed');
    }
  };
}
