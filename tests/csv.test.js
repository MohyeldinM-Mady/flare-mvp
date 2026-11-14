import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, singleNumeric } from '../src/utils/csv.js';
import { adaptPsi117 } from '../src/adapters/psi117.adapter.js';

test('CSV handles quoting, escaped quotes and embedded line breaks', () => {
  const rows = parseCsv('a,b\r\n1,"multi\nline"\r\n2,"a ""quote"""\r\n');
  assert.deepEqual(rows, [{ a: '1', b: 'multi\nline' }, { a: '2', b: 'a "quote"' }]);
});
test('numeric scalar does not quietly parse range or approximation', () => {
  assert.equal(singleNumeric('0.5 - 5.0'), null);
  assert.equal(singleNumeric('~4.5'), null);
  assert.equal(singleNumeric('5'), 5);
});
test('PSI-117 groups points without inventing gravity or a pressure from a range', () => {
  const rows = [
    { series_type: 'experiment', series: 'extinction', axis_value: '0.5', value: '1.7',
      study_pressure_atm: '0.5 - 5.0', study_oxygen_mole_fraction: '0.21',
      study_fuel: 'n-dodecane', reference_figure: '4', reference_doi: 'https://doi.org/10.1234/test',
      source_row: '2' },
    { series_type: 'experiment', series: 'extinction', axis_value: '1', value: '1.5',
      study_pressure_atm: '0.5 - 5.0', study_oxygen_mole_fraction: '0.21',
      study_fuel: 'n-dodecane', reference_figure: '4', reference_doi: 'https://doi.org/10.1234/test',
      source_row: '3' },
  ];
  const { records } = adaptPsi117(rows, 'nasa-psi/PSI-117/example.csv');
  assert.equal(records.length, 1);
  assert.equal(records[0].measurements.length, 2);
  assert.equal(records[0].conditions.pressureKpa, null);
  assert.equal(records[0].conditions.gravity, null);
  assert.equal(records[0].conditions.oxygenPct, 21);
});
