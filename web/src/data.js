import { fields } from '../../public/fields.js';

export { fields };
export const fieldKeys = ['gravity', 'fuel', 'oxygenPct', 'pressureKpa', 'airflowCms'];
export const defaultScenario = { gravity: 'microgravity' };
export const units = { oxygenPct: '%', pressureKpa: ' kPa', airflowCms: ' cm/s' };

export function formatValue(key, value) {
  return value == null ? '—' : typeof value === 'number' ? `${value}${units[key] ?? ''}` : value;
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
