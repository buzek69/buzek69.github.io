import { useEffect, useState, useSyncExternalStore } from 'react';
import { useEngine } from '../hooks/useEngine';
import { useTimeline } from '../hooks/useTimeline';
import { getEngine, readRecoveredDraft, discardRecoveredDraft, type WorkoutDraft } from '../services/timerService';
import { getAudio } from '../services/audioService';
import { getStoreState } from '../services/workoutStore';
import MovementIndicator from '../components/Trainer/MovementIndicator';
import RestCountdown from '../components/Trainer/RestCountdown';
import ReviewScreen from '../components/Trainer/ReviewScreen';
import { SongMissingBanner, useSongPicker } from '../components/Trainer/SongPicker';
import { useWorkouts } from '../hooks/useWorkouts';
import TrainTogether, { useRoom } from '../components/Trainer/TrainTogether';
import { getRoomState, isFollowingRoom, roomsAvailable, startTogether, togglePauseTogether } from '../services/roomService';
import { bestOn, challengeFor, challengesDone, dayStreak } from '../services/motivationService';
import RecordChase from '../components/Trainer/RecordChase';
import { primeChime } from '../utils/chime';
import { formatDuration, formatDateLabel, todayKey } from '../utils/time';

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
}

/** START: for the whole room when in one, else just here. */
function startAction(): void {
  primeChime();
  if (getRoomState().status === 'in-room') {
    if (getRoomState().target?.kind !== 'countdown') void startTogether();
  } else void getEngine().start();
}

/** PAUSE / RESUME: for the whole room while following one. */
function pauseAction(): void {
  if (isFollowingRoom()) void togglePauseTogether();
  else void getEngine().togglePause();
}

/** Remove focus from a clicked control so Enter/Space never re-trigger it. */
const blurActive = () => (document.activeElement as HTMLElement | null)?.blur?.();

