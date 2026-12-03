/**
 * Motivation: records to beat during a workout, a daily challenge, and the day streak with
 * "streak rescue". Pure functions of the saved workouts (nothing extra is stored), so it all
 * syncs with the workouts and can be recomputed for any past day.
 */
import type { Workout } from '../types/workout';
import { analysable, mean } from './insightsService';
import { addDays, diffDays } from '../utils/time';

/** A missed day is forgiven if the next day beats the last training day by this much. */
export const RESCUE_BONUS_SEC = 15;
/** Daily challenge "beat your average" margin. */
const AVG_BONUS_SEC = 15;
/** Daily challenge "close to your record" margin. */
const NEAR_RECORD_SEC = 20;

/** Best exercise time per training day. */
function dayBests(workouts: Workout[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const w of analysable(workouts)) map.set(w.date, Math.max(map.get(w.date) ?? 0, w.exerciseTimeSec));
  return map;
}

// ---------- day streak with rescue ----------

export interface StreakRescue {
  /** Exercise time to reach today to win the streak back. */
  target: number;
  /** Length of the streak that is at stake. */
  lost: number;
  /** Best so far today (0 = not trained yet). */
  todayBest: number;
}

export interface DayStreak {
  current: number;
  longest: number;
  doneToday: boolean;
  /** The streak broke yesterday and can be won back today. */
  rescue: StreakRescue | null;
  /** Today's workout won a broken streak back. */
  rescuedToday: boolean;
}

/**
 * Streak model. Training days count; a single missed day `gap` doesn't break the run when
 * the day after it reaches the rescue target and the run before it was at least 2 days.
 */
class StreakModel {
  private bests: Map<string, number>;
  private sortedDays: string[];
  private memo = new Map<string, boolean>();

  constructor(workouts: Workout[]) {
    this.bests = dayBests(workouts);
    this.sortedDays = [...this.bests.keys()].sort();
  }

  has(day: string): boolean {
    return this.bests.has(day);
  }

  best(day: string): number {
    return this.bests.get(day) ?? 0;
  }

  /** Target for winning back a streak broken on `gap`: the day before beaten by the bonus, capped at the record so far. */
  rescueTarget(gap: string): number {
    const before = this.best(addDays(gap, -1));
    let record = 0;
    for (const d of this.sortedDays) {
      if (d >= gap) break;
      record = Math.max(record, this.best(d));
    }
    return Math.min(before + RESCUE_BONUS_SEC, record);
  }

  /** Was there something worth rescuing before missed day `gap`: a run of 2+ days ending the day before. */
  private rescuable(gap: string): boolean {
    const a = addDays(gap, -1);
    const b = addDays(gap, -2);
    return this.has(a) && (this.has(b) || this.bridged(b));
  }

  /** Missed day `gap` was rescued by the day after it. */
  bridged(gap: string): boolean {
    const cached = this.memo.get(gap);
    if (cached !== undefined) return cached;
    this.memo.set(gap, false); // guards recursion
    const next = addDays(gap, 1);
    const ok = !this.has(gap) && this.has(next) && this.rescuable(gap) && this.best(next) >= this.rescueTarget(gap);
    this.memo.set(gap, ok);
    return ok;
  }

  /** Training days in the run ending on `day` (0 if `day` wasn't trained). */
  runEndingOn(day: string): number {
    let n = 0;
    let d = day;
    while (this.has(d)) {
      n++;
      const prev = addDays(d, -1);
      if (this.has(prev)) d = prev;
      else if (this.bridged(prev)) d = addDays(prev, -1);
      else break;
    }
    return n;
  }

  longest(): number {
    let longest = 0;
    for (const d of this.sortedDays) longest = Math.max(longest, this.runEndingOn(d));
    return longest;
  }

  /** Whether `gap` could still be rescued (it's missed and the run before it is worth saving). */
  canRescue(gap: string): boolean {
    return !this.has(gap) && this.rescuable(gap);
  }
}

export function dayStreak(workouts: Workout[], today: string): DayStreak {
  const m = new StreakModel(workouts);
  const doneToday = m.has(today);
  const yesterday = addDays(today, -1);
  const current = doneToday ? m.runEndingOn(today) : m.runEndingOn(yesterday);
  let rescue: StreakRescue | null = null;
  const rescuedToday = doneToday && m.bridged(yesterday);
  if (!rescuedToday && m.canRescue(yesterday)) {
    rescue = { target: m.rescueTarget(yesterday), lost: m.runEndingOn(addDays(yesterday, -1)), todayBest: m.best(today) };
  }
  return { current, longest: m.longest(), doneToday, rescue, rescuedToday };
}

// ---------- daily challenge ----------

export interface Challenge {
  kind: 'rescue' | 'last' | 'average' | 'near-record' | 'record';
  title: string;
  /** Exercise time to reach. */
  target: number;
}

