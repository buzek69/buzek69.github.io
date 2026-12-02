import type { Workout } from '../types/workout';
import { fingerprint } from './csvService';
import { HOSTED } from '../config';

/**
 * Automatic on-disk copy of the workout history. The local server (local/server.mjs,
 * or the Vite dev server) exposes /api/workouts, which reads and writes
 * data/workouts.json next to the app. No file picker or permission is needed.
 *
 * IndexedDB stays the working copy; the file is the durable backup. On startup
 * both are merged (nothing is ever dropped), and after every change the whole
 * history is written to the file.
 *
 * The hosted (GitHub Pages) build has no server, so this is switched off there:
 * the browser is the only store, backed up via CSV export / the linked CSV file.
 */

const API = 'api/workouts';

export type LocalFileState =
  | { status: 'hosted' }
  | { status: 'checking' }
  | { status: 'unavailable'; error: string }
  | { status: 'ok'; path: string; lastWrite?: string; error?: string };

let state: LocalFileState = HOSTED ? { status: 'hosted' } : { status: 'checking' };
const listeners = new Set<() => void>();

function setState(s: LocalFileState) {
  state = s;
  listeners.forEach((l) => l());
}

export const getLocalFileState = (): LocalFileState => state;
export function subscribeLocalFile(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

let filePath = '';

/** Read the file. Returns null if the server API is not reachable. */
export async function readLocalFile(): Promise<Workout[] | null> {
  if (HOSTED) return null;
  try {
    const res = await fetch(API, { cache: 'no-store' });
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
    filePath = body.path;
    setState({ status: 'ok', path: body.path });
    return Array.isArray(body.workouts) ? body.workouts : [];
  } catch (err) {
    setState({ status: 'unavailable', error: (err as Error).message });
    return null;
  }
}

/**
 * Merge two lists by id; when both have a record, the one with the newer
 * updatedAt wins. A file-only record with the same content as a browser record
 * (same fingerprint as CSV import uses) is treated as a duplicate and dropped.
 * Returns the merged list plus which side is missing data.
 */
export function mergeWorkouts(local: Workout[], file: Workout[]) {
  const byId = new Map<string, Workout>();
  local.forEach((w) => byId.set(w.id, w));
  const localPrints = new Set(local.map(fingerprint));
  const toLocal: Workout[] = [];
  for (const f of file) {
    const l = byId.get(f.id);
    if (!l && localPrints.has(fingerprint(f))) continue;
    if (!l || (f.updatedAt ?? '') > (l.updatedAt ?? '')) {
      byId.set(f.id, f);
      toLocal.push(f);
    }
  }
  const fileById = new Map(file.map((w) => [w.id, w]));
  const fileIsStale = [...byId.values()].some((w) => fileById.get(w.id) !== w) || byId.size !== file.length;
  return { merged: [...byId.values()], toLocal, fileIsStale };
}

// Writes are serialized and coalesced: only the latest snapshot is sent.
let pending: Workout[] | null = null;
let writing: Promise<void> | null = null;
let ready = false;

/** Allow writes only after the startup merge, so an empty browser never overwrites the file. */
export function markLocalFileReady() {
  ready = true;
  if (pending) void flush();
}

export function writeLocalFile(workouts: Workout[]): Promise<void> {
  if (HOSTED) return Promise.resolve();
  pending = workouts;
  if (!ready) return Promise.resolve();
  return flush();
}

async function flush(): Promise<void> {
  if (writing) {
    await writing;
    if (!pending) return;
  }
  const snapshot = pending;
  if (!snapshot) return;
  pending = null;
  writing = (async () => {
    try {
      const res = await fetch(API, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workouts: snapshot }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      filePath = body.path || filePath;
      setState({ status: 'ok', path: filePath, lastWrite: new Date().toLocaleTimeString() });
    } catch (err) {
      // Keep the snapshot so the next change or window focus retries it.
      if (!pending) pending = snapshot;
      const message = `Could not save to file: ${(err as Error).message}. Is the trainer server still running?`;
      setState(filePath ? { status: 'ok', path: filePath, error: message } : { status: 'unavailable', error: message });
    } finally {
      writing = null;
    }
  })();
  await writing;
}

/** Retry a failed write (called on window focus). */
export function retryLocalFile(): void {
  if (ready && pending) void flush();
}