export default function TrainerPage() {
  const engine = getEngine();
  const s = useEngine();
  const audio = getAudio();
  const audioStatus = useSyncExternalStore(audio.subscribe, () => audio.status);
  const { timeline } = useTimeline();
  const [savedNotice, setSavedNotice] = useState(false);
  const [recovered, setRecovered] = useState<WorkoutDraft | null>(null);
  const errorPicker = useSongPicker();
  const { workouts, loaded } = useWorkouts();

  const active = s.phase === 'song' || s.phase === 'rest';
  const room = useRoom();
  const inRoom = room.status === 'in-room';
  const countdown = inRoom && !active && room.target?.kind === 'countdown' ? room.target.inMs : null;
  // Following a room whose song plays, but this browser blocked playback: the button joins in.
  const needsTap = room.following && s.paused && room.target != null && room.target.kind !== 'countdown' && !room.target.paused;

  // Offer to recover a workout interrupted by a refresh / closed browser.
  useEffect(() => {
    if (engine.getSnapshot().phase !== 'idle') return;
    const d = readRecoveredDraft();
    if (!d) return;
    if (getStoreState().workouts.some((w) => w.id === d.id)) {
      discardRecoveredDraft(); // already saved
      return;
    }
    setRecovered(d);
  }, [engine]);

  // Keyboard: Enter = FAIL (active workout), Space = START / PAUSE / RESUME.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (isTypingTarget(e.target)) return;
      const phase = engine.getSnapshot().phase;
      if (e.key === 'Enter') {
        if (phase === 'song' || phase === 'rest') {
          e.preventDefault();
          e.stopPropagation();
          engine.fail();
        }
      } else if (e.key === ' ' || e.code === 'Space') {
        if (phase === 'song' || phase === 'rest') {
          e.preventDefault();
          pauseAction();
        } else if (phase === 'idle') {
          e.preventDefault();
          startAction();
        }
      }
    };
    // Capture phase: runs before a focused button could turn the key into a click.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [engine]);

  if (s.phase === 'review' && s.draft) {
    return (
      <div className="page trainer">
        <ReviewScreen key={s.draft.id} draft={s.draft} onDone={(saved) => {
          engine.reset();
          setSavedNotice(saved);
        }} />
      </div>
    );
  }

  const record = workouts.reduce((m, w) => Math.max(m, w.exerciseTimeSec), 0);
  const beatRecord = active && record > 0 && s.exerciseTimeSec > record;
  const songPct = s.songDuration > 0 ? (s.songPosition / s.songDuration) * 100 : 0;

  return (
    <div className="page trainer">
      {recovered && s.phase === 'idle' && (
        <div className="banner warn">
          <div>
            <strong>Unfinished workout found.</strong> A session from {formatDateLabel(recovered.date)} at {recovered.startTime} was
            interrupted ({formatDuration(recovered.exerciseTimeSec)} exercise time).
          </div>
          <div className="row gap">
            <button className="btn primary" onClick={() => { engine.restoreDraft(recovered); setRecovered(null); }}>Review &amp; save</button>
            <button className="btn ghost" onClick={() => { discardRecoveredDraft(); setRecovered(null); }}>Discard</button>
          </div>
        </div>
      )}
      {savedNotice && s.phase === 'idle' && (
        <div className="banner ok">
          <div>Workout saved. See it in <a href="#/history">History</a> or <a href="#/progress">Progress</a>.</div>
          <button className="btn ghost icon" onClick={() => setSavedNotice(false)} aria-label="Dismiss">✕</button>
        </div>
      )}
      {audioStatus === 'missing' && !active && <SongMissingBanner />}
      {audioStatus === 'error' && (
        <div className="banner error">
          <div>
            <strong>Audio problem.</strong> {audio.errorMessage}
            {errorPicker.error && <p className="error-text small">{errorPicker.error}</p>}
          </div>
          <div className="row gap">
            <button className="btn" onClick={() => audio.retry()}>Retry</button>
            {!active && <button className="btn" onClick={errorPicker.open}>Choose song file</button>}
          </div>
          {errorPicker.input}
        </div>
      )}
      {s.message && (
        <div className="banner warn">
          <div>{s.message}</div>
          <button className="btn ghost icon" onClick={() => engine.clearMessage()} aria-label="Dismiss">✕</button>
        </div>
      )}

      {s.phase === 'idle' && loaded && <StreakBadge workouts={workouts} />}

      <section className={`clock ${s.phase === 'rest' ? 'resting' : ''} ${beatRecord ? 'gold' : ''}`} aria-label="Song time">
        <div className="clock-time mono">{formatDuration(s.songPosition)}</div>
        <div className="bar clock-bar"><span style={{ width: `${songPct}%` }} /></div>
        <div className="clock-meta muted">
          <span>of <span className="mono">{s.songDuration ? formatDuration(s.songDuration) : '--:--'}</span></span>
          {active && <span>Round {s.round}</span>}
          {active && <span>{s.completedSongs} done</span>}
        </div>
      </section>

      {loaded && <RecordChase workouts={workouts} exerciseSec={s.exerciseTimeSec} active={active} />}

      <section className="stage">
        {countdown != null
          ? <div className="room-countdown" role="timer" aria-live="assertive">
              <span className="eyebrow">Starting together in</span>
              <span className="mono">{Math.ceil(countdown / 1000)}</span>
            </div>
          : s.phase === 'rest'
          ? <RestCountdown remaining={s.restRemaining} duration={s.restDuration} nextRound={s.round} paused={s.paused} />
          : <MovementIndicator timeline={timeline} position={s.songPosition} paused={s.paused} idle={s.phase === 'idle'} />}
      </section>

      <div className="controls">
        {!active ? (
          <button className="btn start xl" onClick={() => { blurActive(); setSavedNotice(false); startAction(); }}
            disabled={audioStatus !== 'ready' || countdown != null}>
            {audioStatus === 'loading' ? 'Loading audio...' : audioStatus === 'missing' ? 'Choose a song first'
              : countdown != null ? 'Get ready...' : inRoom ? 'START FOR EVERYONE' : 'START'}
          </button>
        ) : (
          <>
            <button className="btn pause xl" onClick={() => { blurActive(); pauseAction(); }}>
              {needsTap ? 'PLAY' : s.paused ? 'RESUME' : 'PAUSE'}
            </button>
            <button className="btn fail xl" onClick={() => { blurActive(); engine.fail(); }}>FAIL</button>
          </>
        )}
      </div>
      <p className="hint muted small">
        {active ? <>Press <kbd>Enter</kbd> for FAIL · <kbd>Space</kbd> to pause/resume</> : <>Press <kbd>Space</kbd> to start</>}
      </p>

      <div className="settings-row">
        <RestSetting value={s.restDuration} disabled={active} onChange={(v) => engine.setRestDuration(v)} />
      </div>

      {roomsAvailable && <TrainTogether songLen={s.songDuration} />}

    </div>
  );
}

