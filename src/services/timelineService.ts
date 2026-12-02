import { MOVEMENT_ACTIONS, type MovementAction, type TimelineEvent } from '../types/timeline';

// Relative, so it also works when the app is hosted in a sub-folder (GitHub Pages).
export const TIMELINE_URL = 'data/bsu-timeline.json';

export type TimelineLoadResult =
  | { status: 'ok'; events: TimelineEvent[] }
  | { status: 'empty' }
  | { status: 'error'; message: string };

/**
 * Validate and normalise raw JSON. Accepts either a bare array of events or
 * `{ "events": [...] }`. Events are sorted by time; invalid entries are reported.
 */
export function parseTimeline(raw: unknown): TimelineLoadResult {
  const list = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' && Array.isArray((raw as { events?: unknown }).events))
    ? (raw as { events: unknown[] }).events
    : null;
  if (!list) return { status: 'error', message: 'Timeline must be a JSON array of { "time", "action" } objects.' };
  if (list.length === 0) return { status: 'empty' };

  const events: TimelineEvent[] = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i] as { time?: unknown; action?: unknown };
    const time = typeof e?.time === 'number' ? e.time : Number(e?.time);
    const action = typeof e?.action === 'string' ? e.action.trim().toUpperCase().replace(/\s+/g, '_') : '';
    if (!Number.isFinite(time) || time < 0) {
      return { status: 'error', message: `Entry ${i + 1}: "time" must be a non-negative number of seconds.` };
    }
    if (!MOVEMENT_ACTIONS.includes(action as MovementAction)) {
      return { status: 'error', message: `Entry ${i + 1}: unknown action "${String(e?.action)}". Use ${MOVEMENT_ACTIONS.join(', ')}.` };
    }
    events.push({ time, action: action as MovementAction });
  }
  events.sort((a, b) => a.time - b.time);
  return { status: 'ok', events };
}

export async function loadTimeline(url = TIMELINE_URL): Promise<TimelineLoadResult> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (res.status === 404) return { status: 'empty' };
    if (!res.ok) return { status: 'error', message: `Could not load ${url} (HTTP ${res.status}).` };
    const text = await res.text();
    if (text.trim() === '') return { status: 'empty' };
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { status: 'error', message: `${url} is not valid JSON.` };
    }
    return parseTimeline(json);
  } catch (err) {
    return { status: 'error', message: `Could not load timeline: ${(err as Error).message}` };
  }
}

export interface InstructionState {
  /** Active instruction, or null before the first event. */
  current: TimelineEvent | null;
  next: TimelineEvent | null;
  /** Seconds until `next` starts (null if none). */
  secondsToNext: number | null;
  /** 0..1 progress through the current instruction (until the next event). */
  progress: number;
}

/** Binary search: the last event whose time <= t. */
export function getInstructionAt(events: TimelineEvent[], t: number): InstructionState {
  let lo = 0;
  let hi = events.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].time <= t) {
      idx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const current = idx >= 0 ? events[idx] : null;
  const next = idx + 1 < events.length ? events[idx + 1] : null;
  const secondsToNext = next ? Math.max(0, next.time - t) : null;
  let progress = 0;
  if (current && next) progress = Math.min(1, Math.max(0, (t - current.time) / (next.time - current.time)));
  return { current, next, secondsToNext, progress };
}

/**
 * Build a timeline from recorded cue taps. Each "down" cue produces DOWN at the tap
 * and HOLD_DOWN once the movement time has elapsed; likewise for "up".
 */
export function buildTimelineFromCues(
  cues: { time: number; dir: 'down' | 'up' }[],
  movementSec: number,
  offsetSec: number,
): TimelineEvent[] {
  const sorted = [...cues].map((c) => ({ ...c, time: Math.max(0, c.time - offsetSec) })).sort((a, b) => a.time - b.time);
  const events: TimelineEvent[] = [];
  sorted.forEach((cue, i) => {
    const nextTime = sorted[i + 1]?.time ?? Infinity;
    const move: MovementAction = cue.dir === 'down' ? 'DOWN' : 'UP';
    const hold: MovementAction = cue.dir === 'down' ? 'HOLD_DOWN' : 'HOLD_UP';
    events.push({ time: round2(cue.time), action: move });
    const holdAt = cue.time + movementSec;
    if (holdAt < nextTime) events.push({ time: round2(holdAt), action: hold });
  });
  return events;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
