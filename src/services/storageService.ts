import type { Workout, WorkoutInput } from '../types/workout';
import { newId } from '../utils/time';

/**
 * IndexedDB persistence. Stores:
 *  - workouts: Workout records keyed by id (index on date)
 *  - meta:     small key/value items (e.g. the linked CSV file handle)
 */
const DB_NAME = 'bsu-trainer';
const DB_VERSION = 1;
const WORKOUTS = 'workouts';
const META = 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(WORKOUTS)) {
        const store = db.createObjectStore(WORKOUTS, { keyPath: 'id' });
        store.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open database.'));
    req.onblocked = () => reject(new Error('Database is blocked by another open tab. Close other tabs and reload.'));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const req = fn(s);
    let result: T;
    if (req) req.onsuccess = () => { result = req.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error ?? new Error('Database error.'));
    t.onabort = () => reject(t.error ?? new Error('Database transaction aborted.'));
  }));
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function sortWorkouts(list: Workout[]): Workout[] {
  return [...list].sort((a, b) =>
    b.date.localeCompare(a.date) || (b.startTime ?? '').localeCompare(a.startTime ?? '') || b.createdAt.localeCompare(a.createdAt));
}

export async function getAllWorkouts(): Promise<Workout[]> {
  const list = await tx<Workout[]>(WORKOUTS, 'readonly', (s) => s.getAll() as IDBRequest<Workout[]>);
  return sortWorkouts(list ?? []);
}

export function buildWorkout(input: WorkoutInput, existing?: Workout): Workout {
  const now = new Date().toISOString();
  return {
    ...input,
    exercise: input.exercise || 'bsu',
    id: input.id ?? existing?.id ?? newId(),
    notes: input.notes ?? '',
    createdAt: existing?.createdAt ?? input.createdAt ?? now,
    updatedAt: now,
  };
}

/** Insert or update. Using the id as key makes repeated saves idempotent (no duplicates). */
export async function putWorkout(w: Workout): Promise<Workout> {
  await tx(WORKOUTS, 'readwrite', (s) => s.put(w));
  return w;
}

export async function putWorkouts(list: Workout[]): Promise<void> {
  if (list.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(WORKOUTS, 'readwrite');
    const s = t.objectStore(WORKOUTS);
    list.forEach((w) => s.put(w));
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('Database error.'));
    t.onabort = () => reject(t.error ?? new Error('Import aborted.'));
  });
}

export async function deleteWorkout(id: string): Promise<void> {
  await tx(WORKOUTS, 'readwrite', (s) => s.delete(id));
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return tx<T>(META, 'readonly', (s) => s.get(key) as IDBRequest<T>);
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await tx(META, 'readwrite', (s) => s.put(value, key));
}

export async function deleteMeta(key: string): Promise<void> {
  await tx(META, 'readwrite', (s) => s.delete(key));
}

const TOMBSTONES = 'deletedWorkouts';

/** id -> ISO time of deletion, used by the Google Drive sync to propagate deletions. */
export async function getTombstones(): Promise<Record<string, string>> {
  return (await getMeta<Record<string, string>>(TOMBSTONES)) ?? {};
}

export async function setTombstones(t: Record<string, string>): Promise<void> {
  await setMeta(TOMBSTONES, t);
}

export async function addTombstone(id: string): Promise<void> {
  const t = await getTombstones();
  t[id] = new Date().toISOString();
  await setTombstones(t);
}

export async function deleteWorkouts(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(WORKOUTS, 'readwrite');
    const s = t.objectStore(WORKOUTS);
    ids.forEach((id) => s.delete(id));
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('Database error.'));
    t.onabort = () => reject(t.error ?? new Error('Delete aborted.'));
  });
}
