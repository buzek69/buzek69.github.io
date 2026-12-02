import { useMemo } from 'react';
import {
  Brush, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipProps,
} from 'recharts';
import type { DayPoint } from '../../services/statsService';
import { useThemeColors } from '../../hooks/useThemeColors';
import { formatDateLabel, formatDuration, fromDateKey } from '../../utils/time';

interface Props {
  data: DayPoint[];
  onSelectDay: (date: string) => void;
  /** Phone layout: shorter, no drag-to-zoom brush. */
  compact?: boolean;
}

function shortTick(key: string, spanDays: number): string {
  const d = fromDateKey(key);
  if (spanDays > 400) return d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function niceSecondsTicks(max: number): number[] {
  const steps = [15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];
  const target = Math.max(max, 60) / 4;
  const step = steps.find((s) => s >= target) ?? 7200;
  const ticks: number[] = [];
  for (let v = 0; v <= Math.max(max, 60) + step * 0.001; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

export default function ProgressChart({ data, onSelectDay, compact = false }: Props) {
  const c = useThemeColors();
  const max = useMemo(() => data.reduce((m, d) => Math.max(m, d.seconds ?? 0), 0), [data]);
  const ticks = useMemo(() => niceSecondsTicks(max), [max]);
  const span = data.length;
  const brush = span > 14 && !compact;
  const font = compact ? 11 : 12;

  return (
    <div className="chart-wrap" role="img" aria-label="Daily exercise time line graph">
      <ResponsiveContainer width="100%" height={compact ? 220 : 340}>
        <LineChart data={data} margin={compact ? { top: 8, right: 8, bottom: 0, left: 0 } : { top: 12, right: 16, bottom: 4, left: 4 }}
          onClick={(state) => {
            const label = state?.activeLabel;
            if (typeof label === 'string') onSelectDay(label);
          }}
          style={{ cursor: 'pointer' }}>
          <CartesianGrid stroke={c['--grid']} strokeDasharray="0" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(k: string) => shortTick(k, span)} stroke={c['--grid']}
            tick={{ fill: c['--text-muted'], fontSize: font }} tickLine={false} minTickGap={compact ? 16 : 24} />
          <YAxis ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(v: number) => formatDuration(v)}
            stroke="transparent" tick={{ fill: c['--text-muted'], fontSize: font }} width={compact ? 42 : 56} />
          <Tooltip content={<DayTooltip />} cursor={{ stroke: c['--text-muted'], strokeWidth: 1 }} isAnimationActive={false} />
          <Line type="linear" dataKey="seconds" stroke={c['--series-1']} strokeWidth={2} connectNulls isAnimationActive={false}
            dot={(props: { cx?: number; cy?: number; payload?: DayPoint; key?: string }) => {
              const { cx, cy, payload } = props;
              if (cx == null || cy == null || !payload || payload.seconds === null) return <g key={props.key} />;
              const zero = payload.seconds === 0;
              return (
                <circle key={props.key} cx={cx} cy={cy} r={4.5} strokeWidth={2}
                  stroke={zero ? c['--series-1'] : c['--surface-1']} fill={zero ? c['--surface-1'] : c['--series-1']} />
              );
            }}
            activeDot={(props: { cx?: number; cy?: number; payload?: DayPoint }) => {
              const { cx, cy, payload } = props;
              if (cx == null || cy == null || !payload || payload.seconds === null) return <g />;
              return <circle cx={cx} cy={cy} r={7} fill={c['--series-1']} stroke={c['--surface-1']} strokeWidth={2} />;
            }}
          />
          {brush && (
            <Brush key={`${data[0]?.date}-${span}`} dataKey="date" height={26} travellerWidth={10}
              stroke={c['--series-1']} fill={c['--surface-1']} tickFormatter={(k: string) => shortTick(k, span)} />
          )}
        </LineChart>
      </ResponsiveContainer>
      <div className="chart-legend small muted">
        <span><i className="dot solid" /> Workout day</span>
        <span><i className="dot hollow" /> Workout logged with 0:00</span>
        {!compact && <span>No marker = no workout</span>}
        {brush && <span>Drag the handles under the chart to zoom</span>}
      </div>
    </div>
  );
}

function DayTooltip({ active, payload }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as DayPoint;
  return (
    <div className="tooltip">
      <div className="tt-title">{formatDateLabel(p.date, 'long')}</div>
      {p.seconds === null ? (
        <div className="muted">No workout</div>
      ) : (
        <>
          <div className="tt-value mono">{formatDuration(p.seconds)}</div>
          <div className="muted">{p.count} workout{p.count === 1 ? '' : 's'} · tap for details</div>
        </>
      )}
    </div>
  );
}
