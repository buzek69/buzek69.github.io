import { FAIL_POINTS, FEELINGS, type Workout } from '../../types/workout';
import { formatDuration } from '../../utils/time';

export function SourceBadge({ source }: { source: Workout['source'] }) {
  return (
    <span className={`badge ${source}`} title={source === 'tracked' ? 'Recorded by the trainer' : 'Entered by hand'}>
      {source === 'tracked' ? 'Tracked' : 'Manual'}
    </span>
  );
}

/** Full details of one workout (used by Progress day view and History). */
export default function WorkoutDetails({ w }: { w: Workout }) {
  return (
    <div className="workout-details">
      <dl className="stat-grid compact">
        <div><dt>Exercise time</dt><dd className="mono">{formatDuration(w.exerciseTimeSec)}</dd></div>
        <div><dt>Completed songs</dt><dd>{w.completedSongs}</dd></div>
        <div><dt>Final unfinished song</dt><dd className="mono">{w.finalSongSec != null ? formatDuration(w.finalSongSec) : '–'}</dd></div>
        <div><dt>Session duration</dt><dd className="mono">{w.sessionDurationSec != null ? formatDuration(w.sessionDurationSec) : '–'}</dd></div>
        <div><dt>Rest</dt><dd className="mono">{w.restDurationSec != null ? formatDuration(w.restDurationSec) : '–'}</dd></div>
        {w.feeling != null && <div><dt>Feeling</dt><dd>{feelingText(w.feeling)}</dd></div>}
        {w.effort != null && <div><dt>Effort</dt><dd>{w.effort}/10</dd></div>}
        {w.failedAt && <div><dt>Gave out first</dt><dd>{FAIL_POINTS.find((f) => f.value === w.failedAt)?.label ?? w.failedAt}</dd></div>}
        {w.sleepHours != null && <div><dt>Sleep</dt><dd>{w.sleepHours} h</dd></div>}
        <div><dt>Source</dt><dd><SourceBadge source={w.source} /></dd></div>
      </dl>
      {w.notes ? <p className="notes">{w.notes}</p> : <p className="muted small">No description.</p>}
    </div>
  );
}

export function feelingText(v: number): string {
  const f = FEELINGS.find((x) => x.value === v);
  return f ? `${f.emoji} ${f.label}` : String(v);
}
