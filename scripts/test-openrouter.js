// Run with: node scripts/test-openrouter.js (no network or API keys).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../extension/background/service-worker.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function boot(initial = {}, safari = false) {
  const stored = structuredClone(initial);
  const requests = [], messages = [];
  const state = { text: '', status: 200, streamError: false, updated: null };
  const storage = {
    get: async keys => Object.fromEntries((keys === null ? Object.keys(stored) : Array.isArray(keys) ? keys : [keys]).map(key => [key, stored[key]])),
    set: async data => Object.assign(stored, structuredClone(data)),
    remove: async keys => { for (const key of Array.isArray(keys) ? keys : [keys]) delete stored[key]; },
  };
  const context = vm.createContext({
    URL, TextDecoder, console: { log() {}, debug() {} },
    navigator: { userAgent: safari ? 'Safari' : 'Chrome' },
    chrome: {
      runtime: { id: 'test', onMessage: { addListener() {} } },
      storage: { local: storage, sync: { get: async () => ({}) }, onChanged: { addListener() {} } },
      tabs: { onUpdated: { addListener(fn) { state.updated = fn; } }, sendMessage: async (tab, message) => messages.push({ tab, ...message }) },
      scripting: {},
    },
    fetch: async (url, options) => {
      const body = JSON.parse(options.body);
      requests.push({ url, headers: options.headers, body });
      if (state.status !== 200) return { ok: false, status: state.status, json: async () => ({ error: { message: 'test error' } }) };
      if (!body.stream) return { ok: true, json: async () => ({ choices: [{ message: { content: state.text } }] }) };
      const event = JSON.stringify({ choices: [{ delta: { content: state.text } }] });
      // OpenRouter keepalive comments and every-byte fragments, including Hebrew UTF-8.
      const ending = state.streamError ? `data: ${JSON.stringify({ error: { code: 503 }, choices: [{ finish_reason: 'error' }] })}\n` : 'data: [DONE]';
      const bytes = new TextEncoder().encode(`: OPENROUTER PROCESSING\n\ndata:${event}\r\n\r\n${ending}`);
      let at = 0;
      return { ok: true, body: { getReader: () => ({ read: async () => at < bytes.length ? { done: false, value: bytes.slice(at, ++at) } : { done: true } }) } };
    },
  });
  vm.runInContext(source, context);
  await vm.runInContext('_migrationPromise', context);
  return { context, stored, requests, messages, state };
}

