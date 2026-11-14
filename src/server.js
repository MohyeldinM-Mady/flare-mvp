import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { InputError, loadCatalog, retrieveEvidence, searchCatalog } from './catalog.js';
import { proxyAnalysis } from './analysis-proxy.js';

const assets = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/fields.js': ['fields.js', 'text/javascript'],
  '/styles.css': ['styles.css', 'text/css'],
};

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

export async function createFlareServer(mode = process.env.FLARE_MODE ?? 'demo') {
  const catalog = await loadCatalog(mode);
  return createServer(async (request, response) => {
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
      if (request.method === 'GET' && await serveBuild(path, response)) return;
      if (request.method === 'GET' && Object.hasOwn(assets, path)) {
        const [file, type] = assets[path];
        const content = await readFile(new URL(`../public/${file}`, import.meta.url));
        response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
        return response.end(content);
      }
      return json(response, 404, { error: 'Route not found.' });
    } catch (error) {
      if (error instanceof InputError) return json(response, 400, { error: error.message });
      console.error(error);
      return json(response, 500, { error: 'An unexpected error occurred.' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await createFlareServer();
  const port = Number(process.env.PORT ?? 3000);
  server.listen(port, process.env.HOST ?? '127.0.0.1', () => {
    console.log(`FLARE dashboard running at http://${server.address().address}:${server.address().port}`);
  });
}
