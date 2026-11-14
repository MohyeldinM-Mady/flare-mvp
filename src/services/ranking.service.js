import { CONDITIONS } from '../config/ranking.config.js';

export function compareCondition(key, target, actual) {
  const config = CONDITIONS[key];
  if (!config) throw new Error(`No ranking configuration for ${key}`);
  if (actual === null || actual === undefined || actual === '') {
    return { key, label: config.label, target, actual: null, unit: config.unit ?? null,
      status: 'unknown', difference: null, tolerance: config.tolerance ?? null, weight: config.weight,
      reason: `${config.label} is not reported or not comparable in this record.` };
  }
  let difference = null;
  let matched = false;
  if (config.type === 'numeric') {
    if (typeof actual !== 'number' || !Number.isFinite(actual)) {
      return { key, label: config.label, target, actual: null, unit: config.unit ?? null,
        status: 'unknown', difference: null, tolerance: config.tolerance, weight: config.weight,
        reason: `${config.label} is not a comparable numeric measurement.` };
    }
    difference = Math.abs(actual - target);
    matched = difference <= config.tolerance + Number.EPSILON * Math.max(1, Math.abs(actual), Math.abs(target));
  } else matched = actual === target;
  return { key, label: config.label, target, actual, unit: config.unit ?? null,
    status: matched ? 'match' : 'outside', difference, tolerance: config.tolerance ?? null,
    weight: config.weight,
    reason: matched ? `${config.label} matches the requested condition.`
      : config.type === 'numeric' ? `${config.label} differs by ${Number(difference.toFixed(5))} ${config.unit}; tolerance is ±${config.tolerance} ${config.unit}.`
        : `${config.label} differs from the requested value.` };
}

export function rankExperiment(experiment, scenario) {
  const comparisons = Object.entries(scenario).map(([key, target]) =>
    compareCondition(key, target, experiment.conditions?.[key] ?? null));
  const matched = comparisons.filter((c) => c.status === 'match').length;
  const outside = comparisons.filter((c) => c.status === 'outside').length;
  const unknown = comparisons.filter((c) => c.status === 'unknown').length;
  const weightTotal = comparisons.reduce((sum, item) => sum + item.weight, 0);
  const matchWeight = comparisons.filter((c) => c.status === 'match').reduce((sum, item) => sum + item.weight, 0);
  const score = weightTotal ? Math.round(matchWeight / weightTotal * 10000) / 100 : 0;
  return { experiment, score, matched, outside, unknown, comparisons,
    explanation: {
      matched: comparisons.filter((c) => c.status === 'match').map((c) => c.reason),
      outside: comparisons.filter((c) => c.status === 'outside').map((c) => c.reason),
      unknown: comparisons.filter((c) => c.status === 'unknown').map((c) => c.reason),
    },
    scoreDescription: 'Heuristic weighted percentage of requested conditions that match; not a scientific probability.',
  };
}
export function rankExperiments(catalog, scenario) {
  return catalog.map((experiment) => rankExperiment(experiment, scenario))
    .sort((a, b) => b.score - a.score || b.matched - a.matched || a.unknown - b.unknown
      || a.experiment.id.localeCompare(b.experiment.id));
}
