import { FEELINGS, type Workout } from '../types/workout';
import type { TimelineEvent } from '../types/timeline';
import { addDays, diffDays, fromDateKey } from '../utils/time';

/**
 * Insights for the Progress page. Pure functions, no React.
 *
 * Comparisons ("after 2 rest days you do better") use each workout's difference from
 * YOUR USUAL AT THAT TIME: the average of the nearest other workouts by date. That way
 * getting stronger over the months doesn't make every recent habit look like magic.
 */

/** Workouts that count for analysis: real attempts (0:00 entries are left out). */
export const analysable = (workouts: Workout[]) => workouts.filter((w) => w.exerciseTimeSec > 0);

const NEIGHBOURS = 6;

/** id -> exercise time minus the mean of the nearest NEIGHBOURS other workouts (by date). */
export function residuals(workouts: Workout[]): Map<string, number> {
  const list = analysable(workouts);
  const out = new Map<string, number>();
  if (list.length < 4) return out;
  for (const w of list) {
    const near = list
      .filter((o) => o.id !== w.id)
      .map((o) => ({ o, d: Math.abs(diffDays(o.date, w.date)) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, NEIGHBOURS);
    const base = near.reduce((s, x) => s + x.o.exerciseTimeSec, 0) / near.length;
    out.set(w.id, w.exerciseTimeSec - base);
  }
  return out;
}

export interface GroupStat {
  key: string;
  label: string;
  n: number;
  /** Mean difference from the usual, seconds. */
  effect: number;
  avgSec: number;
}

/**
 * Average effect per group. Groups with fewer than minN workouts are dropped;
 * returns [] unless at least two groups remain (nothing to compare otherwise).
 */
export function groupEffects(
  workouts: Workout[],
  res: Map<string, number>,
  groupOf: (w: Workout) => { key: string; label: string } | null,
  order?: string[],
  minN = 2,
): GroupStat[] {
  const groups = new Map<string, { label: string; effects: number[]; secs: number[] }>();
  for (const w of analysable(workouts)) {
    const r = res.get(w.id);
    const g = groupOf(w);
    if (r === undefined || !g) continue;
    const e = groups.get(g.key) ?? { label: g.label, effects: [], secs: [] };
    e.effects.push(r);
    e.secs.push(w.exerciseTimeSec);
    groups.set(g.key, e);
  }
  const stats = [...groups.entries()]
    .filter(([, g]) => g.effects.length >= minN)
    .map(([key, g]) => ({
      key,
      label: g.label,
      n: g.effects.length,
      effect: mean(g.effects),
      avgSec: mean(g.secs),
    }));
  if (stats.length < 2) return [];
  if (order) stats.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return stats;
}

// ---------- groupings ----------

export function restGapGroups(workouts: Workout[]): Map<string, { key: string; label: string }> {
  const days = [...new Set(analysable(workouts).map((w) => w.date))].sort();
  const out = new Map<string, { key: string; label: string }>();
  for (let i = 1; i < days.length; i++) {
    const rest = diffDays(days[i - 1], days[i]) - 1;
    const g = rest <= 0 ? { key: '0', label: 'No rest day' }
      : rest === 1 ? { key: '1', label: '1 rest day' }
      : rest === 2 ? { key: '2', label: '2 rest days' }
      : rest <= 4 ? { key: '3', label: '3-4 rest days' }
      : { key: '5', label: '5+ rest days' };
    out.set(days[i], g);
  }
  return out;
}
export const REST_ORDER = ['0', '1', '2', '3', '5'];

export function timeOfDay(w: Workout): { key: string; label: string } | null {
  if (!w.startTime) return null;
  const h = Number(w.startTime.slice(0, 2));
  if (h < 12) return { key: 'morning', label: 'Morning (before 12)' };
  if (h < 17) return { key: 'afternoon', label: 'Afternoon (12-17)' };
  return { key: 'evening', label: 'Evening (after 17)' };
}
export const TIME_ORDER = ['morning', 'afternoon', 'evening'];

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export function weekday(w: Workout): { key: string; label: string } {
  const i = (fromDateKey(w.date).getDay() + 6) % 7;
  return { key: String(i), label: WEEKDAY_NAMES[i] };
}
export const WEEKDAY_ORDER = ['0', '1', '2', '3', '4', '5', '6'];

export function feelingGroup(w: Workout): { key: string; label: string } | null {
  const f = FEELINGS.find((x) => x.value === w.feeling);
  return f ? { key: String(f.value), label: `${f.emoji} ${f.label}` } : null;
}
export const FEELING_ORDER = ['1', '2', '3', '4', '5'];

export function sleepGroup(w: Workout): { key: string; label: string } | null {
  if (w.sleepHours == null) return null;
  if (w.sleepHours < 6) return { key: 'a', label: 'Under 6 h' };
  if (w.sleepHours < 7) return { key: 'b', label: '6-7 h' };
  if (w.sleepHours < 8) return { key: 'c', label: '7-8 h' };
  return { key: 'd', label: '8 h or more' };
}
export const SLEEP_ORDER = ['a', 'b', 'c', 'd'];

export function effortGroup(w: Workout): { key: string; label: string } | null {
  if (w.effort == null) return null;
  if (w.effort <= 5) return { key: 'a', label: 'Easy to moderate (1-5)' };
  if (w.effort <= 7) return { key: 'b', label: 'Hard (6-7)' };
  return { key: 'c', label: 'Very hard (8-10)' };
}
export const EFFORT_ORDER = ['a', 'b', 'c'];

// ---------- trend & forecast ----------

export interface Trend {
  /** Seconds gained per week (least-squares fit over the last 90 days of workouts). */
  perWeek: number;
  /** Mean exercise time in the last 30 days and the 30 days before. */
  recentAvg: number | null;
  previousAvg: number | null;
  best: number;
  /** Next whole minute above the best workout, and when the fit reaches it (null if not within a year). */
  target: number;
  targetDate: string | null;
}

export function trend(workouts: Workout[], today: string): Trend | null {
  const list = analysable(workouts);
  if (list.length < 4) return null;
  const from = addDays(today, -89);
  let pts = list.filter((w) => w.date >= from);
  if (pts.length < 4) pts = [...list].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  const span = diffDays(pts.reduce((m, w) => (w.date < m ? w.date : m), pts[0].date), today);
  if (span < 7) return null;
  const xs = pts.map((w) => diffDays(today, w.date)); // days relative to today (<= 0)
  const ys = pts.map((w) => w.exerciseTimeSec);
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my);
    den += (x - mx) ** 2;
  });
  const slope = den > 0 ? num / den : 0; // seconds per day
  const nowFit = my - slope * mx; // fitted value at x = 0 (today)

  const inRange = (a: number, b: number) =>
    list.filter((w) => { const d = diffDays(w.date, today); return d >= a && d < b; }).map((w) => w.exerciseTimeSec);
  const recent = inRange(0, 30);
  const previous = inRange(30, 60);

  const best = Math.max(...list.map((w) => w.exerciseTimeSec));
  const target = (Math.floor(best / 60) + 1) * 60;
  let targetDate: string | null = null;
  if (slope > 0) {
    const days = Math.max(0, Math.ceil((target - nowFit) / slope));
    if (days <= 365) targetDate = addDays(today, days);
  }
  return {
    perWeek: slope * 7,
    recentAvg: recent.length ? mean(recent) : null,
    previousAvg: previous.length ? mean(previous) : null,
    best,
    target,
    targetDate,
  };
}

