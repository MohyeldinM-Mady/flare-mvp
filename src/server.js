import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { InputError, loadCatalog, retrieveEvidence, searchCatalog } from './catalog.js';
import { proxyAnalysis } from './analysis-proxy.js';

const builtTypes = {
  css: 'text/css',
  js: 'text/javascript',
  jpg: 'image/jpeg',
  woff2: 'font/woff2',
};

async function serveBuild(path, response) {
  const asset = /^\/assets\/[\w.-]+\.(css|js|jpg|woff2)$/.exec(path);
  if (path !== '/' && !asset) return false;
  const name = asset ? path.slice(1) : 'index.html';
  try {
    const content = await readFile(new URL(`../dist/${name}`, import.meta.url));
    response.writeHead(200, {
      'Content-Type': asset ? builtTypes[asset[1]] : 'text/html; charset=utf-8',
      'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    response.end(content);
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (path === '/') {
      json(response, 503, { error: 'React dashboard is not built. Run npm run build before npm start, or use npm run dev.' });
      return true;
    }
    return false;
  }
}

function json(response, status, content) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(content));
}

async function readJson(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 8192) {
      request.resume();
      throw new InputError('Request payload is too large.');
    }
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new InputError('Request body must be a JSON object.');
  }
}

export async function createFlareServer(mode = process.env.FLARE_MODE ?? 'demo', { development = false } = {}) {
  const catalog = await loadCatalog(mode);
  let vite;
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      if (request.method === 'GET' && path === '/api/catalog') {
        return json(response, 200, { mode, experiments: catalog });
      }
      if (request.method === 'POST' && path === '/api/search') {
        const { scenario } = await readJson(request);
        return json(response, 200, { mode, ...searchCatalog(catalog, scenario) });
      }
      if (request.method === 'POST' && path === '/api/ask') {
        const { question } = await readJson(request);
        return json(response, 200, { catalogMode: mode, ...retrieveEvidence(catalog, question) });
      }
      if ((request.method === 'GET' && ['/api/analysis/literature', '/api/analysis/droplets',
        '/api/analysis/capabilities', '/api/analysis/scenario'].includes(path))
        || (request.method === 'POST' && ['/api/analysis/video', '/api/analysis/literature'].includes(path))) {
        return proxyAnalysis(request, response, path, mode);
      }
      if (path === '/api' || path.startsWith('/api/')) {
        return json(response, 404, { error: 'Route not found.' });
      }
      if (vite) return vite.middlewares(request, response, () => json(response, 404, { error: 'Route not found.' }));
      if (request.method === 'GET' && await serveBuild(path, response)) return;
      return json(response, 404, { error: 'Route not found.' });
    } catch (error) {
      if (error instanceof InputError) return json(response, 400, { error: error.message });
      console.error(error);
      return json(response, 500, { error: 'An unexpected error occurred.' });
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
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await createFlareServer(undefined, { development: process.argv.includes('--dev') });
  const port = Number(process.env.PORT ?? 3000);
  server.listen(port, process.env.HOST ?? '127.0.0.1', () => {
    console.log(`FLARE dashboard running at http://${server.address().address}:${server.address().port}`);
  });
}
