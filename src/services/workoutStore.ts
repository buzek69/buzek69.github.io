import type { Workout, WorkoutInput } from '../types/workout';
import * as db from './storageService';
import {
  adoptFile, initFileSync, markLinkedSynced, pickExistingFile, pickNewFile, readLinkedFile, reconnectFile,
  reportLinkedError, writeLinkedFile,
} from './fileSyncService';
import { csvToWorkouts, dedupeImport } from './csvService';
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

const changeListeners = new Set<() => void>();
/** Notified after every change made in this app (used to schedule the Google Drive sync). */
export function onLocalChange(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => {
    changeListeners.delete(fn);
  };
}

/** Refresh the cache and mirror the history to data/workouts.json and the linked file. */
async function refreshAndMirror(): Promise<Workout[]> {
  const workouts = await db.getAllWorkouts();
  set({ workouts, loaded: true, error: null });
  void writeLocalFile(workouts);
  void writeLinkedFile(workouts);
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

// ---- linked workout file (open / create a CSV on this device, kept in sync both ways) ----

/** Rows without timestamps count as old, so they never override edits made in the app. */
const OLD = '1970-01-01T00:00:00.000Z';

/** Parse a linked file. Empty = no workouts yet; anything that is not a workout CSV is rejected. */
function parseWorkoutFile(text: string, name: string): Workout[] {
  if (text.trim() === '') return [];
  const { workouts, errors } = csvToWorkouts(text, OLD);
  if (errors.length) {
    const first = errors[0];
    throw new Error(`"${name}" is not a workout file the app can keep in sync (row ${first.row}: ${first.message}). `
      + 'Pick a CSV exported from this app, or create a new file.');
  }
  return workouts;
}

/** Merge workouts from the file into IndexedDB; returns the merged list and whether the file needs rewriting. */
async function mergeFromFile(fromFile: Workout[]): Promise<{ merged: Workout[]; fileIsStale: boolean }> {
  const current = await db.getAllWorkouts();
  const { merged, toLocal, fileIsStale } = mergeWorkouts(current, fromFile);
  if (toLocal.length) {
    await db.putWorkouts(toLocal);
    set({ workouts: await db.getAllWorkouts(), loaded: true, error: null });
    void writeLocalFile(state.workouts);
  }
  return { merged: db.sortWorkouts(merged), fileIsStale };
}

let linkedSync: Promise<void> = Promise.resolve();

/**
 * Read the linked file, merge it into the history, and rewrite it if it is missing anything.
 * Runs on start, when the app regains focus, and after (re)connecting. Calls are serialized.
 */
export function syncLinkedFile(): Promise<void> {
  linkedSync = linkedSync.then(async () => {
    const text = await readLinkedFile();
    if (text === null) return;
    try {
      const { merged, fileIsStale } = await mergeFromFile(parseWorkoutFile(text, 'The linked file'));
      markLinkedSynced();
      if (fileIsStale) await writeLinkedFile(merged);
    } catch (err) {
      reportLinkedError(`${(err as Error).message} Nothing was written to it.`);
    }
  });
  return linkedSync;
}

/** Startup: restore the saved link and sync if permission is still granted. */
export async function initLinkedFile(): Promise<void> {
  if (await initFileSync()) await syncLinkedFile();
}

/** "Open existing file": pick a CSV, merge its workouts in, then keep it updated. Must be called from a click. */
export async function openLinkedFile(): Promise<{ added: number }> {
  const { handle, text } = await pickExistingFile();
  const fromFile = parseWorkoutFile(text, handle.name); // throws before linking a foreign file
  const before = (await db.getAllWorkouts()).length;
  await adoptFile(handle);
  const { merged } = await mergeFromFile(fromFile);
  markLinkedSynced();
  await writeLinkedFile(merged);
  return { added: merged.length - before };
}

/** "Create new file": pick a location and write the current history there. Must be called from a click. */
export async function createLinkedFile(): Promise<void> {
  const handle = await pickNewFile();
  await adoptFile(handle);
  markLinkedSynced();
  await writeLinkedFile(await db.getAllWorkouts());
}

/** Re-grant access after a restart, then sync. Must be called from a click. */
export async function reconnectLinkedFile(): Promise<void> {
  if (await reconnectFile()) await syncLinkedFile();
}
