import type { Scraper } from 'rezka.js/core/scraper';

export const transport = (
  base: string,
  request: (url: string, form?: Record<string, string>, referer?: string) => Promise<{ text: string; url: string }>,
  referer?: string,
  prepare: (text: string) => string = (text) => text
) => {
  let lastResponse: { text: string; url: string } | null = null;

  const get = async (path: string, options?: { searchParams?: URLSearchParams | Record<string, string> }) => {
    const url = new URL(path, base);
    if (url.origin !== new URL(base).origin) throw new Error('Invalid origin');

    if (options?.searchParams) {
      const params = new URLSearchParams(options.searchParams);
      for (const [key, value] of params.entries()) {
        url.searchParams.set(key, value);
      }
    }

    const response = await request(url.href);
    lastResponse = response;
    return { body: prepare(response.text) };
  };

  const post = async (path: string, options: { form: Record<string, string | number> }) => {
    const url = new URL(path, base);
    if (url.origin !== new URL(base).origin) throw new Error('Invalid origin');

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(options.form)) {
      params.set(key, String(value));
    }
    url.searchParams.set('t', String(Date.now()));

    const response = await request(url.toString(), Object.fromEntries(params), referer);
    lastResponse = response;
    return { body: prepare(response.text) };
  };

  const response = () => {
    if (!lastResponse) throw new Error('No response available');
    return lastResponse;
  };

  const core = {
    logger: { warn() {} },
    get,
    client: { post }
  } as unknown as Scraper;

  return { core, response };
};