/** Small deterministic hash of a date key, so the challenge of a day never changes. */
function dayHash(day: string): number {
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * The challenge for `day`, from the workouts before that day. A broken streak's rescue comes first.
 * Null until there are 3 workouts to base it on.
 */
export function challengeFor(workouts: Workout[], day: string): Challenge | null {
  const prior = analysable(workouts).filter((w) => w.date < day);
  if (prior.length < 3) return null;
  const m = new StreakModel(prior);
  const yesterday = addDays(day, -1);
  if (m.canRescue(yesterday)) {
    return { kind: 'rescue', title: 'Win your streak back', target: m.rescueTarget(yesterday) };
  }
  const sorted = [...prior].sort((a, b) => (a.date + (a.startTime ?? '')).localeCompare(b.date + (b.startTime ?? '')));
  const last = sorted[sorted.length - 1].exerciseTimeSec;
  const record = Math.max(...prior.map((w) => w.exerciseTimeSec));
  const recent = prior.filter((w) => diffDays(w.date, day) <= 30);
  const avg = mean((recent.length >= 2 ? recent : prior).map((w) => w.exerciseTimeSec));

  const options: Challenge[] = [
    { kind: 'last', title: 'Beat your last workout', target: Math.floor(last) + 1 },
    { kind: 'average', title: `Beat your average by ${AVG_BONUS_SEC} s`, target: Math.round(avg + AVG_BONUS_SEC) },
    { kind: 'near-record', title: `Get within ${NEAR_RECORD_SEC} s of your record`, target: Math.round(record - NEAR_RECORD_SEC) },
  ];
  // Once a week (Sundays), go for the record itself.
  if (new Date(`${day}T12:00:00`).getDay() === 0) return { kind: 'record', title: 'Record day: beat your best', target: Math.floor(record) + 1 };
  return options[dayHash(day) % options.length];
}

/** Best time on `day`, 0 if none. */
export function bestOn(workouts: Workout[], day: string): number {
  return dayBests(workouts).get(day) ?? 0;
}

/** Days whose challenge was met, all time. */
export function challengesDone(workouts: Workout[]): number {
  const bests = dayBests(workouts);
  let n = 0;
  for (const [day, best] of bests) {
    const c = challengeFor(workouts, day);
    if (c && best >= c.target) n++;
  }
  return n;
}

// ---------- records during a workout ----------

export interface Milestone {
  key: 'last' | 'average' | 'challenge' | 'record';
  label: string;
  sec: number;
}

/**
 * What to beat in the next workout, lowest first: last workout, 30-day average, today's
 * challenge and the all-time record. Close values (within 3 s) keep only the most important.
 */
export function milestones(workouts: Workout[], today: string): Milestone[] {
  const usable = analysable(workouts);
  if (usable.length === 0) return [];
  const sorted = [...usable].sort((a, b) => (a.date + (a.startTime ?? '') + a.createdAt).localeCompare(b.date + (b.startTime ?? '') + b.createdAt));
  const recent = usable.filter((w) => diffDays(w.date, today) <= 30);
  const list: Milestone[] = [
    { key: 'last', label: 'Last workout', sec: sorted[sorted.length - 1].exerciseTimeSec },
  ];
  if (recent.length >= 3) list.push({ key: 'average', label: '30-day average', sec: mean(recent.map((w) => w.exerciseTimeSec)) });
  const c = challengeFor(workouts, today);
  if (c && bestOn(workouts, today) < c.target) list.push({ key: 'challenge', label: c.kind === 'rescue' ? 'Streak rescue' : "Today's challenge", sec: c.target });
  list.push({ key: 'record', label: 'Your record', sec: Math.max(...usable.map((w) => w.exerciseTimeSec)) });

  const rank = { record: 3, challenge: 2, average: 1, last: 0 };
  const out: Milestone[] = [];
  for (const ms of list.sort((a, b) => a.sec - b.sec || rank[a.key] - rank[b.key])) {
    const prev = out[out.length - 1];
    if (prev && ms.sec - prev.sec < 3) {
      if (rank[ms.key] > rank[prev.key]) out[out.length - 1] = ms;
      continue;
    }
    out.push(ms);
  }
  return out;
}

// ---------- what a workout achieved ----------

export interface Achievements {
  /** Beat every earlier workout (and there was one to beat). */
  record: boolean;
  /** Margin over the previous record, seconds. */
  recordBy: number;
  /** Previous record, 0 if none. */
  previousRecord: number;
  /** The day's challenge, and whether this workout met it. */
  challenge: Challenge | null;
  challengeDone: boolean;
  /** Day streak including this workout. */
  streak: number;
  streakRescued: boolean;
}

/** What workout `w` achieved, judged against the workouts saved before it (`w` itself may or may not be in the list). */
export function achievementsOf(workouts: Workout[], w: Pick<Workout, 'id' | 'date' | 'exerciseTimeSec'> & { startTime?: string }): Achievements {
  const others = workouts.filter((x) => x.id !== w.id);
  const key = (x: { date: string; startTime?: string }) => x.date + (x.startTime ?? '');
  const earlier = analysable(others).filter((x) => key(x) < key(w) || (x.date === w.date && !x.startTime));
  const previousRecord = earlier.length ? Math.max(...earlier.map((x) => x.exerciseTimeSec)) : 0;
  const record = previousRecord > 0 && w.exerciseTimeSec > previousRecord;
  const challenge = challengeFor(others, w.date);
  const withW = [...others.filter((x) => x.date <= w.date), { ...(w as Workout), exerciseTimeSec: w.exerciseTimeSec }];
  const s = dayStreak(withW, w.date);
  return {
    record,
    recordBy: record ? w.exerciseTimeSec - previousRecord : 0,
    previousRecord,
    challenge,
    challengeDone: !!challenge && w.exerciseTimeSec >= challenge.target,
    streak: s.current,
    streakRescued: s.rescuedToday,
  };
}
