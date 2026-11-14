/**
 * NASA PSI datasets that FLARE imports, keyed by the folder under data/nasa-psi/.
 * DOIs match data/nasa-psi/README.md; tests/ingestion.test.js keeps the two in sync.
 */
const investigation = (id) => `https://psi.nasa.gov/physci/repo/data/investigations/${id}`;

export const DATASETS = Object.freeze({
  'PSI-10': { campaign: 'ACME Flame Design', adapter: 'acme', doi: 'https://doi.org/10.60555/w4zy-bt45' },
  'PSI-159': { campaign: 'ACME CFI-G', adapter: 'acme', doi: 'https://doi.org/10.60555/cyt1-kh64' },
  'PSI-25': { campaign: 'BASS-II', adapter: 'bass', doi: 'https://doi.org/10.60555/4qc4-de67' },
  'PSI-26': { campaign: 'BASS', adapter: 'bass', doi: 'https://doi.org/10.60555/58h4-dy80' },
  'PSI-98': { campaign: 'Saffire I', adapter: 'saffire', doi: 'https://doi.org/10.60555/0t15-1z43' },
  'PSI-99': { campaign: 'Saffire II', adapter: 'saffire', doi: 'https://doi.org/10.60555/2chp-m469' },
  'PSI-100': { campaign: 'Saffire III', adapter: 'saffire', doi: 'https://doi.org/10.60555/040q-4h36' },
  // PSI-117 rows carry their own publication DOI per figure; no dataset DOI is listed.
  'PSI-117': { campaign: 'PSI-117', adapter: 'psi117', doi: null },
});

/** Resolve the dataset for a path such as "nasa-psi/PSI-26/file.csv". */
export function datasetForPath(relativePath) {
  const id = /^nasa-psi\/(PSI-\d+)\//.exec(relativePath)?.[1];
  if (!id || !Object.hasOwn(DATASETS, id)) return null;
  return { id, investigationUrl: investigation(id), ...DATASETS[id] };
}
