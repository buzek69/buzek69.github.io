import type { Workout, WorkoutInput } from '../types/workout';
import * as db from './storageService';
import { dedupeImport } from './csvService';
import { markLocalFileReady, mergeWorkouts, readLocalFile, writeLocalFile } from './localFileService';

/**
 * In-memory cache of all workouts, backed by IndexedDB. Every mutation writes
 * to the database first, then refreshes the cache and notifies subscribers,
 * then mirrors the full history to data/workouts.json (local version).
 */
export interface StoreState {
  loaded: boolean;
  error: string | null;
  workouts: Workout[];
}

let state: StoreState = { loaded: false, error: null, workouts: [] };
const listeners = new Set<() => void>();

function set(next: Partial<StoreState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const getStoreState = (): StoreState => state;
export function subscribeStore(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export async function loadWorkouts(): Promise<void> {
  try {
    set({ workouts: await db.getAllWorkouts(), loaded: true, error: null });
  } catch (err) {
    set({ loaded: true, error: (err as Error).message });
  }
}

/**
 * Startup: merge data/workouts.json with IndexedDB in both directions, so
 * workouts survive the browser's storage being cleared (restored from the file)
 * and the file catches up with anything only the browser has.
 */
export async function syncWithLocalFile(): Promise<void> {
  try {
    const fromFile = await readLocalFile();
    if (fromFile === null) return; // server API not reachable: browser-only mode
    const current = await db.getAllWorkouts();
    const { merged, toLocal, fileIsStale } = mergeWorkouts(current, fromFile);
    if (toLocal.length) {
      await db.putWorkouts(toLocal);
      set({ workouts: await db.getAllWorkouts(), loaded: true, error: null });
    }
    if (fileIsStale) void writeLocalFile(db.sortWorkouts(merged));
  } catch (err) {
    set({ error: `Could not sync with the workout file: ${(err as Error).message}` });
  } finally {
    markLocalFileReady();
  }
}

const changeListeners = new Set<() => void>();
/** Notified after every change made in this app (used to schedule the Google Drive sync). */
export function onLocalChange(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => {
    changeListeners.delete(fn);
  };
}

/** Refresh the cache and mirror the history to data/workouts.json. */
async function refreshAndMirror(): Promise<Workout[]> {
  const workouts = await db.getAllWorkouts();
  set({ workouts, loaded: true, error: null });
  void writeLocalFile(workouts);
  return workouts;
}

async function afterChange() {
  await refreshAndMirror();
  changeListeners.forEach((l) => l());
}

/** Apply changes that came from another device (Google Drive sync). Does not re-trigger the sync. */
export async function applyRemoteChanges(toLocal: Workout[], deleteIds: string[]): Promise<void> {
  if (toLocal.length === 0 && deleteIds.length === 0) return;
  await db.putWorkouts(toLocal);
  await db.deleteWorkouts(deleteIds);
  await refreshAndMirror();
}

export async function saveWorkout(input: WorkoutInput): Promise<Workout> {
  const existing = input.id ? state.workouts.find((w) => w.id === input.id) : undefined;
  const w = db.buildWorkout(input, existing);
  await db.putWorkout(w);
  await afterChange();
  return w;
}

/** Save several edited workouts at once (e.g. renaming a friend everywhere). */
export async function updateWorkouts(list: Workout[]): Promise<void> {
  if (list.length === 0) return;
  const now = new Date().toISOString();
  await db.putWorkouts(list.map((w) => ({ ...w, updatedAt: now })));
  await afterChange();
}

export async function removeWorkout(id: string): Promise<void> {
  await db.deleteWorkout(id);
  await db.addTombstone(id);
  await afterChange();
}

export async function importWorkouts(incoming: Workout[]): Promise<{ added: number; duplicates: number }> {
  const current = await db.getAllWorkouts();
  const { fresh, duplicates } = dedupeImport(current, incoming);
  await db.putWorkouts(fresh);
  await afterChange();
  return { added: fresh.length, duplicates };
}
