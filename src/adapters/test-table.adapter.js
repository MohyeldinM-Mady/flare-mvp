import { createHash } from 'node:crypto';
import { singleNumeric } from '../utils/csv.js';
import { normalizeFuel } from '../utils/normalization.js';

const idFor = (parts) => `psi-test-${createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 14)}`;
const firstNumeric = (row, keys) => {
  for (const key of keys) {
    const val = singleNumeric(row[key]);
    if (val !== null) return val;
  }
  return null;
};
/** PSI-10 / PSI-159 datasets contain one row per named test, not measurement time series. */
export function adaptTestTable(rows, relativePath) {
  const records = [];
  const warnings = [];
  const campaign = relativePath.includes('PSI-159') ? 'PSI-159' : 'PSI-10';
  for (const [i, row] of rows.entries()) {
    const line = i + 2;
    const test = row.Test?.trim();
    if (!test) { warnings.push(`Skipped ${relativePath}:${line}: missing test ID.`); continue; }
    // 'XO2 (init)' is an initial mole fraction; ' XO2 before test' likewise.
    // Keep oxygen unset if an inverse flame PSI-10 field is ambiguous/no oxygen column.
    const fraction = firstNumeric(row, [
      'XO2 (init)', ' XO2 before test', 'XO2',
    ]);
    const atm = firstNumeric(row, ['pmean (atm)', 'pinit (atm)']);
    const bar = firstNumeric(row, ['approx p (bar)']);
    const fuel = normalizeFuel(row.Fuel || '') || null;
    const conditions = {
      gravity: null, oxygenPct: fraction === null ? null : fraction * 100,
      pressureKpa: atm === null ? (bar === null ? null : bar * 100) : atm * 101.325,
      airflowCms: null, fuel,
    };
    const observation = [row.Comments, row['Hot ignition'] && `Hot ignition: ${row['Hot ignition']}`]
      .filter((text) => typeof text === 'string' && text.trim()).join('; ');
    const sourceText = observation || `Tabulated ${row['Flame Type'] || ''} flame test ${test}; numeric conditions come from this CSV row.`;
    records.push({
      id: idFor([relativePath, test, line]), title: `${campaign} ${row['Flame Type'] || 'flame'} test ${test}`,
      campaign, dataType: 'experiment', sourceType: 'preprocessed-csv',
      verificationStatus: 'local-source-only',
      conditions,
      sourceConditions: { testId: test, fuelLabel: row.Fuel || null,
        pressureLabel: row['approx p (bar)'] || row['pmean (atm)'] || null,
        note: 'Gravity and airflow are unreported in this CSV. Local row is traceable; no external URL was supplied.' },
      evidence: [{ text: sourceText, url: null, locator: `Test ${test}, CSV row ${line}`,
        localPath: relativePath, sourceStatus: 'local-source-only' }],
      measurements: [], measurementLabels: [], qualityFlags: [],
    });
  }
  return { records, warnings };
}
