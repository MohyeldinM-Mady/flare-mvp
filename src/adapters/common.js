import { createHash } from 'node:crypto';
import path from 'node:path';
import { normalizeFuel } from '../utils/normalization.js';

export const hashId = (prefix, parts) =>
  `${prefix}-${createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 14)}`;

/** Find a column by a pattern over its whitespace-collapsed, lowercased header. */
export function column(row, pattern) {
  const key = Object.keys(row).find((name) => pattern.test(name.replace(/\s+/g, ' ').trim().toLowerCase()));
  return key === undefined ? undefined : row[key];
}

/** Readable "Header: value" summary of a source row, in source column order. */
export function describeRow(row, skip = []) {
  return Object.entries(row)
    .filter(([key, value]) => value && !skip.includes(key))
    .map(([key, value]) => `${key.replace(/\?-g/g, 'µ-g').replace(/\s+/g, ' ').trim()}: ${value.replace(/\s+/g, ' ')}`)
    .join('; ');
}

// Canonical names follow data/catalog.json (e.g. "SIBAL", "PMMA") so imported and curated records match.
const MATERIALS = [
  [/\bpmma\b/i, 'PMMA'], [/\bsibal\b/i, 'SIBAL'], [/\bsilicone\b/i, 'silicone'], [/\bnomex\b/i, 'Nomex'],
  [/\bultem\b/i, 'Ultem'], [/\bjapan(?:ese)? wax\b/i, 'Japan wax'], [/\bparr?aff?in\b/i, 'paraffin wax'],
];

/**
 * Base material named in a free-text sample description. Returns null when no known
 * material is named ("2 cm sphere") or several are ("PMMA & Nomex"); the full label is kept separately.
 */
export function materialFrom(label) {
  const text = (label || '').replace(/\s+/g, ' ');
  const found = [...new Set(MATERIALS.filter(([pattern]) => pattern.test(text)).map(([, name]) => name))];
  return { fuel: found.length === 1 ? normalizeFuel(found[0]) : null, materials: found };
}

/** Citation to the NASA dataset DOI, keeping the local file and row locator. */
export function datasetCitation(dataset, relativePath, locator, text) {
  return {
    text, url: dataset.doi, locator: `${path.posix.basename(relativePath)}: ${locator}`,
    localPath: relativePath, investigationUrl: dataset.investigationUrl, sourceStatus: 'nasa-dataset-table',
  };
}

/** One record per tabulated test row. Unreported conditions stay null. */
export function tableRecord({ dataset, relativePath, line, testId, title, conditions, sourceConditions, text, qualityFlags = [] }) {
  return {
    id: hashId(dataset.id.toLowerCase(), [relativePath, testId, line]),
    title, campaign: dataset.campaign, datasetId: dataset.id,
    dataType: 'experiment', sourceType: 'nasa-csv', verificationStatus: 'nasa-table-unverified',
    conditions: { gravity: null, oxygenPct: null, pressureKpa: null, airflowCms: null, fuel: null, ...conditions },
    sourceConditions: { testId, ...sourceConditions },
    evidence: [datasetCitation(dataset, relativePath, `${testId}, CSV row ${line}`, text)],
    measurements: [], measurementLabels: [], qualityFlags,
  };
}
