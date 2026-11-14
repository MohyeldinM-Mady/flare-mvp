/**
 * Heuristic *retrieval* settings, NOT calibrated scientific thresholds.
 * Only requested fields contribute to a score. See README for the formula.
 */
export const CONDITIONS = Object.freeze({
  gravity: { label: 'Gravity', type: 'categorical', weight: 1 },
  oxygenPct: { label: 'Oxygen concentration', type: 'numeric', unit: '%', min: 0, max: 100, tolerance: 2, weight: 1 },
  pressureKpa: { label: 'Pressure', type: 'numeric', unit: 'kPa', min: 0, tolerance: 5, weight: 1 },
  airflowCms: { label: 'Airflow speed', type: 'numeric', unit: 'cm/s', min: 0, tolerance: 5, weight: 1 },
  fuel: { label: 'Fuel material', type: 'categorical', weight: 1 },
});

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const MAX_REQUEST_BYTES = 64 * 1024;
export const MAX_MEASUREMENT_POINTS = 5000;
export const MAX_SEARCH_RESULTS = 10000;
