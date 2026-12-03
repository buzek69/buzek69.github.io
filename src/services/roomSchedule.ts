/**
 * The shared timeline of a "Train together" room. Pure functions, no Firebase.
 *
 * Everyone in the room plays the same plan: song, rest, song, rest... starting at the
 * same server time. Given the plan and the current server time, every device can work
 * out where it should be, so devices never need to message each other per round.
 *
 * Pauses: `pausedAt` freezes the timeline. Resuming sets `resumeAt` a moment in the future
 * (so everyone resumes together) and adds the paused span to `pausedTotal`.
 */
export interface RoomPlan {
  /** Server ms when song 1 starts. */
  startAt: number;
  /** Rest between songs, seconds. */
  rest: number;
  /** Song length, seconds (the room creator's file). */
  songLen: number;
  /** Server ms when the room was paused; absent while running. */
  pausedAt?: number;
  /** Total paused time so far, ms. */
  pausedTotal: number;
  /** Server ms when the last resume takes effect (the timeline stays frozen until then). */
  resumeAt?: number;
  /** Increases with every new start, so devices can tell sessions apart. */
  seq: number;
}

export type RoomTarget =
  | { kind: 'countdown'; inMs: number }
  | { kind: 'song'; round: number; position: number; paused: boolean }
  | { kind: 'rest'; round: number; remainingMs: number; paused: boolean };

/** Milliseconds of the plan that have played at server time `now` (negative before the start). */
export function elapsedMs(plan: RoomPlan, now: number): number {
  let t = now;
  if (plan.pausedAt !== undefined) t = Math.min(t, plan.pausedAt);
  else if (plan.resumeAt !== undefined && now < plan.resumeAt) t = plan.resumeAt;
  return t - plan.startAt - plan.pausedTotal;
}

export function isPaused(plan: RoomPlan, now: number): boolean {
  return plan.pausedAt !== undefined || (plan.resumeAt !== undefined && now < plan.resumeAt);
}

/** Where everyone should be at server time `now`. Rounds are 1-based; `round` during rest is the next song. */
export function targetAt(plan: RoomPlan, now: number): RoomTarget {
  const e = elapsedMs(plan, now);
  if (e < 0) return { kind: 'countdown', inMs: -e };
  const paused = isPaused(plan, now);
  const songMs = plan.songLen * 1000;
  const cycle = songMs + Math.max(0, plan.rest) * 1000;
  const done = Math.floor(e / cycle);
  const within = e - done * cycle;
  if (within < songMs) return { kind: 'song', round: done + 1, position: within / 1000, paused };
  return { kind: 'rest', round: done + 2, remainingMs: cycle - within, paused };
}

/** Plan fields after pausing at server time `now`. */
export function pausePlan(plan: RoomPlan, now: number): Partial<RoomPlan> {
  if (isPaused(plan, now)) return {};
  return { pausedAt: now };
}

/** Plan fields to resume `delayMs` after server time `now`. */
export function resumePlan(plan: RoomPlan, now: number, delayMs = 2000): Partial<RoomPlan> | null {
  if (plan.pausedAt === undefined) return null;
  const resumeAt = now + delayMs;
  return { pausedAt: undefined, resumeAt, pausedTotal: plan.pausedTotal + (resumeAt - plan.pausedAt) };
}

/** Room codes: 4 characters without look-alikes (no I, O, 0, 1). Must match the database rules. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/;

export function randomCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length)];
  return s;
}

/** Tidy what the user typed: upper case, letters and digits only, 4 at most. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}
