const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto, createHash } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '../extension/popup/openrouter-connect.js'), 'utf8');

function setup({ promiseApi = false, unsupported = false, cancel = false, callback, exchange, storageError = false, pauseAuth = false } = {}) {
  const button = { disabled: false, addEventListener(type, handler) { this.click = handler; } };
  const status = { textContent: '', className: '' };
  const stored = { apiKey_openrouter: 'sk-or-previous', provider: 'openai', openrouterModel: 'chosen/model' };
  const writes = [];
  const requests = [];
  const authorizations = [];
  let resume;
  const api = { runtime: {}, storage: { local: { set(values, done) {
    if (storageError) {
      if (promiseApi) return Promise.reject(new Error('Storage unavailable'));
      api.runtime.lastError = { message: 'Storage unavailable' };
      done();
      delete api.runtime.lastError;
      return;
    }
    writes.push(values);
    Object.assign(stored, values);
    if (promiseApi) return Promise.resolve();
    done();
  } } } };
  if (!unsupported) api.identity = {
    getRedirectURL(route) { assert.equal(route, 'openrouter'); return 'https://extension.chromiumapp.org/openrouter'; },
    launchWebAuthFlow(options, done) {
      authorizations.push(options);
      const authUrl = new URL(options.url);
      const redirect = new URL(authUrl.searchParams.get('callback_url'));
      redirect.searchParams.set('code', 'authorization-code');
      const returned = callback ? callback(redirect) : redirect.href;
      if (promiseApi) return cancel ? Promise.reject(new Error('Secret raw error')) : Promise.resolve(returned);
      const finish = () => {
        if (cancel) api.runtime.lastError = { message: 'Secret raw error' };
        done(cancel ? undefined : returned);
        delete api.runtime.lastError;
      };
      if (pauseAuth) resume = finish;
      else finish();
    }
  };
  vm.runInNewContext(source, {
    [promiseApi ? 'browser' : 'chrome']: api,
    crypto: webcrypto,
    Uint8Array, TextEncoder, URL,
    btoa: text => Buffer.from(text, 'binary').toString('base64'),
    document: { getElementById: id => id === 'connect' ? button : status },
    async fetch(url, options) {
      requests.push({ url, options });
      return exchange || { ok: true, async json() { return { key: 'sk-or-new-key' }; } };
    }
  });
  return { button, status, stored, writes, requests, authorizations, resume: () => resume() };
}

function unchanged(test) {
  assert.equal(test.writes.length, 0);
  assert.equal(test.stored.apiKey_openrouter, 'sk-or-previous');
  assert.equal(test.stored.provider, 'openai');
  assert.equal(test.stored.openrouterModel, 'chosen/model');
  assert.match(test.status.className, /error/);
  assert.equal(test.button.disabled, false);
  assert.doesNotMatch(test.status.textContent, /Secret raw error/);
}

