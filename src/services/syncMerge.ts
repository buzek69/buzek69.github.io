import type { Workout } from '../types/workout';
import { mergeWorkouts } from './localFileService';

/** id -> ISO time the workout was deleted. Lets a deletion on one device reach the others. */
export type Tombstones = Record<string, string>;

/** Contents of the synced file in Google Drive. */
export interface SyncFile {
  app: 'bring-sally-up';
  version: 1;
  savedAt: string;
  workouts: Workout[];
  deleted: Tombstones;
}

const TOMBSTONE_DAYS = 365;

export function emptySyncFile(): SyncFile {
  return { app: 'bring-sally-up', version: 1, savedAt: '', workouts: [], deleted: {} };
}

/** Validate downloaded JSON. Throws if it is not our file. */
export function parseSyncFile(text: string): SyncFile {
  if (text.trim() === '') return emptySyncFile();
  const raw = JSON.parse(text) as Partial<SyncFile>;
  if (!raw || raw.app !== 'bring-sally-up' || !Array.isArray(raw.workouts)) {
    throw new Error('The file in Google Drive is not a Bring Sally Up workout file.');
  }
  const deleted: Tombstones = {};
  if (raw.deleted && typeof raw.deleted === 'object') {
    for (const [id, at] of Object.entries(raw.deleted)) if (typeof at === 'string') deleted[id] = at;
  }
  const workouts = raw.workouts.filter((w): w is Workout =>
    !!w && typeof w.id === 'string' && typeof w.date === 'string' && typeof w.exerciseTimeSec === 'number');
  return { app: 'bring-sally-up', version: 1, savedAt: raw.savedAt ?? '', workouts, deleted };
}

export interface SyncResult {
  /** Workouts to add or update in this browser. */
  toLocal: Workout[];
  /** Workout ids to delete from this browser (deleted on another device). */
  deleteLocal: string[];
  /** Merged tombstones to keep locally. */
  deleted: Tombstones;
  /** What the Drive file should contain afterwards. */
  file: SyncFile;
  /** True when the Drive file differs from `file` and must be uploaded. */
  uploadNeeded: boolean;
}

const sig = (workouts: Workout[], deleted: Tombstones) =>
  JSON.stringify([
    workouts.map((w) => `${w.id}@${w.updatedAt}`).sort(),
    Object.entries(deleted).map(([id, at]) => `${id}@${at}`).sort(),
  ]);

/**
 * Two-way merge of this browser's data with the Drive file.
 * - Same workout on both sides: the newer `updatedAt` wins.
 * - A deletion wins over any version of the workout that is not newer than the deletion,
 *   so a workout deleted on the phone also disappears on the PC (and is not re-uploaded).
 * - Saving a workout again after deleting it (newer updatedAt) brings it back.
 */
export function mergeSync(local: Workout[], localDeleted: Tombstones, remote: SyncFile, now = new Date()): SyncResult {
  const deleted: Tombstones = { ...remote.deleted };
  for (const [id, at] of Object.entries(localDeleted)) if (!deleted[id] || at > deleted[id]) deleted[id] = at;

  // A workout edited after its deletion is alive again: drop the tombstone.
  for (const w of [...local, ...remote.workouts]) {
    if (deleted[w.id] && (w.updatedAt ?? '') > deleted[w.id]) delete deleted[w.id];
  }
  // Forget very old tombstones.
  const cutoff = new Date(now.getTime() - TOMBSTONE_DAYS * 86400_000).toISOString();
  for (const [id, at] of Object.entries(deleted)) if (at < cutoff) delete deleted[id];

  const alive = (w: Workout) => !deleted[w.id];
  const deleteLocal = local.filter((w) => !alive(w)).map((w) => w.id);
  const { merged, toLocal } = mergeWorkouts(local.filter(alive), remote.workouts.filter(alive));

  const file: SyncFile = { ...emptySyncFile(), savedAt: now.toISOString(), workouts: merged, deleted };
  return {
    toLocal,
    deleteLocal,
    deleted,
    file,
    uploadNeeded: sig(merged, deleted) !== sig(remote.workouts, remote.deleted),
  };
}
