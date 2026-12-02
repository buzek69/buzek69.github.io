import type { Workout } from '../types/workout';
import { getStoreState, subscribeStore, updateWorkouts } from './workoutStore';

/**
 * Training partners. A friend is just a name stored on workouts (`partners`), so the
 * list travels with the workouts (Drive sync, CSV). Friends added but not yet used in
 * a workout are remembered in this browser only (localStorage 'bsu.friends').
 */

export const MAX_NAME = 40;

/** Trim, collapse spaces, cap the length. '' = invalid. */
export function normalizeName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

export const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0;

export interface Friend {
  name: string;
  /** Workouts together. */
  count: number;
  /** Date of the last workout together, if any. */
  last: string | null;
}

/** Everyone in workouts plus the extra names, most frequent partner first. */
export function friendList(workouts: Workout[], extra: string[] = []): Friend[] {
  const map = new Map<string, Friend>();
  const key = (n: string) => n.toLocaleLowerCase();
  for (const w of workouts) {
    for (const raw of w.partners ?? []) {
      const name = normalizeName(raw);
      if (!name) continue;
      const f = map.get(key(name)) ?? { name, count: 0, last: null };
      f.count++;
      if (!f.last || w.date > f.last) f.last = w.date;
      map.set(key(name), f);
    }
  }
  for (const raw of extra) {
    const name = normalizeName(raw);
    if (name && !map.has(key(name))) map.set(key(name), { name, count: 0, last: null });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Workouts that change when `from` is renamed to `to` (or removed, when `to` is null). */
export function renamePartner(workouts: Workout[], from: string, to: string | null): Workout[] {
  const out: Workout[] = [];
  for (const w of workouts) {
    if (!w.partners?.some((p) => sameName(p, from))) continue;
    const next: string[] = [];
    for (const p of w.partners) {
      const v = sameName(p, from) ? to : p;
      if (v && !next.some((n) => sameName(n, v))) next.push(v);
    }
    out.push({ ...w, partners: next.length ? next : undefined });
  }
  return out;
}

// ---------- browser state ----------

const KEY = 'bsu.friends';
let extra: string[] = readExtra();
const listeners = new Set<() => void>();

function readExtra(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function setExtra(next: string[]) {
  extra = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

export const subscribeFriends = (fn: () => void) => {
  listeners.add(fn);
  const off = subscribeStore(fn);
  return () => { listeners.delete(fn); off(); };
};

let cache: { workouts: Workout[]; extra: string[]; list: Friend[] } | null = null;
export function getFriends(): Friend[] {
  const workouts = getStoreState().workouts;
  if (!cache || cache.workouts !== workouts || cache.extra !== extra) {
    cache = { workouts, extra, list: friendList(workouts, extra) };
  }
  return cache.list;
}

/** Remember a new friend on this device. Returns the stored spelling (an existing one if it matches). */
export function addFriend(raw: string): string | null {
  const name = normalizeName(raw);
  if (!name) return null;
  const existing = getFriends().find((f) => sameName(f.name, name));
  if (existing) return existing.name;
  setExtra([...extra, name]);
  return name;
}

export async function renameFriend(from: string, rawTo: string): Promise<void> {
  const to = normalizeName(rawTo);
  if (!to) return;
  setExtra(extra.map((n) => (sameName(n, from) ? to : n)));
  await updateWorkouts(renamePartner(getStoreState().workouts, from, to));
}

/** Forget a friend: off the list and off every workout. */
export async function removeFriend(name: string): Promise<void> {
  setExtra(extra.filter((n) => !sameName(n, name)));
  await updateWorkouts(renamePartner(getStoreState().workouts, name, null));
}
