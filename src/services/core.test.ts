import { CODE_RE, normalizeCode, pausePlan, randomCode, resumePlan, targetAt, type RoomPlan } from './roomSchedule';
import { describe, expect, it } from 'vitest';
import { csvToWorkouts, dedupeImport, normaliseDate, parseCsv, workoutsToCsv } from './csvService';
import { getInstructionAt, parseTimeline } from './timelineService';
import { dailySeries, groupByDay } from './statsService';
import { computeExerciseTime } from './timerService';
import { isAudioFile } from './audioService';
import { addDays, diffDays, formatDuration, isValidDateKey, parseDuration, toLocalDateKey } from '../utils/time';
import type { Workout } from '../types/workout';

const w = (over: Partial<Workout>): Workout => ({
  id: 'id-' + Math.random(),
  exercise: 'bsu',
  date: '2026-11-20',
  exerciseTimeSec: 210,
  completedSongs: 1,
  notes: '',
  source: 'tracked',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  ...over,
});

describe('time utils', () => {
  it('formats and parses durations', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(210)).toBe('3:30');
    expect(formatDuration(3723)).toBe('1:02:03');
    expect(formatDuration(-5)).toBe('0:00');
    expect(parseDuration('3:30')).toBe(210);
    expect(parseDuration('210')).toBe(210);
    expect(parseDuration('1:02:03')).toBe(3723);
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('3:75')).toBeNaN();
    expect(parseDuration('-5')).toBeNaN();
    expect(parseDuration('abc')).toBeNaN();
  });

  it('uses local calendar dates', () => {
    const late = new Date(2026, 2, 31, 23, 59); // local late evening
    expect(toLocalDateKey(late)).toBe('2026-03-31');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // across EU DST switch
    expect(diffDays('2026-01-01', '2026-12-31')).toBe(364);
    expect(isValidDateKey('2026-02-30')).toBe(false);
  });
});

describe('exercise time', () => {
  it('counts completed songs plus the elapsed unfinished song, never rest', () => {
    expect(computeExerciseTime(420, 'song', 35.5)).toBe(455.5);
    expect(computeExerciseTime(420, 'rest', 0)).toBe(420);
    expect(computeExerciseTime(0, 'song', 12)).toBe(12);
  });
});

describe('csv', () => {
  it('round-trips commas, quotes, newlines and unicode in notes', () => {
    const tricky = 'Felt "strong", then\nfailed at 2:10 — ěščř 💪; ok';
    const list = [w({ id: 'a', notes: tricky, startTime: '07:05', finalSongSec: 35.5 }), w({ id: 'b', date: '2026-11-21', source: 'manual' })];
    const csv = workoutsToCsv(list);
    const { workouts, errors } = csvToWorkouts(csv);
    expect(errors).toEqual([]);
    expect(workouts).toHaveLength(2);
    expect(workouts[0].notes).toBe(tricky);
    expect(workouts[0].startTime).toBe('07:05');
    expect(workouts[0].finalSongSec).toBe(35.5);
    expect(workouts[1].source).toBe('manual');
  });

  it('reads semicolon files with friendly headers and m:ss values', () => {
    const text = 'Date;Exercise time;Songs;Notes\r\n21.11.2026;3:30;1;"a; b"\r\n2026-11-22;95;0;\r\nbad;1;1;x\r\n';
    const { workouts, errors } = csvToWorkouts(text);
    expect(workouts.map((x) => [x.date, x.exerciseTimeSec, x.completedSongs, x.notes])).toEqual([
      ['2026-11-21', 210, 1, 'a; b'],
      ['2026-11-22', 95, 0, ''],
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0].row).toBe(4);
  });

  it('rejects negative durations', () => {
    const { workouts, errors } = csvToWorkouts('date,exercise_time_sec\n2026-11-21,-4\n');
    expect(workouts).toHaveLength(0);
    expect(errors).toHaveLength(1);
  });

  it('parses quoted fields', () => {
    expect(parseCsv('a,b\n"x,y","He said ""hi"""\n')).toEqual([['a', 'b'], ['x,y', 'He said "hi"']]);
    expect(normaliseDate('2026/1/5')).toBe('2026-01-05');
  });

  it('skips duplicates by id and by content', () => {
    const existing = [w({ id: 'a', date: '2026-11-20', exerciseTimeSec: 100 })];
    const incoming = [
      w({ id: 'a' }),
      w({ id: 'other', date: '2026-11-20', exerciseTimeSec: 100 }),
      w({ id: 'new', date: '2026-11-22' }),
      w({ id: 'new2', date: '2026-11-22' }), // duplicate inside the same file
    ];
    const { fresh, duplicates } = dedupeImport(existing, incoming);
    expect(fresh.map((x) => x.id)).toEqual(['new']);
    expect(duplicates).toBe(3);
  });
});