function RestSetting({ value, disabled, onChange }: { value: number; disabled: boolean; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    if (Number.isFinite(n) && n >= 0 && n <= 3600) onChange(Math.round(n));
    else setText(String(value));
  };
  return (
    <div className="rest-setting">
      <span className="eyebrow">Rest between songs</span>
      <div className="row gap-sm">
        <button className="btn ghost icon" disabled={disabled || value <= 0} onClick={() => onChange(Math.max(0, value - 15))} aria-label="Decrease rest by 15 seconds">−</button>
        <label className="sr-only" htmlFor="rest-input">Rest seconds</label>
        <input id="rest-input" className="rest-input mono" type="number" min={0} max={3600} step={5} value={text} disabled={disabled}
          onChange={(e) => setText(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        <span className="muted">s</span>
        <button className="btn ghost icon" disabled={disabled || value >= 3600} onClick={() => onChange(Math.min(3600, value + 15))} aria-label="Increase rest by 15 seconds">+</button>
      </div>
      {disabled && <span className="muted small">Locked during a workout</span>}
    </div>
  );
}

function StreakBadge({ workouts }: { workouts: Parameters<typeof dayStreak>[0] }) {
  const today = todayKey();
  const { current, longest, doneToday, rescue, rescuedToday } = dayStreak(workouts, today);
  const challenge = challengeFor(workouts, today);
  const todayBest = bestOn(workouts, today);
  const done = challengesDone(workouts);

  let streak;
  if (rescue) {
    const left = Math.max(0, Math.ceil(rescue.target - rescue.todayBest));
    streak = (
      <div className="streak rescue">
        <span className="streak-flame" aria-hidden>💔</span>
        <strong>Your {rescue.lost}-day streak broke yesterday</strong>
        <span className="streak-sub">
          Win it back today: reach <span className="mono">{formatDuration(rescue.target)}</span>
          {rescue.todayBest > 0 && <> (<span className="mono">{formatDuration(left)}</span> more than today's best)</>}
        </span>
      </div>
    );
  } else {
    const text = current === 0 ? 'Start a streak today' : `${current} day${current === 1 ? '' : 's'} in a row`;
    const sub = rescuedToday ? 'Streak won back!'
      : current === 0 ? (longest > 0 ? `Best: ${longest} day${longest === 1 ? '' : 's'}` : '')
        : doneToday ? (current >= longest ? 'Your best streak yet!' : `Best: ${longest} days`)
          : 'Train today to keep it going';
    streak = (
      <div className={`streak ${current > 0 ? 'on' : ''} ${current > 0 && !doneToday ? 'pending' : ''}`}>
        <span className="streak-flame" aria-hidden>{current > 0 ? '🔥' : '💤'}</span>
        <strong>{text}</strong>
        {sub && <span className="streak-sub">{sub}</span>}
      </div>
    );
  }

  const showChallenge = challenge && challenge.kind !== 'rescue';
  const challengeMet = !!challenge && todayBest >= challenge.target;
  return (
    <div className="motivation">
      {streak}
      {showChallenge && (
        <div className={`challenge ${challengeMet ? 'done' : ''}`}>
          <span className="streak-flame" aria-hidden>{challengeMet ? '✅' : '🎯'}</span>
          <span>
            <span className="eyebrow">Today's challenge</span>
            <strong>{challenge.title}</strong>
            <span className="streak-sub"> · reach <span className="mono">{formatDuration(challenge.target)}</span></span>
          </span>
          {done > 0 && <span className="challenge-count" title="Daily challenges completed">🏅 {done}</span>}
        </div>
      )}
    </div>
  );
}
