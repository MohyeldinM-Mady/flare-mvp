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
  assert.equal(health.importedCsvFiles, 13);
  assert.ok(health.records > 10);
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
test('extractive /api/ask abstains for unrelated query', async () => {
  const response = await post('/api/ask', { question: 'magnetar telescope quasar' });
  const data = await response.json();
  assert.equal(data.mode, 'extractive');
  assert.equal(data.citations.length, 0);
  assert.match(data.answer, /Insufficient/);
});
