// Local production server for Bring Sally Up Trainer.
//   node local/server.mjs           serve the built app on http://localhost:5173
//   node local/server.mjs --open    ...and open the default browser
//   node local/server.mjs --stop    stop a running server
//
// Binds to the loopback interface only (never reachable from the network).
// Files in public/ are served before dist/, so replacing the MP3 or the
// timeline JSON takes effect without rebuilding.
// /api/workouts reads/writes data/workouts.json (see workoutFileApi.mjs).

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATA_FILE, handleWorkoutApi } from './workoutFileApi.mjs';

// This file lives in local/; the app (dist/, public/) is one folder up.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PUBLIC = path.join(ROOT, 'public');
const PID_FILE = path.join(ROOT, 'local', '.server.pid');
const PORT = Number(process.env.BSU_PORT) || 5173;
const URL = `http://localhost:${PORT}/`;
const args = new Set(process.argv.slice(2));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

function openBrowser() {
  const cmd = process.platform === 'win32' ? `start "" "${URL}"`
    : process.platform === 'darwin' ? `open "${URL}"` : `xdg-open "${URL}"`;
  exec(cmd, () => {});
}

function stopServer() {
  let pid;
  try {
    pid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
  } catch {
    console.log('Server is not running (no .server.pid file).');
    return;
  }
  try {
    process.kill(pid);
    console.log(`Stopped Bring Sally Up Trainer server (PID ${pid}).`);
  } catch {
    console.log('Server was not running.');
  }
  try { fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
}

if (args.has('--stop')) {
  stopServer();
  process.exit(0);
}

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/ not found. Run "npm run build" first (start.bat does this automatically).');
  process.exit(1);
}

/** Resolve a URL path to a file inside public/ or dist/, refusing anything outside them. */
function resolveFile(urlPath) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return null;
  }
  if (rel === '/' || rel === '') rel = '/index.html';
  for (const base of [PUBLIC, DIST]) {
    const full = path.resolve(base, '.' + rel);
    if (!full.startsWith(base + path.sep)) continue;
    try {
      if (fs.statSync(full).isFile()) return full;
    } catch { /* not here */ }
  }
  return null;
}

const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, `[::1]:${PORT}`]);

function handler(req, res) {
  // Reject foreign Host headers (DNS-rebinding protection).
  if (!ALLOWED_HOSTS.has(String(req.headers.host).toLowerCase())) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  if (handleWorkoutApi(req, res, ALLOWED_HOSTS)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const file = resolveFile(req.url || '/');
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  const stat = fs.statSync(file);
  const ext = path.extname(file).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    // Hashed build assets can be cached; everything else is revalidated.
    'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    'Last-Modified': stat.mtime.toUTCString(),
  };

  // Range requests let the browser seek in / stream the MP3.
  const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  if (range) {
    let start = range[1] === '' ? stat.size - Number(range[2]) : Number(range[1]);
    let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : stat.size - 1;
    if (range[1] === '') end = stat.size - 1;
    if (Number.isNaN(start) || start < 0 || start >= stat.size || end < start) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
      return;
    }
    end = Math.min(end, stat.size - 1);
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const servers = [];
function listen(host) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once('error', reject);
    server.listen(PORT, host, () => {
      servers.push(server);
      resolve();
    });
  });
}

try {
  await listen('127.0.0.1');
} catch (err) {
  if (err.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} is already in use - the trainer is probably already running. Opening ${URL}`);
    if (args.has('--open')) openBrowser();
    process.exit(0);
  }
  throw err;
}
// "localhost" may resolve to IPv6 first; listen there too when available.
await listen('::1').catch(() => {});

fs.writeFileSync(PID_FILE, String(process.pid));
const cleanup = () => {
  try {
    if (fs.readFileSync(PID_FILE, 'utf8').trim() === String(process.pid)) fs.unlinkSync(PID_FILE);
  } catch { /* ignore */ }
};
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(sig, () => process.exit(0));
}

console.log('');
console.log('  Bring Sally Up Trainer is running');
console.log(`  ${URL}`);
console.log('');
console.log('  Close this window (or run start.bat --stop) to stop the server.');
console.log(`  Workouts are saved to ${DATA_FILE}`);
console.log('  (and in the browser). Stopping is always safe.');
console.log('');
if (args.has('--open')) openBrowser();