describe('timeline', () => {
  const tl = parseTimeline([
    { time: 25, action: 'UP' },
    { time: 0, action: 'down' },
    { time: 15, action: 'HOLD_DOWN' },
  ]);

  it('validates and sorts', () => {
    expect(tl.status).toBe('ok');
    expect(parseTimeline([]).status).toBe('empty');
    expect(parseTimeline([{ time: 1, action: 'JUMP' }]).status).toBe('error');
    expect(parseTimeline({ events: [{ time: 0, action: 'UP' }] }).status).toBe('ok');
  });

  it('looks up the instruction at a playback position', () => {
    if (tl.status !== 'ok') throw new Error();
    expect(getInstructionAt(tl.events, 0).current?.action).toBe('DOWN');
    const mid = getInstructionAt(tl.events, 20);
    expect(mid.current?.action).toBe('HOLD_DOWN');
    expect(mid.next?.action).toBe('UP');
    expect(mid.secondsToNext).toBe(5);
    expect(mid.progress).toBeCloseTo(0.5);
    expect(getInstructionAt(tl.events, 100).next).toBeNull();
    expect(getInstructionAt([{ time: 3, action: 'UP' }], 1).current).toBeNull();
  });

});

describe('daily series', () => {
  it('sums per day, keeps daily granularity and distinguishes empty days from zero', () => {
    const list = [
      w({ date: '2026-11-01', exerciseTimeSec: 100 }),
      w({ date: '2026-11-01', exerciseTimeSec: 50 }),
      w({ date: '2026-11-03', exerciseTimeSec: 0 }),
    ];
    const series = dailySeries(groupByDay(list), '2026-11-01', '2026-11-04');
    expect(series).toEqual([
      { date: '2026-11-01', seconds: 150, count: 2 },
      { date: '2026-11-02', seconds: null, count: 0 },
      { date: '2026-11-03', seconds: 0, count: 1 },
      { date: '2026-11-04', seconds: null, count: 0 },
    ]);
    expect(dailySeries(new Map(), '2025-01-01', '2025-12-31')).toHaveLength(365);
  });
});

describe('mergeWorkouts (browser <-> data/workouts.json)', () => {
  it('restores file-only records, keeps browser-only ones, and prefers the newer edit', async () => {
    const { mergeWorkouts } = await import('./localFileService');
    const a = w({ id: 'a', notes: 'old', updatedAt: '2026-11-20T10:00:00.000Z' });
    const a2 = w({ id: 'a', notes: 'new', updatedAt: '2026-11-21T10:00:00.000Z' });
    const b = w({ id: 'b' });
    const c = w({ id: 'c', notes: 'only in file' });
    const r = mergeWorkouts([a, b], [a2, c]);
    expect(r.merged.map((x) => x.id).sort()).toEqual(['a', 'b', 'c']);
    expect(r.merged.find((x) => x.id === 'a')!.notes).toBe('new');
    expect(r.toLocal.map((x) => x.id).sort()).toEqual(['a', 'c']);
    expect(r.fileIsStale).toBe(true); // file lacks b
  });

  it('skips file records that duplicate a browser record under another id', async () => {
    const { mergeWorkouts } = await import('./localFileService');
    const r = mergeWorkouts([w({ id: 'csv-1', notes: 'x' })], [w({ id: 'file-1', notes: 'x' })]);
    expect(r.merged.map((x) => x.id)).toEqual(['csv-1']);
    expect(r.toLocal).toHaveLength(0);
    expect(r.fileIsStale).toBe(true); // file gets rewritten without the copy
  });

  it('an empty browser never makes the file look stale', async () => {
    const { mergeWorkouts } = await import('./localFileService');
    const r = mergeWorkouts([], [w({ id: 'x' })]);
    expect(r.toLocal).toHaveLength(1);
    expect(r.fileIsStale).toBe(false);
  });
});

