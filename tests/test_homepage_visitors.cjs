const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const stats = require('../_data/visitor_stats.json');
const format = n => n.toLocaleString('en-US');
const snapshot = format(stats.total_pageviews);
const key = 'mapmyvisitors:pageviews:' + stats.project_id;
const saved = total => JSON.stringify({total, at: Date.now()});
const liquid = text => text.replace(/{{ site\.data\.visitor_stats\.(\w+) \| jsonify }}/g,
  (_, name) => JSON.stringify(stats[name]));
const head = fs.readFileSync('_includes/head.html', 'utf8');
const preload = liquid(head.match(/{% if jekyll.environment == "production" %}\s*<script>([\s\S]*?)<\/script>/)[1]);
const footer = fs.readFileSync('_includes/home-footer.html', 'utf8');
const counter = liquid(fs.readFileSync('_includes/visitor-count.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]);
assert.doesNotMatch(fs.readFileSync('assets/js/homepage.js', 'utf8'), /mapmyvisitors/i);
assert.match(footer, /href="{{ site.data.visitor_stats.source_url }}"/);
assert.match(footer, /class="profile-visitors__count"><noscript>{{ site.data.visitor_stats.total_pageviews }}<\/noscript><\/span>[\s\S]*{% include visitor-count.html %}/);

// Simulate the two inline scripts and one independent browser storage area.
function openPage({hostname = stats.hostname, protocol = 'https:', storage = new Map(),
  earlyText = '', earlyError = false, lateSource = false, blocked = false, readOnly = false} = {}) {
  const writes = [];
  const count = {
    get textContent() { return writes.at(-1) ?? String(stats.total_pageviews); },
    set textContent(value) { writes.push(value); },
  };
  const badge = {querySelector: () => count, title: 'Saved snapshot'};
  const hints = [], scripts = [];
  const label = {textContent: ''};
  const observers = new Map(), listeners = new Map();
  let source;
  class MutationObserver {
    constructor(callback) { this.callback = callback; }
    observe(target) { this.target = target; observers.set(target, this.callback); }
    disconnect() { observers.delete(this.target); }
  }
  const document = {
    readyState: 'loading',
    addEventListener(type, callback) { listeners.set(type, callback); },
    documentElement: {},
    head: {appendChild: link => hints.push(link)},
    body: null,
    querySelector: selector => ({
      '.profile-visitors': badge, '.home-footer__visitor-source': source,
    })[selector],
    createElement: tag => tag === 'link' ? {} : ({
      setAttribute() {},
      remove() { this.isConnected = false; source = null; },
      querySelector: selector => selector === '.mapmyvisitors-visitors' && label.textContent ? label : null,
      appendChild: script => scripts.push(script),
    }),
  };
  const window = {
    location: {hostname, protocol},
    addEventListener(type, callback) { listeners.set(type, callback); },
    get localStorage() {
      if (blocked) throw new Error('Storage is disabled');
      return {
        getItem: k => storage.get(k) ?? null,
        setItem(k, value) {
          if (readOnly) throw new Error('Quota exceeded');
          storage.set(k, value);
        },
      };
    },
  };
  const context = vm.createContext({window, document, MutationObserver});
  vm.runInContext(preload, context);
  const bodyReady = () => observers.get(document.documentElement)?.();
  bodyReady();
  assert.equal(scripts.length, 0);
  document.body = {appendChild(node) { source = node; source.isConnected = true; }};
  if (!lateSource) bodyReady();
  function update(text) {
    label.textContent = text;
    (observers.get(label) || observers.get(source))?.();
  }
  if (earlyText) update(earlyText);
  if (earlyError) scripts[0].onerror();
  vm.runInContext(counter, context);
  const initial = count.textContent;
  if (lateSource) bodyReady();
  document.readyState = 'interactive';
  listeners.get('readystatechange')?.();
  assert.ok(!observers.has(document.documentElement));
  assert.equal(scripts.length, hints.length);
  return {count, initial, writes, badge, hints, scripts, update, listeners};
}

const storage = new Map();
const first = openPage({storage});
assert.equal(first.initial, snapshot, 'A new browser gets the site snapshot at the footer');
assert.deepEqual(first.scripts.map(script => script.src), [stats.widget_url]);
assert.deepEqual(first.hints, [{rel: 'preload', as: 'script', fetchPriority: 'high', href: first.scripts[0].src}]);
assert.equal(first.scripts[0].fetchPriority, 'high');
assert.equal(first.scripts[0].crossOrigin, first.hints[0].crossOrigin);
assert.equal(first.scripts[0].async, true);
assert.equal(first.scripts[0].id, 'mapmyvisitors');
const total = stats.total_pageviews + 125;
const live = n => format(n) + ' Total Pageviews';
for (const text of [total + ' Visits', '1 Total Pageviews', '10,00,0 Total Pageviews', '']) {
  first.update(text);
  assert.equal(first.count.textContent, snapshot);
  assert.equal(storage.size, 0);
}
first.update(live(total));
assert.equal(first.count.textContent, format(total));
assert.equal(JSON.parse(storage.get(key)).total, total);
first.update(live(total - 1));
assert.equal(first.count.textContent, format(total));

const reopened = openPage({storage});
assert.deepEqual(reopened.writes, [format(total)], 'Render the cached value directly');
assert.match(reopened.badge.title, /Saved/);
reopened.update(live(total));
assert.doesNotMatch(reopened.badge.title, /Saved/);
assert.equal(reopened.writes.length, 1, 'An unchanged live total does not repaint the count');
reopened.update((total + 1) + 'Total Pageviews');
assert.equal(reopened.count.textContent, format(total + 1));
first.listeners.get('storage')({key});
assert.equal(first.count.textContent, format(total + 1));
storage.set(key, saved(total + 3));
first.update(live(total + 2));
assert.equal(JSON.parse(storage.get(key)).total, total + 3, 'A slower tab cannot overwrite a newer total');
reopened.listeners.get('pageshow')({persisted: true});
assert.equal(reopened.count.textContent, format(total + 3));

const early = openPage({storage, earlyText: live(total + 4)});
assert.deepEqual(early.writes, [format(total + 4)]);
assert.equal(early.scripts.length, 1);
assert.equal(openPage({storage, earlyError: true}).initial, format(total + 4));
const failed = openPage({storage});
failed.scripts[0].onerror();
failed.update(live(total + 5));
assert.equal(failed.count.textContent, format(total + 4));
for (const bad of ['broken JSON', saved(1), saved(-1), saved('77777'), saved(9876.5),
  JSON.stringify({at: Date.now() + 100000, total: 88888})]) {
  assert.equal(openPage({storage: new Map([[key, bad]])}).initial, snapshot);
}
for (const options of [{blocked: true}, {readOnly: true}, {lateSource: true}]) {
  const page = openPage(options);
  assert.equal(page.initial, snapshot);
  page.update(live(total));
  assert.equal(page.count.textContent, format(total));
}
for (const hostname of ['localhost', '127.0.0.1', 'preview.example.org', '']) {
  const page = openPage({hostname, protocol: hostname ? 'https:' : 'file:', storage});
  assert.equal(page.hints.length, 0);
  assert.equal(page.scripts.length, 0);
  assert.equal(page.initial, snapshot);
}
console.log('Visitor snapshot, preload, instant cache display, live refresh, multiple tabs, failure and preview checks passed.');
