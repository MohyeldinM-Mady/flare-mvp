import { badRequest } from '../errors.js';

export function normalizeText(value) {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : value;
}
const gravityAliases = new Map(Object.entries({
  'microgravity': 'microgravity', 'micro-g': 'microgravity', 'µg': 'microgravity',
  'zero gravity': 'microgravity', '0g': 'microgravity',
  'earth': 'earth', 'earth gravity': 'earth', '1g': 'earth', 'normal gravity': 'earth',
  'moon': 'lunar', 'lunar': 'lunar', 'moon gravity': 'lunar',
  'mars': 'mars', 'martian': 'mars', 'mars gravity': 'mars',
}));
export function normalizeGravity(value) {
  const text = normalizeText(value);
  return text == null || text === '' ? null : (gravityAliases.get(text) ?? text);
}
export function normalizeFuel(value) {
  const text = normalizeText(value);
  return text == null || text === '' ? null : text; // No unsupported chemical aliases.
}
const pressureFactors = { pa: 0.001, kpa: 1, mpa: 1000, atm: 101.325, bar: 100, psi: 6.894757293 };
const airflowFactors = { 'cm/s': 1, 'm/s': 100, 'mm/s': 0.1 };
const oxygenFactors = { '%': 1, percent: 1, fraction: 100, 'mole fraction': 100 };
function convert(value, unit, factors, label) {
  const factor = factors[normalizeText(unit)];
  if (factor === undefined) throw badRequest(`Unsupported ${label} unit: ${unit}`);
  return value * factor;
}
export const pressureToKpa = (value, unit = 'kPa') => convert(value, unit, pressureFactors, 'pressure');
export const airflowToCms = (value, unit = 'cm/s') => convert(value, unit, airflowFactors, 'airflow');
export const oxygenToPct = (value, unit = '%') => convert(value, unit, oxygenFactors, 'oxygen');
