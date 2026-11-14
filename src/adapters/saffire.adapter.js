import { airflowFactors, parseReported } from '../utils/normalization.js';
import { column, describeRow, materialFrom, tableRecord } from './common.js';

const SAMPLE_ID = /^(?:S\d+|\d+-\d+)$/i;

/**
 * Saffire I–III sample tables (PSI-98/99/100), keyed by "Sample Number" (S1, 2-5, ...).
 * - Air flow may carry its unit in the header ("Air Flow (cm/s)") or the cell ("20 cm/s").
 * - Percent O2 is often approximate ("~ 21.5", kept and flagged) or a range ("21.5 - 21.7",
 *   left unset with the label preserved). Saffire III reports no O2 column.
 * - A blank Material repeats the sample above (Saffire II 2-6 is SIBAL per the NASA report),
 *   so it is inherited and flagged.
 * - "Note N" rows annotate the whole table; flow-visualization rows (F1C1/F1C2) are not samples.
 */
export function adaptSaffire(rows, relativePath, dataset) {
  const records = [];
  const warnings = [];
  const skipped = [];
  const notes = rows.map((row) => row['Sample Number'] ?? '').filter((id) => /^note\s*\d/i.test(id));
  let previousMaterial = null;
  for (const [i, row] of rows.entries()) {
    const line = i + 2;
    const sample = row['Sample Number']?.trim() ?? '';
    if (!SAMPLE_ID.test(sample)) {
      if (/^note\s*\d/i.test(sample)) skipped.push({ line, reason: 'table note (attached to every sample)' });
      else if (sample) skipped.push({ line, reason: `not a burn sample: ${sample} ${row.Material || ''}`.trim() });
      else { warnings.push(`Skipped ${relativePath}:${line}: missing sample number.`); skipped.push({ line, reason: 'missing sample number' }); }
      continue;
    }
    const qualityFlags = [];
    let label = (row.Material || '').replace(/\s+/g, ' ').trim();
    if (!label && previousMaterial) {
      label = previousMaterial;
      qualityFlags.push('material-inherited-from-previous-row');
    }
    previousMaterial = label || previousMaterial;
    const material = materialFrom(label);
    if (!material.fuel) qualityFlags.push(material.materials.length > 1 ? 'multiple-materials' : 'material-not-named');

    const airflowKey = Object.keys(row).find((key) => /^air flow/i.test(key));
    const airflowUnit = /\(([^)]+)\)/.exec(airflowKey ?? '')?.[1];
    const airflow = airflowKey ? parseReported(row[airflowKey], { units: airflowFactors, defaultUnit: airflowUnit }) : null;
    const oxygenLabel = column(row, /^percent o2/) ?? null;
    const oxygen = parseReported(oxygenLabel ?? '');
    if (oxygen?.approximate) qualityFlags.push('oxygen-approximate');
    if (oxygenLabel && !oxygen) qualityFlags.push('oxygen-range-or-text');
    const direction = (column(row, /^(?:flow )?direction$/) || '').trim() || null;

    records.push(tableRecord({
      dataset, relativePath, line, testId: `Sample ${sample}`,
      title: `${dataset.campaign} sample ${sample} · ${label || 'unlabeled material'}${direction ? ` (${direction.toLowerCase()} flow)` : ''}`,
      conditions: { oxygenPct: oxygen?.value ?? null, airflowCms: airflow?.value ?? null, fuel: material.fuel },
      sourceConditions: {
        fuelLabel: label || null, flowDirection: direction, oxygenLabel,
        airflowLabel: airflowKey ? row[airflowKey] || null : null,
        columns: Object.fromEntries(Object.entries(row).filter(([, value]) => value)),
        notes, note: 'Pressure and gravity are not reported in this table.',
      },
      text: `${dataset.campaign} sample ${sample}: ${describeRow({ ...row, Material: label })}.`,
      qualityFlags,
    }));
  }
  return { records, warnings, skipped };
}
