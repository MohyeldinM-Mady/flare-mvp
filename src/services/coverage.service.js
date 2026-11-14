import { rankExperiments } from './ranking.service.js';

/** Coverage within the indexed catalog, not proof of the limits of NASA research. */
export function analyzeCoverage(records, scenario, rankings = rankExperiments(records, scenario)) {
  const keys = Object.keys(scenario);
  const fields = keys.map((key) => {
    const comparisons = rankings.map(({ experiment, comparisons: items }) => ({ experiment,
      comparison: items.find((entry) => entry.key === key) }));
    const matching = comparisons.filter(({ comparison }) => comparison?.status === 'match');
    const outside = comparisons.filter(({ comparison }) => comparison?.status === 'outside');
    const unknown = comparisons.filter(({ comparison }) => comparison?.status === 'unknown');
    return {
      key, requested: scenario[key], matchingRecords: matching.length,
      experimentalMatches: matching.filter(({ experiment }) => experiment.dataType === 'experiment').length,
      simulationMatches: matching.filter(({ experiment }) => experiment.dataType === 'simulation').length,
      outsideRecords: outside.length, unknownRecords: unknown.length,
      status: matching.length ? 'represented' : outside.length ? 'no-match' : 'unreported',
    };
  });
  const full = rankings.filter((entry) => entry.matched === keys.length);
  const fieldsWithoutMatches = fields.filter((f) => f.matchingRecords === 0).map((f) => f.key);
  const combinationGap = keys.length > 1 && fieldsWithoutMatches.length === 0 && full.length === 0;
  return {
    scope: 'indexed-catalog-only', indexedRecords: records.length, requestedFields: keys.length,
    fullMatches: full.length,
    fullExperimentalMatches: full.filter((entry) => entry.experiment.dataType === 'experiment').length,
    fieldsWithoutMatches, combinationGap, fields,
    status: fieldsWithoutMatches.length ? 'individual-condition-gap' : combinationGap ? 'combination-gap' :
      full.length ? 'represented' : 'no-full-match',
    message: fieldsWithoutMatches.length
      ? `No matching indexed record for: ${fieldsWithoutMatches.join(', ')}. This is not evidence the experiments were never performed.`
      : combinationGap ? 'Each requested condition appears somewhere in the indexed catalog, but no indexed record matches the combination.'
        : full.length ? 'At least one indexed record matches all requested conditions under the current retrieval tolerances.'
          : 'No indexed record matches all requested conditions.',
  };
}
