import { getAudio, type AudioService } from './audioService';
import { newId, toLocalDateKey, toLocalTime } from '../utils/time';
import type { RoomTarget } from './roomSchedule';

export type Phase = 'idle' | 'song' | 'rest' | 'review';

/** The result of a finished (failed) session, shown for confirmation before saving. */
export interface WorkoutDraft {
  id: string;
  date: string;
  startTime: string;
  exerciseTimeSec: number;
  completedSongs: number;
  finalSongSec: number;
  sessionDurationSec: number;
  restDurationSec: number;
  /** True when restored after a page refresh / crash. */
  recovered?: boolean;
}

export interface EngineSnapshot {
  phase: Phase;
  paused: boolean;
  /** 1-based number of the song currently being played (or next song during rest). */
  round: number;
  completedSongs: number;
  songPosition: number;
  songDuration: number;
  restRemaining: number;
  restDuration: number;
  exerciseTimeSec: number;
  message: string | null;
  draft: WorkoutDraft | null;
}

/**
 * Exercise time = full length of every completed song + elapsed part of the
 * unfinished one. Rest never counts.
 */
export function computeExerciseTime(completedSongsSec: number, phase: Phase, songPosition: number): number {
  return completedSongsSec + (phase === 'song' ? Math.max(0, songPosition) : 0);
}

const REST_KEY = 'bsu.restDurationSec';
const RECOVERY_KEY = 'bsu.activeSession';
export const DEFAULT_REST_SEC = 60;
const TICK_MS = 50;
const ACTION_DEBOUNCE_MS = 350;
/** Train together: seek when the song is further than this from the shared timeline. */
const SYNC_DRIFT_SEC = 0.25;
/** Train together: after blocked playback, retry at most this often (a tap retries at once). */
const SYNC_RETRY_MS = 3000;

