import { singleNumeric } from '../utils/csv.js';
import { normalizeFuel } from '../utils/normalization.js';
import { tableRecord } from './common.js';

const firstNumeric = (row, keys) => {
  for (const key of keys) {
    const value = singleNumeric(row[key]);
    if (value !== null) return value;
  }
  return null;
};

/**
 * ACME Flame Design (PSI-10) and CFI-G (PSI-159) tables: one row per named test.
 * Headers arrive trimmed from parseCsv, so " XO2 before test" is looked up as "XO2 before test".
 * XO2 columns are mole fractions; pressure is reported in atm (PSI-10) or bar (PSI-159).
 */
export function adaptAcme(rows, relativePath, dataset) {
  const records = [];
  const warnings = [];
  const skipped = [];
  for (const [i, row] of rows.entries()) {
    const line = i + 2;
    const test = row.Test?.trim();
    if (!test) { warnings.push(`Skipped ${relativePath}:${line}: missing test ID.`); skipped.push({ line, reason: 'missing test ID' }); continue; }
    const fraction = firstNumeric(row, ['XO2 (init)', 'XO2 before test', 'XO2']);
    const atm = firstNumeric(row, ['pmean (atm)', 'pinit (atm)']);
    const bar = firstNumeric(row, ['approx p (bar)']);
    const flameType = row['Flame Type'] || 'flame';
    const observation = [row.Comments, row['Hot ignition'] && `Hot ignition: ${row['Hot ignition']}`]
      .filter((text) => typeof text === 'string' && text.trim()).join('; ');
    records.push(tableRecord({
      dataset, relativePath, line, testId: `Test ${test}`,
      title: `${dataset.campaign} ${flameType} test ${test}`,
      conditions: {
        oxygenPct: fraction === null ? null : fraction * 100,
        pressureKpa: atm !== null ? atm * 101.325 : bar !== null ? bar * 100 : null,
        fuel: normalizeFuel(row.Fuel || '') || null,
      },
      sourceConditions: {
        flameType, fuelLabel: row.Fuel || null,
        oxygenLabel: ['XO2 (init)', 'XO2 before test', 'XO2'].map((key) => row[key]).find(Boolean) ?? null,
        oxygenUnit: 'mole fraction',
        pressureLabel: row['pmean (atm)'] ? `${row['pmean (atm)']} atm (mean)` : row['approx p (bar)'] ? `${row['approx p (bar)']} bar (approx.)` : null,
        note: 'Gravity and airflow are not reported in this table.',
      },
      text: observation || `Tabulated ${flameType} flame test ${test}; numeric conditions come from this CSV row.`,
    }));
  }
  return { records, warnings, skipped };
}
