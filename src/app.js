import { createServer } from 'node:http';
import { loadRepository } from './repositories/catalog.repository.js';
import { MAX_REQUEST_BYTES } from './config/ranking.config.js';
import { HttpError, badRequest } from './errors.js';
import {
  listExperiments, getExperiment, summarizeExperiment, searchExperiments, compareExperiments,
  measurementsForExperiment, coverageForScenario, getAvailableFilters,
} from './services/experiment.service.js';
import { retrieveEvidence } from './services/evidence.service.js';

const json = (response, code, body) => {
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(body));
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
  return !origin || allowedOrigins.has(origin);
}
export async function createFlareServer({
  mode = process.env.FLARE_MODE || 'research', dataDir,
  corsOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((value) => value.trim()).filter(Boolean),
} = {}) {
  const repository = await loadRepository({ mode, dataDir });
  const originSet = new Set(corsOrigins);
  const server = createServer(async (request, response) => {
    const permitted = applyCors(request, response, originSet);
    try {
      if (!permitted) throw new HttpError(403, 'Origin not permitted.');
      if (request.method === 'OPTIONS') { response.writeHead(204); return response.end(); }
      const url = new URL(request.url, 'http://localhost');
      const route = url.pathname;
      const params = Object.fromEntries(url.searchParams);
      if (request.method === 'GET' && route === '/api/health') {
        return json(response, 200, { ok: true, mode, records: repository.records.length,
          importedCsvFiles: repository.diagnostics.csvFiles, ingestionWarnings: repository.diagnostics.warningCount });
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
      throw new HttpError(404, 'Route not found.');
    } catch (error) {
      if (error instanceof HttpError) return json(response, error.status, {
        error: error.message, ...(error.details ? { details: error.details } : {}) });
      console.error(error);
      return json(response, 500, { error: 'An unexpected server error occurred.' });
    }
  });
  server.flareRepository = repository; // Accessible for integration tests, not HTTP.
  return server;
}
