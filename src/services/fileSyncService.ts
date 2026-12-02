import type { Workout } from '../types/workout';
import { workoutsToCsv } from './csvService';
import { deleteMeta, getMeta, setMeta } from './storageService';

/**
 * Optional "linked workout file": with the File System Access API (desktop Chrome / Edge,
 * Chrome on Android) the user opens an existing CSV or creates a new one, once. From then on
 * the file is read and merged into the history on start / when the app regains focus, and
 * rewritten after every change. The merge itself lives in workoutStore (syncLinkedFile).
 *
 * The file handle is stored in IndexedDB so the link survives restarts (the browser may ask
 * to re-confirm permission once per session). Safari (iPhone) and Firefox lack the API:
 * there the panel falls back to Export / Import CSV.
 */

const HANDLE_KEY = 'linkedCsvHandle';

type PermissionMode = { mode: 'read' | 'readwrite' };
interface FileHandleWithPerms extends FileSystemFileHandle {
  queryPermission?(d: PermissionMode): Promise<PermissionState>;
  requestPermission?(d: PermissionMode): Promise<PermissionState>;
}
type PickerOptions = { types?: { description: string; accept: Record<string, string[]> }[] };
type PickerWindow = {
  showOpenFilePicker?: (o: PickerOptions & { multiple?: boolean }) => Promise<FileHandleWithPerms[]>;
  showSaveFilePicker?: (o: PickerOptions & { suggestedName?: string }) => Promise<FileHandleWithPerms>;
};

const CSV_TYPES = [{ description: 'Workout CSV file', accept: { 'text/csv': ['.csv'] } }];

export type LinkState =
  | { status: 'unsupported' }
  | { status: 'none' }
  | { status: 'needs-permission'; name: string }
  | { status: 'linked'; name: string; lastWrite?: string; lastRead?: string; error?: string };

const pickers = (): PickerWindow => (typeof window === 'undefined' ? {} : (window as unknown as PickerWindow));
export const canOpenFile = (): boolean => typeof pickers().showOpenFilePicker === 'function';
export const canCreateFile = (): boolean => typeof pickers().showSaveFilePicker === 'function';
export const isFileSyncSupported = (): boolean => canOpenFile() || canCreateFile();

let handle: FileHandleWithPerms | null = null;
/** Writes are blocked until the file has been read and merged once, so another device's data is never overwritten. */
let synced = false;
let state: LinkState = isFileSyncSupported() ? { status: 'none' } : { status: 'unsupported' };
const listeners = new Set<() => void>();

function setState(s: LinkState) {
  state = s;
  listeners.forEach((l) => l());
}

export function subscribeLink(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export const getLinkState = (): LinkState => state;

const linkedState = (extra: Partial<Extract<LinkState, { status: 'linked' }>> = {}): LinkState => ({
  ...(state.status === 'linked' ? state : {}),
  error: undefined,
  ...extra,
  status: 'linked',
  name: handle?.name ?? '',
});

/** Restore the link saved in IndexedDB. Returns true if the file can be used right away. */
export async function initFileSync(): Promise<boolean> {
  if (!isFileSyncSupported()) return false;
  try {
    const stored = await getMeta<FileHandleWithPerms>(HANDLE_KEY);
    if (!stored) return false;
    handle = stored;
    const perm = (await stored.queryPermission?.({ mode: 'readwrite' })) ?? 'prompt';
    if (perm === 'granted') {
      setState({ status: 'linked', name: stored.name });
      return true;
    }
    setState({ status: 'needs-permission', name: stored.name });
  } catch {
    /* ignore - feature is optional */
  }
  return false;
}

async function ensureWritePermission(h: FileHandleWithPerms): Promise<boolean> {
  if (!h.queryPermission || !h.requestPermission) return true; // browser decides on write
  if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
}

/** Show the "open file" picker. Must be called from a click. Returns the chosen file's handle and text. */
export async function pickExistingFile(): Promise<{ handle: FileHandleWithPerms; text: string }> {
  const open = pickers().showOpenFilePicker;
  if (!open) throw new Error('This browser cannot open files directly. Use Import CSV instead.');
  const [h] = await open({ types: CSV_TYPES, multiple: false });
  if (!(await ensureWritePermission(h))) throw new Error('The app needs permission to save to this file.');
  return { handle: h, text: await (await h.getFile()).text() };
}

/** Show the "save as" picker to create a new file. Must be called from a click. */
export async function pickNewFile(): Promise<FileHandleWithPerms> {
  const save = pickers().showSaveFilePicker;
  if (!save) throw new Error('This browser cannot create files directly. Use Export CSV instead.');
  try {
    return await save({ suggestedName: 'bsu-workouts.csv', types: CSV_TYPES });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    // Some Android versions can only pick existing files from "save as".
    throw new Error(`Could not create a new file here (${(err as Error).message}). `
      + 'Tap Export CSV to save a file, then use "Open existing file" to pick it.');
  }
}

/** Make `h` the linked file (after its content has been merged by the caller). */
export async function adoptFile(h: FileHandleWithPerms): Promise<void> {
  handle = h;
  synced = false;
  await setMeta(HANDLE_KEY, h);
  setState({ status: 'linked', name: h.name });
}

/** Re-grant permission after a browser restart. Must be called from a click. Returns true when granted. */
export async function reconnectFile(): Promise<boolean> {
  if (!handle) return false;
  const ok = await ensureWritePermission(handle);
  setState(ok ? { status: 'linked', name: handle.name } : { status: 'needs-permission', name: handle.name });
  return ok;
}

export async function unlinkFile(): Promise<void> {
  handle = null;
  synced = false;
  await deleteMeta(HANDLE_KEY);
  setState({ status: 'none' });
}

/** Read the linked file. Returns null when no usable link exists. */
export async function readLinkedFile(): Promise<string | null> {
  if (!handle || state.status !== 'linked') return null;
  try {
    const text = await (await handle.getFile()).text();
    return text;
  } catch (err) {
    const e = err as Error;
    // Permission lost (e.g. new browser session) - ask the user to reconnect.
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError') {
      setState({ status: 'needs-permission', name: handle.name });
    } else {
      setState(linkedState({ error: `Could not read the file: ${e.message}. Was it moved or deleted? Unlink it and open it again.` }));
    }
    return null;
  }
}

export function markLinkedSynced(): void {
  synced = true;
  setState(linkedState({ lastRead: new Date().toLocaleTimeString() }));
}

export function reportLinkedError(message: string): void {
  if (state.status === 'linked') setState(linkedState({ error: message }));
}

/** Write the full history to the linked file (no-op unless linked, permitted and merged once). */
export async function writeLinkedFile(workouts: Workout[]): Promise<void> {
  if (!handle || state.status !== 'linked' || !synced) return;
  try {
    const writable = await handle.createWritable();
    await writable.write(workoutsToCsv(workouts));
    await writable.close();
    setState(linkedState({ lastWrite: new Date().toLocaleTimeString() }));
  } catch (err) {
    setState(linkedState({ error: `Could not write the file: ${(err as Error).message}` }));
  }
}
