import { createHash } from 'node:crypto';
import { finiteNumber, singleNumeric } from '../utils/csv.js';
import { normalizeFuel } from '../utils/normalization.js';

const idFor = (parts) => `psi117-${createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 14)}`;
const asNull = (value) => value === undefined || value === '' ? null : value;
const flagsOf = (row) => (row.quality_flags || '').split('|').map((flag) => flag.trim()).filter(Boolean);
const safeDoi = (value) => {
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'doi.org' ? u.href : null; }
  catch { return null; }
};
const maybeFuel = (value) => {
  const fuel = normalizeFuel(value);
  return fuel && !fuel.includes(',') ? fuel : null; // multi-fuel studies lack row-level identity
};
const dataType = (value) => ['experiment','simulation'].includes(value?.toLowerCase()) ? value.toLowerCase() : 'unknown';

function conditionsFrom(row) {
  const pressureKpa = singleNumeric(row.study_pressure_kpa);
  const atm = singleNumeric(row.study_pressure_atm);
  const seriesPressure = !pressureKpa && atm === null ? /^\s*(\d+(?:\.\d+)?)\s*atm\b/i.exec(row.series || '') : null;
  const oxygenPct = singleNumeric(row.study_oxygen_pct);
  const fraction = singleNumeric(row.study_oxygen_mole_fraction);
  return {
    gravity: null, // NOT explicitly present in these spreadsheets.
    oxygenPct: oxygenPct ?? (fraction === null ? null : fraction * 100),
    pressureKpa: pressureKpa ?? (atm === null ? (seriesPressure ? Number(seriesPressure[1]) * 101.325 : null) : atm * 101.325),
    airflowCms: null,
    fuel: maybeFuel(row.study_fuel),
  };
}
function pointFrom(row, line) {
  const axisValue = finiteNumber(row.axis_value_clean) ?? finiteNumber(row.axis_value);
  const value = finiteNumber(row.value_clean) ?? finiteNumber(row.value);
  if (axisValue === null || value === null) return null;
  return {
    axis: axisValue, value,
    axisLabel: asNull(row.axis_label), measurementLabel: asNull(row.measurement_label),
    series: asNull(row.series),
    axisUnit: /unit_unspecified/.test(Object.keys(row).filter((key) => row[key] !== '').join('|')) ||
      flagsOf(row).includes('axis_unit_unspecified') ? null : null,
    unitsVerified: false, // values retain source labels; do not invent physical unit from t or pressure
    sourceRow: singleNumeric(row.source_row) ?? line,
    sourceAxisColumn: singleNumeric(row.source_axis_column),
    sourceMeasurementColumn: singleNumeric(row.source_measurement_column),
    qualityFlags: flagsOf(row),
  };
}

/** Convert rows into groups by observed study context; one record has many measured points. */
export function adaptPsi117(rows, relativePath) {
  const groups = new Map();
  const warnings = [];
  for (const [i, row] of rows.entries()) {
    const line = i + 2;
    const point = pointFrom(row, line);
    if (!point) { warnings.push(`Skipped ${relativePath}:${line}: non-numeric measurement.`); continue; }
    const conditions = conditionsFrom(row);
    const type = dataType(row.series_type);
    const studyPressure = row.study_pressure_atm || null;
    // If study reports only a range, don't collapse all series into an assumed single test.
    const rangeSeries = conditions.pressureKpa === null ? row.series || 'unspecified' : null;
    const signature = [relativePath, type, row.reference_doi, row.reference_figure,
      row.study_fuel, row.study_initial_diameter_mm, studyPressure, conditions.pressureKpa,
      conditions.oxygenPct, rangeSeries];
    const key = JSON.stringify(signature);
    if (!groups.has(key)) {
      const id = idFor(signature);
      groups.set(key, {
        id, title: `PSI-117 ${row.series || 'measurement study'} (${type})`,
        campaign: 'PSI-117', dataType: type, sourceType: 'preprocessed-csv',
        verificationStatus: 'preprocessed-unverified',
        conditions, sourceConditions: {
          fuelLabel: asNull(row.study_fuel), pressureLabel: asNull(row.study_pressure_atm),
          oxygenMoleFraction: asNull(row.study_oxygen_mole_fraction),
          initialDiameterLabel: asNull(row.study_initial_diameter_mm),
          note: 'Values are transcribed/preprocessed. Gravity and airflow are not asserted by this file.'
        },
        evidence: [{
          text: `Preprocessed ${type} measurement series from PSI-117; ${row.measurement_label || 'measurement'} reported in the dataset. This is not a verified scientific conclusion.`,
          url: safeDoi(row.reference_doi),
          locator: `Figure ${row.reference_figure || 'not reported'}; ${relativePath}, CSV source row ${row.source_row || line}`,
          localPath: relativePath,
          sourceStatus: 'preprocessed-unverified',
        }],
        measurements: [], measurementLabels: [], qualityFlags: [],
      });
    }
    const record = groups.get(key);
    record.measurements.push(point);
    if (point.measurementLabel && !record.measurementLabels.includes(point.measurementLabel)) record.measurementLabels.push(point.measurementLabel);
    for (const flag of point.qualityFlags) if (!record.qualityFlags.includes(flag)) record.qualityFlags.push(flag);
  }
  return { records: [...groups.values()], warnings };
}
