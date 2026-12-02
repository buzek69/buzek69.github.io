import { useState, type FormEvent } from 'react';
import type { Workout } from '../../types/workout';
import { saveWorkout } from '../../services/workoutStore';
import { getAudio } from '../../services/audioService';
import PartnerPicker from '../common/PartnerPicker';
import WorkoutExtras, { extrasOf, parseSleep, type Extras } from '../common/WorkoutExtras';
import { formatDuration, isValidDateKey, parseDuration, todayKey } from '../../utils/time';

interface Props {
  existing?: Workout;
  onDone: () => void;
}

const durText = (v: number | undefined) => (v == null ? '' : formatDuration(v, { tenths: v % 1 !== 0 }));

/** Add / edit form. Manual and tracked workouts share the same fields and storage. */
export default function WorkoutForm({ existing, onDone }: Props) {
  const [date, setDate] = useState(existing?.date ?? todayKey());
  const [startTime, setStartTime] = useState(existing?.startTime ?? '');
  const [exercise, setExercise] = useState(durText(existing?.exerciseTimeSec));
  const [songs, setSongs] = useState(existing ? String(existing.completedSongs) : '');
  const [finalSong, setFinalSong] = useState(durText(existing?.finalSongSec));
  const [session, setSession] = useState(durText(existing?.sessionDurationSec));
  const [rest, setRest] = useState(durText(existing?.restDurationSec));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [extras, setExtras] = useState<Extras>(extrasOf(existing));
  const [partners, setPartners] = useState<string[]>(existing?.partners ?? []);
  const [sleepText, setSleepText] = useState(existing?.sleepHours != null ? String(existing.sleepHours) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const errs: Record<string, string> = {};
    const dur = (key: string, text: string, required: boolean): number | undefined => {
      const v = parseDuration(text);
      if (v === null) {
        if (required) errs[key] = 'Required';
        return undefined;
      }
      if (Number.isNaN(v) || v < 0) {
        errs[key] = 'Use seconds (210) or m:ss (3:30)';
        return undefined;
      }
      if (v > 24 * 3600) {
        errs[key] = 'Too long';
        return undefined;
      }
      return Math.round(v * 10) / 10;
    };

    if (!isValidDateKey(date)) errs.date = 'Enter a valid date';
    if (startTime && !/^\d{2}:\d{2}$/.test(startTime)) errs.startTime = 'Use HH:MM';
    const songsNum = Number(songs);
    if (songs.trim() === '') errs.songs = 'Required';
    else if (!Number.isInteger(songsNum) || songsNum < 0 || songsNum > 1000) errs.songs = 'Whole number, 0 or more';
    const finalSec = dur('finalSong', finalSong, false);
    // Empty total -> calculate it: completed songs x song length + final unfinished song.
    let exerciseSec: number | undefined;
    if (exercise.trim() === '' && !errs.songs && !errs.finalSong) {
      const songLen = getAudio().duration;
      if (songLen > 0) exerciseSec = Math.round((songsNum * songLen + (finalSec ?? 0)) * 10) / 10;
      else errs.exercise = 'Required (song length unknown - audio not loaded)';
    } else {
      exerciseSec = dur('exercise', exercise, true);
    }
    const sessionSec = dur('session', session, false);
    const restSec = dur('rest', rest, false);
    if (exerciseSec != null && finalSec != null && finalSec > exerciseSec) errs.finalSong = 'Cannot exceed total exercise time';
    if (exerciseSec != null && sessionSec != null && sessionSec < exerciseSec) errs.session = 'Cannot be shorter than exercise time';

    const sleepHours = parseSleep(sleepText);
    if (sleepHours === null) errs.sleep = 'Sleep must be hours, like 7 or 7.5';

    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      await saveWorkout({
        id: existing?.id,
        exercise: existing?.exercise ?? 'bsu',
        date,
        startTime: startTime || undefined,
        exerciseTimeSec: exerciseSec!,
        completedSongs: songsNum,
        finalSongSec: finalSec,
        sessionDurationSec: sessionSec,
        restDurationSec: restSec,
        notes: notes.trim(),
        ...extras,
        sleepHours: sleepHours ?? undefined,
        partners: partners.length ? partners : undefined,
        source: existing?.source ?? 'manual',
      });
      onDone();
    } catch (err) {
      setErrors({ form: (err as Error).message });
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label="Workout date *" error={errors.date}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Start time" error={errors.startTime}>
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </Field>
        <Field label="Total exercise time" hint="empty = calculated from songs" error={errors.exercise}>
          <input inputMode="decimal" placeholder="auto" value={exercise} onChange={(e) => setExercise(e.target.value)} />
        </Field>
        <Field label="Completed songs *" error={errors.songs}>
          <input type="number" min={0} step={1} inputMode="numeric" placeholder="1" value={songs} onChange={(e) => setSongs(e.target.value)} />
        </Field>
        <Field label="Final unfinished song" hint="m:ss" error={errors.finalSong}>
          <input inputMode="decimal" placeholder="1:15" value={finalSong} onChange={(e) => setFinalSong(e.target.value)} />
        </Field>
        <Field label="Total session duration" hint="m:ss" error={errors.session}>
          <input inputMode="decimal" placeholder="8:00" value={session} onChange={(e) => setSession(e.target.value)} />
        </Field>
        <Field label="Rest duration" hint="m:ss" error={errors.rest}>
          <input inputMode="decimal" placeholder="1:00" value={rest} onChange={(e) => setRest(e.target.value)} />
        </Field>
      </div>
      <Field label="Description / notes">
        <textarea rows={3} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="extras">
        <PartnerPicker value={partners} onChange={setPartners} />
      </div>
      <WorkoutExtras value={extras} sleepText={sleepText} onChange={setExtras} onSleepText={setSleepText} />
      {errors.sleep && <p className="error-text small">{errors.sleep}</p>}
      {existing && <p className="small muted">Source: {existing.source === 'tracked' ? 'automatically tracked' : 'manually entered'} (kept when editing).</p>}
      {errors.form && <p className="error-text">{errors.form}</p>}
      <div className="row gap end">
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Saving...' : existing ? 'Save changes' : 'Add workout'}</button>
      </div>
    </form>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className={`field ${error ? 'invalid' : ''}`}>
      <span>{label}{hint && <em className="muted"> · {hint}</em>}</span>
      {children}
      {error && <small className="error-text">{error}</small>}
    </label>
  );
}
