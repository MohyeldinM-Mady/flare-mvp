import { createHash } from 'node:crypto';
import path from 'node:path';
import { finiteNumber, singleNumeric } from '../utils/csv.js';
import { normalizeFuel } from '../utils/normalization.js';

const ATM_KPA = 101.325;
const idFor = (parts) => `psi117-${createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 14)}`;
const asNull = (value) => value === undefined || value === '' ? null : value;
const flagsOf = (row) => (row.quality_flags || '').split('|').map((flag) => flag.trim()).filter(Boolean);
const safeDoi = (value) => {
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'doi.org' ? u.href : null; }
  catch { return null; }
};
const dataType = (value) => ['experiment','simulation'].includes(value?.toLowerCase()) ? value.toLowerCase() : 'unknown';
const N_ALKANES = { 5: 'n-pentane', 6: 'n-hexane', 7: 'n-heptane', 8: 'n-octane', 9: 'n-nonane', 10: 'n-decane',
  11: 'n-undecane', 12: 'n-dodecane', 13: 'n-tridecane', 14: 'n-tetradecane', 16: 'n-hexadecane' };

/**
 * Row-level fuel. Multi-fuel studies ("n-heptane, n-decane, n-dodecane") name each series by
 * carbon number ("C7 extinction diameter"); C7/C10/C12 are the n-alkanes with 7/10/12 carbons.
 * The mapped fuel must appear in the study's own fuel list, otherwise the fuel stays unset.
 */
function fuelFor(row) {
  const listed = (row.study_fuel || '').split(',').map((name) => normalizeFuel(name)).filter(Boolean);
  if (listed.length === 1) return { fuel: listed[0], fromSeries: false };
  const carbons = /\bC(\d{1,2})\b/.exec(row.series || '')?.[1];
  const candidate = carbons && N_ALKANES[carbons];
  return candidate && listed.includes(candidate) ? { fuel: candidate, fromSeries: true } : { fuel: null, fromSeries: false };
}

/** Unit stated in a trailing parenthesis of the axis label, e.g. "time (s)", "Time(sec)", "P (atm)". */
export function axisUnitFrom(label, flags = []) {
  if (flags.includes('axis_unit_unspecified')) return null;
  const unit = /\(([^()]+)\)\s*$/.exec(label || '')?.[1]?.trim();
  if (!unit) return null;
  return { sec: 's', secs: 's', second: 's', seconds: 's' }[unit.toLowerCase()] ?? unit;
}

/** Pressure of this individual point when the file is a pressure sweep (pressure_kpa / pressure_atm columns). */
function pointPressureKpa(row) {
  const kpa = singleNumeric(row.pressure_kpa);
  if (kpa !== null) return kpa;
  const atm = singleNumeric(row.pressure_atm);
  return atm === null ? null : atm * ATM_KPA;
}

function conditionsFrom(row, fuel, pointPressure) {
  const pressureKpa = singleNumeric(row.study_pressure_kpa);
  const atm = singleNumeric(row.study_pressure_atm);
  const seriesPressure = pressureKpa === null && atm === null ? /^\s*(\d+(?:\.\d+)?)\s*atm\b/i.exec(row.series || '') : null;
  const oxygenPct = singleNumeric(row.study_oxygen_pct);
  const fraction = singleNumeric(row.study_oxygen_mole_fraction);
  return {
    gravity: null, // NOT explicitly present in these spreadsheets.
    oxygenPct: oxygenPct ?? (fraction === null ? null : fraction * 100),
    pressureKpa: pressureKpa ?? (atm !== null ? atm * ATM_KPA
      : seriesPressure ? Number(seriesPressure[1]) * ATM_KPA : pointPressure),
    airflowCms: null,
    fuel,
  };
}
function pointFrom(row, line, pressureKpa) {
  const axisValue = finiteNumber(row.axis_value_clean) ?? finiteNumber(row.axis_value);
  const value = finiteNumber(row.value_clean) ?? finiteNumber(row.value);
  if (axisValue === null || value === null) return null;
  const qualityFlags = flagsOf(row);
  const axisUnit = axisUnitFrom(row.axis_label, qualityFlags);
  return {
    axis: axisValue, value,
    axisLabel: asNull(row.axis_label), measurementLabel: asNull(row.measurement_label),
    series: asNull(row.series),
    axisUnit, axisUnitSource: axisUnit ? 'axis-label' : null,
    unitsVerified: false, // units come from source labels only; none are inferred from "t" or "Pressure"
    pressureKpa,
    sourceRow: singleNumeric(row.source_row) ?? line,
    sourceAxisColumn: singleNumeric(row.source_axis_column),
    sourceMeasurementColumn: singleNumeric(row.source_measurement_column),
    qualityFlags,
  };
}
const kpaLabel = (kpa) => `${Number(kpa.toFixed(1))} kPa`;

