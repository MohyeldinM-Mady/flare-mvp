import { request as httpRequest } from 'node:http';
import { pipeline } from 'node:stream';

const maxVideoBytes = 50 * 1024 * 1024;

export function proxyAnalysis(request, response, path, catalogMode) {
  const video = request.method === 'POST' && path === '/api/analysis/video';
  const literature = request.method === 'POST' && path === '/api/analysis/literature';
  const maxBytes = video ? maxVideoBytes : literature ? 8192 : 0;
  const length = Number(request.headers['content-length'] ?? 0);
  if ((maxBytes && !length) || length > maxBytes || request.headers['transfer-encoding']) {
    request.resume();
    response.writeHead(length > maxBytes && maxBytes ? 413 : 400, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: video ? 'Choose a supported video under 50 MB.' : 'Invalid analysis request.' }));
    return;
  }

  const url = new URL(request.url, 'http://localhost');
  if (path === '/api/analysis/scenario') url.searchParams.set('catalog_mode', catalogMode);
  const backend = httpRequest({
    hostname: '127.0.0.1',
    port: Number(process.env.FLARE_ANALYSIS_PORT ?? 3001),
    path: url.pathname.slice('/api/analysis'.length) + url.search,
    method: request.method,
    headers: length ? { 'Content-Length': length } : {},
    timeout: 120_000,
  }, (result) => {
    response.writeHead(result.statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    pipeline(result, response, () => {});
  });
  backend.on('timeout', () => backend.destroy());
  backend.on('error', () => {
    if (!response.headersSent && !response.destroyed) {
      response.writeHead(503, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: 'Analysis service unavailable. Start it with npm run start:analysis.' }));
    }
  });
  response.on('close', () => backend.destroy());
  request.pipe(backend);
}
