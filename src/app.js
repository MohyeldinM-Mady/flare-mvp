import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { proxyAnalysis } from './analysis-proxy.js';
import { loadRepository } from './repositories/catalog.repository.js';
import { MAX_REQUEST_BYTES } from './config/ranking.config.js';
import { HttpError, badRequest } from './errors.js';
import {
  listExperiments, getExperiment, summarizeExperiment, searchExperiments, compareExperiments,
  measurementsForExperiment, coverageForScenario, getAvailableFilters,
} from './services/experiment.service.js';
import { retrieveEvidence } from './services/evidence.service.js';

const COMPRESS_FROM_BYTES = 8 * 1024;
// Catalog and full search responses are 1–2 MB of repetitive JSON; gzip shrinks them ~20×.
const json = (response, code, body) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' };
  let payload = Buffer.from(JSON.stringify(body));
  if (payload.length >= COMPRESS_FROM_BYTES && /\bgzip\b/.test(response.req?.headers['accept-encoding'] ?? '')) {
    payload = gzipSync(payload, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = payload.length;
  response.writeHead(code, headers);
  response.end(payload);
};
async function readJson(request) {
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, 'Send an application/json request body.');
  }
  const parts = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > MAX_REQUEST_BYTES) throw new HttpError(413, 'Request payload too large.');
    parts.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch { throw badRequest('Request body must be a JSON object.'); }
}
const decoded = (part) => { try { return decodeURIComponent(part); } catch { throw badRequest('Invalid URL encoding.'); } };
function applyCors(request, response, allowedOrigins) {
  const origin = request.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  // Browsers send Origin on same-origin POSTs, so the served dashboard must not be rejected.
  const sameOrigin = origin && request.headers.host && origin === `http://${request.headers.host}`;
  return !origin || sameOrigin || allowedOrigins.has(origin);
}

const analysisRoutes = {
  GET: ['/api/analysis/literature', '/api/analysis/droplets', '/api/analysis/capabilities', '/api/analysis/scenario'],
  POST: ['/api/analysis/video', '/api/analysis/literature'],
};

// Production serves the built React app (npm run build -> dist/). Development (--dev) uses Vite instead.
const builtTypes = { css: 'text/css', js: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2' };
async function serveBuild(route, response) {
  const asset = /^\/assets\/[\w.-]+\.(css|js|jpg|woff2)$/.exec(route);
  if (route !== '/' && !asset) return false;
  let content;
  try { content = await readFile(new URL(`../dist/${asset ? route.slice(1) : 'index.html'}`, import.meta.url)); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (route === '/') throw new HttpError(503, 'React dashboard is not built. Run npm run build before npm start, or use npm run dev.');
    return false;
  }
  response.writeHead(200, {
    'Content-Type': asset ? builtTypes[asset[1]] : 'text/html; charset=utf-8',
    'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  response.end(content);
  return true;
}
export async function createFlareServer({
  mode = process.env.FLARE_MODE || 'research', dataDir, development = false,
  corsOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((value) => value.trim()).filter(Boolean),
} = {}) {
  const repository = await loadRepository({ mode, dataDir });
  const originSet = new Set(corsOrigins);
  let vite;
  const server = createServer(async (request, response) => {
    const permitted = applyCors(request, response, originSet);
    try {
      if (!permitted) throw new HttpError(403, 'Origin not permitted.');
      if (request.method === 'OPTIONS') { response.writeHead(204); return response.end(); }
      const url = new URL(request.url, 'http://localhost');
      const route = url.pathname;
      const params = Object.fromEntries(url.searchParams);
      if (request.method === 'GET' && route === '/api/health') {
        const { csv, warningCount, curatedRecords } = repository.diagnostics;
        return json(response, 200, { ok: true, mode, records: repository.records.length, curatedRecords,
          csvFiles: { discovered: csv.discovered, parsed: csv.parsed, indexed: csv.indexed, empty: csv.empty,
            failed: csv.failed, unsupported: csv.unsupported },
          skippedRows: csv.skippedRows, ingestionWarnings: warningCount });
      }
      if (request.method === 'GET' && route === '/api/diagnostics') {
        return json(response, 200, repository.diagnostics);
      }
      if (request.method === 'GET' && route === '/api/catalog') {
        return json(response, 200, { mode, experiments: repository.records.map(summarizeExperiment) });
      }
      if (request.method === 'GET' && route === '/api/experiments') {
        return json(response, 200, listExperiments(repository, params));
      }
      if (request.method === 'GET' && route === '/api/metadata/filters') {
        return json(response, 200, getAvailableFilters(repository));
      }
      const detail = /^\/api\/experiments\/([^/]+)$/.exec(route);
      if (request.method === 'GET' && detail) {
        return json(response, 200, summarizeExperiment(getExperiment(repository, decoded(detail[1]))));
      }
      const measurements = /^\/api\/experiments\/([^/]+)\/measurements$/.exec(route);
      if (request.method === 'GET' && measurements) {
        return json(response, 200, measurementsForExperiment(repository, decoded(measurements[1]), params));
      }
      if (request.method === 'POST' && route === '/api/search') {
        return json(response, 200, searchExperiments(repository, await readJson(request)));
      }
      if (request.method === 'POST' && route === '/api/coverage') {
        return json(response, 200, coverageForScenario(repository, await readJson(request)));
      }
      if (request.method === 'POST' && route === '/api/compare') {
        return json(response, 200, compareExperiments(repository, await readJson(request)));
      }
      if (request.method === 'POST' && route === '/api/ask') {
        const { question } = await readJson(request);
        return json(response, 200, { catalogMode: mode, ...retrieveEvidence(repository.records, question) });
      }
      if (analysisRoutes[request.method]?.includes(route)) {
        return proxyAnalysis(request, response, route, mode);
      }
      if (route === '/api' || route.startsWith('/api/')) throw new HttpError(404, 'Route not found.');
      if (vite) return vite.middlewares(request, response, () => json(response, 404, { error: 'Route not found.' }));
      if (request.method === 'GET' && await serveBuild(route, response)) return;
      throw new HttpError(404, 'Route not found.');
    } catch (error) {
      if (error instanceof HttpError) return json(response, error.status, {
        error: error.message, ...(error.details ? { details: error.details } : {}) });
      console.error(error);
      return json(response, 500, { error: 'An unexpected server error occurred.' });
    }
  });
  if (development) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      // Avoid temporary config modules whose deletion retriggers Node's watcher.
      configLoader: 'native',
      server: { middlewareMode: true, hmr: { server } },
    });
    server.on('close', () => { void vite.close(); });
  }
  server.flareRepository = repository; // Accessible for integration tests, not HTTP.
  return server;
}
