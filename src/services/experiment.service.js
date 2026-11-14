import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, MAX_MEASUREMENT_POINTS } from '../config/ranking.config.js';
import { badRequest, HttpError } from '../errors.js';
import { validateScenario, validateOptions } from '../utils/validation.js';
import { rankExperiments } from './ranking.service.js';
import { analyzeCoverage } from './coverage.service.js';

const positiveInt = (value, fallback, max) => {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw badRequest(`Expected an integer between 1 and ${max}.`);
  return n;
};
const offsetInt = (value) => {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw badRequest('offset must be a nonnegative integer.');
  return n;
};
export function summarizeExperiment(record) {
  const { measurements, ...rest } = record;
  return { ...rest, measurementCount: measurements?.length ?? 0 };
}
export function getExperiment(repository, id) {
  const record = repository.byId.get(id);
  if (!record) throw new HttpError(404, `Experiment ${id} not found.`);
  return record;
}
export function listExperiments(repository, params = {}) {
  const page = positiveInt(params.page, 1, 1000000);
  const pageSize = positiveInt(params.pageSize, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  const text = (params.search || '').toLowerCase().trim();
  let matching = repository.records.filter((record) =>
    (!params.campaign || [record.campaign, record.datasetId].some((name) =>
      name?.toLowerCase() === params.campaign.toLowerCase())) &&
    (!params.dataType || record.dataType === params.dataType) &&
    (!text || `${record.title} ${record.campaign} ${record.conditions.fuel ?? ''}`.toLowerCase().includes(text)));
  matching = [...matching].sort((a, b) => a.id.localeCompare(b.id));
  return { mode: repository.mode, total: matching.length, page, pageSize,
    experiments: matching.slice((page - 1) * pageSize, page * pageSize).map(summarizeExperiment) };
}
export function searchExperiments(repository, request = {}) {
  const scenario = validateScenario(request.scenario);
  const options = validateOptions(request.options);
  const filtered = repository.records.filter((record) => options.dataTypes.includes(record.dataType));
  const ranked = rankExperiments(filtered, scenario);
  const coverage = analyzeCoverage(filtered, scenario, ranked);
  // Records matching no requested condition are left out unless asked for; they are still counted.
  const matched = ranked.filter((entry) => entry.matched > 0);
  const listed = options.includeUnmatched ? ranked : matched;
  const returned = options.limit === null ? listed : listed.slice(0, options.limit);
  return { mode: repository.mode, scenario, requestedRecords: filtered.length,
    totalResults: ranked.length, matchedResults: matched.length, unmatchedResults: ranked.length - matched.length,
    includesUnmatched: options.includeUnmatched,
    matches: returned.map(({ experiment, ...rest }) => ({ ...rest, experiment: summarizeExperiment(experiment) })),
    coverage };
}
export function coverageForScenario(repository, request = {}) {
  const scenario = validateScenario(request.scenario);
  const options = validateOptions(request.options);
  const filtered = repository.records.filter((record) => options.dataTypes.includes(record.dataType));
  return { mode: repository.mode, scenario, coverage: analyzeCoverage(filtered, scenario) };
}
export function compareExperiments(repository, payload) {
  if (!payload || !Array.isArray(payload.ids) || payload.ids.length < 2 || payload.ids.length > 4 ||
      payload.ids.some((id) => typeof id !== 'string') || new Set(payload.ids).size !== payload.ids.length) {
    throw badRequest('ids must be 2–4 distinct experiment IDs.');
  }
  const experiments = payload.ids.map((id) => summarizeExperiment(getExperiment(repository, id)));
  return { mode: repository.mode, experiments };
}
export function measurementsForExperiment(repository, id, query = {}) {
  const record = getExperiment(repository, id);
  const limit = positiveInt(query.limit, 1000, MAX_MEASUREMENT_POINTS);
  const offset = offsetInt(query.offset);
  const series = query.series;
  const measurement = query.measurement;
  const points = record.measurements.filter((point) =>
    (!series || point.series === series) && (!measurement || point.measurementLabel === measurement));
  return { experimentId: record.id, mode: repository.mode, sourceType: record.sourceType,
    total: points.length, offset, limit, points: points.slice(offset, offset + limit),
    evidence: record.evidence, qualityFlags: record.qualityFlags };
}
export function getAvailableFilters(repository) {
  const values = (key) => [...new Set(repository.records.map((r) => r[key]).filter(Boolean))].sort();
  return { campaigns: values('campaign'), dataTypes: values('dataType'),
    fuels: [...new Set(repository.records.map((r) => r.conditions.fuel).filter(Boolean))].sort(),
    measurementLabels: [...new Set(repository.records.flatMap((r) => r.measurementLabels))].sort() };
}
