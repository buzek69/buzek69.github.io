import * as db from './storageService';
import { applyRemoteChanges, onLocalChange } from './workoutStore';
import { mergeSync, parseSyncFile } from './syncMerge';
import {
  DriveAuthError, cachedToken, createFile, downloadFile, findFile, isDriveConfigured, preloadGis, requestTokenFromClick,
  revokeAccess, setStoredFileId, storedFileId, updateFile,
} from './driveService';

/**
 * Optional Google Drive sync: keeps "Bring Sally Up workouts.json" in the user's own Drive
 * merged with this browser, so phone, PC and friends' devices (each with their own Drive)
 * share one history. IndexedDB stays the working copy; Drive is merged into it.
 *
 * When it syncs: on start and whenever the app comes back to the foreground (if the
 * 1-hour Google token is still valid), shortly after every change, and on "Sync now".
 * When the token has expired, the next click on Save workout / Sync now refreshes it
 * (Google's popup closes by itself after the first consent).
 */

const CONNECTED_KEY = 'bsu.driveConnected';

export type DriveState =
  | { status: 'unavailable' }
  | { status: 'off' }
  | { status: 'on'; syncing: boolean; lastSync?: string; needsSignIn: boolean; error?: string };

const isConnected = (): boolean => {
  try {
    return localStorage.getItem(CONNECTED_KEY) === '1';
  } catch {
    return false;
  }
};

let state: DriveState = !isDriveConfigured() ? { status: 'unavailable' } : isConnected()
  ? { status: 'on', syncing: false, needsSignIn: !cachedToken() } : { status: 'off' };
const listeners = new Set<() => void>();

function setState(next: DriveState) {
  state = next;
  listeners.forEach((l) => l());
}
function patch(p: Partial<Extract<DriveState, { status: 'on' }>>) {
  if (state.status !== 'on') return;
  setState({ ...state, ...p });
}

export const getDriveState = (): DriveState => state;
export function subscribeDrive(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// ---- the sync itself ----

let running: Promise<void> = Promise.resolve();
let again = false;

/** Merge with Drive now, if connected and signed in. Never opens a popup. Calls are serialized. */
export function syncDrive(): Promise<void> {
  if (state.status !== 'on') return Promise.resolve();
  if (state.syncing) {
    again = true; // a change arrived mid-sync: run once more afterwards
    return running;
  }
  running = running.then(runSync).then(() => {
    if (again) {
      again = false;
      return runSync();
    }
  });
  return running;
}

async function runSync(): Promise<void> {
  if (state.status !== 'on') return;
  const token = cachedToken();
  if (!token) {
    patch({ needsSignIn: true });
    return;
  }
  patch({ syncing: true, needsSignIn: false, error: undefined });
  try {
    let fileId = storedFileId() ?? (await findFile(token));
    let text = fileId ? await downloadFile(token, fileId) : null;
    if (fileId && text === null) {
      // Stored id is gone (file deleted in Drive): look for another copy, else start a new file.
      fileId = await findFile(token);
      text = fileId ? await downloadFile(token, fileId) : null;
    }
    const remote = parseSyncFile(text ?? '');
    const result = mergeSync(await db.getAllWorkouts(), await db.getTombstones(), remote);

    await applyRemoteChanges(result.toLocal, result.deleteLocal);
    await db.setTombstones(result.deleted);

    if (result.uploadNeeded || !fileId) {
      const content = JSON.stringify(result.file, null, 1);
      if (!fileId || !(await updateFile(token, fileId, content))) fileId = await createFile(token, content);
    }
    setStoredFileId(fileId);
    patch({ syncing: false, lastSync: new Date().toLocaleTimeString(), error: undefined });
  } catch (err) {
    if (err instanceof DriveAuthError) patch({ syncing: false, needsSignIn: true });
    else patch({ syncing: false, error: (err as Error).message });
  }
}

// ---- debounce syncs after local changes ----

let timer: ReturnType<typeof setTimeout> | null = null;
onLocalChange(() => {
  if (state.status !== 'on') return;
  if (!cachedToken()) {
    patch({ needsSignIn: true });
    return;
  }
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncDrive(), 1500);
});

// ---- user actions (each must be called directly from a click handler) ----

/** "Connect Google Drive". */
export async function connectDrive(): Promise<void> {
  const tokenPromise = requestTokenFromClick(true); // synchronous popup first
  await tokenPromise;
  try {
    localStorage.setItem(CONNECTED_KEY, '1');
  } catch {
    /* ignore */
  }
  setState({ status: 'on', syncing: false, needsSignIn: false });
  await syncDrive();
}

/** "Sync now" (signs in again if the token expired). */
export async function syncDriveFromClick(): Promise<void> {
  if (state.status !== 'on') return;
  const tokenPromise = requestTokenFromClick(false);
  try {
    await tokenPromise;
  } catch (err) {
    patch({ needsSignIn: true, error: (err as Error).message });
    return;
  }
  await syncDrive();
}

/**
 * Called from the Save workout click: if Drive is on but the token expired, refresh it
 * now (while we still have the click), so the new workout is uploaded straight away.
 */
export function refreshDriveFromClick(): void {
  if (state.status !== 'on' || cachedToken()) return;
  requestTokenFromClick(false).then(() => syncDrive(), () => patch({ needsSignIn: true }));
}

export function disconnectDrive(): void {
  revokeAccess();
  setStoredFileId(null);
  try {
    localStorage.removeItem(CONNECTED_KEY);
  } catch {
    /* ignore */
  }
  setState({ status: 'off' });
}

/** Startup: load Google's script (so later clicks can sign in instantly) and sync if possible. */
export function initDrive(): void {
  if (state.status !== 'on') return;
  void preloadGis().catch(() => { /* offline: retried on the next click */ });
  void syncDrive();
}

/** Load Google's script when the Drive panel is shown, so "Connect" opens the popup on the first tap. */
export function warmUpDrive(): void {
  if (state.status === 'unavailable') return;
  void preloadGis().catch(() => { /* shown as an error when the user clicks */ });
}
