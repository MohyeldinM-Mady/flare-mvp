import { createFlareServer } from './app.js';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be 0–65535.');
const server = await createFlareServer({ dataDir: process.env.FLARE_DATA_DIR || undefined });
server.listen(port, host, () => {
  console.log(`FLARE backend at http://${host}:${server.address().port} (${server.flareRepository.mode}, ${server.flareRepository.records.length} indexed records)`);
});
