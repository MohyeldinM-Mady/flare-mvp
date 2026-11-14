// Write data/generated/catalog-<mode>.json for the Python analysis service and Streamlit
// dashboard without starting the web server. `npm run dev` and `npm start` do this on startup.
import { loadRepository } from '../src/repositories/catalog.repository.js';
import { writeCatalogExport } from '../src/repositories/catalog.export.js';

const modes = process.argv.slice(2).length ? process.argv.slice(2) : ['research', 'demo'];
for (const mode of modes) {
  const repository = await loadRepository({ mode, dataDir: process.env.FLARE_DATA_DIR || undefined });
  const { path, records } = await writeCatalogExport(repository, repository.dataDir);
  console.log(`${mode}: ${records} records → ${path}`);
}