describe('song file picker', () => {
  it('accepts audio by MIME type', () => {
    expect(isAudioFile({ name: 'song', type: 'audio/mpeg' })).toBe(true);
    expect(isAudioFile({ name: 'x.m4a', type: 'audio/mp4' })).toBe(true);
  });
  it('falls back to the extension when the type is missing (phones)', () => {
    expect(isAudioFile({ name: 'Bring Sally Up.MP3', type: '' })).toBe(true);
    expect(isAudioFile({ name: 'song.mp3', type: 'application/octet-stream' })).toBe(true);
  });
  it('rejects non-audio files', () => {
    expect(isAudioFile({ name: 'workouts.csv', type: 'text/csv' })).toBe(false);
    expect(isAudioFile({ name: 'photo.jpg', type: '' })).toBe(false);
    expect(isAudioFile({ name: 'fake.mp3', type: 'video/mp4' })).toBe(false);
  });
});

describe('CSV timestamps and merging', () => {
  const OLD = '1970-01-01T00:00:00.000Z';
  it('treats rows without timestamps as old', () => {
    const { workouts } = csvToWorkouts('id,date,exercise_time_sec\na,2026-11-01,100', OLD);
    expect(workouts[0].updatedAt).toBe(OLD);
    expect(workouts[0].createdAt).toBe(OLD);
  });
  it('a file row without updated_at never overrides an edit made in the app', async () => {
    const { mergeWorkouts } = await import('./localFileService');
    const local = w({ id: 'a', date: '2026-11-01', exerciseTimeSec: 200, updatedAt: '2026-11-02T10:00:00.000Z' });
    const { workouts: file } = csvToWorkouts('id,date,exercise_time_sec\na,2026-11-01,100', OLD);
    const r = mergeWorkouts([local], file);
    expect(r.toLocal).toHaveLength(0);
    expect(r.merged[0].exerciseTimeSec).toBe(200);
    expect(r.fileIsStale).toBe(true);
  });
  it('brings in workouts from another device and round-trips through CSV', async () => {
    const { mergeWorkouts } = await import('./localFileService');
    const phone = w({ id: 'p', date: '2026-11-05', notes: 'from phone' });
    const pc = w({ id: 'c', date: '2026-11-06', notes: 'from pc' });
    const { workouts: file } = csvToWorkouts(workoutsToCsv([phone]), OLD);
    const r = mergeWorkouts([pc], file);
    expect(r.toLocal.map((x) => x.id)).toEqual(['p']);
    expect(r.merged.map((x) => x.id).sort()).toEqual(['c', 'p']);
  });
});

