import { useMemo, useState } from 'react';
import { useWorkouts } from '../../hooks/useWorkouts';
import { achievementsOf } from '../../services/motivationService';
import ResultImage from '../common/ResultImage';
import type { WorkoutDraft } from '../../services/timerService';
import { saveWorkout } from '../../services/workoutStore';
import { refreshDriveFromClick } from '../../services/driveSyncService';
import PartnerPicker from '../common/PartnerPicker';
import { roomPartners } from '../../services/roomService';
import WorkoutExtras, { parseSleep, type Extras } from '../common/WorkoutExtras';
import { formatDateLabel, formatDuration, formatDurationLong } from '../../utils/time';

export default function ReviewScreen({ draft, onDone }: { draft: WorkoutDraft; onDone: (saved: boolean) => void }) {
  const [notes, setNotes] = useState('');
  const [extras, setExtras] = useState<Extras>({});
  const [sleepText, setSleepText] = useState('');
  const [partners, setPartners] = useState<string[]>(() => roomPartners(draft.id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showImage, setShowImage] = useState(false);
  const { workouts } = useWorkouts();
  const cardWorkout = useMemo(() => ({ ...draft, partners: partners.length ? partners : undefined }), [draft, partners]);
  const won = useMemo(() => achievementsOf(workouts, draft), [workouts, draft]);

  const save = async () => {
    if (saving) return;
    const sleepHours = parseSleep(sleepText);
    if (sleepHours === null) {
      setError('Sleep must be a number of hours, like 7 or 7.5.');
      return;
    }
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
        ...extras,
        sleepHours,
        partners: partners.length ? partners : undefined,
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

      {(won.record || won.challengeDone || won.streakRescued) && (
        <ul className="achievements">
          {won.record && <li className="gold">🏆 <strong>New record!</strong> {formatDuration(won.recordBy)} more than your best ({formatDuration(won.previousRecord)})</li>}
          {won.streakRescued && <li>🔥 <strong>Streak won back:</strong> {won.streak} days</li>}
          {won.challenge && won.challengeDone && <li>✅ <strong>Challenge done:</strong> {won.challenge.title}</li>}
        </ul>
      )}
      {!won.record && won.previousRecord > 0 && (
        <p className="muted small center">Record: <span className="mono">{formatDuration(won.previousRecord)}</span>
          {' '}({formatDuration(Math.max(0, won.previousRecord - draft.exerciseTimeSec))} away)</p>
      )}

      <dl className="stat-grid">
        <div><dt>Completed songs</dt><dd>{draft.completedSongs}</dd></div>
        <div><dt>Final unfinished song</dt><dd className="mono">{formatDuration(draft.finalSongSec)}</dd></div>
        <div><dt>Session duration</dt><dd className="mono">{formatDuration(draft.sessionDurationSec)}</dd></div>
        <div><dt>Rest between songs</dt><dd className="mono">{formatDuration(draft.restDurationSec)}</dd></div>
      </dl>

      <h3 className="extras-title">How was it? <em className="muted small">optional, powers the Insights</em></h3>
      <div className="extras">
        <PartnerPicker value={partners} onChange={setPartners} />
      </div>
      <WorkoutExtras value={extras} sleepText={sleepText} onChange={setExtras} onSleepText={setSleepText} />

      <label className="field">
        <span>Notes (optional)</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="Anything else? Push-ups or squats, form, food..." maxLength={2000} />
      </label>

      <div className="result-toggle">
        <button type="button" className="btn ghost" onClick={() => setShowImage((v) => !v)} aria-expanded={showImage}>
          📸 {showImage ? 'Hide result image' : 'Result image (photo + your time)'}
        </button>
        {showImage && <ResultImage workouts={workouts} workout={cardWorkout} />}
      </div>

      {error && <p className="error-text">{error}</p>}

      <div className="row gap">
        <button className="btn primary lg" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save workout'}</button>
        <button className="btn ghost lg" onClick={discard} disabled={saving}>Discard</button>
      </div>
    </section>
  );
}
