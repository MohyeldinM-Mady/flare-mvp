import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadRepository } from '../src/repositories/catalog.repository.js';
import { DATASETS } from '../src/config/datasets.config.js';
import { axisUnitFrom } from '../src/adapters/psi117.adapter.js';
import { parseReported, airflowFactors } from '../src/utils/normalization.js';

let repo;
const fileRecords = (fragment) => repo.records.filter((record) => record.evidence[0].localPath?.includes(fragment));
const byTest = (fragment, testId) => fileRecords(fragment).find((record) => record.sourceConditions.testId === testId);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} !== ${expected}`);

before(async () => { repo = await loadRepository({ mode: 'research' }); });

test('every NASA CSV is parsed and contributes records', () => {
  const { csv, files } = repo.diagnostics;
  assert.equal(csv.discovered, 18);
  assert.equal(csv.parsed, 18);
  assert.equal(csv.indexed, 18);
  assert.equal(csv.failed + csv.empty + csv.unsupported, 0);
  for (const file of files) assert.ok(file.records > 0, `${file.path} produced no records`);
  assert.equal(csv.importedRecords, files.reduce((sum, file) => sum + file.records, 0));
});

test('BASS and BASS-II import with their own identifiers, materials and oxygen', () => {
  const bass = byTest('PSI-26_', 'As-run test 1 (matrix test 1)');
  assert.equal(bass.campaign, 'BASS');
  assert.equal(bass.conditions.fuel, 'sibal');
  assert.equal(bass.sourceConditions.fuelLabel, 'SIBAL 2 cm');
  assert.match(bass.evidence[0].locator, /PSI-26_Experimental table_BASS\.csv: As-run test 1 \(matrix test 1\), CSV row 2/);

  const bass2 = byTest('PSI-25_', 'Test B1');
  assert.equal(bass2.campaign, 'BASS-II');
  assert.equal(bass2.conditions.oxygenPct, 22.2);
  assert.equal(bass2.conditions.fuel, 'pmma');
  assert.equal(bass2.conditions.airflowCms, null, 'fan/air display settings are not flow speeds');
  assert.equal(byTest('PSI-25_', 'Test B3').conditions.fuel, null, 'an unnamed material is not guessed');

  const soot = repo.diagnostics.files.find((file) => file.datasetId === 'PSI-26').skipped;
  assert.deepEqual(soot, [{ line: 67, reason: 'no test number (SOOT Cleaning)' }]);
});

test('Saffire I–III map airflow units, approximate oxygen and inherited materials', () => {
  const s1 = byTest('SAFFIRE-1', 'Sample S1');
  assert.equal(s1.campaign, 'Saffire I');
  assert.equal(s1.conditions.oxygenPct, null, 'a range is not reduced to one value');
  assert.equal(s1.sourceConditions.oxygenLabel, '21.5 - 21.7');
  assert.equal(s1.conditions.airflowCms, 20);
  const s2 = byTest('SAFFIRE-1', 'Sample S2');
  assert.equal(s2.conditions.oxygenPct, 21.5);
  assert.ok(s2.qualityFlags.includes('oxygen-approximate'));

  const ii5 = byTest('SAFFIRE-2', 'Sample 2-5');
  assert.equal(ii5.conditions.airflowCms, 20, '"20 cm/s" keeps its cell unit');
  assert.equal(ii5.conditions.fuel, 'sibal');
  assert.match(ii5.sourceConditions.notes[0], /^Note 1 Derived from measured CO2/);
  const ii6 = byTest('SAFFIRE-2', 'Sample 2-6');
  assert.equal(ii6.conditions.fuel, 'sibal');
  assert.ok(ii6.qualityFlags.includes('material-inherited-from-previous-row'));
  assert.equal(byTest('SAFFIRE-2', 'Sample 2-7').conditions.fuel, null, 'PMMA & Nomex has no single fuel');

  const iii = byTest('SAFFIRE-3', 'Sample S1');
  assert.equal(iii.campaign, 'Saffire III');
  assert.equal(iii.conditions.airflowCms, 30);
  assert.equal(iii.conditions.oxygenPct, null);
  assert.equal(fileRecords('SAFFIRE-3').length, 2, 'only burn samples become records');
});

test('ACME oxygen and pressure come from real rows in mole fraction and atm/bar', () => {
  const cfi = byTest('CFI-G_Normal', 'Test 21088A1');
  close(cfi.conditions.oxygenPct, 39.39);
  close(cfi.conditions.pressureKpa, 0.9443956 * 100);
  assert.equal(fileRecords('CFI-G_Normal').filter((record) => record.conditions.oxygenPct === null).length, 0);
  const design = byTest('Flame Design_Normal', 'Test 19115A1');
  assert.equal(design.campaign, 'ACME Flame Design');
  close(design.conditions.oxygenPct, 20.7128374);
  close(design.conditions.pressureKpa, 1.01796816 * 101.325);
});

test('PSI-117 keeps fuel identity per alkane series', () => {
  const alkanes = fileRecords('Alkane_Extinction');
  assert.deepEqual([...new Set(alkanes.map((record) => record.conditions.fuel))].sort(),
    ['n-decane', 'n-dodecane', 'n-heptane']);
  for (const record of alkanes) {
    const carbons = new Set(record.measurements.map((point) => /^C(\d+)/.exec(point.series)[1]));
    assert.equal(carbons.size, 1, `${record.title} mixes alkane series`);
    assert.ok(record.qualityFlags.includes('fuel-from-series-carbon-number'));
  }
});

test('a PSI-117 pressure sweep is never presented as a single fixed-pressure run', () => {
  const sweep = fileRecords('C12_Extinction_Diameter_vs_pressure');
  const pressures = new Set(sweep.map((record) => record.conditions.pressureKpa));
  assert.ok(pressures.size >= 5);
  for (const record of sweep) {
    assert.notEqual(record.conditions.pressureKpa, null);
    for (const point of record.measurements) close(point.pressureKpa, record.conditions.pressureKpa);
    assert.equal(record.sourceConditions.pressureSweep.studyRangeAtm, '0.5 - 3.0');
  }
});

test('PSI-117 axis units come only from explicit labels', () => {
  assert.equal(axisUnitFrom('Time(sec)'), 's');
  assert.equal(axisUnitFrom('time (s)'), 's');
  assert.equal(axisUnitFrom('P (atm)'), 'atm');
  assert.equal(axisUnitFrom('t/(Do)2 (s/mm2)'), 's/mm2');
  assert.equal(axisUnitFrom('t/(Do)2'), null);
  assert.equal(axisUnitFrom('t'), null);
  assert.equal(axisUnitFrom('Do (mm)', ['axis_unit_unspecified']), null);
  const cool = fileRecords('Oscillatory_Cool_Flame')[0];
  assert.ok(cool.measurements.every((point) => point.axisUnit === 's' && point.axisUnitSource === 'axis-label'));
});

test('imported table citations link the dataset DOI documented in the source index', async () => {
  const index = await readFile(new URL('../data/nasa-psi/README.md', import.meta.url), 'utf8');
  for (const [id, { doi }] of Object.entries(DATASETS)) if (doi) assert.ok(index.includes(doi), `${id} DOI missing from README`);
  for (const record of repo.records.filter((item) => item.sourceType === 'nasa-csv')) {
    assert.equal(record.evidence[0].url, DATASETS[record.datasetId].doi);
    assert.match(record.evidence[0].locator, /\.csv: .+, CSV row \d+$/);
    assert.equal(record.evidence[0].investigationUrl, `https://psi.nasa.gov/physci/repo/data/investigations/${record.datasetId}`);
  }
});