/** Consecutive Monday-to-Sunday weeks with at least one workout, ending this week (or last week, if this one has none yet). */
export function weekStreak(workouts: Workout[], today: string): { current: number; longest: number } {
  const weekOf = (date: string) => addDays(date, -((fromDateKey(date).getDay() + 6) % 7));
  const weeks = new Set(analysable(workouts).map((w) => weekOf(w.date)));
  const thisWeek = weekOf(today);
  let start = weeks.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
  let current = 0;
  while (weeks.has(start)) {
    current++;
    start = addDays(start, -7);
  }
  let longest = 0;
  for (const w of weeks) {
    if (weeks.has(addDays(w, -7))) continue; // not the start of a run
    let n = 0;
    let c = w;
    while (weeks.has(c)) { n++; c = addDays(c, 7); }
    longest = Math.max(longest, n);
  }
  return { current, longest };
}

// ---------- reps (need the movement timeline) ----------

const downsUpTo = (events: TimelineEvent[], t: number) => events.filter((e) => e.action === 'DOWN' && e.time <= t).length;

/** Reps (DOWN cues) in one workout: every completed song plus the part of the last one. */
export function repsFor(w: Workout, events: TimelineEvent[]): number {
  const perSong = downsUpTo(events, Infinity);
  return w.completedSongs * perSong + downsUpTo(events, w.finalSongSec ?? 0);
}


// ---------- helpers ----------

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

/**
 * Daily streak: consecutive calendar days with a workout (exercise time > 0), ending today,
 * or ending yesterday while today has no workout yet (the streak is still alive until midnight).
 */
export function dayStreak(workouts: Workout[], today: string): { current: number; longest: number; doneToday: boolean } {
  const days = new Set(analysable(workouts).map((w) => w.date));
  const doneToday = days.has(today);
  let d = doneToday ? today : addDays(today, -1);
  let current = 0;
  while (days.has(d)) {
    current++;
    d = addDays(d, -1);
  }
  let longest = 0;
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue; // not the start of a run
    let n = 0;
    let c = day;
    while (days.has(c)) { n++; c = addDays(c, 1); }
    longest = Math.max(longest, n);
  }
  return { current, longest, doneToday };
}

// ---------- training partners ----------

export function soloGroup(w: Workout): { key: string; label: string } {
  return w.partners?.length ? { key: 'with', label: 'With friends' } : { key: 'solo', label: 'Solo' };
}
export const SOLO_ORDER = ['solo', 'with'];

export interface PartnerStat {
  name: string;
  /** Workouts together. */
  n: number;
  last: string;
  /** Mean difference from your usual when training with them (null with fewer than 2 workouts). */
  effect: number | null;
}

/** Per friend: workouts together and how you do with them. Most frequent first. */
export function partnerStats(workouts: Workout[], res: Map<string, number>): PartnerStat[] {
  const map = new Map<string, { name: string; n: number; last: string; effects: number[] }>();
  for (const w of analysable(workouts)) {
    for (const name of new Set(w.partners ?? [])) {
      const key = name.toLocaleLowerCase();
      const e = map.get(key) ?? { name, n: 0, last: w.date, effects: [] };
      e.n++;
      if (w.date > e.last) e.last = w.date;
      const r = res.get(w.id);
      if (r !== undefined) e.effects.push(r);
      map.set(key, e);
    }
  }
  return [...map.values()]
    .map((e) => ({ name: e.name, n: e.n, last: e.last, effect: e.effects.length >= 2 ? mean(e.effects) : null }))
    .sort((a, b) => b.n - a.n || b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
}
