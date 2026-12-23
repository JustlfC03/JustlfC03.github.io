const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const stats = require('../_data/visitor_stats.json');
const homepage = fs.readFileSync('assets/js/homepage.js', 'utf8');
const footer = fs.readFileSync('_includes/home-footer.html', 'utf8');
const fallback = footer.match(/class="profile-visitors__count">([^<]*)</)[1];
assert.doesNotMatch(fallback, /\d|\{\{/);
assert.match(footer, /data-min-pageviews="{{ site.data.visitor_stats.total_pageviews }}"/);
assert.match(footer, /href="{{ site.data.visitor_stats.source_url }}"/);

// Run the homepage without contacting the tracker or recording a visit.
function openPage(hostname = stats.hostname, protocol = 'https:') {
  const count = {textContent: fallback};
  const attrs = {
    'data-min-pageviews': String(stats.total_pageviews),
    'data-visitor-hostname': stats.hostname,
    'data-visitor-script': stats.widget_url,
  };
  const badge = {getAttribute: key => attrs[key], querySelector: () => count};
  const scripts = [];
  const label = {textContent: ''};
  let notify;
  class MutationObserver {
    constructor(callback) { this.callback = callback; }
    observe() { notify = this.callback; }
    disconnect() { notify = null; }
  }
  const document = {
    body: {appendChild() {}},
    querySelectorAll: () => [],
    querySelector: selector => selector === '.profile-visitors' ? badge : null,
    createElement: () => ({
      setAttribute() {},
      querySelector: selector => selector === '.mapmyvisitors-visitors' ? label : null,
      appendChild: script => scripts.push(script),
    }),
  };
  const window = {location: {hostname, protocol}, addEventListener() {}};
  vm.runInNewContext(homepage, {window, document, MutationObserver});
  assert.equal(count.textContent, fallback, 'Do not render an old count at startup');
  return {count, scripts, update(text) { label.textContent = text; notify?.(); }};
}

const first = openPage();
assert.deepEqual(first.scripts.map(script => script.src), [stats.widget_url]);
const total = stats.total_pageviews + 125;
const formatted = total.toLocaleString('en-US');
for (const invalid of [`${total} Visits`, '1 Total Pageviews', '10,00,0 Total Pageviews', '']) {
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
assert.equal(blocked.count.textContent, fallback);
for (const host of ['localhost', '127.0.0.1', 'preview.example.org', '']) {
  assert.equal(openPage(host, host ? 'https:' : 'file:').scripts.length, 0);
}
console.log('Visitor initial display, reopening, validation, failure and preview checks passed.');
