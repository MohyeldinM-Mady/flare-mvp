import { request as httpRequest } from 'node:http';
import { pipeline } from 'node:stream';

const maxVideoBytes = 50 * 1024 * 1024;

export function proxyAnalysis(request, response) {
  const video = request.method === 'POST' && request.url.split('?')[0] === '/api/analysis/video';
  const length = Number(request.headers['content-length'] ?? 0);
  if ((video && !length) || (!video && length) || length > maxVideoBytes
      || request.headers['transfer-encoding']) {
    request.resume();
    response.writeHead(length > maxVideoBytes ? 413 : 400, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'Choose a supported video under 50 MB.' }));
    return;
  }

  const backend = httpRequest({
    hostname: '127.0.0.1',
    port: Number(process.env.FLARE_ANALYSIS_PORT ?? 3001),
    path: request.url.slice('/api/analysis'.length),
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
