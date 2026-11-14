import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFlareServer } from '../src/server.js';
import { searchCatalog } from '../src/catalog.js';

let server;
let origin;

before(async () => {
  server = await createFlareServer('demo');
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve, reject) =>
  server.close((error) => error ? reject(error) : resolve())));

function post(path, payload) {
  return fetch(origin + path, { method: 'POST', body: JSON.stringify(payload) });
}

test('dashboard and active catalog are served together', async () => {
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<title>FLARE/);
  const bundle = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  if (bundle) {
    const asset = await fetch(origin + bundle);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type'), /javascript/);
  }
  const { mode, experiments } = await (await fetch(origin + '/api/catalog')).json();
  assert.equal(mode, 'demo');
  assert.equal(experiments.length, 3);
  assert.ok(experiments.every((record) => record.evidence.every((entry) => !entry.url)));
});

test('search ranks known matches and distinguishes unknown values from mismatches', async () => {
  const result = await post('/api/search', {
    scenario: { gravity: ' MICROGRAVITY ', fuel: 'polymer film', airflowCms: 10 },
  });
  assert.equal(result.status, 200);
  const { matches, coverage } = await result.json();
  assert.equal(matches[0].experiment.id, 'demo-01');
  assert.equal(coverage.fullMatches, 1);
  const control = matches.find(({ experiment }) => experiment.id === 'demo-03');
  assert.equal(control.comparisons.find(({ key }) => key === 'airflowCms').status, 'unknown');
  assert.equal(control.comparisons.find(({ key }) => key === 'gravity').status, 'outside');
});

test('coverage can miss a combination even when each condition appears in the catalog', async () => {
  const result = await post('/api/search', {
    scenario: { gravity: 'normal gravity', fuel: 'fabric' },
  });
  const { coverage } = await result.json();
  assert.equal(coverage.fullMatches, 0);
  assert.deepEqual(coverage.fieldsWithoutMatches, []);
});

test('an empty catalog reports missing coverage without falling back to demo records', () => {
  const result = searchCatalog([], { oxygenPct: 21 });
  assert.equal(result.coverage.indexedRecords, 0);
  assert.deepEqual(result.coverage.fieldsWithoutMatches, ['oxygenPct']);
});

test('the research API serves curated flight tests with citations and unknown conditions', async (t) => {
  const research = await createFlareServer('research');
  await new Promise((resolve) => research.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) =>
    research.close((error) => error ? reject(error) : resolve())));
  const researchOrigin = `http://127.0.0.1:${research.address().port}`;
  const { mode, experiments } = await (await fetch(researchOrigin + '/api/catalog')).json();
  assert.equal(mode, 'research');
  assert.ok(experiments.length >= 15);
  assert.ok(experiments.every(({ id }) => !id.startsWith('demo-')));

  const sample = experiments.find(({ id }) => id === 'saffire-ii-6');
  assert.equal(sample.conditions.airflowCms, 25);
  assert.match(sample.evidence[0].locator, /Table I, sample 2-6/);

  const search = await fetch(researchOrigin + '/api/search', {
    method: 'POST',
    body: JSON.stringify({ scenario: { gravity: 'microgravity', fuel: 'silicone', oxygenPct: 22 } }),
  });
  assert.equal(search.status, 200);
  const { matches } = await search.json();
  const silicone = matches.find(({ experiment }) => experiment.id === 'saffire-ii-1');
  assert.equal(silicone.comparisons.find(({ key }) => key === 'oxygenPct').status, 'unknown');

  const coverageResponse = await fetch(researchOrigin + '/api/search', {
    method: 'POST',
    body: JSON.stringify({ scenario: {
      gravity: 'microgravity', fuel: 'PMMA', oxygenPct: 30.3, pressureKpa: 54.6, airflowCms: 20,
    } }),
  });
  const { matches: coverageMatches, coverage } = await coverageResponse.json();
  assert.equal(coverageMatches[0].experiment.id, 'saffire-vi-3');
  assert.equal(coverage.fullMatches, 1);

  const ask = await fetch(researchOrigin + '/api/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'BASS-II SIBAL quenching sequence' }),
  });
  assert.equal(ask.status, 200);
  const { citations } = await ask.json();
  const quenching = citations.find(({ experimentId }) => experimentId === 'bass-ii-sibal-quenching');
  assert.match(quenching.locator, /PDF pp\. 20–21/);
  assert.equal(quenching.url, 'https://ntrs.nasa.gov/citations/20160000593');
});

test('evidence retrieval includes source locators and abstains on an unrelated query', async () => {
  const { mode, citations } = await (await post('/api/ask', { question: 'fabric outline' })).json();
  assert.equal(mode, 'extractive');
  assert.equal(citations[0].experimentId, 'demo-02');
  assert.equal(citations[0].locator, 'Demo observation 2');
  assert.deepEqual((await (await post('/api/ask', { question: 'telescope' })).json()).citations, []);
});

test('invalid and oversized requests return a readable error', async () => {
  assert.equal((await post('/api/search', { scenario: { oxygenPct: 101 } })).status, 400);
  assert.equal((await post('/api/ask', { question: '' })).status, 400);
  const oversized = await post('/api/ask', { question: 'a'.repeat(9000) });
  assert.equal(oversized.status, 400);
  assert.match((await oversized.json()).error, /too large/);
});
