import { FAIL_POINTS, FEELINGS, type FailPoint, type Workout } from '../../types/workout';

export type Extras = Pick<Workout, 'feeling' | 'effort' | 'failedAt' | 'sleepHours'>;

export const extrasOf = (w?: Partial<Workout>): Extras => ({
  feeling: w?.feeling, effort: w?.effort, failedAt: w?.failedAt, sleepHours: w?.sleepHours,
});

const EFFORT_HINT: Record<number, string> = {
  1: 'Very easy', 3: 'Easy', 5: 'Moderate', 7: 'Hard', 9: 'Very hard', 10: 'Max',
};

/**
 * Optional "how was it" inputs, shared by the review screen and the edit form.
 * Tapping a selected chip again clears it. Sleep is kept as text while typing.
 */
export default function WorkoutExtras({ value, sleepText, onChange, onSleepText }: {
  value: Extras;
  sleepText: string;
  onChange: (next: Extras) => void;
  onSleepText: (text: string) => void;
}) {
  const toggle = <K extends keyof Extras>(key: K, v: Extras[K]) =>
    onChange({ ...value, [key]: value[key] === v ? undefined : v });

  return (
    <div className="extras">
      <div className="extras-group">
        <span className="extras-label">How did you feel?</span>
        <div className="chips" role="group" aria-label="How did you feel">
          {FEELINGS.map((f) => (
            <button key={f.value} type="button" className={`chip feeling ${value.feeling === f.value ? 'on' : ''}`}
              aria-pressed={value.feeling === f.value} onClick={() => toggle('feeling', f.value)} title={f.label}>
              <span className="emoji" aria-hidden>{f.emoji}</span><span className="chip-text">{f.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="extras-group">
        <span className="extras-label">
          How hard was it? {value.effort != null && <em className="muted">· {value.effort}/10 {hintFor(value.effort)}</em>}
        </span>
        <div className="chips effort" role="group" aria-label="Effort from 1 to 10">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={`chip num ${value.effort === n ? 'on' : ''}`}
              aria-pressed={value.effort === n} onClick={() => toggle('effort', n)} title={hintFor(n)}>{n}</button>
          ))}
        </div>
      </div>

      <div className="extras-group">
        <span className="extras-label">What gave out first?</span>
        <div className="chips" role="group" aria-label="What gave out first">
          {FAIL_POINTS.map((f) => (
            <button key={f.value} type="button" className={`chip ${value.failedAt === f.value ? 'on' : ''}`}
              aria-pressed={value.failedAt === f.value} onClick={() => toggle('failedAt', f.value as FailPoint)}>{f.label}</button>
          ))}
        </div>
      </div>

      <label className="extras-group sleep">
        <span className="extras-label">Sleep last night <em className="muted">· hours</em></span>
        <input inputMode="decimal" placeholder="7.5" value={sleepText} onChange={(e) => onSleepText(e.target.value)} />
      </label>
    </div>
  );
}

function hintFor(n: number): string {
  for (let k = n; k >= 1; k--) if (EFFORT_HINT[k]) return EFFORT_HINT[k];
  return '';
}

/** Parse the sleep text box: '' -> undefined, '7,5' / '7.5' -> 7.5, else null (invalid). */
export function parseSleep(text: string): number | undefined | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 24 ? Math.round(n * 10) / 10 : null;
}
