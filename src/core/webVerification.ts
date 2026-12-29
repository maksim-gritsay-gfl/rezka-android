const mirror = 'https://rezka.ag';

type Request = { type: 'open' } | {
  type: 'request';
  url: string;
  body?: string;
  referer?: string;
  timeout: number;
};

type Result = { type: 'opened' | 'unavailable' | 'failed' } |
  { type: 'response'; text: string; status: number; url: string };

export function supportsWebVerification(url: string) {
  return import.meta.env.DEV && new URL(url).origin === mirror;
}

function send(request: Request) {
  return new Promise<Result>(resolve => {
    const id = crypto.randomUUID();
    const timeout = request.type === 'open' ? 3000 : request.timeout + 1500;
    const timer = setTimeout(() => finish({ type: 'unavailable' }), timeout);

    function finish(result: Result) {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      resolve(result);
    }

    function receive(event: MessageEvent) {
      if (event.source !== window || event.origin !== location.origin ||
          event.data?.channel !== 'rezka-web-response' || event.data.id !== id) return;
      finish(event.data.result ?? { type: 'unavailable' });
    }

    window.addEventListener('message', receive);
    window.postMessage({ channel: 'rezka-web-request', id, request }, location.origin);
  });
}

let opened = false;

export async function openWebVerification() {
  opened = (await send({ type: 'open' })).type === 'opened';
  return opened;
}

export async function webVerificationResponse(url: string, body: string | undefined, referer: string | undefined, timeout: number) {
  if (!opened || !supportsWebVerification(url)) return;
  const response = await send({ type: 'request', url, body, referer, timeout });
  return response.type === 'response' ? response : undefined;
}
