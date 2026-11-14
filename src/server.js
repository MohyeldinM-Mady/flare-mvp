import { createFlareServer } from './app.js';
import { writeCatalogExport } from './repositories/catalog.export.js';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be 0–65535.');
// --dev serves the React app through Vite (hot reload); without it the built dist/ is served.
const development = process.argv.includes('--dev');
const server = await createFlareServer({ dataDir: process.env.FLARE_DATA_DIR || undefined, development });
// Share the indexed catalog with the Python analysis service before accepting requests.
const exported = await writeCatalogExport(server.flareRepository, server.flareRepository.dataDir)
  .catch((error) => { console.warn(`Could not write the catalog export for the analysis service: ${error.message}`); });
server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Port ${port} on ${host} is already in use, probably by another FLARE server. Stop it or set PORT.`);
  process.exit(1);
});
server.listen(port, host, () => {
  const { mode, records, diagnostics: { csv } } = server.flareRepository;
  console.log(`FLARE at http://${host}:${server.address().port} (${mode}, ${records.length} indexed records` +
    `${development ? ', React via Vite with hot reload' : ''})`);
  if (mode === 'research') {
    console.log(`  CSV files: ${csv.indexed}/${csv.discovered} indexed, ${csv.empty} empty, ${csv.failed} failed, ` +
      `${csv.unsupported} unsupported; ${csv.skippedRows} non-data rows skipped. Details: /api/diagnostics`);
  }
  if (exported) console.log(`  Analysis catalog: ${exported.records} records → ${exported.path}`);
});
