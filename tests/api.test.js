import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFlareServer } from '../src/app.js';
let server;
let origin;
const post = (route, body) => fetch(origin + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
before(async () => {
  server = await createFlareServer({ mode: 'research' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
test('research mode indexes the included real NASA PSI CSVs', async () => {
  const response = await fetch(origin + '/api/health');
  assert.equal(response.status, 200);
  const health = await response.json();
  assert.equal(health.mode, 'research');
  assert.deepEqual(health.csvFiles, { discovered: 18, parsed: 18, indexed: 18, empty: 0, failed: 0, unsupported: 0 });
  assert.equal(health.ingestionWarnings, 0);
  assert.ok(health.records > health.curatedRecords);
  const diagnostics = await (await fetch(origin + '/api/diagnostics')).json();
  assert.equal(diagnostics.files.length, 18);
  assert.ok(diagnostics.files.every((file) => file.status === 'indexed' && file.records > 0));
});
test('cited answers from imported tables link the NASA dataset DOI', async () => {
  const { citations } = await (await post('/api/ask', { question: 'Saffire II silicone sample 2-3' })).json();
  const sample = citations.find(({ locator }) => /SAFFIRE-2\.csv: Sample 2-3/.test(locator));
  assert.ok(sample, 'Saffire II sample 2-3 is retrievable');
  assert.equal(sample.url, 'https://doi.org/10.60555/2chp-m469');
});
test('search exposes explanations, ranked results, and source locators', async () => {
  const response = await post('/api/search', { scenario: { fuel: 'n-dodecane', oxygenPct: 21, pressureKpa: 101.325 }, options: { dataTypes: ['experiment'], limit: 5 } });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.matches.length > 0);
  assert.equal(data.matches[0].score, 100);
  assert.ok(data.matches[0].experiment.evidence[0].locator);
  assert.ok(data.matches[0].comparisons.some((c) => c.status === 'match'));
});
test('search returns every matching record, ranked, with no hidden cap', async () => {
  const scenario = { gravity: 'microgravity', fuel: 'pmma' };
  const data = await (await post('/api/search', { scenario })).json();
  assert.ok(data.matchedResults > 50, `expected more than 50 matches, got ${data.matchedResults}`);
  assert.equal(data.matches.length, data.matchedResults);
  assert.ok(data.matches.every(({ matched }) => matched > 0));
  assert.equal(data.matchedResults + data.unmatchedResults, data.totalResults);
  for (let i = 1; i < data.matches.length; i++) assert.ok(data.matches[i - 1].score >= data.matches[i].score, 'ranked by score');

  const all = await (await post('/api/search', { scenario, options: { includeUnmatched: true } })).json();
  assert.equal(all.matches.length, all.totalResults);
  assert.ok(all.matches.slice(all.matchedResults).every(({ matched }) => matched === 0), 'unmatched records come last');
  assert.equal((await (await post('/api/search', { scenario, options: { limit: 7 } })).json()).matches.length, 7);
  assert.equal((await post('/api/search', { scenario, options: { includeUnmatched: 'yes' } })).status, 400);
});
test('large JSON responses are gzip-compressed for clients that accept it', async () => {
  const response = await fetch(origin + '/api/catalog', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(response.headers.get('content-encoding'), 'gzip');
  assert.ok((await response.json()).experiments.length > 900, 'fetch transparently decompresses');
  const plain = await fetch(origin + '/api/health', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(plain.headers.get('content-encoding'), null, 'small responses stay uncompressed');
});
test('measurement endpoint delivers traceable experimental points', async () => {
  const all = await (await fetch(origin + '/api/experiments?campaign=PSI-117&pageSize=100')).json();
  const record = all.experiments.find((r) => r.measurementCount > 0);
  assert.ok(record);
  const response = await fetch(origin + `/api/experiments/${record.id}/measurements?limit=3`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.points.length > 0);
  assert.ok(data.points.length <= 3);
  assert.ok(data.evidence[0].locator);
});
test('comparison accepts two distinct IDs', async () => {
  const all = await (await fetch(origin + '/api/experiments?pageSize=2')).json();
  const ids = all.experiments.map((item) => item.id);
  const response = await post('/api/compare', { ids });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).experiments.length, 2);
});
test('invalid input and unknown routes return JSON errors', async () => {
  assert.equal((await post('/api/search', { scenario: { pressureKpa: -2 } })).status, 400);
  assert.equal((await post('/api/search', { scenario: { oxygenPct: '21' } })).status, 400);
  assert.equal((await fetch(origin + '/api/missing')).status, 404);
});
test('coverage can be queried independently', async () => {
  const response = await post('/api/coverage', { scenario: { fuel: 'unavailable material' } });
  const data = await response.json();
  assert.equal(data.coverage.scope, 'indexed-catalog-only');
  assert.deepEqual(data.coverage.fieldsWithoutMatches, ['fuel']);
});
test('curated flight tests keep their citations and unknown conditions', async () => {
  const { mode, experiments } = await (await fetch(origin + '/api/catalog')).json();
  assert.equal(mode, 'research');
  assert.ok(experiments.every(({ id }) => !id.startsWith('demo-')));
  const sample = experiments.find(({ id }) => id === 'saffire-ii-6');
  assert.equal(sample.conditions.airflowCms, 25);
  assert.match(sample.evidence[0].locator, /Table I, sample 2-6/);

  const { matches } = await (await post('/api/search',
    { scenario: { gravity: 'microgravity', fuel: 'silicone', oxygenPct: 22 } })).json();
  const silicone = matches.find(({ experiment }) => experiment.id === 'saffire-ii-1');
  assert.equal(silicone.comparisons.find(({ key }) => key === 'oxygenPct').status, 'unknown');

  const full = await (await post('/api/search', { scenario: {
    gravity: 'microgravity', fuel: 'PMMA', oxygenPct: 30.3, pressureKpa: 54.6, airflowCms: 20,
  } })).json();
  assert.equal(full.matches[0].experiment.id, 'saffire-vi-3');
  assert.equal(full.coverage.fullMatches, 1);

  const { citations } = await (await post('/api/ask', { question: 'BASS-II SIBAL quenching sequence' })).json();
  const quenching = citations.find(({ experimentId }) => experimentId === 'bass-ii-sibal-quenching');
  assert.match(quenching.locator, /PDF pp\. 20–21/);
  assert.equal(quenching.url, 'https://ntrs.nasa.gov/citations/20160000593');
});
test('extractive /api/ask abstains for unrelated query', async () => {
  const response = await post('/api/ask', { question: 'magnetar telescope quasar' });
  const data = await response.json();
  assert.equal(data.mode, 'extractive');
  assert.equal(data.citations.length, 0);
  assert.match(data.answer, /Insufficient/);
});
