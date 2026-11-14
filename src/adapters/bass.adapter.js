import { parseReported } from '../utils/normalization.js';
import { column, describeRow, materialFrom, tableRecord } from './common.js';

function materialFlags({ fuel, materials }) {
  if (fuel) return [];
  return [materials.length > 1 ? 'multiple-materials' : 'material-not-named'];
}

/**
 * BASS (PSI-26) and BASS-II (PSI-25) run logs. BASS identifies a run by "As Run Test #" with
 * "Test #" pointing at the test matrix (re-runs repeat it). BASS-II uses "Test #" (B1, T28a, ...)
 * and reports calibrated initial O2 in % by volume. Fan/air "display" settings are not flow
 * speeds, so airflow stays unset; all source columns are kept in sourceConditions.columns.
 */
export function adaptBass(rows, relativePath, dataset) {
  const records = [];
  const warnings = [];
  const skipped = [];
  for (const [i, row] of rows.entries()) {
    const line = i + 2;
    const test = row['Test #']?.trim();
    const asRun = row['As Run Test #']?.trim();
    const label = (row['Fuel Sample Material'] || '').replace(/\s+/g, ' ').trim();
    if (!test && !asRun) {
      skipped.push({ line, reason: `no test number${label ? ` (${label})` : ''}` });
      continue;
    }
    const material = materialFrom(label);
    const qualityFlags = materialFlags(material);
    const oxygen = parseReported(column(row, /^calibrated initial o2 % by vol$/) ?? '');
    if (oxygen?.approximate) qualityFlags.push('oxygen-approximate');
    const isRunLog = asRun !== undefined;
    const testId = isRunLog ? `As-run test ${asRun || '?'} (matrix test ${test || 'not listed'})` : `Test ${test}`;
    records.push(tableRecord({
      dataset, relativePath, line, testId,
      title: `${dataset.campaign} ${isRunLog ? `run ${asRun}` : `test ${test}`} · ${label || 'unlabeled sample'}`,
      conditions: { oxygenPct: oxygen?.value ?? null, fuel: material.fuel },
      sourceConditions: {
        fuelLabel: label || null, sample: row['Sample #'] || null, date: row.Date || null,
        oxygenLabel: column(row, /^calibrated initial o2 % by vol$/) || null,
        columns: Object.fromEntries(Object.entries(row).filter(([, value]) => value)),
        note: 'Pressure, gravity and airflow speed are not reported in this table.',
      },
      text: `${dataset.campaign} ${testId}: ${describeRow(row)}.`,
      qualityFlags,
    }));
  }
  return { records, warnings, skipped };
}
