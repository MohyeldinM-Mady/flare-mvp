// Start the FLARE web/API server (with --watch) and the Python analysis service together.
// The web server is required; the analysis service is optional and only powers /api/analysis/*.
import { spawn } from 'node:child_process';

const python = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
const children = new Set();
let stopping = false;

function stopAll(code) {
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}

function start(name, command, args, { required }) {
  const child = spawn(command, args, { stdio: 'inherit', env: process.env });
  children.add(child);
  child.on('error', (error) => {
    console.error(`[dev] Could not start the ${name}: ${error.message}`);
    if (!required) console.error(`[dev] Set PYTHON to your Python 3 executable, or run "npm run dev:web" to skip it.`);
  });
  child.on('exit', (code, signal) => {
    children.delete(child);
    if (stopping) return;
    if (required) {
      console.error(`[dev] The ${name} exited (${signal ?? code}); stopping.`);
      stopAll(code ?? 1);
    } else {
      console.error(`[dev] The ${name} exited (${signal ?? code}). Analysis tools will report "unavailable";` +
        ' check that requirements-research.txt is installed and port 3001 (FLARE_ANALYSIS_PORT) is free.');
    }
  });
}

// --dev: the Node server hosts Vite, so the React app hot-reloads on the same port as the API.
start('web server', process.execPath, ['--watch', 'src/server.js', '--dev'], { required: true });
start('analysis service', python, ['-m', 'flare_research.api'], { required: false });

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stopAll(0));
