import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { createFlareServer } from '../src/app.js';
import { analyzeCoverage } from '../src/services/coverage.service.js';

let server;
let origin;

before(async () => {
  server = await createFlareServer({ mode: 'demo' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve, reject) =>
  server.close((error) => error ? reject(error) : resolve())));

const post = (path, payload, headers = {}) => fetch(origin + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload),
});

test('dashboard and active catalog are served together', async () => {
  const page = await fetch(origin);
  if (page.status === 503) {
    assert.match((await page.json()).error, /npm run build/);
  } else {
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /<div id="root"><\/div>/);
    const bundle = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
    assert.ok(bundle, 'production must serve the React bundle');
    const asset = await fetch(origin + bundle);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type'), /javascript/);
  }
  const { mode, experiments } = await (await fetch(origin + '/api/catalog')).json();
  assert.equal(mode, 'demo');
  assert.equal(experiments.length, 3);
  assert.ok(experiments.every((record) => record.evidence.every((entry) => !entry.url)));
});

test('the served dashboard can POST from its own origin', async () => {
  const response = await post('/api/search', { scenario: { fuel: 'fabric' } }, { Origin: origin });
  assert.equal(response.status, 200);
  assert.equal((await post('/api/search', { scenario: { fuel: 'fabric' } },
    { Origin: 'http://untrusted.example' })).status, 403);
});

test('legacy dashboard assets are no longer served', async () => {
  for (const path of ['/app.js', '/styles.css', '/fields.js']) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
});

test('the development watcher stays running after Vite loads its config', { timeout: 30000 }, async (t) => {
  const child = spawn(process.execPath, ['--watch', '--watch-preserve-output', 'src/server.js', '--dev'], {
    env: { ...process.env, PORT: '0', FLARE_MODE: 'demo' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let spawnError;
  child.on('error', (error) => { spawnError = error; });
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  t.after(async () => {
    if (!child.pid || child.exitCode !== null) return;
    if (process.platform === 'win32') {
      await promisify(execFile)('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
    } else {
      child.kill('SIGTERM');
      await new Promise((resolve) => child.once('exit', resolve));
    }
  });

  let devOrigin;
  for (let attempt = 0; attempt < 100 && !devOrigin && !spawnError; attempt++) {
    await delay(100);
    devOrigin = output.match(/FLARE at (http:\/\/\S+)/)?.[1];
  }
  assert.ifError(spawnError);
  assert.ok(devOrigin, `Development server must start:\n${output}`);
  const page = await fetch(devOrigin);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(html, /\/@vite\/client/);
  assert.match(html, /\/src\/main.jsx/);
  const entry = await fetch(devOrigin + '/src/main.jsx');
  assert.equal(entry.status, 200);
  const source = await entry.text();
  assert.match(source, /createRoot/);
  const runtime = source.match(/from "([^"]*react-dom_client[^"]*)"/)?.[1];
  assert.ok(runtime, 'React DOM must resolve to a development module');
  assert.equal((await fetch(devOrigin + runtime)).status, 200);
  await delay(3000);
  assert.equal((output.match(/FLARE at http/g) ?? []).length, 1, output);
  assert.doesNotMatch(output, /Restarting|Failed running/);
  const catalog = await fetch(devOrigin + '/api/catalog');
  assert.equal(catalog.status, 200);
  assert.equal((await catalog.json()).experiments.length, 3);
  assert.equal((await fetch(devOrigin + '/api/missing')).status, 404);
});

test('search ranks known matches and distinguishes unknown values from mismatches', async () => {
  const result = await post('/api/search', {
    scenario: { gravity: ' MICROGRAVITY ', fuel: 'polymer film', airflowCms: 10 },
  });
  assert.equal(result.status, 200);
  const { matches, coverage } = await result.json();
  assert.equal(matches[0].experiment.id, 'demo-01');
  assert.equal(coverage.fullMatches, 1);
  const control = matches.find(({ experiment }) => experiment.id === 'demo-03');
  assert.equal(control.comparisons.find(({ key }) => key === 'airflowCms').status, 'unknown');
  assert.equal(control.comparisons.find(({ key }) => key === 'gravity').status, 'outside');
});

test('coverage can miss a combination even when each condition appears in the catalog', async () => {
  const { coverage } = await (await post('/api/search', {
    scenario: { gravity: 'normal gravity', fuel: 'fabric' },
  })).json();
  assert.equal(coverage.fullMatches, 0);
  assert.deepEqual(coverage.fieldsWithoutMatches, []);
});

test('an empty catalog reports missing coverage without falling back to demo records', () => {
  const coverage = analyzeCoverage([], { oxygenPct: 21 });
  assert.equal(coverage.indexedRecords, 0);
  assert.deepEqual(coverage.fieldsWithoutMatches, ['oxygenPct']);
});

test('evidence retrieval includes source locators and abstains on an unrelated query', async () => {
  const { mode, citations } = await (await post('/api/ask', { question: 'fabric outline' })).json();
  assert.equal(mode, 'extractive');
  assert.equal(citations[0].experimentId, 'demo-02');
  assert.equal(citations[0].locator, 'Demo observation 2');
  assert.deepEqual((await (await post('/api/ask', { question: 'telescope' })).json()).citations, []);
});

test('invalid and oversized requests return a readable error', async () => {
  assert.equal((await post('/api/search', { scenario: { oxygenPct: 101 } })).status, 400);
  assert.equal((await post('/api/ask', { question: '' })).status, 400);
  const oversized = await post('/api/ask', { question: 'a'.repeat(70 * 1024) });
  assert.equal(oversized.status, 413);
  assert.match((await oversized.json()).error, /too large/);
});

test('analysis routes are forwarded to the analysis service', async () => {
  const previous = process.env.FLARE_ANALYSIS_PORT;
  process.env.FLARE_ANALYSIS_PORT = '1'; // Nothing listens here, so the proxy must report 503.
  try {
    const response = await fetch(origin + '/api/analysis/capabilities');
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /Analysis service unavailable/);
  } finally {
    if (previous === undefined) delete process.env.FLARE_ANALYSIS_PORT;
    else process.env.FLARE_ANALYSIS_PORT = previous;
  }
});
