import { fields } from '../../public/fields.js';

export { fields };
export const fieldKeys = ['gravity', 'fuel', 'oxygenPct', 'pressureKpa', 'airflowCms'];
export const defaultScenario = { gravity: 'microgravity' };
export const units = { oxygenPct: '%', pressureKpa: ' kPa', airflowCms: ' cm/s' };

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const fuelNames = { pmma: 'PMMA', sibal: 'SIBAL', nomex: 'Nomex', ultem: 'Ultem', 'japan wax': 'Japan wax' };

/** Display name for a normalized (lowercase) fuel: acronyms, brands and formulas such as C2H4. */
export function displayFuel(fuel) {
  if (fuel == null) return fuel;
  const name = String(fuel);
  if (Object.hasOwn(fuelNames, name.toLowerCase())) return fuelNames[name.toLowerCase()];
  return /^(?:[a-z]\d*)+$/i.test(name) && /\d/.test(name) ? name.toUpperCase() : name;
}

export function formatValue(key, value) {
  if (value == null) return '—';
  if (key === 'fuel') return displayFuel(value);
  return typeof value === 'number' ? `${numberFormat.format(value)}${units[key] ?? ''}` : value;
}

export async function api(path, options) {
  const result = await fetch(path, options);
  const data = await result.json();
  if (!result.ok) throw new Error(data.error ?? 'The request failed.');
  return data;
}

export function post(path, body) {
  return api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
