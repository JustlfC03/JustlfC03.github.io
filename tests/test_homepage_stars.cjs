const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Run the homepage's badge code without navigation or visitor tracking.
const source = fs.readFileSync('assets/js/homepage.js', 'utf8');
const badgeScript = source.slice(0, source.indexOf('  function setupNewsDisclosure()')) + '\n})();';
const snapshot = '2026-10-17T01:00:00Z';
const updated = '2026-10-18T01:00:00Z';
const validStars = {
  schemaVersion: 1, username: 'JustlfC03', updated_at: updated,
  total_stars: 500, owned_stars: 370, contributed_stars: 130,
};
const validCitations = {schemaVersion: 1, label: 'citations', message: '1400'};
const starsFile = 'assets/badges/github-stars.svg';
const citationsFile = 'assets/badges/citations.svg';
const artwork = {[starsFile]: fs.readFileSync(starsFile, 'utf8'), [citationsFile]: fs.readFileSync(citationsFile, 'utf8')};
const svgWidth = svg => Number(svg.match(/<svg\b[^>]*\bwidth="(\d+)"/)[1]);
const codeSvg = '<svg xmlns="http://www.w3.org/2000/svg"><title>Stars &amp; code: 1.2k</title><g font-family="Verdana"><text x="10" textLength="40">Code Stars</text><text x="55" textLength="20">1.2k</text></g></svg>';
const decoded = badge => decodeURIComponent(badge.src.split(',').slice(1).join(','));
const tick = () => new Promise(resolve => setImmediate(resolve));

function image(attributes, src = 'snapshot.svg') {
  return {
    src, alt: 'Original total', title: 'Original details', replacements: [],
    getAttribute: key => attributes[key] ?? null,
    hasAttribute: key => key in attributes,
    setAttribute(key, value) { attributes[key] = value; },
    removeAttribute(key) { delete attributes[key]; },
    replaceWith(next) { this.replacements.push(next); },
  };
}

async function render({
  hostname = 'justlfc03.github.io', protocol = 'https:', stars = validStars, citations = validCitations,
  scholarSnapshot,
  failure = false, status = true, decodeFailure = false, late = false, code = codeSvg, style = 'social',
} = {}) {
  const gh = image({'data-profile-src': 'github-stars.json', 'data-github-user': 'JustlfC03', 'data-updated-at': snapshot}, starsFile);
  const gs = image({'data-profile-src': 'gs_data_shieldsio.json'}, citationsFile);
  const ordinary = image({'data-badge-source': 'https://img.shields.io/github/stars/owner/repo?style=' + style});
  const requests = [], timers = new Set();
  const fetch = async url => {
    requests.push(url);
    if (failure) throw new Error('Offline');
    if (url === 'github-stars.json') return {ok: status, json: async () => stars};
    if (url === 'gs_data_shieldsio.json') return {ok: status, json: async () => citations};
    return {ok: status, text: async () => artwork[url] ?? code};
  };
  class Image {
    async decode() { if (decodeFailure) throw new Error('Bad image'); }
  }
  vm.runInNewContext(badgeScript, {
    document: {
      currentScript: scholarSnapshot === undefined ? null : {
        getAttribute: key => key === 'data-scholar-updated-at' ? scholarSnapshot : null,
      },
      querySelectorAll: selector => ({'img[data-profile-src]': [gs, gh], 'img[data-badge-source]': [ordinary]})[selector],
    },
    window: {fetch, location: {hostname, protocol}}, fetch, Image,
    setTimeout(callback) { timers.add(callback); return callback; },
    clearTimeout(callback) { timers.delete(callback); },
  });
  if (requests.length) {
    for (const badge of [gh, gs]) {
      assert.ok(badge.hasAttribute('data-profile-src'), 'Snapshot count stays masked while waiting');
      assert.equal(badge.replacements.length, 0);
    }
  }
  if (late) for (const timeout of timers) timeout();
  await tick();
  assert.equal(timers.size, 0);
  for (const badge of [gh, gs]) {
    assert.ok(badge.replacements.length <= 1, 'Only one count is ever displayed');
    if (!badge.replacements.length) assert.ok(!badge.hasAttribute('data-profile-src'), 'Fallback is visible');
  }
  return {gh: gh.replacements[0] || gh, gs: gs.replacements[0] || gs, ordinary, requests};
}

function assertCount(image, label, value) {
  const svg = artwork[image.src] ?? decoded(image);
  assert.ok(svg.includes(`aria-label="${label}: ${value}"`));
  assert.ok(svg.includes(`<title>${label}: ${value}</title>`));
  const layers = Array.from(svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g), m => m[1]);
  assert.deepEqual(layers, [label, label, label, value, value, value]);
  assert.match(svg, /font-family="Helvetica Neue, Helvetica, Arial, sans-serif"/);
}

function assertCodeTypography(badge, bold) {
  const svg = decoded(badge);
  assert.match(svg, /font-family="Helvetica Neue, Helvetica, Arial, sans-serif"/);
  assert.doesNotMatch(svg, /textLength|Verdana/);
  assert.match(svg, /Stars &amp; code:/);
  for (const [, attributes, value] of svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const expected = bold ? '700' : value === '1.2k' ? '600' : '400';
    assert.ok(attributes.includes(`font-weight="${expected}"`));
    assert.equal((attributes.match(/font-weight=/g) || []).length, 1);
  }
}

