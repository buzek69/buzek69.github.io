import { useEffect, useMemo, useState } from 'react';
import type { Workout } from '../../types/workout';
import type { TimelineEvent } from '../../types/timeline';
import { loadTimeline } from '../../services/timelineService';
import {
  EFFORT_ORDER, FEELING_ORDER, REST_ORDER, SLEEP_ORDER, SOLO_ORDER, TIME_ORDER, WEEKDAY_ORDER,
  analysable, effortGroup, feelingGroup, groupEffects, repsFor,
  partnerStats, residuals, restGapGroups, sleepGroup, soloGroup, timeOfDay, trend, weekStreak, weekday, type GroupStat, type PartnerStat,
} from '../../services/insightsService';
import { addDays, formatDateLabel, formatDuration, todayKey } from '../../utils/time';

const signed = (sec: number) => `${sec < 0 ? '−' : '+'}${formatDuration(Math.abs(Math.round(sec)))}`;

/** Effects need this many workouts in a group before they're named as a pattern. */
const STRONG_N = 3;
const STRONG_SEC = 15;

export default function InsightsView({ workouts }: { workouts: Workout[] }) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  useEffect(() => {
    let alive = true;
    void loadTimeline().then((r) => { if (alive && r.status === 'ok') setEvents(r.events); });
    return () => { alive = false; };
  }, []);

  const today = todayKey();
  const data = useMemo(() => {
    const res = residuals(workouts);
    const rest = restGapGroups(workouts);
    const usable = analysable(workouts);
    return {
      count: usable.length,
      trend: trend(workouts, today),
      streak: weekStreak(workouts, today),
      last30: usable.filter((w) => w.date > addDays(today, -30)).length,
      reps: events.length ? usable.reduce((s, w) => s + repsFor(w, events), 0) : null,
      bestReps: events.length ? Math.max(0, ...usable.map((w) => repsFor(w, events))) : null,
      rested: groupEffects(workouts, res, (w) => rest.get(w.date) ?? null, REST_ORDER),
      timeOfDay: groupEffects(workouts, res, timeOfDay, TIME_ORDER),
      weekday: groupEffects(workouts, res, weekday, WEEKDAY_ORDER),
      feeling: groupEffects(workouts, res, feelingGroup, FEELING_ORDER),
      sleep: groupEffects(workouts, res, sleepGroup, SLEEP_ORDER),
      effort: groupEffects(workouts, res, effortGroup, EFFORT_ORDER),
      solo: groupEffects(workouts, res, soloGroup, SOLO_ORDER),
      partners: partnerStats(workouts, res),
      rated: {
        feeling: usable.filter((w) => w.feeling != null).length,
        sleep: usable.filter((w) => w.sleepHours != null).length,
        effort: usable.filter((w) => w.effort != null).length,
      },
    };
  }, [workouts, events, today]);

  if (data.count < 4) {
    return (
      <section className="card empty">
        <h3>Insights need a few more workouts</h3>
        <p className="muted">After 4 workouts this page starts finding patterns: your trend, when you do best and where you fail.</p>
      </section>
    );
  }

  const t = data.trend;
  const recipe = bestConditions([data.rested, data.timeOfDay, data.weekday, data.sleep, data.solo]);

  return (
    <div className="insights">
      <div className="tiles">
        {data.reps != null && <Tile label="Reps, all time" value={data.reps.toLocaleString()} sub={`best workout: ${data.bestReps}`} />}
        <Tile label="Week streak" value={`${data.streak.current} wk`} sub={`longest: ${data.streak.longest} wk`} />
        <Tile label="Last 30 days" value={`${data.last30}`} sub={`workout${data.last30 === 1 ? '' : 's'}`} />
        {t && <Tile label="Trend" value={`${signed(t.perWeek)}`} sub="per week" mono />}
      </div>

      {t && (
        <section className="card insight">
          <h3>Where you're heading</h3>
          <p>
            {t.perWeek > 1
              ? <>You're improving by about <strong>{formatDuration(Math.round(t.perWeek))}</strong> a week. </>
              : t.perWeek < -1
                ? <>You've dropped about <strong>{formatDuration(Math.round(-t.perWeek))}</strong> a week lately. Rest and sleep are the usual suspects. </>
                : <>You're holding steady. </>}
            {t.targetDate && <>At this pace you'll pass <strong>{formatDuration(t.target)}</strong> around <strong>{formatDateLabel(t.targetDate, 'long')}</strong>.</>}
          </p>
          {t.recentAvg != null && t.previousAvg != null && (
            <p className="small muted">
              Average of the last 30 days: <span className="mono">{formatDuration(t.recentAvg)}</span>, the 30 days before:{' '}
              <span className="mono">{formatDuration(t.previousAvg)}</span> ({signed(t.recentAvg - t.previousAvg)}).
            </p>
          )}
        </section>
      )}

      {recipe.length > 0 && (
        <section className="card insight recipe">
          <h3>Your best workouts happen…</h3>
          <ul>{recipe.map((r) => <li key={r}>{r}</li>)}</ul>
          <p className="small muted">Compared with your usual level at the time, so getting stronger over the months doesn't skew it.</p>
        </section>
      )}

      <PartnersCard partners={data.partners} solo={data.solo} />

      <EffectCard title="Rest before a workout" stats={data.rested} />
      <EffectCard title="Time of day" stats={data.timeOfDay} empty="Needs at least 2 workouts each at two different times of day (tracked workouts record the start time)." />
      <EffectCard title="Day of the week" stats={data.weekday} />
      <EffectCard title="How you felt" stats={data.feeling} rated={data.rated.feeling} />
      <EffectCard title="Sleep the night before" stats={data.sleep} rated={data.rated.sleep} />
      <EffectCard title="How hard it felt" stats={data.effort} rated={data.rated.effort}
        note="Hard workouts that still come out above your usual mean you're pushing well." />
    </div>
  );
}

function EffectCard({ title, stats, rated, empty, note }: {
  title: string; stats: GroupStat[]; rated?: number; empty?: string; note?: string;
}) {
  if (stats.length === 0) {
    if (rated === undefined && !empty) return null;
    return (
      <section className="card insight dim">
        <h3>{title}</h3>
        <p className="small muted">
          {rated !== undefined
            ? `Fill in "How was it?" when you save a workout (${rated} so far). Patterns show once two answers have 2+ workouts each.`
            : empty}
        </p>
      </section>
    );
  }
  const scale = Math.max(30, ...stats.map((s) => Math.abs(s.effect)));
  return (
    <section className="card insight">
      <h3>{title}</h3>
      <div className="effect-rows" role="table" aria-label={`${title}: difference from your usual`}>
        {stats.map((s) => {
          const pct = (Math.abs(s.effect) / scale) * 50;
          return (
            <div key={s.key} className="effect-row" role="row"
              title={`${s.label}: ${signed(s.effect)} vs your usual, average ${formatDuration(s.avgSec)} over ${s.n} workouts`}>
              <span className="effect-label" role="cell">{s.label}<em className="muted"> · {s.n}×</em></span>
              <span className="effect-track" role="cell" aria-hidden>
                <span className={`effect-bar ${s.effect < 0 ? 'neg' : 'pos'}`}
                  style={s.effect < 0 ? { right: '50%', width: `${pct}%` } : { left: '50%', width: `${pct}%` }} />
              </span>
              <span className="effect-value mono" role="cell">{signed(s.effect)}</span>
            </div>
          );
        })}
      </div>
      <p className="small muted">{note ?? 'Bars: better or worse than your usual level at the time.'}</p>
    </section>
  );
}

function PartnersCard({ partners, solo }: { partners: PartnerStat[]; solo: GroupStat[] }) {
  if (partners.length === 0) {
    return (
      <section className="card insight dim">
        <h3>Training partners</h3>
        <p className="small muted">Pick who you trained with under "Trained with" when you save a workout. Then this shows who you train with most and how you do together.</p>
      </section>
    );
  }
  const top = partners[0];
  const max = top.n;
  const best = partners.filter((p) => p.effect != null && p.n >= STRONG_N).sort((a, b) => b.effect! - a.effect!)[0];
  const together = solo.find((s) => s.key === 'with');
  return (
    <section className="card insight">
      <h3>Training partners</h3>
      <p>
        You train most with <strong>{top.name}</strong> ({top.n} workout{top.n === 1 ? '' : 's'}, last {formatDateLabel(top.last)}).
        {together && <> With friends you do <strong className="mono">{signed(together.effect)}</strong> vs your usual.</>}
        {best && best.effect! >= STRONG_SEC && best.name !== top.name && <> Your best results come with <strong>{best.name}</strong> ({signed(best.effect!)}).</>}
      </p>
      <div className="effect-rows">
        {partners.map((p) => (
          <div key={p.name} className="effect-row"
            title={`${p.name}: ${p.n} workouts together${p.effect != null ? `, ${signed(p.effect)} vs your usual` : ''}`}>
            <span className="effect-label">{p.name}</span>
            <span className="count-track"><span className="count-bar" style={{ width: `${(p.n / max) * 100}%` }} /></span>
            <span className="effect-value mono">{p.n}×</span>
          </div>
        ))}
      </div>
      {solo.length > 0 && (
        <p className="small muted">
          {solo.map((s) => `${s.label}: ${signed(s.effect)} vs usual (${s.n}×)`).join(' · ')}
        </p>
      )}
    </section>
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

/** The clearly-best group of each category, phrased as a list. */
function bestConditions(categories: GroupStat[][]): string[] {
  const out: string[] = [];
  for (const stats of categories) {
    const top = stats.filter((s) => s.n >= STRONG_N).sort((a, b) => b.effect - a.effect)[0];
    if (top && top.effect >= STRONG_SEC) out.push(`${phrase(top.label)} (${signed(top.effect)} vs your usual)`);
  }
  return out;
}

function phrase(label: string): string {
  if (label === 'With friends') return 'when you train with friends';
  if (label === 'Solo') return 'when you train on your own';
  if (label === 'No rest day') return 'the day after another workout';
  if (/rest day/.test(label)) return `after ${label}`;
  if (/^(Morning|Afternoon|Evening)/.test(label)) return `in the ${label.split(' ')[0].toLowerCase()}`;
  if (/day$/.test(label)) return `on ${label}s`;
  return `with ${label.toLowerCase()} of sleep`;
}

