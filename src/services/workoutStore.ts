import type { Workout, WorkoutInput } from '../types/workout';
import * as db from './storageService';
import { writeLinkedFile } from './fileSyncService';
import { dedupeImport } from './csvService';
import { markLocalFileReady, mergeWorkouts, readLocalFile, writeLocalFile } from './localFileService';

/**
 * In-memory cache of all workouts, backed by IndexedDB. Every mutation writes
 * to the database first, then refreshes the cache and notifies subscribers,
 * then mirrors the full history to data/workouts.json and the linked CSV file.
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

async function afterChange() {
  const workouts = await db.getAllWorkouts();
  set({ workouts, error: null });
  void writeLocalFile(workouts);
  void writeLinkedFile(workouts);
}

export async function saveWorkout(input: WorkoutInput): Promise<Workout> {
  const existing = input.id ? state.workouts.find((w) => w.id === input.id) : undefined;
  const w = db.buildWorkout(input, existing);
  await db.putWorkout(w);
  await afterChange();
  return w;
}

export async function removeWorkout(id: string): Promise<void> {
  await db.deleteWorkout(id);
  await afterChange();
}

export async function importWorkouts(incoming: Workout[]): Promise<{ added: number; duplicates: number }> {
  const current = await db.getAllWorkouts();
  const { fresh, duplicates } = dedupeImport(current, incoming);
  await db.putWorkouts(fresh);
  await afterChange();
  return { added: fresh.length, duplicates };
}