describe('Google Drive sync merge', () => {
  const at = (d: string) => `2026-11-${d}T10:00:00.000Z`;
  const now = new Date('2026-12-01T00:00:00.000Z');
  it('first sync uploads everything local', async () => {
    const { mergeSync, emptySyncFile } = await import('./syncMerge');
    const r = mergeSync([w({ id: 'a' })], {}, emptySyncFile(), now);
    expect(r.uploadNeeded).toBe(true);
    expect(r.file.workouts.map((x) => x.id)).toEqual(['a']);
    expect(r.toLocal).toHaveLength(0);
  });
  it('brings workouts from the other device in, nothing to upload when equal', async () => {
    const { mergeSync, emptySyncFile } = await import('./syncMerge');
    const a = w({ id: 'a', updatedAt: at('10') });
    const b = w({ id: 'b', date: '2026-11-11', updatedAt: at('11') });
    const r = mergeSync([a], {}, { ...emptySyncFile(), workouts: [a, b] }, now);
    expect(r.toLocal.map((x) => x.id)).toEqual(['b']);
    expect(r.uploadNeeded).toBe(false);
  });
  it('a deletion on another device removes the workout here and stays deleted', async () => {
    const { mergeSync, emptySyncFile } = await import('./syncMerge');
    const a = w({ id: 'a', updatedAt: at('10') });
    const r = mergeSync([a], {}, { ...emptySyncFile(), workouts: [], deleted: { a: at('12') } }, now);
    expect(r.deleteLocal).toEqual(['a']);
    expect(r.file.workouts).toHaveLength(0);
    expect(r.deleted).toEqual({ a: at('12') });
  });
  it('a local deletion is uploaded instead of the workout coming back', async () => {
    const { mergeSync, emptySyncFile } = await import('./syncMerge');
    const a = w({ id: 'a', updatedAt: at('10') });
    const r = mergeSync([], { a: at('12') }, { ...emptySyncFile(), workouts: [a] }, now);
    expect(r.toLocal).toHaveLength(0);
    expect(r.file.workouts).toHaveLength(0);
    expect(r.uploadNeeded).toBe(true);
  });
  it('a workout saved again after being deleted comes back', async () => {
    const { mergeSync, emptySyncFile } = await import('./syncMerge');
    const a = w({ id: 'a', updatedAt: at('15') });
    const r = mergeSync([a], {}, { ...emptySyncFile(), deleted: { a: at('12') } }, now);
    expect(r.file.workouts.map((x) => x.id)).toEqual(['a']);
    expect(r.deleted).toEqual({});
  });
  it('rejects files that are not ours', async () => {
    const { parseSyncFile } = await import('./syncMerge');
    expect(() => parseSyncFile('{"hello":1}')).toThrow();
    expect(parseSyncFile('').workouts).toEqual([]);
  });
});

describe('workout extras (feeling, effort, fail point, sleep)', () => {
  it('round-trips through CSV and validates ranges', () => {
    const src = [w({ id: 'x1', feeling: 4, effort: 8, sleepHours: 7.5 }), w({ id: 'x2' })];
    const { workouts, errors } = csvToWorkouts(workoutsToCsv(src));
    expect(errors).toEqual([]);
    const a = workouts.find((x) => x.id === 'x1')!;
    expect([a.feeling, a.effort, a.sleepHours]).toEqual([4, 8, 7.5]);
    const b = workouts.find((x) => x.id === 'x2')!;
    expect([b.feeling, b.effort, b.sleepHours]).toEqual([undefined, undefined, undefined]);
    const bad = csvToWorkouts('date;exercise_time_sec;feeling;sleep\n2026-11-01;200;6;\n2026-11-02;200;3;7,5\n');
    expect(bad.errors).toHaveLength(1);
    expect(bad.workouts[0]).toMatchObject({ feeling: 3, sleepHours: 7.5 });
  });
});