function readRest(): number {
  try {
    const raw = localStorage.getItem(REST_KEY);
    const v = Number(raw);
    return raw !== null && Number.isFinite(v) && v >= 0 && v <= 3600 ? v : DEFAULT_REST_SEC;
  } catch {
    return DEFAULT_REST_SEC;
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Workout state machine: idle -> song -> rest -> song -> ... -> (FAIL) review -> idle.
 * Song timing comes from the audio element; rest timing from performance.now()
 * deadlines (no accumulating intervals, so no drift).
 */
export class WorkoutEngine {
  private audio: AudioService;
  private listeners = new Set<() => void>();
  private snapshot: EngineSnapshot;
  private timer: ReturnType<typeof setInterval> | null = null;

  private phase: Phase = 'idle';
  private paused = false;
  private sessionId = '';
  private startedAt: Date | null = null;
  private completedSongs = 0;
  private completedSongsSec = 0;
  private restDurationSec = readRest();
  private restEndsAt = 0;
  private restRemainingMs = 0;
  private message: string | null = null;
  private draft: WorkoutDraft | null = null;
  private busy = false;
  private lastActionAt = -Infinity;
  private lastPersist = 0;
  /** Rest length of the shared room plan while following one (else the user's setting). */
  private restOverride: number | null = null;
  private blockedAt = -Infinity;

  constructor(audio: AudioService = getAudio()) {
    this.audio = audio;
    this.snapshot = this.buildSnapshot();
    const el = audio.el;
    el.addEventListener('ended', () => this.handleSongEnded());
    // Keep the engine in sync if the OS / headset / media keys pause or play the audio.
    el.addEventListener('pause', () => {
      if (this.phase === 'song' && !this.paused && !this.busy && !this.isAtEnd()) {
        this.paused = true;
        this.persist(true);
        this.emit();
      }
    });
    el.addEventListener('play', () => {
      if (this.phase === 'song' && this.paused && !this.busy) {
        this.paused = false;
        this.message = null;
        this.emit();
      }
    });
    el.addEventListener('error', () => {
      if (this.phase === 'song') {
        this.paused = true;
        this.message = audio.errorMessage || 'Audio playback failed.';
      }
      this.emit();
    });
    audio.subscribe(() => this.emit());
  }

  // ---- subscription (for useSyncExternalStore) ----
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): EngineSnapshot => this.snapshot;

  /** Id of the current (or last) workout; becomes the saved workout's id. */
  get sessionKey(): string {
    return this.sessionId;
  }

  get isActive(): boolean {
    return this.phase === 'song' || this.phase === 'rest';
  }

  // ---- settings ----
  setRestDuration(sec: number): void {
    if (this.isActive) return; // locked while a workout runs
    if (!Number.isFinite(sec) || sec < 0) return;
    this.restDurationSec = Math.min(3600, Math.round(sec));
    try {
      localStorage.setItem(REST_KEY, String(this.restDurationSec));
    } catch {
      /* ignore */
    }
    this.emit();
  }

  private get restSec(): number {
    return this.restOverride ?? this.restDurationSec;
  }

  // ---- controls ----
  async start(): Promise<void> {
    if (this.phase !== 'idle' || this.busy || !this.debounce()) return;
    if (this.audio.status !== 'ready') {
      this.message = this.audio.status === 'error' ? this.audio.errorMessage
        : this.audio.status === 'missing' ? 'Choose your song file first.'
          : 'Audio is still loading...';
      this.emit();
      return;
    }
    this.sessionId = newId();
    this.startedAt = new Date();
    this.completedSongs = 0;
    this.completedSongsSec = 0;
    this.restOverride = null;
    this.paused = false;
    this.message = null;
    this.draft = null;
    this.phase = 'song';
    this.startTicking();
    await this.playSong(0);
  }

  async togglePause(): Promise<void> {
    if (!this.isActive || this.busy || !this.debounce()) return;
    if (this.paused) await this.resume();
    else this.pause();
  }

  pause(): void {
    if (!this.isActive || this.paused) return;
    this.paused = true;
    if (this.phase === 'song') this.audio.pause();
    else this.restRemainingMs = Math.max(0, this.restEndsAt - performance.now());
    this.persist(true);
    this.emit();
  }

  async resume(): Promise<void> {
    if (!this.isActive || !this.paused) return;
    this.message = null;
    if (this.phase === 'rest') {
      this.restEndsAt = performance.now() + this.restRemainingMs;
      this.paused = false;
      this.emit();
      return;
    }
    this.busy = true;
    try {
      await this.audio.resume();
      this.paused = false;
    } catch (err) {
      this.message = `Could not resume audio: ${(err as Error).message}`;
    } finally {
      this.busy = false;
      this.emit();
    }
  }

  /** Stop the workout and produce the draft for confirmation. */
  fail(): void {
    if (!this.isActive || !this.debounce()) return;
    const position = this.phase === 'song' ? this.audio.currentTime : 0;
    const exercise = computeExerciseTime(this.completedSongsSec, this.phase, position);
    this.audio.pause();
    this.stopTicking();
    const started = this.startedAt ?? new Date();
    this.draft = {
      id: this.sessionId,
      date: toLocalDateKey(started),
      startTime: toLocalTime(started),
      exerciseTimeSec: round1(exercise),
      completedSongs: this.completedSongs,
      finalSongSec: round1(this.phase === 'song' ? position : 0),
      sessionDurationSec: Math.round((Date.now() - started.getTime()) / 1000),
      restDurationSec: this.restSec,
    };
    this.phase = 'review';
    this.paused = false;
    this.message = null;
    this.persist(true);
    this.emit();
  }

  /** Leave the review screen (after saving or discarding). */
  reset(): void {
    if (this.isActive) return;
    this.phase = 'idle';
    this.draft = null;
    this.message = null;
    this.startedAt = null;
    this.restOverride = null;
    discardRecoveredDraft();
    try {
      this.audio.el.currentTime = 0;
    } catch {
      /* ignore */
    }
    this.emit();
  }

  /** Restore an interrupted session (page refresh / closed tab) into the review screen. */
  restoreDraft(draft: WorkoutDraft): void {
    if (this.phase !== 'idle') return;
    this.draft = { ...draft, recovered: true };
    this.sessionId = draft.id;
    this.phase = 'review';
    this.emit();
  }

  /**
   * Train together: move to where the shared room timeline says everyone is.
   * Called a few times a second by roomService. Starts the workout when idle;
   * `fromTap` = called inside a click, so blocked playback may be retried at once.
   * Returns false when the workout could not start (no song file yet).
   */
  syncTo(t: RoomTarget, restSec: number, fromTap = false): boolean {
    if (t.kind === 'countdown' || this.phase === 'review' || this.busy) return this.phase !== 'review';
    if (this.phase === 'idle') {
      if (this.audio.status !== 'ready') {
        this.message = this.audio.status === 'missing' ? 'Choose your song file first.' : 'Audio is still loading...';
        this.emit();
        return false;
      }
      this.sessionId = newId();
      this.startedAt = new Date();
      this.completedSongs = 0;
      this.completedSongsSec = 0;
      this.draft = null;
      this.message = null;
      this.blockedAt = -Infinity;
      this.startTicking();
    }
    this.restOverride = restSec;
    const done = t.round - 1;
    if (done !== this.completedSongs) {
      this.completedSongs = done;
      this.completedSongsSec = done * this.audio.duration;
    }

    if (t.kind === 'rest') {
      this.phase = 'rest'; // before pausing the audio, so its 'pause' event is ignored
      if (!this.audio.el.paused) this.audio.pause();
      this.paused = t.paused;
      this.restRemainingMs = t.remainingMs;
      this.restEndsAt = performance.now() + t.remainingMs;
      this.emit();
      return true;
    }

    const el = this.audio.el;
    if (t.paused) {
      this.phase = 'song';
      this.paused = true;
      if (!el.paused) this.audio.pause();
      if (Math.abs(el.currentTime - t.position) > SYNC_DRIFT_SEC) el.currentTime = t.position;
      this.emit();
      return true;
    }
    if (this.phase === 'song' && !this.paused && !el.paused) {
      if (Math.abs(el.currentTime - t.position) > SYNC_DRIFT_SEC) el.currentTime = t.position;
      return true;
    }
    // Should be playing but isn't (just started, came out of rest or a pause, or playback was blocked).
    const now = performance.now();
    if (!fromTap && now - this.blockedAt < SYNC_RETRY_MS) return true;
    this.phase = 'song';
    this.blockedAt = now;
    void this.playSong(t.position).then(() => {
      if (!this.paused) this.blockedAt = -Infinity;
      else if (this.message) this.message = 'Your browser blocked the song. Tap PLAY to join in.';
      this.emit();
    });
    return true;
  }

  clearMessage(): void {
    this.message = null;
    this.emit();
  }

  // ---- internals ----
  private debounce(): boolean {
    const now = performance.now();
    if (now - this.lastActionAt < ACTION_DEBOUNCE_MS) return false;
    this.lastActionAt = now;
    return true;
  }

  private isAtEnd(): boolean {
    const el = this.audio.el;
    return el.ended || (this.audio.duration > 0 && el.currentTime >= this.audio.duration - 0.05);
  }

  private async playSong(from: number): Promise<void> {
    this.busy = true;
    try {
      await this.audio.playFrom(from);
      this.paused = false;
    } catch (err) {
      // FAIL pressed while play() was pending - the abort is expected.
      if (this.phase !== 'song') return;
      // Autoplay blocked or file error: hold position, let the user press RESUME.
      this.paused = true;
      this.message = this.audio.status === 'error'
        ? this.audio.errorMessage
        : `Playback was blocked (${(err as Error).message}). Press RESUME to continue.`;
    } finally {
      this.busy = false;
      this.emit();
    }
  }

  private handleSongEnded(): void {
    if (this.phase !== 'song') return;
    this.completedSongs += 1;
    this.completedSongsSec += this.audio.duration;
    if (this.restSec <= 0) {
      void this.playSong(0);
      return;
    }
    this.phase = 'rest';
    this.paused = false;
    this.restEndsAt = performance.now() + this.restSec * 1000;
    this.persist(true);
    this.emit();
  }

  private tick = (): void => {
    if (this.phase === 'song' && !this.paused && !this.busy && this.audio.el.ended) {
      this.handleSongEnded(); // safety net if 'ended' was missed
    }
    if (this.phase === 'rest' && !this.paused && performance.now() >= this.restEndsAt) {
      this.phase = 'song';
      void this.playSong(0);
    }
    this.persist(false);
    this.emit();
  };

  private startTicking(): void {
    this.stopTicking();
    this.timer = setInterval(this.tick, TICK_MS);
  }

  private stopTicking(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private buildSnapshot(): EngineSnapshot {
    const songPosition = this.phase === 'song' ? this.audio.currentTime : 0;
    const restRemaining = this.phase === 'rest'
      ? (this.paused ? this.restRemainingMs : Math.max(0, this.restEndsAt - performance.now())) / 1000
      : 0;
    return {
      phase: this.phase,
      paused: this.paused,
      round: this.completedSongs + 1,
      completedSongs: this.completedSongs,
      songPosition,
      songDuration: this.audio.duration,
      restRemaining,
      restDuration: this.restSec,
      exerciseTimeSec: this.phase === 'review' && this.draft
        ? this.draft.exerciseTimeSec
        : computeExerciseTime(this.completedSongsSec, this.phase, songPosition),
      message: this.message,
      draft: this.draft,
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    this.listeners.forEach((l) => l());
  }

  /** Write a recovery snapshot so a refresh/crash never loses a workout. */
  private persist(force: boolean): void {
    const now = Date.now();
    if (!force && now - this.lastPersist < 1000) return;
    this.lastPersist = now;
    let draft: WorkoutDraft;
    if (this.draft) draft = this.draft;
    else if (this.startedAt) {
      const started = this.startedAt;
      const position = this.phase === 'song' ? this.audio.currentTime : 0;
      draft = {
        id: this.sessionId,
        date: toLocalDateKey(started),
        startTime: toLocalTime(started),
        exerciseTimeSec: round1(computeExerciseTime(this.completedSongsSec, this.phase, position)),
        completedSongs: this.completedSongs,
        finalSongSec: round1(position),
        sessionDurationSec: Math.round((now - started.getTime()) / 1000),
        restDurationSec: this.restSec,
      };
    } else return;
    try {
      localStorage.setItem(RECOVERY_KEY, JSON.stringify(draft));
    } catch {
      /* storage full / blocked - non-fatal */
    }
  }
}

/** A session that was interrupted by a refresh or closed tab, if any. */
export function readRecoveredDraft(): WorkoutDraft | null {
  try {
    const raw = localStorage.getItem(RECOVERY_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as WorkoutDraft;
    if (!d || typeof d.id !== 'string' || typeof d.exerciseTimeSec !== 'number') return null;
    return d;
  } catch {
    return null;
  }
}

export function discardRecoveredDraft(): void {
  try {
    localStorage.removeItem(RECOVERY_KEY);
  } catch {
    /* ignore */
  }
}

let engine: WorkoutEngine | null = null;
/** Singleton - the workout keeps running while the user browses other pages. */
export function getEngine(): WorkoutEngine {
  if (!engine) engine = new WorkoutEngine();
  return engine;
}
