import { useEffect, useMemo, useRef, useState } from 'react';
import type { Workout } from '../../types/workout';
import { milestones, type Milestone } from '../../services/motivationService';
import { playChime } from '../../utils/chime';
import { formatDuration, todayKey } from '../../utils/time';

const CONFETTI = 36;
const COLORS = ['#f5a524', '#3ddc97', '#3987e5', '#e5484d', '#fab219'];

/**
 * During a workout: the next time to beat (last workout, average, today's challenge, record)
 * with a progress bar, and a celebration each time one is passed.
 */
export default function RecordChase({ workouts, exerciseSec, active }: { workouts: Workout[]; exerciseSec: number; active: boolean }) {
  // Saved workouts don't change while a workout runs, so this is fixed for the workout.
  const list = useMemo(() => milestones(workouts, todayKey()), [workouts]);
  const passedRef = useRef(-1);
  const [celebrate, setCelebrate] = useState<{ ms: Milestone; id: number } | null>(null);
  const record = list.find((m) => m.key === 'record');

  // Milestones already behind when the workout (or this view) starts get no celebration.
  useEffect(() => {
    passedRef.current = list.filter((m) => m.sec < exerciseSec).length - 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, active]);

  useEffect(() => {
    if (!active) return;
    let newest: Milestone | null = null;
    while (passedRef.current + 1 < list.length && exerciseSec > list[passedRef.current + 1].sec) {
      passedRef.current += 1;
      newest = list[passedRef.current];
    }
    if (newest) {
      setCelebrate({ ms: newest, id: Date.now() });
      playChime(newest.key === 'record');
    }
  }, [exerciseSec, active, list]);

  useEffect(() => {
    if (!celebrate) return;
    const t = setTimeout(() => setCelebrate(null), celebrate.ms.key === 'record' ? 4600 : 2900);
    return () => clearTimeout(t);
  }, [celebrate]);

  if (!active || list.length === 0) return null;
  const next = list.find((m) => m.sec >= exerciseSec);
  const prevSec = [...list].reverse().find((m) => m.sec < exerciseSec)?.sec ?? 0;
  const beatRecord = !!record && exerciseSec > record.sec;
  const big = celebrate?.ms.key === 'record';

  return (
    <>
      <div className={`chase ${beatRecord ? 'gold' : ''}`} aria-live="polite">
        {beatRecord ? (
          <span className="chase-text"><strong>🏆 NEW RECORD</strong> <span className="mono">+{formatDuration(exerciseSec - record!.sec)}</span></span>
        ) : next ? (
          <>
            <span className="chase-text">
              <span className="muted">Next: </span><strong>{next.label}</strong>{' '}
              <span className="mono">{formatDuration(next.sec)}</span>
              <span className="muted"> · </span>
              <span className="mono chase-left">{formatDuration(Math.max(0, Math.ceil(next.sec - exerciseSec)))} to go</span>
            </span>
            <span className="bar chase-bar">
              <span style={{ width: `${Math.min(100, ((exerciseSec - prevSec) / Math.max(1, next.sec - prevSec)) * 100)}%` }} />
            </span>
          </>
        ) : null}
      </div>
      {celebrate && (
        <div key={celebrate.id} className={`celebrate ${big ? 'big' : ''}`} role="status">
          {big && (
            <div className="confetti" aria-hidden>
              {Array.from({ length: CONFETTI }, (_, i) => (
                <span key={i} style={{
                  left: `${(i * 37) % 100}%`,
                  animationDelay: `${(i % 9) * 0.07}s`,
                  background: COLORS[i % COLORS.length],
                }} />
              ))}
            </div>
          )}
          <div className="celebrate-card">
            <div className="celebrate-title">
              {big ? 'NEW RECORD!'
                : celebrate.ms.key === 'challenge' ? `${celebrate.ms.label} done!`
                  : `You beat your ${celebrate.ms.label.toLowerCase()}!`}
            </div>
            <div className="celebrate-sub mono">
              {formatDuration(celebrate.ms.sec)} {big ? 'beaten. Keep going!' : 'passed'}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