describe('insights', () => {
  it('compares groups against the usual level at the time', async () => {
    const { residuals, groupEffects, sleepGroup } = await import('./insightsService');
    // Flat 300 s, but nights with 8 h sleep score 60 s more.
    const list = Array.from({ length: 10 }, (_, i) => w({
      id: `s${i}`, date: addDays('2026-10-01', i * 2), sleepHours: i % 2 ? 8 : 6, exerciseTimeSec: i % 2 ? 360 : 300,
    }));
    const stats = groupEffects(list, residuals(list), sleepGroup);
    const good = stats.find((s) => s.key === 'd')!;
    const poor = stats.find((s) => s.key === 'b')!;
    expect(good.effect).toBeGreaterThan(20);
    expect(poor.effect).toBeLessThan(-20);
    expect(good.n).toBe(5);
  });

  it('needs two groups to compare', async () => {
    const { residuals, groupEffects, sleepGroup } = await import('./insightsService');
    const list = Array.from({ length: 6 }, (_, i) => w({ id: `t${i}`, date: addDays('2026-10-01', i), sleepHours: 8 }));
    expect(groupEffects(list, residuals(list), sleepGroup)).toEqual([]);
  });

  it('fits a trend and forecasts the next whole minute', async () => {
    const { trend } = await import('./insightsService');
    // +10 s per day for 30 days -> +70 s per week.
    const list = Array.from({ length: 16 }, (_, i) => w({ id: `r${i}`, date: addDays('2026-11-01', i * 2), exerciseTimeSec: 600 + i * 20 }));
    const t = trend(list, '2026-12-01')!;
    expect(t.perWeek).toBeCloseTo(70, 5);
    expect(t.best).toBe(900);
    expect(t.target).toBe(960);
    expect(t.targetDate).toBe('2026-12-07'); // fit is 900 s on Dec 1, needs 60 s more at 10 s/day
  });

  it('counts week streaks, rest gaps and reps', async () => {
    const { weekStreak, restGapGroups, repsFor } = await import('./insightsService');
    const dates = ['2026-11-02', '2026-11-10', '2026-11-12', '2026-11-16', '2026-11-30'];
    const list = dates.map((date, i) => w({ id: `k${i}`, date, finalSongSec: 25, completedSongs: 1 }));
    // Weeks of Nov 2, 9, 16 in a row; Nov 23 missing; Nov 30 = this week.
    expect(weekStreak(list, '2026-12-02')).toEqual({ current: 1, longest: 3 });
    const gaps = restGapGroups(list);
    expect(gaps.get('2026-11-12')?.key).toBe('1');
    expect(gaps.get('2026-11-30')?.key).toBe('5');
    const events = [
      { time: 0, action: 'DOWN' as const }, { time: 2, action: 'HOLD_DOWN' as const },
      { time: 10, action: 'UP' as const }, { time: 12, action: 'HOLD_UP' as const },
      { time: 20, action: 'DOWN' as const }, { time: 22, action: 'HOLD_DOWN' as const },
    ];
    expect(repsFor(list[0], events)).toBe(2 + 2); // one full song (2 downs) + 2 downs before 0:25
  });
});

describe('daily streak', () => {
  it('counts consecutive days and stays alive until today ends', async () => {
    const { dayStreak } = await import('./motivationService');
    const list = ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-28', '2026-11-30', '2026-12-01', '2026-12-01']
      .map((date, i) => w({ id: `d${i}`, date }));
    expect(dayStreak(list, '2026-12-01')).toMatchObject({ current: 2, longest: 3, doneToday: true });
    expect(dayStreak(list, '2026-12-02')).toMatchObject({ current: 2, longest: 3, doneToday: false });
    expect(dayStreak(list, '2026-12-03').current).toBe(0);
    expect(dayStreak([w({ date: '2026-12-01', exerciseTimeSec: 0 })], '2026-12-01').current).toBe(0);
  });
});

