const origins = ['http://127.0.0.1:5173', 'http://localhost:5173'];

if (origins.includes(location.origin)) {
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.channel !== 'rezka-web-request') return;
    const { id, request } = event.data;
    let result;
    try {
      result = await chrome.runtime.sendMessage(request);
    } catch {
      result = { type: 'unavailable' };
    }
    window.postMessage({ channel: 'rezka-web-response', id, result }, location.origin);
  });
}
