import { useMemo } from 'react';
import type { Workout } from '../../types/workout';
import { addDays, formatDuration, fromDateKey, toLocalDateKey } from '../../utils/time';

interface Props {
  year: number;
  /** 0 = January */
  month: number;
  byDay: Map<string, Workout[]>;
  onSelectDay: (date: string) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const daySeconds = (list: Workout[] | undefined) => list?.reduce((s, w) => s + w.exerciseTimeSec, 0) ?? 0;

/** Phone-sized month view (Mon-Sun rows): big tappable days with their exercise time. Same colours as the year grid. */
export default function MonthCalendar({ year, month, byDay, onSelectDay }: Props) {
  // Colour scale relative to the best day ever, so a month's colours match the year grid.
  const max = useMemo(() => {
    let m = 0;
    for (const list of byDay.values()) m = Math.max(m, daySeconds(list));
    return m;
  }, [byDay]);

  const days = useMemo(() => {
    const first = toLocalDateKey(new Date(year, month, 1));
    const count = new Date(year, month + 1, 0).getDate();
    const lead = (fromDateKey(first).getDay() + 6) % 7; // Monday = 0
    const cells: (string | null)[] = Array(lead).fill(null);
    for (let i = 0; i < count; i++) cells.push(addDays(first, i));
    while (cells.length % 7) cells.push(null);
    return cells;
  }, [year, month]);

  const today = toLocalDateKey(new Date());
  const level = (sec: number) => {
    if (max <= 0 || sec <= 0) return 0;
    const f = sec / max;
    return f > 0.75 ? 4 : f > 0.5 ? 3 : f > 0.25 ? 2 : 1;
  };

  return (
    <div className="month-cal">
      {WEEKDAYS.map((d) => <div key={d} className="mc-wd">{d}</div>)}
      {days.map((date, i) => {
        if (!date) return <div key={i} />;
        const list = byDay.get(date);
        const sec = daySeconds(list);
        const cls = list ? `lvl-${level(sec)} has` : 'lvl-empty';
        return (
          <button key={date} type="button"
            className={`mc-day ${cls} ${date === today ? 'today' : ''} ${date > today ? 'future' : ''}`}
            aria-label={list ? `${date}: ${formatDuration(sec)}` : `${date}: no workout`}
            onClick={() => onSelectDay(date)}>
            <span className="mc-num">{Number(date.slice(8))}</span>
            {list && <span className="mc-time mono">{formatDuration(sec)}</span>}
          </button>
        );
      })}
    </div>
  );
}
