import { useState } from 'react';
import type { WorkoutDraft } from '../../services/timerService';
import { saveWorkout } from '../../services/workoutStore';
import { refreshDriveFromClick } from '../../services/driveSyncService';
import { formatDateLabel, formatDuration, formatDurationLong } from '../../utils/time';

export default function ReviewScreen({ draft, onDone }: { draft: WorkoutDraft; onDone: (saved: boolean) => void }) {
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (saving) return;
    refreshDriveFromClick(); // must run before any await: may open Google's sign-in popup
    setSaving(true);
    setError(null);
    try {
      await saveWorkout({
        id: draft.id, // stable id -> repeated saves overwrite instead of duplicating
        exercise: 'bsu',
        date: draft.date,
        startTime: draft.startTime,
        exerciseTimeSec: draft.exerciseTimeSec,
        completedSongs: draft.completedSongs,
        finalSongSec: draft.finalSongSec,
        sessionDurationSec: draft.sessionDurationSec,
        restDurationSec: draft.restDurationSec,
        notes: notes.trim(),
        source: 'tracked',
      });
      onDone(true);
    } catch (err) {
      setError(`Could not save: ${(err as Error).message}`);
      setSaving(false);
    }
  };

  const discard = () => {
    if (window.confirm('Discard this workout? It will not be saved.')) onDone(false);
  };

  return (
    <section className="card review">
      <div className="review-head">
        <div>
          <div className="eyebrow">{draft.recovered ? 'Recovered after an interruption' : 'Workout finished'}</div>
          <h2>Review your workout</h2>
          <p className="muted">{formatDateLabel(draft.date, 'long')} · started {draft.startTime}</p>
        </div>
      </div>

      <div className="review-hero">
        <div className="eyebrow">Total exercise time</div>
        <div className="hero-number mono">{formatDuration(draft.exerciseTimeSec)}</div>
        <div className="muted">{formatDurationLong(draft.exerciseTimeSec)}</div>
      </div>

      <dl className="stat-grid">
        <div><dt>Completed songs</dt><dd>{draft.completedSongs}</dd></div>
        <div><dt>Final unfinished song</dt><dd className="mono">{formatDuration(draft.finalSongSec)}</dd></div>
        <div><dt>Session duration</dt><dd className="mono">{formatDuration(draft.sessionDurationSec)}</dd></div>
        <div><dt>Rest between songs</dt><dd className="mono">{formatDuration(draft.restDurationSec)}</dd></div>
      </dl>

      <label className="field">
        <span>Notes (optional)</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="How did it feel? Push-ups, squats, form notes..." maxLength={2000} />
      </label>

      {error && <p className="error-text">{error}</p>}

      <div className="row gap">
        <button className="btn primary lg" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save workout'}</button>
        <button className="btn ghost lg" onClick={discard} disabled={saving}>Discard</button>
      </div>
    </section>
  );
}
