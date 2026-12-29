const mirror = 'https://rezka.ag';
const publicPages = /^\/(?:$|(?:films|series|cartoons|animation|collections|collection|person|search|page)(?:\/|$))/;
const readActions = new Map([
  ['/ajax/get_cdn_series/', ['get_stream', 'get_movie', 'get_episodes']],
  ['/ajax/get_comments/', null],
  ['/ajax/person_info/', null]
]);

function mirrorURL(value) {
  try {
    const url = new URL(value);
    if (url.origin === mirror && !url.username && !url.password) return url;
  } catch {}
}

function storageKey(tabId) {
  return `rezka-tab-${tabId}`;
}

async function existingTab(key) {
  const id = (await chrome.storage.session.get(key))[key];
  if (typeof id !== 'number') return;
  try {
    const tab = await chrome.tabs.get(id);
    return mirrorURL(tab.url ?? tab.pendingUrl) ? tab : undefined;
  } catch {
    await chrome.storage.session.remove(key);
  }
}

async function openMirror(sender) {
  const key = storageKey(sender.tab.id);
  const existing = await existingTab(key);
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else {
    const tab = await chrome.tabs.create({
      url: mirror + '/', active: true, windowId: sender.tab.windowId, openerTabId: sender.tab.id
    });
    await chrome.storage.session.set({ [key]: tab.id });
  }
  return { type: 'opened' };
}

function isReadRequest(url, body) {
  if (body === undefined) return publicPages.test(url.pathname) && !url.searchParams.has('action');
  if (typeof body !== 'string' || body.length > 8192 || !readActions.has(url.pathname)) return false;
  const allowedActions = readActions.get(url.pathname);
  const action = new URLSearchParams(body).get('action');
  return allowedActions ? allowedActions.includes(action) : action === null;
}

// Runs in the isolated world of the tab the user opened for verification.
async function fetchFromMirror(address, body, referer, timeout) {
  const url = new URL(address);
  if (url.origin !== location.origin) return { type: 'failed' };
  const post = body !== null;
  const reply = await fetch(url.href, {
    method: post ? 'POST' : 'GET',
    body: post ? body : undefined,
    headers: post ? {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Requested-With': 'XMLHttpRequest'
    } : undefined,
    referrer: referer || undefined,
    credentials: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout)
  });
  const bytes = await reply.arrayBuffer();
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1251').decode(bytes);
  }
  return { type: 'response', text, status: reply.status, url: reply.url };
}

async function handle(request, sender) {
  if (!sender.tab || sender.frameId !== 0 ||
      !['http://127.0.0.1:5173', 'http://localhost:5173'].includes(sender.origin)) return { type: 'unavailable' };
  if (request?.type === 'open') return openMirror(sender);
  if (request?.type !== 'request') return { type: 'unavailable' };
  const target = mirrorURL(request.url);
  if (!target || !isReadRequest(target, request.body)) return { type: 'unavailable' };
  const tab = await existingTab(storageKey(sender.tab.id));
  if (!tab) return { type: 'unavailable' };
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: fetchFromMirror,
      args: [target.href, request.body ?? null, mirrorURL(request.referer)?.href ?? null,
        Math.max(1000, Math.min(Number(request.timeout) || 18000, 18000))]
    });
    return result ?? { type: 'failed' };
  } catch {
    return { type: 'failed' };
  }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  handle(request, sender).then(sendResponse, () => sendResponse({ type: 'failed' }));
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
  void chrome.storage.session.remove(storageKey(tabId));
});
