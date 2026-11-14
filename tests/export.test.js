import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadRepository } from '../src/repositories/catalog.repository.js';
import { exportPath, writeCatalogExport, EXPORT_VERSION } from '../src/repositories/catalog.export.js';

test('the analysis export holds every indexed record the API serves, without measurement points', async (t) => {
  const repository = await loadRepository({ mode: 'research' });
  const dir = await mkdtemp(path.join(tmpdir(), 'flare-export-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const result = await writeCatalogExport(repository, dir);
  assert.equal(result.path, exportPath(dir, 'research'));
  const exported = JSON.parse(await readFile(result.path, 'utf8'));
  assert.equal(exported.version, EXPORT_VERSION);
  assert.equal(exported.mode, 'research');
  assert.deepEqual(exported.records.map(({ id }) => id), repository.records.map(({ id }) => id));
  assert.ok(exported.records.length > exported.ingestion.curatedRecords, 'imported NASA records are included');
  assert.ok(exported.records.every((record) => !('measurements' in record) && Number.isInteger(record.measurementCount)));
  const campaigns = new Set(exported.records.map(({ campaign }) => campaign));
  for (const campaign of ['BASS', 'BASS-II', 'Saffire I', 'ACME CFI-G', 'PSI-117']) assert.ok(campaigns.has(campaign), campaign);
});