test('reported values parse units but never ranges', () => {
  assert.deepEqual(parseReported('~ 21.5'), { value: 21.5, approximate: true });
  assert.equal(parseReported('21.5 - 21.7'), null);
  assert.equal(parseReported('22.1 to 22.0'), null);
  assert.equal(parseReported('20 cm/s', { units: airflowFactors }).value, 20);
  assert.equal(parseReported('20', { units: airflowFactors, defaultUnit: 'cm/s' }).value, 20);
  assert.equal(parseReported('20', { units: airflowFactors }), null, 'no unit means no conversion');
});

test('diagnostics report empty, failed and unsupported files separately', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'flare-ingest-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const put = async (relative, content) => {
    await mkdir(path.dirname(path.join(dir, relative)), { recursive: true });
    await writeFile(path.join(dir, relative), content);
  };
  await put('catalog.json', '[]');
  await put('nasa-psi/PSI-26/only-maintenance.csv', 'Date,GMT,As Run Test #,Test #,Sample #,Fuel Sample Material\n8/3/2012,216,,,,SOOT Cleaning\n');
  await put('nasa-psi/PSI-26/broken.csv', 'a,b\n1,2,3\n');
  await put('nasa-psi/PSI-999/unknown.csv', 'x\n1\n');
  await put('nasa-psi/PSI-98/one-sample.csv', 'Sample Number,Material,Air Flow (cm/s),Percent O2\nS1,SIBAL Fabric,20,~ 21.5\n');

  const { diagnostics } = await loadRepository({ mode: 'research', dataDir: dir });
  const status = Object.fromEntries(diagnostics.files.map((file) => [path.posix.basename(file.path), file.status]));
  assert.deepEqual(status, { 'broken.csv': 'failed', 'only-maintenance.csv': 'empty',
    'unknown.csv': 'unsupported', 'one-sample.csv': 'indexed' });
  assert.deepEqual(diagnostics.csv, { discovered: 4, parsed: 2, indexed: 1, empty: 1, failed: 1, unsupported: 1,
    rows: 2, skippedRows: 1, importedRecords: 1 });
  assert.ok(diagnostics.warnings.some((warning) => /only-maintenance\.csv: parsed 1 rows but produced no records/.test(warning)));
  assert.ok(diagnostics.warnings.some((warning) => /broken\.csv: Could not parse CSV/.test(warning)));
});
