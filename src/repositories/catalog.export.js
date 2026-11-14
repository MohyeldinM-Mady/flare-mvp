import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { summarizeExperiment } from '../services/experiment.service.js';

export const EXPORT_VERSION = 1;
export const exportPath = (dataDir, mode) => path.join(dataDir, 'generated', `catalog-${mode}.json`);

/**
 * Write the indexed catalog (curated + imported records, without measurement points) so the
 * Python analysis service sees exactly the records the API serves. The file is replaced
 * atomically, so a reader never sees a partial write.
 */
export async function writeCatalogExport(repository, dataDir) {
  const target = exportPath(dataDir, repository.mode);
  await mkdir(path.dirname(target), { recursive: true });
  const { csv, curatedRecords, warningCount } = repository.diagnostics;
  const body = {
    version: EXPORT_VERSION, mode: repository.mode, generatedAt: new Date().toISOString(),
    ingestion: { curatedRecords, csv, warningCount },
    records: repository.records.map(summarizeExperiment),
  };
  const temporary = `${target}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(body));
  await rename(temporary, target);
  return { path: target, records: body.records.length };
}
