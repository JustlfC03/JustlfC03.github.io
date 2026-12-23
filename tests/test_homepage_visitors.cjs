const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const stats = require('../_data/visitor_stats.json');
assert.doesNotMatch(fs.readFileSync('assets/js/homepage.js', 'utf8'), /mapmyvisitors/i,
  'The visitor counter must work independently of the deferred homepage script');
const head = fs.readFileSync('_includes/head.html', 'utf8');
const preload = head.match(/{% if jekyll.environment == "production" %}\s*<script>([\s\S]*?)<\/script>/)[1]
  .replace(/{{ site\.data\.visitor_stats\.(\w+) \| jsonify }}/g, (_, key) => JSON.stringify(stats[key]));
const footer = fs.readFileSync('_includes/home-footer.html', 'utf8');
const fallback = footer.match(/class="profile-visitors__count">([^<]*)</)[1];
assert.doesNotMatch(fallback, /\d|\{\{/);
assert.match(footer, /data-min-pageviews="{{ site.data.visitor_stats.total_pageviews }}"/);
assert.match(footer, /href="{{ site.data.visitor_stats.source_url }}"/);

// Run the homepage without contacting the tracker or recording a visit.
function openPage({hostname = stats.hostname, protocol = 'https:', earlyText = '', earlyError = false} = {}) {
  const count = {textContent: fallback};
  const attrs = {'data-min-pageviews': String(stats.total_pageviews)};
  const badge = {getAttribute: key => attrs[key], querySelector: () => count};
  const hints = [];
  const scripts = [];
  const label = {textContent: ''};
  const observers = new Map();
  const listeners = new Map();
  let source;
  class MutationObserver {
    constructor(callback) { this.callback = callback; }
    observe(target) { this.target = target; observers.set(target, this.callback); }
    disconnect() { observers.delete(this.target); }
  }
  const document = {
    readyState: 'loading',
    addEventListener(type, listener, options) {
      assert.equal(options.once, true);
      listeners.set(type, listener);
    },
    removeEventListener(type) { listeners.delete(type); },
    documentElement: {},
    head: {appendChild: link => hints.push(link)},
    body: null,
    querySelectorAll: () => [],
    querySelector: selector => ({
      '.profile-visitors': document.readyState === 'loading' ? null : badge,
    })[selector],
    createElement: tag => tag === 'link' ? {} : ({
      setAttribute() {},
      remove() { source = null; },
      querySelector: selector => selector === '.mapmyvisitors-visitors' && label.textContent ? label : null,
      appendChild: script => scripts.push(script),
    }),
  };
  const window = {location: {hostname, protocol}, addEventListener() {}};
  const context = vm.createContext({window, document, MutationObserver});
  vm.runInContext(preload, context);
  observers.get(document.documentElement)?.();
  assert.equal(scripts.length, 0, 'Preloading must not execute the tracker');
  document.body = {appendChild(node) { source = node; }};
  observers.get(document.documentElement)?.();
  assert.ok(!observers.has(document.documentElement), 'Stop watching once the body exists');
  assert.equal(scripts.length, hints.length, 'Start the widget before the deferred homepage script');
  function update(text) {
    label.textContent = text;
    (observers.get(label) || observers.get(source))?.();
  }
  if (earlyText) update(earlyText);
  if (earlyError) {
    scripts[0].onerror();
    assert.equal(listeners.size + observers.size, 0);
  }
  assert.equal(count.textContent, fallback, 'No display before the footer exists');
  document.readyState = 'interactive';
  listeners.get('readystatechange')?.();
  if (!earlyText) assert.equal(count.textContent, fallback, 'Do not render an old count at startup');
  return {count, hints, scripts, update};
}

const first = openPage();
assert.deepEqual(first.scripts.map(script => script.src), [stats.widget_url]);
assert.deepEqual(first.hints, [{rel: 'preload', as: 'script', fetchPriority: 'high', href: first.scripts[0].src}]);
assert.equal(first.scripts[0].fetchPriority, 'high');
assert.equal(first.scripts[0].crossOrigin, first.hints[0].crossOrigin);
assert.equal(first.scripts[0].async, true);
assert.equal(first.scripts[0].id, 'mapmyvisitors');
const total = stats.total_pageviews + 125;
const formatted = total.toLocaleString('en-US');
const snapshot = stats.total_pageviews.toLocaleString('en-US');
const early = openPage({earlyText: `${formatted} Total Pageviews`});
assert.equal(early.count.textContent, formatted, 'Read a result already present before the footer');
assert.equal(early.scripts.length, 1);
assert.equal(openPage({earlyText: `${snapshot} Total Pageviews`}).count.textContent, fallback);
assert.equal(openPage({earlyError: true}).count.textContent, fallback);
for (const invalid of [`${snapshot} Total Pageviews`, `${total} Visits`, '1 Total Pageviews', '10,00,0 Total Pageviews', '']) {
  first.update(invalid);
  assert.equal(first.count.textContent, fallback);
}
first.update(`${formatted} Total Pageviews`);
assert.equal(first.count.textContent, formatted);
first.update(`${total - 1} Total Pageviews`);
assert.equal(first.count.textContent, formatted, 'Later updates cannot lower the total');

const reopened = openPage();
reopened.update(`${total + 1}Total Pageviews`);
assert.equal(reopened.count.textContent, (total + 1).toLocaleString('en-US'));
const blocked = openPage();
blocked.scripts[0].onerror();
blocked.update(`${formatted} Total Pageviews`);
assert.equal(blocked.count.textContent, fallback);
for (const host of ['localhost', '127.0.0.1', 'preview.example.org', '']) {
  const preview = openPage({hostname: host, protocol: host ? 'https:' : 'file:'});
  assert.equal(preview.hints.length, 0);
  assert.equal(preview.scripts.length, 0);
}
console.log('Visitor preload, early startup, fast and slow responses, validation, failure and preview checks passed.');
