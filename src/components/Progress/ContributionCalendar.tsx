import { useMemo, useState } from 'react';
import type { Workout } from '../../types/workout';
import { addDays, formatDateLabel, formatDuration, fromDateKey, toLocalDateKey } from '../../utils/time';

interface Props {
  year: number;
  byDay: Map<string, Workout[]>;
  onSelectDay: (date: string) => void;
}

const WEEKDAYS = ['Mon', '', 'Wed', '', 'Fri', '', ''];

/** GitHub-style year grid: columns = weeks (Mon-Sun), colour intensity = exercise time. */
export default function ContributionCalendar({ year, byDay, onSelectDay }: Props) {
  const [hover, setHover] = useState<string | null>(null);

  const { weeks, max, months } = useMemo(() => {
    const first = `${year}-01-01`;
    const last = `${year}-12-31`;
    const firstDow = (fromDateKey(first).getDay() + 6) % 7; // Monday = 0
    let cursor = addDays(first, -firstDow);
    const weeks: (string | null)[][] = [];
    const months: { col: number; label: string }[] = [];
    let max = 0;
    while (cursor <= last) {
      const week: (string | null)[] = [];
      for (let i = 0; i < 7; i++) {
        const inYear = cursor >= first && cursor <= last;
        week.push(inYear ? cursor : null);
        if (inYear) {
          const sec = byDay.get(cursor)?.reduce((s, w) => s + w.exerciseTimeSec, 0) ?? 0;
          max = Math.max(max, sec);
          if (cursor.endsWith('-01')) {
            months.push({ col: weeks.length, label: fromDateKey(cursor).toLocaleDateString(undefined, { month: 'short' }) });
          }
        }
        cursor = addDays(cursor, 1);
      }
      weeks.push(week);
    }
    return { weeks, max, months };
  }, [year, byDay]);

  const today = toLocalDateKey(new Date());

  const level = (sec: number) => {
    if (max <= 0 || sec <= 0) return 0;
    const f = sec / max;
    return f > 0.75 ? 4 : f > 0.5 ? 3 : f > 0.25 ? 2 : 1;
  };

  const hoverInfo = hover ? describe(hover, byDay.get(hover)) : null;

  return (
    <div className="calendar">
      <div className="cal-scroll">
        <div className="cal-grid" style={{ gridTemplateColumns: `28px repeat(${weeks.length}, var(--cell))` }}>
          <div />
          {weeks.map((_, i) => {
            const m = months.find((mm) => mm.col === i);
            return <div key={`m${i}`} className="cal-month">{m?.label ?? ''}</div>;
          })}
          {WEEKDAYS.map((wd, row) => (
            <Row key={row} label={wd} row={row} weeks={weeks} byDay={byDay} level={level} today={today}
              onHover={setHover} onSelect={onSelectDay} />
          ))}
        </div>
      </div>
      <div className="cal-footer">
        <div className="small muted cal-readout" aria-live="polite">
          {hoverInfo ?? 'Hover or tap a day to see its exercise time.'}
        </div>
        <div className="cal-legend small muted">
          <span>No workout</span><i className="cell lvl-empty" />
          <span className="sep">Less</span>
          {[0, 1, 2, 3, 4].map((l) => <i key={l} className={`cell lvl-${l} has`} />)}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}

function Row({ label, row, weeks, byDay, level, today, onHover, onSelect }: {
  label: string;
  row: number;
  weeks: (string | null)[][];
  byDay: Map<string, Workout[]>;
  level: (s: number) => number;
  today: string;
  onHover: (d: string | null) => void;
  onSelect: (d: string) => void;
}) {
  return (
    <>
      <div className="cal-wd">{label}</div>
      {weeks.map((w, i) => {
        const date = w[row];
        if (!date) return <div key={i} />;
        const list = byDay.get(date);
        const sec = list?.reduce((s, x) => s + x.exerciseTimeSec, 0) ?? 0;
        const cls = list ? `lvl-${level(sec)} has` : 'lvl-empty';
        return (
          <button key={i} type="button" className={`cell ${cls} ${date === today ? 'today' : ''} ${date > today ? 'future' : ''}`}
            aria-label={describe(date, list)}
            onMouseEnter={() => onHover(date)} onMouseLeave={() => onHover(null)} onFocus={() => onHover(date)}
            onClick={() => { onHover(date); onSelect(date); }} />
        );
      })}
    </>
  );
}

function describe(date: string, list: Workout[] | undefined): string {
  if (!list) return `${formatDateLabel(date, 'long')}: no workout`;
  const sec = list.reduce((s, w) => s + w.exerciseTimeSec, 0);
  return `${formatDateLabel(date, 'long')}: ${formatDuration(sec)} (${list.length} workout${list.length === 1 ? '' : 's'})`;
}
