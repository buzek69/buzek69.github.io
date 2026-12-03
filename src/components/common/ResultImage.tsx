import { useEffect, useMemo, useRef, useState } from 'react';
import type { Workout } from '../../types/workout';
import { achievementsOf } from '../../services/motivationService';
import { analysable } from '../../services/insightsService';
import { cardFile, drawResultCard, type CardData } from '../../utils/resultCard';
import { formatDuration } from '../../utils/time';

export type CardWorkout = Pick<Workout, 'id' | 'date' | 'exerciseTimeSec' | 'completedSongs'> & { startTime?: string; partners?: string[] };

/** Card text and graph for a workout, judged against the other saved workouts. */
export function cardDataFor(workouts: Workout[], w: CardWorkout): CardData {
  const a = achievementsOf(workouts, w);
  const facts: string[] = [];
  if (a.streakRescued) facts.push(`🔥 Streak won back: ${a.streak} days`);
  else if (a.streak >= 2) facts.push(`🔥 ${a.streak}-day streak`);
  if (a.challenge && a.challengeDone) facts.push(`✅ ${a.challenge.title}`);
  if (!a.record && a.previousRecord > 0) facts.push(`🏆 Record ${formatDuration(a.previousRecord)}`);
  const key = (x: { date: string; startTime?: string }) => x.date + (x.startTime ?? '');
  const earlier = analysable(workouts)
    .filter((x) => x.id !== w.id && key(x) <= key(w))
    .sort((p, q) => key(p).localeCompare(key(q)))
    .slice(-19)
    .map((x) => x.exerciseTimeSec);
  return {
    date: w.date,
    startTime: w.startTime,
    exerciseTimeSec: w.exerciseTimeSec,
    completedSongs: w.completedSongs,
    partners: w.partners,
    headline: a.record ? `🏆 NEW RECORD  +${formatDuration(a.recordBy)}` : a.challengeDone ? '✅ CHALLENGE DONE' : undefined,
    facts,
    history: [...earlier, w.exerciseTimeSec],
  };
}

/**
 * "Result image": a picture of the workout to save or share, optionally on top of a photo
 * (taken with the camera or picked). The photo is used only for the image; it isn't stored.
 */
export default function ResultImage({ workouts, workout }: { workouts: Workout[]; workout: CardWorkout }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const data = useMemo(() => cardDataFor(workouts, workout), [workouts, workout]);
  const canShareFiles = typeof navigator !== 'undefined' && !!navigator.canShare
    && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] });

  useEffect(() => {
    if (canvasRef.current) drawResultCard(canvasRef.current, data, photo);
  }, [data, photo]);

  const onPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('That is not a picture.'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { setPhoto(img); setError(null); URL.revokeObjectURL(url); };
    img.onerror = () => { setError('Could not open that picture. Try a JPG or PNG.'); URL.revokeObjectURL(url); };
    img.src = url;
  };

  const save = async () => {
    if (!canvasRef.current) return;
    setBusy(true);
    try {
      const file = await cardFile(canvasRef.current, workout.date);
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    if (!canvasRef.current) return;
    setBusy(true);
    try {
      const file = await cardFile(canvasRef.current, workout.date);
      await navigator.share({ files: [file], title: 'Bring Sally Up' });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="result-image">
      <canvas ref={canvasRef} className="result-canvas" aria-label={`Result image: ${formatDuration(workout.exerciseTimeSec)} on ${workout.date}`} />
      <div className="result-actions">
        <button type="button" className="btn" onClick={() => cameraRef.current?.click()}>📷 Take photo</button>
        <button type="button" className="btn ghost" onClick={() => pickRef.current?.click()}>🖼 Choose photo</button>
        {photo && <button type="button" className="btn ghost" onClick={() => setPhoto(null)}>Remove photo</button>}
      </div>
      <div className="result-actions">
        {canShareFiles && <button type="button" className="btn primary" disabled={busy} onClick={() => void share()}>Share / save to photos</button>}
        <button type="button" className={`btn ${canShareFiles ? '' : 'primary'}`} disabled={busy} onClick={() => void save()}>⬇ Download image</button>
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="user" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={pickRef} type="file" accept="image/*" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      {error && <p className="error-text small">{error}</p>}
      <p className="small muted">The photo is only used for this image; the app doesn't keep it.</p>
    </div>
  );
}