async function routing(safari) {
  const { context, stored, requests, messages, state } = await boot({ provider: 'openrouter', apiKey_openrouter: 'sk-or-test', apiKey: 'legacy-secret' }, safari);
  const headline = { id: 'headline-0', text: 'A teaser', url: 'https://example.com/story', context: 'The factual answer.' };
  state.text = JSON.stringify([{ id: headline.id, newTitle: 'תשובה אמיתית' }]);
  for (const mode of ['news', 'youtube']) {
    const result = await context.handleRewrite([headline], 7, mode);
    assert.equal(result.error, undefined);
    assert.equal(result.results[0].newTitle, 'תשובה אמיתית');
    const prefix = mode === 'news' ? 'unbait_cache_' : 'unbait_yt_cache_';
    assert.equal(stored[`${prefix}openrouter`][headline.url].newTitle, 'תשובה אמיתית');
  }
  state.text = '🟢 **Read** | תשובה\n\nAn informative summary.';
  await context.handleSummarizeArticle({ url: headline.url, title: 'Title', context: 'Article context' }, 7);
  await context.handleSummarizeYouTube({ url: 'https://www.youtube.com/watch?v=test', title: 'Video', transcript: 'Transcript' }, 7);
  assert.equal(messages.filter(m => m.action === 'gist-result' && m.summary === state.text).length, 2, 'both summary paths retain complete fragmented UTF-8');
  state.text = '[{"start":10,"end":20,"category":"sponsor","label":"Ad"}]';
  await context.handleDetectYouTubeAds({ url: 'https://www.youtube.com/watch?v=test', title: 'Video', videoId: 'test', transcript: '[0:10] A sponsor' }, 7);
  assert.equal(messages.find(m => m.action === 'yt-ads-result').segments[0].start, 10);
  assert.equal(requests.length, 5);
  for (const request of requests) {
    assert.equal(request.url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(request.headers.Authorization, 'Bearer sk-or-test');
    assert.equal(request.body.model, 'openrouter/free');
    assert.ok(request.body.max_tokens > 0);
    assert.equal(request.body.models, undefined, 'no automatic paid model fallback');
  }
  assert.equal(requests[0].body.stream, !safari);
  assert.equal(requests[2].body.stream, !safari);
  assert.equal(requests[4].body.stream, false);

  stored.openrouterModel = 'openai/gpt-4o-mini';
  await context.callLLMForText('openrouter', 'sk-or-test', 'system', 'user', { OPENAI_MAX_TOKENS: 1024 });
  assert.equal(requests.at(-1).body.model, 'openai/gpt-4o-mini');
  await context.callLLMForText('openai', 'sk-direct', 'system', 'user', {});
  assert.equal(requests.at(-1).url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(requests.at(-1).headers.Authorization, 'Bearer sk-direct');
  assert.equal(requests.at(-1).body.model, 'gpt-4o-mini');

  for (const [code, pattern] of [[401, /Invalid OpenRouter/], [402, /credits/], [403, /denied/], [429, /daily limits/], [503, /503/]]) {
    state.status = code;
    const result = await context.callProvider('openrouter', 'sk-or-test', [headline], 7);
    assert.match(result.error, pattern);
  }
  state.status = 200;
  state.text = '';
  assert.ok((await context.callProviderForSummary('openrouter', 'sk-or-test', 'system', 'user', 7, headline.url)).error);
  assert.ok((await context.callLLMForText('openrouter', 'sk-or-test', 'system', 'user', {})).error);
  if (!safari) {
    state.streamError = true;
    state.text = 'A partial answer';
    assert.match((await context.callProviderForSummary('openrouter', 'sk-or-test', 'system', 'user', 7, headline.url)).error, /stream failed/);
    state.text = JSON.stringify([{ id: headline.id, newTitle: 'Partial title' }]);
    assert.match((await context.callProvider('openrouter', 'sk-or-test', [headline], 7)).error, /stream failed/);
  }
  const count = requests.length;
  stored.openrouterModel = 'https://bad.invalid/?key=foo';
  assert.ok((await context.callLLMForText('openrouter', 'sk-or-test', 'system', 'user', {})).error);
  assert.equal(requests.length, count, 'invalid model never starts a request');
}

async function defaultsAndIsolation() {
  for (const [initial, expected] of [[{}, 'openrouter'], [{ apiKey: 'legacy' }, 'anthropic'], [{ apiKey_anthropic: 'legacy' }, 'anthropic'], [{ apiKey_openai: 'existing' }, 'openai'], [{ apiKey_gemini: 'existing' }, 'gemini'], [{ provider: 'gemini', apiKey_openrouter: 'sk-or-test' }, 'gemini']]) {
    const { stored } = await boot(initial);
    assert.equal(stored.provider, expected);
  }
  const { context, requests } = await boot({ provider: 'openrouter', apiKey: 'legacy-secret', apiKey_openai: 'direct-secret' });
  const result = await context.handleRewrite([{ context: 'context' }], 1);
  assert.match(result.error, /No API key/);
  assert.equal(requests.length, 0, 'missing OpenRouter key never falls back to another credential');
  await assert.rejects(context.saveTitleCache({}, 'unbait_cache_', 'unknown'));
}

(async () => {
  await defaultsAndIsolation();
  await routing(false);
  await routing(true);
  await tick();
  console.log('PASS: OpenRouter defaults, legacy connections, credential isolation, all five feature paths, selected models, Safari batching, UTF-8 streaming, API and stream errors');
})().catch(error => { console.error(error); process.exitCode = 1; });
