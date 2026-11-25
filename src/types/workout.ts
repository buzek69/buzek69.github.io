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
  source: WorkoutSource;
  createdAt: string;
  updatedAt: string;
}

export type WorkoutInput = Omit<Workout, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
  createdAt?: string;
};
