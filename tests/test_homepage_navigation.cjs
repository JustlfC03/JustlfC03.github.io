const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Exercise the real section-selection function with independently supplied geometry.
const source = fs.readFileSync('assets/js/homepage.js', 'utf8');
const start = source.indexOf('  function updateCurrentSection()');
const end = source.indexOf('  var scheduled = false;', start);
assert.ok(start >= 0 && end > start, 'Section-selection function is available');
const script = source.slice(start, end) + '\nupdateCurrentSection();';

function activeSection(tops, {
  hash = '', headerHeight = 51, pageHeight = 8000,
  viewportHeight = 900, scrollTop = 2000, documentElementFallback = false,
} = {}) {
  const sections = Object.entries(tops).map(([id, top]) => ({
    id, getBoundingClientRect: () => ({top}),
  }));
  const links = sections.map(section => ({
    hash: '#' + section.id,
    attributes: {'aria-current': 'location'},
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
  }));
  const scroller = {scrollHeight: pageHeight};
  vm.runInNewContext(script, {
    sections, navLinks: links, location: {hash},
    window: {innerHeight: viewportHeight, scrollY: scrollTop},
    document: {
      scrollingElement: documentElementFallback ? null : scroller,
      documentElement: scroller,
      querySelector: () => headerHeight == null ? null : ({
        getBoundingClientRect: () => ({height: headerHeight}),
      }),
    },
  });
  const active = links.filter(link => link.attributes['aria-current'] === 'location');
  assert.equal(active.length, sections.length ? 1 : 0, 'Only the current link is marked');
  return active[0]?.hash;
}

assert.equal(activeSection({
  'about-me': -600, internships: -180, news: 84, publications: 600,
}), '#news');
assert.equal(activeSection({
  'about-me': -1200, news: -500, publications: 84, honors: 1000,
}), '#publications');
assert.equal(activeSection({
  'about-me': -1200, honors: 84, awards: 84, funding: 900,
}, {hash: '#awards'}), '#awards', 'Explicitly selected side-by-side section stays active');
assert.equal(activeSection({
  'about-me': -1200, honors: 84, awards: 84, funding: 900,
}, {hash: '#honors'}), '#honors');

const bottomSections = {
  'about-me': -7000, 'academic-services': -350, 'academic-activities': 150,
};
assert.equal(activeSection(bottomSections, {
  hash: '#academic-activities', scrollTop: 7100,
}), '#academic-activities', 'Final section becomes active when the page cannot scroll further');
assert.equal(activeSection(bottomSections, {scrollTop: 7100}), '#academic-activities',
  'Manual scrolling to the bottom also selects the final section');
assert.equal(activeSection(bottomSections, {scrollTop: 7099.5}), '#academic-activities',
  'Fractional scrolling at the bottom is tolerated');
assert.equal(activeSection(bottomSections, {scrollTop: 7080}), '#academic-services',
  'Approaching the bottom does not select the final section prematurely');
assert.equal(activeSection(bottomSections, {
  scrollTop: 7100, documentElementFallback: true,
}), '#academic-activities');

for (const pageHeight of [500, 900]) {
  assert.equal(activeSection({'about-me': 51, news: 250, publications: 400}, {
    pageHeight, viewportHeight: 900, scrollTop: 0,
  }), '#about-me', 'An unscrollable page retains the opening section');
}
assert.equal(activeSection({'about-me': 51, news: 250, publications: 400}, {
  pageHeight: 901, viewportHeight: 900, scrollTop: 0,
}), '#about-me', 'The bottom tolerance does not activate the last section at initial scroll position');
for (const pageHeight of [NaN, Infinity, -Infinity]) {
  assert.equal(activeSection(bottomSections, {pageHeight, scrollTop: 7100}),
    '#academic-services', 'Non-finite page heights do not force a bottom selection');
}
assert.equal(activeSection(bottomSections, {pageHeight: null, scrollTop: 7100}), '#academic-services',
  'Missing scroll dimensions do not force a bottom selection');
assert.equal(activeSection({'about-me': -1000, news: 110, publications: 500}, {
  headerHeight: null,
}), '#news', 'Fallback threshold still works without a header');
assert.equal(activeSection({}, {scrollTop: 7100}), undefined);

console.log('Homepage navigation: normal sections, shared rows, page bottom, and short-page checks passed.');
