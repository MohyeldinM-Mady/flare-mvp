import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRepository } from '../src/repositories/catalog.repository.js';
test('demo mode keeps fictional records separate from NASA research mode', async () => {
  const repo = await loadRepository({ mode: 'demo' });
  assert.equal(repo.records.length, 3);
  assert.equal(repo.diagnostics.csv.discovered, 0, 'demo mode does not import NASA CSVs');
  assert.ok(repo.records.every((record) => record.verificationStatus === 'fictional'));
  assert.ok(repo.records.every((record) => record.evidence.every((e) => !e.url)));
});