describe('training partners', () => {
  it('lists friends by frequency, renames and removes them', async () => {
    const { friendList, renamePartner, normalizeName } = await import('./friendsService');
    const list = [
      w({ id: 'p1', date: '2026-11-01', partners: ['Peter'] }),
      w({ id: 'p2', date: '2026-11-05', partners: ['peter', 'Jana'] }),
      w({ id: 'p3', date: '2026-11-03' }),
    ];
    expect(friendList(list, ['Eva', 'JANA'])).toEqual([
      { name: 'Peter', count: 2, last: '2026-11-05' },
      { name: 'Jana', count: 1, last: '2026-11-05' },
      { name: 'Eva', count: 0, last: null },
    ]);
    expect(normalizeName('  Peter   Novak ')).toBe('Peter Novak');
    const renamed = renamePartner(list, 'PETER', 'Jana');
    expect(renamed.map((x) => [x.id, x.partners])).toEqual([['p1', ['Jana']], ['p2', ['Jana']]]);
    const removed = renamePartner(list, 'Jana', null);
    expect(removed.map((x) => [x.id, x.partners])).toEqual([['p2', ['peter']]]);
  });

  it('round-trips partners through CSV', () => {
    const { workouts } = csvToWorkouts(workoutsToCsv([w({ id: 'c1', partners: ['Peter', 'Jana Novak'] }), w({ id: 'c2' })]));
    expect(workouts.find((x) => x.id === 'c1')!.partners).toEqual(['Peter', 'Jana Novak']);
    expect(workouts.find((x) => x.id === 'c2')!.partners).toBeUndefined();
    expect(csvToWorkouts('date;exercise_time_sec;trained with\n2026-11-01;200;Peter | Jana\n').workouts[0].partners).toEqual(['Peter', 'Jana']);
  });

  it('counts workouts together and the effect per friend', async () => {
    const { partnerStats, residuals, groupEffects, soloGroup } = await import('./insightsService');
    const list = Array.from({ length: 10 }, (_, i) => w({
      id: `q${i}`, date: addDays('2026-10-01', i * 2), partners: i % 2 ? ['Peter'] : undefined, exerciseTimeSec: i % 2 ? 400 : 300,
    }));
    const res = residuals(list);
    const stats = partnerStats(list, res);
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ name: 'Peter', n: 5, last: '2026-10-19' });
    expect(stats[0].effect!).toBeGreaterThan(30);
    const solo = groupEffects(list, res, soloGroup);
    expect(solo.find((s) => s.key === 'with')!.effect).toBeGreaterThan(30);
  });
});

describe('roomSchedule', () => {
  const plan: RoomPlan = { startAt: 10_000, rest: 60, songLen: 200, pausedTotal: 0, seq: 1 };

  it('counts down before the start', () => {
    expect(targetAt(plan, 7_000)).toEqual({ kind: 'countdown', inMs: 3_000 });
  });

  it('places song and rest by server time', () => {
    expect(targetAt(plan, 10_000 + 50_000)).toEqual({ kind: 'song', round: 1, position: 50, paused: false });
    expect(targetAt(plan, 10_000 + 230_000)).toEqual({ kind: 'rest', round: 2, remainingMs: 30_000, paused: false });
    expect(targetAt(plan, 10_000 + 260_000 + 5_000)).toEqual({ kind: 'song', round: 2, position: 5, paused: false });
  });

  it('freezes while paused and resumes together', () => {
    const paused = { ...plan, ...pausePlan(plan, 10_000 + 50_000) };
    expect(targetAt(paused, 10_000 + 90_000)).toEqual({ kind: 'song', round: 1, position: 50, paused: true });
    const resumed = { ...paused, ...resumePlan(paused, 10_000 + 90_000, 2_000)! };
    expect(resumed.pausedAt).toBeUndefined();
    // Still frozen until resumeAt...
    expect(targetAt(resumed, 10_000 + 91_000)).toMatchObject({ kind: 'song', position: 50, paused: true });
    // ...then continues from the pause point.
    expect(targetAt(resumed, 10_000 + 92_000 + 3_000)).toEqual({ kind: 'song', round: 1, position: 53, paused: false });
  });

  it('handles no rest', () => {
    expect(targetAt({ ...plan, rest: 0 }, 10_000 + 201_000)).toMatchObject({ kind: 'song', round: 2, position: 1 });
  });

  it('makes codes the database accepts', () => {
    for (let i = 0; i < 200; i++) expect(randomCode()).toMatch(CODE_RE);
    expect(normalizeCode(' ab-c d9 ')).toBe('ABCD');
  });
});

