// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import verification from './fixtures/rezka/verification.json';
import { createRezkaProxy } from '../scripts/rezkaProxy';

afterEach(() => vi.unstubAllGlobals());

function harness() {
  const handler = createRezkaProxy();
  const upstream = vi.fn(async (url: URL, options: RequestInit) => {
    const headers = new Headers();
    if (url.pathname === '/ajax/login/') {
      headers.append('set-cookie','dle_user_id=42; HttpOnly; Secure; Path=/; Max-Age=600');
      headers.append('set-cookie','dle_password=synthetic; HttpOnly; Secure; Path=/');
    } else headers.append('set-cookie','theme=dark; Path=/');
    return {url:url.href, ok:true, status:200, headers,
      arrayBuffer: async () => new TextEncoder().encode('{"success":true}')};
  });
  vi.stubGlobal('fetch',upstream);
  async function request(cookie='',action='',url='https://example.org/',body='') {
    const req = Object.assign(Readable.from([Buffer.from(body)]), {
      url:'/?url='+encodeURIComponent(url), method:action || body ? 'POST':'GET',
      headers:{cookie, 'x-rezka-account':action}
    });
    let session = cookie, text = '';
    const res = {
      setHeader(key:string,value:string) { if(key==='Set-Cookie') session=value.split(';')[0]; },
      end(data:string) { text=data; },
    };
    await handler(req as unknown as IncomingMessage,res as unknown as ServerResponse);
    return {session,text};
  }
  return {request,upstream};
}

it('reuses and merges cookies for GET and POST without exposing them to the browser',async()=>{
  const {request,upstream}=harness();
  const {session,text}=await request('','login',undefined,'login_name=demo');
  expect(text).toBe('{"signedIn":true}');
  expect(upstream.mock.calls[0][0].href).toBe('https://example.org/ajax/login/');
  expect(upstream.mock.calls[0][1].redirect).toBe('error');
  await request(session,'','https://example.org/films/');
  await request(session,'','https://example.org/ajax/get_cdn_series/','id=42');
  const headers=upstream.mock.calls.map(([,options])=>new Headers(options.headers));
  expect(headers[1].get('cookie')).toContain('dle_user_id=42');
  expect(headers[2].get('cookie')).toContain('dle_password=synthetic');
  expect(headers[2].get('cookie')).toContain('theme=dark');
});

it('isolates clients and mirrors, and forgets the selected session on logout',async()=>{
  const {request,upstream}=harness();
  const {session}=await request('','login');
  expect((await request(session,'status')).text).toBe('{"signedIn":true}');
  await request('');
  await request(session,'','https://other.example.org/');
  await request(session,'logout');
  await request(session);
  expect(upstream).toHaveBeenCalledTimes(4);
  for (const [,opts] of upstream.mock.calls.slice(1)) expect(new Headers(opts.headers).has('cookie')).toBe(false);
});

it('recognizes the recorded HTTP 200 verification page without retrying login', async () => {
  const {request,upstream} = harness();
  upstream.mockImplementationOnce(async url => ({
    url:url.href, ok:true, status:verification.status, headers:new Headers(),
    arrayBuffer:async () => new TextEncoder().encode(verification.marker)
  }));
  const {session,text} = await request('','login',undefined,'login_name=demo');
  expect(upstream.mock.calls[0][0].pathname).toBe(verification.path);
  expect(JSON.parse(text)).toEqual({signedIn:false,challenge:true});
  expect((await request(session,'status')).text).toBe('{"signedIn":false}');
  expect(upstream).toHaveBeenCalledTimes(1);
});

it('only uploads progress for a signed-in mirror and registers the title before saving',async()=>{
  const {request,upstream}=harness();
  const url='https://example.org/ajax/send_save/';
  const body='post_id=42&translator_id=3&season=0&episode=0&current_time=0.2500&duration=120.0000';
  await request('','',url,body);
  expect(upstream).not.toHaveBeenCalled();
  const {session}=await request('','login');
  await request(session,'',url,body);
  expect(upstream.mock.calls.map(([url])=>url.pathname)).toEqual(['/ajax/login/','/ajax/send_watching/','/ajax/send_save/']);
  expect(String(upstream.mock.calls[1][1].body)).toBe('action=add&id=42&translator_id=3');
  expect(String(upstream.mock.calls[2][1].body)).toBe(body);
  await request(session,'logout');
  await request(session,'',url,body);
  expect(upstream).toHaveBeenCalledTimes(3);
});