/**
 * Convert rows into groups by observed study context; one record has many measured points.
 * In a pressure sweep each pressure becomes its own record, so a sweep is never presented as
 * a single fixed-pressure run.
 */
export function adaptPsi117(rows, relativePath, dataset = { id: 'PSI-117', campaign: 'PSI-117' }) {
  const groups = new Map();
  const warnings = [];
  const skipped = [];
  for (const [i, row] of rows.entries()) {
    const line = i + 2;
    const pointPressure = pointPressureKpa(row);
    const { fuel, fromSeries } = fuelFor(row);
    const conditions = conditionsFrom(row, fuel, pointPressure);
    const point = pointFrom(row, line, pointPressure ?? conditions.pressureKpa);
    if (!point) {
      warnings.push(`Skipped ${relativePath}:${line}: non-numeric measurement.`);
      skipped.push({ line, reason: 'non-numeric measurement' });
      continue;
    }
    const type = dataType(row.series_type);
    const studyPressure = row.study_pressure_atm || null;
    const sweep = pointPressure !== null && singleNumeric(row.study_pressure_kpa) === null && singleNumeric(row.study_pressure_atm) === null;
    // Without a single study pressure, keep each series separate instead of assuming one test.
    const seriesKey = conditions.pressureKpa === null || sweep ? row.series || 'unspecified' : null;
    const signature = [relativePath, type, row.reference_doi, row.reference_figure,
      row.study_fuel, fuel, row.study_initial_diameter_mm, studyPressure, conditions.pressureKpa,
      conditions.oxygenPct, seriesKey];
    const key = JSON.stringify(signature);
    if (!groups.has(key)) {
      const name = row.series || 'measurement study';
      const fuelText = fromSeries ? ` · ${fuel}` : '';
      const pressureText = sweep ? ` at ${kpaLabel(conditions.pressureKpa)}` : '';
      groups.set(key, {
        id: idFor(signature), title: `PSI-117 ${name}${fuelText}${pressureText} (${type})`,
        campaign: dataset.campaign, datasetId: dataset.id, dataType: type, sourceType: 'preprocessed-csv',
        verificationStatus: 'preprocessed-unverified',
        conditions, sourceConditions: {
          fuelLabel: asNull(row.study_fuel), pressureLabel: asNull(row.study_pressure_atm),
          ...(fromSeries ? { fuelSource: `series carbon number (${row.series})` } : {}),
          ...(sweep ? { pressureSweep: { studyRangeAtm: studyPressure, pointPressureKpa: conditions.pressureKpa } } : {}),
          oxygenMoleFraction: asNull(row.study_oxygen_mole_fraction),
          initialDiameterLabel: asNull(row.study_initial_diameter_mm),
          note: 'Values are transcribed/preprocessed. Gravity and airflow are not asserted by this file.'
        },
        evidence: [{
          text: `Preprocessed ${type} measurement series from PSI-117; ${row.measurement_label || 'measurement'} reported in the dataset. This is not a verified scientific conclusion.`,
          url: safeDoi(row.reference_doi),
          locator: `Figure ${row.reference_figure || 'not reported'}; ${path.posix.basename(relativePath)}, CSV source row ${row.source_row || line}`,
          localPath: relativePath, investigationUrl: dataset.investigationUrl ?? null,
          sourceStatus: 'preprocessed-unverified',
        }],
        measurements: [], measurementLabels: [],
        qualityFlags: [...(fromSeries ? ['fuel-from-series-carbon-number'] : []), ...(sweep ? ['pressure-sweep-point'] : [])],
      });
    }
    const record = groups.get(key);
    record.measurements.push(point);
    if (point.measurementLabel && !record.measurementLabels.includes(point.measurementLabel)) record.measurementLabels.push(point.measurementLabel);
    for (const flag of point.qualityFlags) if (!record.qualityFlags.includes(flag)) record.qualityFlags.push(flag);
  }
  return { records: [...groups.values()], warnings, skipped };
}
