import type { Workout } from '../types/workout';
import { addDays, diffDays } from '../utils/time';

export interface DayPoint {
  date: string;
  /** Sum of exercise time; null = no workout that day (distinct from 0). */
  seconds: number | null;
  count: number;
}

/** Group workouts by local calendar date. */
export function groupByDay(workouts: Workout[]): Map<string, Workout[]> {
  const map = new Map<string, Workout[]>();
  for (const w of workouts) {
    const list = map.get(w.date);
    if (list) list.push(w);
    else map.set(w.date, [w]);
  }
  return map;
}

/**
 * One point per calendar day in [from, to] – always daily granularity, whatever
 * the range. Days without workouts get seconds = null.
 */
export function dailySeries(byDay: Map<string, Workout[]>, from: string, to: string): DayPoint[] {
  const n = diffDays(from, to);
  const out: DayPoint[] = [];
  for (let i = 0; i <= n; i++) {
    const date = addDays(from, i);
    const list = byDay.get(date);
    out.push(list
      ? { date, seconds: list.reduce((s, w) => s + w.exerciseTimeSec, 0), count: list.length }
      : { date, seconds: null, count: 0 });
  }
  return out;
}

export interface Summary {
  workouts: number;
  activeDays: number;
  totalSec: number;
  bestDay: { date: string; seconds: number } | null;
  bestWorkout: Workout | null;
}

export function summarize(workouts: Workout[]): Summary {
  const byDay = groupByDay(workouts);
  let bestDay: Summary['bestDay'] = null;
  for (const [date, list] of byDay) {
    const seconds = list.reduce((s, w) => s + w.exerciseTimeSec, 0);
    if (!bestDay || seconds > bestDay.seconds) bestDay = { date, seconds };
  }
  let bestWorkout: Workout | null = null;
  for (const w of workouts) if (!bestWorkout || w.exerciseTimeSec > bestWorkout.exerciseTimeSec) bestWorkout = w;
  return {
    workouts: workouts.length,
    activeDays: byDay.size,
    totalSec: workouts.reduce((s, w) => s + w.exerciseTimeSec, 0),
    bestDay,
    bestWorkout,
  };
}
