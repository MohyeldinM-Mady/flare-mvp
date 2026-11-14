import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../utils/csv.js';
import { adaptPsi117 } from '../adapters/psi117.adapter.js';
import { adaptTestTable } from '../adapters/test-table.adapter.js';
import { normalizeFuel, normalizeGravity } from '../utils/normalization.js';

const defaultDataDir = fileURLToPath(new URL('../../data/', import.meta.url));
const isHttps = (url) => {
  if (url === null || url === undefined || url === '') return true;
  try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password; }
  catch { return false; }
};
async function walkCsv(dir) {
  const files = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, item.name);
    if (item.isDirectory()) files.push(...await walkCsv(absolute));
    else if (item.isFile() && item.name.toLowerCase().endsWith('.csv')) files.push(absolute);
  }
  return files.sort();
}
function normalizeCurated(record, mode) {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id.trim()
      || typeof record.title !== 'string' || !record.title.trim() || typeof record.campaign !== 'string' || !record.campaign.trim()) {
    throw new Error('Curated record requires nonempty id, title, and campaign.');
  }
  if (!Array.isArray(record.evidence) || !record.evidence.length) throw new Error(`Record ${record.id} needs evidence.`);
  const evidence = record.evidence.map((e) => {
    if (!e || typeof e.text !== 'string' || !e.text.trim() || typeof e.locator !== 'string' || !e.locator.trim()) {
      throw new Error(`Record ${record.id} requires evidence text and locator.`);
    }
    if (!isHttps(e.url)) throw new Error(`Record ${record.id} contains an invalid source URL.`);
    if (mode === 'research' && !e.url) throw new Error(`Research record ${record.id} requires a traceable HTTPS source URL.`);
    return { ...e, url: mode === 'demo' ? null : e.url ?? null };
  });
  const values = record.conditions ?? {};
  const keep = (key) => values[key] !== null && values[key] !== undefined && values[key] !== '';
  const number = (key) => {
    if (!keep(key)) return null;
    if (typeof values[key] !== 'number' || !Number.isFinite(values[key])) throw new Error(`Record ${record.id} has invalid ${key}.`);
    const limits = key === 'oxygenPct' ? [0,100] : [0,Infinity];
    if (values[key] < limits[0] || values[key] > limits[1]) throw new Error(`Record ${record.id} has out-of-range ${key}.`);
    return values[key];
  };
  return { ...record, evidence,
    sourceType: record.sourceType || 'curated',
    dataType: record.dataType || 'experiment',
    verificationStatus: record.verificationStatus || (mode === 'demo' ? 'fictional' : 'curated-unverified'),
    conditions: { gravity: keep('gravity') ? normalizeGravity(values.gravity) : null,
      oxygenPct: number('oxygenPct'), pressureKpa: number('pressureKpa'),
      airflowCms: number('airflowCms'), fuel: keep('fuel') ? normalizeFuel(values.fuel) : null },
    measurements: record.measurements ?? [], measurementLabels: record.measurementLabels ?? [],
    qualityFlags: record.qualityFlags ?? [] };
}

export async function loadRepository({ mode = 'research', dataDir = defaultDataDir } = {}) {
  if (!['demo','research'].includes(mode)) throw new Error('FLARE_MODE must be demo or research.');
  const file = path.join(dataDir, mode === 'demo' ? 'demo.json' : 'catalog.json');
  const curated = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(curated)) throw new Error(`${file} must contain an array.`);
  const records = curated.map((record) => normalizeCurated(record, mode));
  const warnings = [];
  let csvFiles = 0;
  let csvRows = 0;
  if (mode === 'research') {
    const psiDir = path.join(dataDir, 'nasa-psi');
    const paths = await walkCsv(psiDir);
    for (const fullPath of paths) {
      const relativePath = path.relative(dataDir, fullPath).split(path.sep).join('/');
      try {
        const rows = parseCsv(await readFile(fullPath, 'utf8'));
        csvFiles++;
        csvRows += rows.length;
        const adapted = relativePath.includes('PSI-117/') ? adaptPsi117(rows, relativePath)
          : adaptTestTable(rows, relativePath);
        records.push(...adapted.records);
        warnings.push(...adapted.warnings);
      } catch (error) {
        warnings.push(`Failed to ingest ${relativePath}: ${error.message}`);
      }
    }
  }
  const byId = new Map();
  for (const record of records) {
    if (byId.has(record.id)) throw new Error(`Duplicate experiment ID ${record.id}.`);
    byId.set(record.id, record);
  }
  return { mode, records, byId, diagnostics: { csvFiles, csvRows, records: records.length, warnings,
    warningCount: warnings.length } };
}
