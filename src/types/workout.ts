/** What gave out first when the workout ended. */
export type FailPoint = 'arms' | 'chest' | 'shoulders' | 'core' | 'legs' | 'breath' | 'mind' | 'other';

export const FAIL_POINTS: { value: FailPoint; label: string }[] = [
  { value: 'arms', label: 'Arms' },
  { value: 'chest', label: 'Chest' },
  { value: 'shoulders', label: 'Shoulders' },
  { value: 'core', label: 'Core' },
  { value: 'legs', label: 'Legs' },
  { value: 'breath', label: 'Breath' },
  { value: 'mind', label: 'Head / motivation' },
  { value: 'other', label: 'Other' },
];

export const FEELINGS: { value: number; emoji: string; label: string }[] = [
  { value: 1, emoji: '😫', label: 'Awful' },
  { value: 2, emoji: '😕', label: 'Meh' },
  { value: 3, emoji: '😐', label: 'OK' },
  { value: 4, emoji: '🙂', label: 'Good' },
  { value: 5, emoji: '💪', label: 'Great' },
];

/** Where a workout record came from. */
export type WorkoutSource = 'tracked' | 'manual';

/**
 * One workout session. Tracked and manually entered workouts share this exact shape.
 * All durations are in seconds. `date` is the LOCAL calendar date (YYYY-MM-DD) –
 * never derived from a UTC timestamp, so a late-evening workout stays on its day.
 */
export interface Workout {
  id: string;
  /** Exercise/program identifier – only 'bsu' exists today (kept for future programs). */
  exercise: string;
  date: string;
  /** Local start time HH:MM, optional for manual entries. */
  startTime?: string;
  exerciseTimeSec: number;
  completedSongs: number;
  /** Elapsed part of the final, unfinished song. */
  finalSongSec?: number;
  /** Wall-clock length of the whole session including rests and pauses. */
  sessionDurationSec?: number;
  restDurationSec?: number;
  notes: string;
  /** How the workout felt overall, 1 (awful) .. 5 (great). Optional. */
  feeling?: number;
  /** Effort / RPE, 1 (very easy) .. 10 (max). Optional. */
  effort?: number;
  /** What gave out first. Optional. */
  failedAt?: FailPoint;
  /** Hours slept the night before. Optional. */
  sleepHours?: number;
  source: WorkoutSource;
  createdAt: string;
  updatedAt: string;
}

export type WorkoutInput = Omit<Workout, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
  createdAt?: string;
};