describe('motivation', () => {
  // Fri 27 .. Sun 29 Nov 2026 trained, Mon 30 missed.
  const base = [
    w({ id: 'a', date: '2026-11-26', exerciseTimeSec: 300 }),
    w({ id: 'b', date: '2026-11-27', exerciseTimeSec: 200 }),
    w({ id: 'c', date: '2026-11-28', exerciseTimeSec: 210 }),
    w({ id: 'd', date: '2026-11-29', exerciseTimeSec: 220 }),
  ];

  it('offers a streak rescue the day after a missed day', async () => {
    const { dayStreak } = await import('./motivationService');
    const s = dayStreak(base, '2026-12-01');
    expect(s.current).toBe(0);
    expect(s.rescue).toEqual({ target: 235, lost: 4, todayBest: 0 });
  });

  it('wins the streak back when the target is reached, not below it', async () => {
    const { dayStreak } = await import('./motivationService');
    const short = dayStreak([...base, w({ date: '2026-12-01', exerciseTimeSec: 230 })], '2026-12-01');
    expect(short).toMatchObject({ current: 1, rescuedToday: false });
    expect(short.rescue?.todayBest).toBe(230); // can still try again today
    const won = dayStreak([...base, w({ date: '2026-12-01', exerciseTimeSec: 235 })], '2026-12-01');
    expect(won).toMatchObject({ current: 5, rescuedToday: true, rescue: null, longest: 5 });
    // Later days keep counting through the rescued gap.
    expect(dayStreak([...base, w({ date: '2026-12-01', exerciseTimeSec: 240 }), w({ date: '2026-12-02' })], '2026-12-02').current).toBe(6);
  });

  it('caps the rescue target at the record and needs a 2+ day run', async () => {
    const { dayStreak } = await import('./motivationService');
    const atRecord = [w({ date: '2026-11-28', exerciseTimeSec: 300 }), w({ date: '2026-11-29', exerciseTimeSec: 300 })];
    expect(dayStreak(atRecord, '2026-12-01').rescue?.target).toBe(300);
    expect(dayStreak([w({ date: '2026-11-29' })], '2026-12-01').rescue).toBeNull();
    expect(dayStreak(base, '2026-12-02').rescue).toBeNull(); // two missed days: too late
  });

  it('picks a stable daily challenge from earlier workouts', async () => {
    const { challengeFor } = await import('./motivationService');
    expect(challengeFor(base.slice(0, 2), '2026-12-02')).toBeNull();
    expect(challengeFor(base, '2026-12-01')?.kind).toBe('rescue');
    const c = challengeFor(base, '2026-11-30')!; // Monday
    expect(['last', 'average', 'near-record']).toContain(c.kind);
    expect(challengeFor([...base, w({ date: '2026-11-30', exerciseTimeSec: 999 })], '2026-11-30')).toEqual(c); // same-day workouts don't move it
    expect(challengeFor(base, '2026-12-06')).toMatchObject({ kind: 'record', target: 301 }); // Sunday
  });

  it('lists milestones to beat, lowest first, merging close ones', async () => {
    const { milestones } = await import('./motivationService');
    const ms = milestones(base, '2026-11-30');
    expect(ms[0].sec).toBeGreaterThanOrEqual(220); // last workout, or a challenge just above it replacing it
    expect(ms.filter((m) => m.sec < 225)).toHaveLength(1);
    expect(ms[ms.length - 1]).toMatchObject({ key: 'record', sec: 300 });
    expect(ms.map((m) => m.sec)).toEqual([...ms.map((m) => m.sec)].sort((a, b) => a - b));
  });

  it('works out what a workout achieved', async () => {
    const { achievementsOf } = await import('./motivationService');
    const a = achievementsOf(base, { id: 'new', date: '2026-11-30', startTime: '18:00', exerciseTimeSec: 320 });
    expect(a).toMatchObject({ record: true, recordBy: 20, previousRecord: 300, streak: 5, challengeDone: true });
    const first = achievementsOf([], { id: 'x', date: '2026-11-30', exerciseTimeSec: 100 });
    expect(first.record).toBe(false);
  });
});
