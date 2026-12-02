import { useMemo, useState } from 'react';
import { useWorkouts } from '../hooks/useWorkouts';
import { dailySeries, groupByDay, summarize } from '../services/statsService';
import ProgressChart from '../components/Progress/ProgressChart';
import ContributionCalendar from '../components/Progress/ContributionCalendar';
import InsightsView from '../components/Progress/InsightsView';
import MonthCalendar from '../components/Progress/MonthCalendar';
import { useMediaQuery } from '../hooks/useMediaQuery';
import Modal from '../components/common/Modal';
import WorkoutDetails from '../components/common/WorkoutDetails';
import { addDays, diffDays, fromDateKey, formatDateLabel, formatDuration, isValidDateKey, todayKey } from '../utils/time';

type View = 'line' | 'calendar' | 'insights';
const PRESETS: { label: string; days: number | 'all' }[] = [
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
  { label: '1Y', days: 365 },
  { label: 'All', days: 'all' },
];

export default function ProgressPage() {
  const { workouts, loaded, error } = useWorkouts();
  const [view, setView] = useState<View>(() => {
    try {
      const v = localStorage.getItem('bsu.progressView');
      return v === 'calendar' || v === 'insights' ? v : 'line';
    } catch {
      return 'line';
    }
  });
  const today = todayKey();
  const [range, setRange] = useState({ from: addDays(today, -29), to: today });
  const [year, setYear] = useState(new Date().getFullYear());
  const [selected, setSelected] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);

  const byDay = useMemo(() => groupByDay(workouts), [workouts]);
  const series = useMemo(() => dailySeries(byDay, range.from, range.to), [byDay, range]);
  const summary = useMemo(() => summarize(workouts), [workouts]);
  const rangeTotal = series.reduce((s, d) => s + (d.seconds ?? 0), 0);
  const rangeDays = series.filter((d) => d.seconds !== null).length;
  const firstDate = workouts.length ? workouts[workouts.length - 1].date : today;
  const span = diffDays(range.from, range.to) + 1;

  const changeView = (v: View) => {
    setView(v);
    try { localStorage.setItem('bsu.progressView', v); } catch { /* ignore */ }
  };

  const applyPreset = (days: number | 'all') => {
    if (days === 'all') setRange({ from: firstDate < today ? firstDate : addDays(today, -6), to: today });
    else setRange({ from: addDays(today, -(days - 1)), to: today });
  };
  const shift = (dir: -1 | 1) => setRange((r) => ({ from: addDays(r.from, dir * span), to: addDays(r.to, dir * span) }));
  const zoom = (factor: number) => setRange((r) => {
    const newSpan = Math.max(7, Math.min(3660, Math.round(span * factor)));
    const center = addDays(r.from, Math.floor(span / 2));
    const from = addDays(center, -Math.floor(newSpan / 2));
    return { from, to: addDays(from, newSpan - 1) };
  });
  const setFrom = (v: string) => isValidDateKey(v) && v <= range.to && setRange((r) => ({ ...r, from: v }));
  const setTo = (v: string) => isValidDateKey(v) && v >= range.from && setRange((r) => ({ ...r, to: v }));
  const activePreset = range.to === today
    ? PRESETS.find((p) => (p.days === 'all' ? range.from === firstDate : span === p.days))?.label
    : undefined;

  // Phones get a month view instead of the year grid, which is too wide and tiny there.
  const narrow = useMediaQuery('(max-width: 640px)');
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const shiftMonth = (dir: -1 | 1) => setMonth(({ y, m }) => {
    const d = new Date(y, m + dir, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const monthLabel = new Date(month.y, month.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const monthPrefix = `${month.y}-${String(month.m + 1).padStart(2, '0')}-`;
  const monthDays = [...byDay.keys()].filter((k) => k.startsWith(monthPrefix));
  const monthTotal = monthDays.reduce((s, k) => s + (byDay.get(k) ?? []).reduce((t, w) => t + w.exerciseTimeSec, 0), 0);

  const dayList = selected ? byDay.get(selected) ?? [] : [];

  return (
    <div className="page">
      <div className="page-head">
        <h1>Progress</h1>
        <div className="segmented" role="tablist" aria-label="Visualization">
          <button role="tab" aria-selected={view === 'line'} className={view === 'line' ? 'on' : ''} onClick={() => changeView('line')}>Graph</button>
          <button role="tab" aria-selected={view === 'calendar'} className={view === 'calendar' ? 'on' : ''} onClick={() => changeView('calendar')}>Calendar</button>
          <button role="tab" aria-selected={view === 'insights'} className={view === 'insights' ? 'on' : ''} onClick={() => changeView('insights')}>Insights</button>
        </div>
      </div>

      {error && <div className="banner error">Could not load workouts: {error}</div>}

      {view !== 'insights' && <div className="tiles">
        <Tile label="Workouts" value={String(summary.workouts)} />
        <Tile label="Active days" value={String(summary.activeDays)} />
        <Tile label="Total exercise" value={formatDuration(summary.totalSec)} mono />
        <Tile label="Best workout" value={summary.bestWorkout ? formatDuration(summary.bestWorkout.exerciseTimeSec) : '–'} mono
          sub={summary.bestWorkout ? formatDateLabel(summary.bestWorkout.date) : undefined} />
      </div>}

      {loaded && workouts.length === 0 ? (
        <div className="card empty">
          <h3>No workouts yet</h3>
          <p className="muted">Finish a workout on the <a href="#/trainer">Trainer</a>, or add past workouts in <a href="#/history">History</a> (manually or by CSV import).</p>
        </div>
      ) : view === 'insights' ? (
        <InsightsView workouts={workouts} />
      ) : view === 'line' ? (
        <section className="card">
          <div className="segmented small presets" aria-label="Range presets">
            {PRESETS.map((p) => (
              <button key={p.label} className={activePreset === p.label ? 'on' : ''} onClick={() => applyPreset(p.days)}>{p.label}</button>
            ))}
          </div>
          <div className="range-nav">
            <button className="btn ghost icon" onClick={() => shift(-1)} aria-label="Previous period">‹</button>
            <button className={`range-label ${customOpen ? 'open' : ''}`} onClick={() => setCustomOpen((o) => !o)}
              aria-expanded={customOpen} title="Choose custom dates">
              {rangeText(range.from, range.to)} <span className="muted">▾</span>
            </button>
            <button className="btn ghost icon" onClick={() => shift(1)} aria-label="Next period" disabled={range.to >= today}>›</button>
            {!narrow && (
              <span className="row gap-sm zoom-buttons">
                <button className="btn ghost icon" onClick={() => zoom(0.5)} aria-label="Zoom in" title="Zoom in">＋</button>
                <button className="btn ghost icon" onClick={() => zoom(2)} aria-label="Zoom out" title="Zoom out">－</button>
              </span>
            )}
          </div>
          {customOpen && (
            <div className="custom-range">
              <label className="field"><span>From</span>
                <input type="date" value={range.from} max={range.to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
              </label>
              <label className="field"><span>To</span>
                <input type="date" value={range.to} min={range.from} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
              </label>
              <button className="btn" onClick={() => setCustomOpen(false)}>Done</button>
            </div>
          )}
          <p className="small muted range-summary">
            {span} days · {rangeDays} with workouts · {formatDuration(rangeTotal)} total
          </p>
          <ProgressChart data={series} onSelectDay={setSelected} compact={narrow} />
        </section>
      ) : (
        narrow ? (
          <section className="card">
            <div className="row gap-sm month-nav">
              <button className="btn ghost icon" onClick={() => shiftMonth(-1)} aria-label="Previous month">‹</button>
              <strong className="year-label">{monthLabel}</strong>
              <button className="btn ghost icon" onClick={() => shiftMonth(1)} aria-label="Next month">›</button>
            </div>
            <p className="small muted range-summary">
              {monthDays.length} day{monthDays.length === 1 ? '' : 's'} with workouts · {formatDuration(monthTotal)} total · tap a day for details
            </p>
            <MonthCalendar year={month.y} month={month.m} byDay={byDay} onSelectDay={setSelected} />
          </section>
        ) : (
          <section className="card">
            <div className="filter-row">
              <div className="row gap-sm">
                <button className="btn ghost icon" onClick={() => setYear((y) => y - 1)} aria-label="Previous year">‹</button>
                <strong className="year-label">{year}</strong>
                <button className="btn ghost icon" onClick={() => setYear((y) => y + 1)} aria-label="Next year">›</button>
              </div>
            </div>
            <ContributionCalendar year={year} byDay={byDay} onSelectDay={setSelected} />
          </section>
        )
      )}

      {selected && (
        <Modal title={formatDateLabel(selected, 'long')} onClose={() => setSelected(null)}>
          {dayList.length === 0 ? (
            <p className="muted">No workouts on this day. <a href="#/history">Add one in History</a>.</p>
          ) : (
            <>
              <p className="muted">
                {dayList.length} workout{dayList.length === 1 ? '' : 's'} · {formatDuration(dayList.reduce((s, w) => s + w.exerciseTimeSec, 0))} total exercise time
              </p>
              {[...dayList].sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? '')).map((w, i) => (
                <div key={w.id} className="day-item">
                  <h4>Workout {i + 1}{w.startTime ? ` · ${w.startTime}` : ''}</h4>
                  <WorkoutDetails w={w} />
                </div>
              ))}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}

function Tile({ label, value, sub, mono }: { label: string; value: string; sub?: string; mono?: boolean }) {
  return (
    <div className="tile">
      <div className="eyebrow">{label}</div>
      <div className={`tile-value ${mono ? 'mono' : ''}`}>{value}</div>
      {sub && <div className="small muted">{sub}</div>}
    </div>
  );
}

/** "Nov 3 – Dec 2, 2026"; the year is shown once when both dates share it. */
function rangeText(from: string, to: string): string {
  const f = fromDateKey(from);
  const t = fromDateKey(to);
  const sameYear = f.getFullYear() === t.getFullYear();
  const a = f.toLocaleDateString(undefined, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  const b = t.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${a} – ${b}`;
}
