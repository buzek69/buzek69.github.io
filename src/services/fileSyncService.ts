import type { Workout } from '../types/workout';
import { workoutsToCsv } from './csvService';
import { deleteMeta, getMeta, setMeta } from './storageService';

/**
 * Optional "linked CSV file": with the File System Access API (Chrome / Edge),
 * the user picks a CSV once; every change to the history is then written to it.
 * The file handle is stored in IndexedDB so the link survives restarts
 * (the browser asks to re-confirm permission once per session).
 */

const HANDLE_KEY = 'linkedCsvHandle';

type PermissionMode = { mode: 'readwrite' };
interface FileHandleWithPerms extends FileSystemFileHandle {
  queryPermission?(d: PermissionMode): Promise<PermissionState>;
  requestPermission?(d: PermissionMode): Promise<PermissionState>;
}

export type LinkState =
  | { status: 'unsupported' }
  | { status: 'none' }
  | { status: 'needs-permission'; name: string }
  | { status: 'linked'; name: string; lastWrite?: string; error?: string };

export function isFileSyncSupported(): boolean {
  return typeof window !== 'undefined' && 'showSaveFilePicker' in window;
}

let handle: FileHandleWithPerms | null = null;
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

export async function initFileSync(): Promise<void> {
  if (!isFileSyncSupported()) return;
  try {
    const stored = await getMeta<FileHandleWithPerms>(HANDLE_KEY);
    if (!stored) return;
    handle = stored;
    const perm = (await stored.queryPermission?.({ mode: 'readwrite' })) ?? 'prompt';
    setState(perm === 'granted' ? { status: 'linked', name: stored.name } : { status: 'needs-permission', name: stored.name });
  } catch {
    /* ignore – feature is optional */
  }
}

/** Ask the user to choose (or create) the CSV file. Must be called from a click. */
export async function linkCsvFile(current: Workout[]): Promise<void> {
  const picker = (window as unknown as {
    showSaveFilePicker: (o: unknown) => Promise<FileHandleWithPerms>;
  }).showSaveFilePicker;
  const h = await picker({
    suggestedName: 'bsu-workouts.csv',
    types: [{ description: 'CSV file', accept: { 'text/csv': ['.csv'] } }],
  });
  handle = h;
  await setMeta(HANDLE_KEY, h);
  setState({ status: 'linked', name: h.name });
  await writeLinkedFile(current);
}

/** Re-grant permission after a browser restart. Must be called from a click. */
export async function reconnectCsvFile(current: Workout[]): Promise<void> {
  if (!handle) return;
  const perm = (await handle.requestPermission?.({ mode: 'readwrite' })) ?? 'granted';
  if (perm !== 'granted') {
    setState({ status: 'needs-permission', name: handle.name });
    return;
  }
  setState({ status: 'linked', name: handle.name });
  await writeLinkedFile(current);
}

export async function unlinkCsvFile(): Promise<void> {
  handle = null;
  await deleteMeta(HANDLE_KEY);
  setState({ status: 'none' });
}

/** Write the full history to the linked file (no-op unless linked and permitted). */
export async function writeLinkedFile(workouts: Workout[]): Promise<void> {
  if (!handle || state.status !== 'linked') return;
  try {
    const writable = await handle.createWritable();
    await writable.write(workoutsToCsv(workouts));
    await writable.close();
    setState({ status: 'linked', name: handle.name, lastWrite: new Date().toLocaleTimeString() });
  } catch (err) {
    setState({ status: 'linked', name: handle.name, error: `Could not write file: ${(err as Error).message}` });
  }
}