(async () => {
  const template = fs.readFileSync('_includes/home-profile.html', 'utf8');
  assert.equal((template.match(/data-profile-src=/g) || []).length, 2);
  assert.doesNotMatch(template, /data-badge-source|img\.shields\.io/);
  assert.match(template, /google-scholar-stats\/gs_data_shieldsio\.json/);
  assert.match(template, /github-star-stats\/github-stars\.json/);
  const result = await render();
  assertCount(result.gh, 'Stars', '500');
  assertCount(result.gs, 'Citations', '1400');
  assert.match(result.gh.title, /370 owned \+ 130 contributed/);
  assert.match(result.gh.alt, /500$/);
  assert.match(result.gs.alt, /1400$/);
  assert.deepEqual(result.requests.filter(url => url.endsWith('.json')).sort(), ['github-stars.json', 'gs_data_shieldsio.json']);
  assert.equal(result.requests.filter(url => url.startsWith('https://img.shields.io/')).length, 1);

  const stars = JSON.parse(fs.readFileSync('_data/github_stars.json', 'utf8'));
  const message = artwork[citationsFile].match(/aria-label="Citations: (\d+)"/)[1];
  const unchanged = await render({stars, citations: {...validCitations, message}});
  assertCount(unchanged.gh, 'Stars', stars.total_stars.toLocaleString('en-US'));
  assertCount(unchanged.gs, 'Citations', message);

  // The Scholar snapshot is newer than the valid Stars response. Each badge
  // must check freshness against its own snapshot, even when counts decrease.
  const scholarSnapshot = '2027-01-01T12:26:06Z';
  const legacy = await render({scholarSnapshot: null});
  assertCount(legacy.gs, 'Citations', '1400');
  for (const citations of [
    {...validCitations, updated_at: '2027-01-01T12:26:05Z', message: '9999'},
    validCitations,
    {...validCitations, updated_at: 'invalid'},
  ]) {
    const badges = await render({scholarSnapshot, citations});
    assert.equal(badges.gs.src, citationsFile, 'Reject Scholar timestamp ' + citations.updated_at);
    assertCount(badges.gs, 'Citations', message);
    assertCount(badges.gh, 'Stars', '500');
  }
  for (const citations of [
    {...validCitations, updated_at: scholarSnapshot},
    {...validCitations, updated_at: '2027-01-01T12:26:07Z', message: '1'},
  ]) {
    const badges = await render({scholarSnapshot, citations});
    assert.notEqual(badges.gs.src, citationsFile, 'Accept Scholar timestamp ' + citations.updated_at);
    assertCount(badges.gs, 'Citations', citations.message);
    assertCount(badges.gh, 'Stars', '500');
  }

  const large = await render({
    stars: {...validStars, total_stars: 12000, owned_stars: 11870},
    citations: {...validCitations, message: '12345'},
  });
  assertCount(large.gh, 'Stars', '12,000');
  assertCount(large.gs, 'Citations', '12345');
  assert.ok(svgWidth(decoded(large.gh)) > svgWidth(artwork[starsFile]));
  assert.ok(svgWidth(decoded(large.gs)) > svgWidth(artwork[citationsFile]));
  const lower = await render({
    stars: {...validStars, total_stars: 2, owned_stars: 1, contributed_stars: 1},
    citations: {...validCitations, message: '0'},
  });
  assertCount(lower.gh, 'Stars', '2');
  assertCount(lower.gs, 'Citations', '0');

  for (const stars of [
    null, validCitations, {...validStars, schemaVersion: 2}, {...validStars, total_stars: 501},
    {...validStars, username: 'SomeoneElse'}, {...validStars, total_stars: '500'},
    {...validStars, updated_at: '2026-10-16T00:00:00Z'}, {...validStars, updated_at: 'invalid'},
    {...validStars, owned_stars: -1, contributed_stars: 501},
  ]) {
    const badges = await render({stars});
    assert.equal(badges.gh.src, starsFile);
    assertCount(badges.gs, 'Citations', '1400');
  }
  for (const citations of [
    null, validStars, {...validCitations, schemaVersion: 2}, {...validCitations, label: 'stars'},
    {...validCitations, message: 'N/A'}, {...validCitations, message: '-1'}, {...validCitations, message: '1.5'},
  ]) {
    const badges = await render({citations});
    assert.equal(badges.gs.src, citationsFile);
    assertCount(badges.gh, 'Stars', '500');
  }
  for (const options of [{failure: true}, {status: false}, {decodeFailure: true}, {late: true}]) {
    const {gh, gs} = await render(options);
    assert.equal(gh.src, starsFile);
    assert.equal(gs.src, citationsFile);
    assert.equal(gh.title, 'Original details');
  }
  for (const hostname of ['localhost', '127.0.0.1', '[::1]', '']) {
    const local = await render({hostname, protocol: hostname ? 'http:' : 'file:'});
    assert.equal(local.requests.length, 0);
    assert.equal(local.gh.src, starsFile);
    assert.equal(local.gs.src, citationsFile);
  }
  assertCodeTypography(result.ordinary, true);
  assertCodeTypography((await render({style: 'flat'})).ordinary, false);
  const weighted = codeSvg.replace(/<text /g, '<text font-weight="900" ');
  assertCodeTypography((await render({code: weighted})).ordinary, true);
  assertCodeTypography((await render({code: codeSvg.replace(/"/g, "'")})).ordinary, true);
  assert.equal((await render({code: '<html>502</html>'})).ordinary.src, 'snapshot.svg');
  console.log('Single badge display, timing, metadata, validation, fallback, local preview and Code Stars checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