async function main() {
  for (const promiseApi of [false, true]) {
    const test = setup({ promiseApi });
    assert.equal(test.authorizations.length, 0, 'Sign-in must require an explicit click');
    await test.button.click();
    const options = test.authorizations[0];
    const auth = new URL(options.url);
    const redirect = new URL(auth.searchParams.get('callback_url'));
    assert.equal(auth.origin + auth.pathname, 'https://openrouter.ai/auth');
    assert.equal(options.interactive, true);
    assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
    assert.match(redirect.searchParams.get('state'), /^[A-Za-z0-9_-]{43}$/);
    assert.equal(test.requests.length, 1);
    const { url, options: exchange } = test.requests[0];
    const payload = JSON.parse(exchange.body);
    assert.equal(url, 'https://openrouter.ai/api/v1/auth/keys');
    assert.equal(exchange.method, 'POST');
    assert.equal(exchange.headers['Content-Type'], 'application/json');
    assert.equal(exchange.credentials, 'omit');
    assert.equal(exchange.redirect, 'error');
    assert.deepEqual(Object.keys(payload).sort(), ['code', 'code_challenge_method', 'code_verifier']);
    assert.equal(payload.code, 'authorization-code');
    assert.equal(payload.code_challenge_method, 'S256');
    assert.match(payload.code_verifier, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(auth.searchParams.get('code_challenge'), createHash('sha256').update(payload.code_verifier).digest('base64url'));
    assert.notEqual(redirect.searchParams.get('state'), payload.code_verifier);
    assert.equal(test.stored.apiKey_openrouter, 'sk-or-new-key');
    assert.equal(test.stored.provider, 'openrouter');
    assert.equal(test.stored.openrouterModel, 'chosen/model');
    assert.deepEqual(Object.keys(test.writes[0]).sort(), ['apiKey_openrouter', 'provider']);
    assert.match(test.status.textContent, /Reopen Unbait/);
    assert.equal(test.button.disabled, true);

    const canceled = setup({ promiseApi, cancel: true });
    await canceled.button.click();
    unchanged(canceled);
    assert.equal(canceled.requests.length, 0);
  }

  const invalidCallbacks = [
    url => url.href.replace('extension.chromiumapp.org', 'evil.example'),
    url => url.href.replace('/openrouter?', '/different?'),
    url => url.href.replace('https://', 'http://'),
    url => url.href.replace('https://', 'https://user:password@'),
    url => { url.searchParams.set('state', 'wrong'); return url.href; },
    url => { url.searchParams.delete('state'); return url.href; },
    url => { url.searchParams.append('state', url.searchParams.get('state')); return url.href; },
    url => { url.searchParams.delete('code'); return url.href; },
    url => { url.searchParams.set('code', ' '); return url.href; },
    url => { url.searchParams.append('code', 'second'); return url.href; },
    url => { url.searchParams.set('error', '<script>secret</script>'); return url.href; },
    url => `${url.href}#code=evil`,
    () => 'not a URL',
    () => undefined
  ];
  for (const callback of invalidCallbacks) {
    const test = setup({ callback });
    await test.button.click();
    unchanged(test);
    assert.equal(test.requests.length, 0, 'Invalid callbacks must never exchange a code');
  }

  const badExchanges = [
    { ok: false, async json() { throw new Error('Must not read raw error body'); } },
    { ok: true, async json() { throw new Error('Secret raw error'); } },
    ...[null, {}, { key: 42 }, { key: 'sk-other-key' }, { key: 'sk-or-' }, { key: 'sk-or-key\n' }]
      .map(data => ({ ok: true, async json() { return data; } }))
  ];
  for (const exchange of badExchanges) {
    const test = setup({ exchange });
    await test.button.click();
    unchanged(test);
  }
  for (const promiseApi of [false, true]) {
    const test = setup({ storageError: true, promiseApi });
    await test.button.click();
    unchanged(test);
    assert.match(test.status.textContent, /save/);
  }

  const unsupported = setup({ unsupported: true });
  assert.equal(unsupported.button.disabled, true);
  assert.equal(unsupported.button.click, undefined);
  assert.match(unsupported.status.textContent, /manual key/);
  assert.equal(unsupported.writes.length, 0);

  const duplicate = setup({ pauseAuth: true });
  const first = duplicate.button.click();
  await duplicate.button.click();
  assert.equal(duplicate.button.disabled, true);
  while (!duplicate.authorizations.length) await new Promise(resolve => setImmediate(resolve));
  assert.equal(duplicate.authorizations.length, 1);
  duplicate.resume();
  await first;
  assert.equal(duplicate.requests.length, 1);
  assert.equal(duplicate.writes.length, 1);

  const retry = setup({ cancel: true });
  await retry.button.click();
  await retry.button.click();
  const states = retry.authorizations.map(({ url }) => new URL(new URL(url).searchParams.get('callback_url')).searchParams.get('state'));
  assert.notEqual(states[0], states[1], 'Each attempt must generate fresh state');
  const challenges = retry.authorizations.map(({ url }) => new URL(url).searchParams.get('code_challenge'));
  assert.notEqual(challenges[0], challenges[1], 'Each attempt must generate a fresh verifier');
  console.log('OpenRouter auth tests passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
