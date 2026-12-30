// Run with: node scripts/test-openrouter-models.js (no network or API keys).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(`${__dirname}/../extension/popup/popup.js`, 'utf8');

class Element {
  constructor(tag = '') { this.tag = tag; this.children = []; this.value = ''; this.textContent = ''; this.listeners = {}; }
  appendChild(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; this.value = this.options[0]?.value || ''; }
  get options() { return this.children.flatMap(child => child.tag === 'optgroup' ? child.children : [child]); }
  addEventListener(type, fn) { this.listeners[type] = fn; }
}
const elements = new Map();
const element = id => {
  if (!elements.has(id)) elements.set(id, new Element());
  return elements.get(id);
};
let respond;
let calls = 0;
const stored = { openrouterModel: 'custom/saved' };
const context = vm.createContext({
  AbortSignal,
  document: { getElementById: element, querySelector: element, createElement: tag => new Element(tag) },
  chrome: { storage: { local: {
    get: (_key, cb) => cb(stored),
    set: async data => Object.assign(stored, data),
  } } },
  fetch: async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/models');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers, undefined, 'the public catalog needs no API key');
    calls++;
    return new Promise(resolve => { respond = resolve; });
  },
});
vm.runInContext(source.slice(source.indexOf('function showOpenRouterModel('), source.indexOf('// Info / About panel toggles')), context);
const model = (id, prompt, completion, output = 'text') => ({
  id, name: id, pricing: { prompt, completion },
  architecture: { input_modalities: ['text'], output_modalities: [output] },
});

(async () => {
  const select = element('openrouter-model');
  assert.equal(select.value, 'custom/saved');
  const first = context.loadOpenRouterModels();
  await context.loadOpenRouterModels();
  assert.equal(calls, 1, 'concurrent opens share one request');
  respond({ ok: false });
  await first;
  assert.equal(select.value, 'custom/saved');
  assert.match(element('openrouter-model-status').textContent, /Could not load/);

  const retry = context.loadOpenRouterModels();
  respond({ ok: true, json: async () => ({ data: [
    model('test/paid', '0.1', '0.2'), model('test/free', '0', '0'),
    model('test/free', '0', '0'), model('test/image', '0', '0', 'image'),
    model('test/unknown-price', undefined, undefined),
    model('test/request-fee', '0', '0'),
    model('invalid model', '0', '0'), model('openrouter/free', '0', '0'),
  ].map(m => m.id === 'test/request-fee' ? { ...m, pricing: { ...m.pricing, request: '1' } } : m) }) });
  await retry;
  assert.deepEqual(select.children[0].children.map(o => o.value), ['openrouter/free', 'test/free']);
  assert.deepEqual(select.children[1].children.map(o => o.value), ['test/paid', 'test/request-fee', 'test/unknown-price']);
  assert.equal(select.value, 'custom/saved', 'unlisted saved model remains selected');
  assert.ok(select.options.some(o => o.value === 'custom/saved'));
  assert.equal(stored.openrouterModel, 'custom/saved', 'catalog loading never persists a replacement');
  await context.loadOpenRouterModels();
  assert.equal(calls, 2, 'successful catalog loads once per popup');

  select.value = 'test/paid';
  assert.equal(stored.openrouterModel, 'custom/saved', 'choosing a paid model alone must not save it');
  await element('btn-save-model').listeners.click();
  assert.equal(stored.openrouterModel, 'test/paid');
  assert.equal(element('openrouter-model-summary').textContent, 'Model: test/paid');
  console.log('PASS: model catalog grouping, filtering, deduplication, fallback, retry, selection preservation, and explicit saving');
})().catch(error => { console.error(error); process.exitCode = 1; });
