// This page owns the in-memory PKCE verifier; nothing is sent to content scripts.
(() => {
  const promiseApi = typeof browser !== 'undefined';
  const api = promiseApi ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  const button = document.getElementById('connect');
  const status = document.getElementById('status');
  let pending = false;

  function showStatus(message, kind = '') {
    status.textContent = message;
    status.className = `status-msg ${kind}`;
  }

  // Firefox's browser namespace uses promises; Chrome's callback reports lastError.
  function callApi(owner, method, ...args) {
    if (promiseApi) return Promise.resolve(owner[method](...args));
    return new Promise((resolve, reject) => {
      owner[method](...args, result => {
        if (api.runtime.lastError) reject(new Error('Browser API failed'));
        else resolve(result);
      });
    });
  }

  function base64url(bytes) {
    return btoa(String.fromCharCode(...new Uint8Array(bytes)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function randomToken() {
    return base64url(crypto.getRandomValues(new Uint8Array(32)));
  }

  function callbackCode(returnedUrl, redirect, state) {
    const callback = new URL(returnedUrl);
    const codes = callback.searchParams.getAll('code');
    const states = callback.searchParams.getAll('state');
    if (callback.origin !== redirect.origin || callback.pathname !== redirect.pathname ||
        callback.username || callback.password || returnedUrl.includes('#') ||
        states.length !== 1 || states[0] !== state || callback.searchParams.has('error') ||
        codes.length !== 1 || !codes[0].trim() || codes[0] !== codes[0].trim()) {
      throw new Error('Invalid authorization callback');
    }
    return codes[0];
  }

  if (!api?.identity?.getRedirectURL || !api.identity.launchWebAuthFlow) {
    button.disabled = true;
    showStatus('Browser sign-in is unavailable here. Create a manual key using the link below, then paste it in Unbait.', 'error');
    return;
  }

  button.addEventListener('click', async () => {
    if (pending) return;
    pending = true;
    button.disabled = true;
    let complete = false;
    let failure = 'Could not start sign-in. Try again or use a manual key.';
    try {
      const verifier = randomToken();
      const state = randomToken();
      const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      const redirect = new URL(api.identity.getRedirectURL('openrouter'));
      redirect.searchParams.set('state', state);
      const auth = new URL('https://openrouter.ai/auth');
      auth.searchParams.set('callback_url', redirect.href);
      auth.searchParams.set('code_challenge', challenge);
      auth.searchParams.set('code_challenge_method', 'S256');
      showStatus('Complete sign-in in the OpenRouter window.');
      failure = 'Sign-in was canceled or could not finish. Try again or use a manual key.';
      const returnedUrl = await callApi(api.identity, 'launchWebAuthFlow', { url: auth.href, interactive: true });
      failure = 'The sign-in response could not be verified. Try connecting again.';
      const code = callbackCode(returnedUrl, redirect, state);
      showStatus('Saving your OpenRouter connection…');
      failure = 'Could not exchange the sign-in code. Try again or use a manual key.';
      const response = await fetch('https://openrouter.ai/api/v1/auth/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' })
      });
      if (!response.ok) throw new Error('Key exchange failed');
      const data = await response.json();
      if (typeof data?.key !== 'string' || !/^sk-or-\S+$/.test(data.key)) {
        throw new Error('Invalid OpenRouter key');
      }
      failure = 'Could not save the connection. Try again or use a manual key.';
      await callApi(api.storage.local, 'set', { apiKey_openrouter: data.key, provider: 'openrouter' });
      complete = true;
      showStatus('Connected. Reopen Unbait to continue. You can close this tab.', 'success');
    } catch {
      showStatus(failure, 'error');
    } finally {
      pending = false;
      button.disabled = complete;
    }
  });
})();
