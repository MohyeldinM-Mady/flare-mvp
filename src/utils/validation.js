import { CONDITIONS, MAX_SEARCH_RESULTS } from '../config/ranking.config.js';
import { badRequest } from '../errors.js';
import { normalizeGravity, normalizeFuel, pressureToKpa, airflowToCms, oxygenToPct } from './normalization.js';

const allowedUnits = ['pressureUnit', 'airflowUnit', 'oxygenUnit'];
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

export function validateScenario(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw badRequest('Scenario must be a JSON object.');
  }
  const unknown = Object.keys(input).filter((key) => !hasOwn(CONDITIONS, key) && !allowedUnits.includes(key));
  if (unknown.length) throw badRequest(`Unsupported scenario fields: ${unknown.join(', ')}`);
  const result = {};
  for (const [key, config] of Object.entries(CONDITIONS)) {
    let value = input[key];
    if (value === null || value === undefined || value === '') continue;
    if (config.type === 'categorical') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) {
        throw badRequest(`${config.label} must be nonempty text of up to 100 characters.`);
      }
      result[key] = key === 'gravity' ? normalizeGravity(value) : normalizeFuel(value);
      continue;
    }
    let unit = key === 'oxygenPct' ? input.oxygenUnit ?? '%' : key === 'pressureKpa' ? input.pressureUnit ?? 'kPa' : input.airflowUnit ?? 'cm/s';
    if (typeof value === 'object' && !Array.isArray(value) && value !== null) {
      if (Object.keys(value).some((k) => !['value', 'unit'].includes(k))) throw badRequest(`Unsupported keys for ${key}.`);
      if (value.unit !== undefined) unit = value.unit;
      value = value.value;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw badRequest(`${config.label} must be a finite JSON number.`);
    }
    if (typeof unit !== 'string' || unit.length > 30) throw badRequest(`Invalid unit for ${key}.`);
    const converted = key === 'oxygenPct' ? oxygenToPct(value, unit)
      : key === 'pressureKpa' ? pressureToKpa(value, unit) : airflowToCms(value, unit);
    if (!Number.isFinite(converted) || converted < (config.min ?? -Infinity) || converted > (config.max ?? Infinity)) {
      throw badRequest(`${config.label} is outside its accepted range after conversion.`);
    }
    result[key] = converted;
  }
  for (const [unitKey, correspondingKey] of [['pressureUnit','pressureKpa'],['oxygenUnit','oxygenPct'],['airflowUnit','airflowCms']]) {
    if (hasOwn(input, unitKey) && !hasOwn(input, correspondingKey)) throw badRequest(`${unitKey} requires ${correspondingKey}.`);
  }
  if (!Object.keys(result).length) throw badRequest('Provide at least one scenario condition.');
  return result;
}

export function validateOptions(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw badRequest('options must be an object.');
  const allowed = ['dataTypes', 'limit', 'includeUnmatched'];
  if (Object.keys(value).some((k) => !allowed.includes(k))) throw badRequest('Unknown search option.');
  let dataTypes = ['experiment', 'simulation', 'unknown'];
  if (value.dataTypes !== undefined) {
    if (!Array.isArray(value.dataTypes) || !value.dataTypes.length ||
        value.dataTypes.some((type) => !['experiment','simulation','unknown'].includes(type))) {
      throw badRequest('dataTypes must contain experiment, simulation, or unknown.');
    }
    dataTypes = [...new Set(value.dataTypes)];
  }
  // No limit by default: every matching record is returned, ranked. A limit only trims the list.
  const limit = value.limit ?? null;
  if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > MAX_SEARCH_RESULTS)) {
    throw badRequest(`limit must be an integer between 1 and ${MAX_SEARCH_RESULTS}.`);
  }
  const includeUnmatched = value.includeUnmatched ?? false;
  if (typeof includeUnmatched !== 'boolean') throw badRequest('includeUnmatched must be true or false.');
  return { dataTypes, limit, includeUnmatched };
}
