// On-disk workout file, shared by server.mjs (production) and vite.config.ts (dev).
//
//   GET /api/workouts  -> { path, workouts, savedAt }   (workouts: [] if the file does not exist yet)
//   PUT /api/workouts  <- { workouts: [...] }            (rewrites the file atomically)
//
// The file lives in data/workouts.json next to the app (override with BSU_DATA_DIR).
// Before the first write of each day the previous file is copied to data/backups/,
// and the newest 30 daily backups are kept.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.resolve(process.env.BSU_DATA_DIR || path.join(ROOT, 'data'));
export const DATA_FILE = path.join(DATA_DIR, 'workouts.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const KEEP_BACKUPS = 30;
const MAX_BODY = 20 * 1024 * 1024;

function readFile() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return { workouts: Array.isArray(parsed.workouts) ? parsed.workouts : [], savedAt: parsed.savedAt ?? null };
  } catch (err) {
    if (err.code === 'ENOENT') return { workouts: [], savedAt: null };
    throw new Error(`Could not read ${DATA_FILE}: ${err.message}`);
  }
}

function localDay() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function backupOncePerDay() {
  if (!fs.existsSync(DATA_FILE)) return;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const target = path.join(BACKUP_DIR, `workouts-${localDay()}.json`);
  if (fs.existsSync(target)) return;
  fs.copyFileSync(DATA_FILE, target);
  const old = fs.readdirSync(BACKUP_DIR).filter((f) => /^workouts-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  for (const f of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) {
    try { fs.unlinkSync(path.join(BACKUP_DIR, f)); } catch { /* ignore */ }
  }
}

function writeFile(workouts) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  backupOncePerDay();
  const savedAt = new Date().toISOString();
  const body = JSON.stringify({ version: 1, savedAt, workouts }, null, 2) + '\n';
  // Write to a temp file first, then rename, so a crash never leaves a half-written file.
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, DATA_FILE);
  return savedAt;
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(obj));
}

/**
 * Handle /api/workouts. Returns true if the request was handled.
 * `allowedHosts` is a Set of lowercase "host:port" values the app is served from;
 * writes are refused unless the Origin header matches one of them (blocks other websites).
 */
export function handleWorkoutApi(req, res, allowedHosts) {
  const url = (req.url || '').split('?')[0];
  if (url !== '/api/workouts') return false;

  if (req.method === 'GET') {
    try {
      sendJson(res, 200, { path: DATA_FILE, ...readFile() });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return true;
  }

  if (req.method === 'PUT') {
    const origin = String(req.headers.origin || '');
    let originHost = '';
    try { originHost = new URL(origin).host.toLowerCase(); } catch { /* invalid */ }
    if (!allowedHosts.has(originHost)) return sendJson(res, 403, { error: 'Forbidden origin' }), true;
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      return sendJson(res, 415, { error: 'Expected application/json' }), true;
    }

    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        sendJson(res, 413, { error: 'Too large' });
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!Array.isArray(parsed.workouts) || parsed.workouts.some((w) => !w || typeof w.id !== 'string')) {
          return sendJson(res, 400, { error: 'Body must be { workouts: Workout[] }' });
        }
        const savedAt = writeFile(parsed.workouts);
        sendJson(res, 200, { path: DATA_FILE, savedAt, count: parsed.workouts.length });
      } catch (err) {
        sendJson(res, err instanceof SyntaxError ? 400 : 500, { error: err.message });
      }
    });
    return true;
  }

  res.writeHead(405, { Allow: 'GET, PUT' }).end();
  return true;
}
