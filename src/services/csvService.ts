import type { Workout, WorkoutSource } from '../types/workout';
import { isValidDateKey, newId, parseDuration } from '../utils/time';

/** Column order of exported files. Import matches headers by name (case-insensitive). */
export const CSV_COLUMNS = [
  'id',
  'date',
  'start_time',
  'exercise_time_sec',
  'completed_songs',
  'final_song_sec',
  'session_duration_sec',
  'rest_duration_sec',
  'source',
  'notes',
  'feeling',
  'effort',
  'sleep_hours',
  'partners',
  'exercise',
  'created_at',
  'updated_at',
] as const;

// ---------- writing ----------

function escapeCell(value: unknown, delimiter: string): string {
  if (value === undefined || value === null) return '';
  const s = String(value);
  // Quote when the cell contains the delimiter, quotes, line breaks or leading/trailing spaces.
  if (s.includes(delimiter) || /["\r\n]/.test(s) || s !== s.trim()) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function workoutsToCsv(workouts: Workout[], delimiter = ','): string {
  const rows = [CSV_COLUMNS.join(delimiter)];
  const sorted = [...workouts].sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
  for (const w of sorted) {
    const cells: Record<(typeof CSV_COLUMNS)[number], unknown> = {
      id: w.id,
      date: w.date,
      start_time: w.startTime,
      exercise_time_sec: w.exerciseTimeSec,
      completed_songs: w.completedSongs,
      final_song_sec: w.finalSongSec,
      session_duration_sec: w.sessionDurationSec,
      rest_duration_sec: w.restDurationSec,
      source: w.source,
      notes: w.notes,
      feeling: w.feeling,
      effort: w.effort,
      sleep_hours: w.sleepHours,
      partners: w.partners?.join(', '),
      exercise: w.exercise,
      created_at: w.createdAt,
      updated_at: w.updatedAt,
    };
    rows.push(CSV_COLUMNS.map((c) => escapeCell(cells[c], delimiter)).join(delimiter));
  }
  // CRLF + BOM so Excel on Windows opens UTF-8 (accents, emoji) correctly.
  return '﻿' + rows.join('\r\n') + '\r\n';
}

// ---------- parsing ----------

/** RFC 4180 parser: quoted cells, escaped quotes, embedded delimiters and line breaks. */
export function parseCsv(text: string, delimiter?: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const delim = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

/** Comma, semicolon (European Excel) or tab – decided from the header line. */
export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = [',', ';', '\t'].map((d) => ({ d, n: firstLine.split(d).length - 1 }));
  counts.sort((a, b) => b.n - a.n);
  return counts[0].n > 0 ? counts[0].d : ',';
}

// Header aliases so hand-made spreadsheets import too.
const ALIASES: Record<string, string> = {
  date: 'date', workout_date: 'date', day: 'date',
  start_time: 'start_time', start: 'start_time', time: 'start_time',
  exercise_time_sec: 'exercise_time_sec', exercise_time: 'exercise_time_sec', total_exercise_time: 'exercise_time_sec', exercise_sec: 'exercise_time_sec',
  completed_songs: 'completed_songs', songs: 'completed_songs', rounds: 'completed_songs', completed_rounds: 'completed_songs',
  final_song_sec: 'final_song_sec', final_song: 'final_song_sec', final_unfinished_song: 'final_song_sec', final_round_sec: 'final_song_sec',
  session_duration_sec: 'session_duration_sec', session_duration: 'session_duration_sec', total_session_duration: 'session_duration_sec',
  rest_duration_sec: 'rest_duration_sec', rest_duration: 'rest_duration_sec', rest: 'rest_duration_sec', rest_sec: 'rest_duration_sec',
  notes: 'notes', note: 'notes', description: 'notes', comment: 'notes',
  feeling: 'feeling', mood: 'feeling', effort: 'effort', rpe: 'effort',
  sleep_hours: 'sleep_hours', sleep: 'sleep_hours',
  partners: 'partners', partner: 'partners', trained_with: 'partners', friends: 'partners', with: 'partners',
  source: 'source', id: 'id', exercise: 'exercise', created_at: 'created_at', updated_at: 'updated_at',
};

function normHeader(h: string): string {
  const k = h.trim().toLowerCase().replace(/[\s\-/()]+/g, '_').replace(/_+$/, '');
  return ALIASES[k] ?? k;
}

/** Accept YYYY-MM-DD, YYYY/MM/DD and D.M.YYYY. */
export function normaliseDate(v: string): string | null {
  const s = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  let key: string | null = null;
  if (m) key = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})$/.exec(s);
  if (m) key = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return key && isValidDateKey(key) ? key : null;
}

function parseDur(v: string | undefined, field: string, required: boolean): number | undefined {
  const raw = (v ?? '').trim().replace(',', '.');
  if (raw === '') {
    if (required) throw new Error(`${field} is required`);
    return undefined;
  }
  const n = parseDuration(raw);
  if (n === null || Number.isNaN(n) || n < 0) throw new Error(`invalid ${field} "${v}"`);
  return Math.round(n * 10) / 10;
}

function parseNum(v: string | undefined, field: string, min: number, max: number, integer: boolean): number | undefined {
  const raw = (v ?? '').trim().replace(',', '.');
  if (raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new Error(`invalid ${field} "${v}" (${min}-${max})`);
  }
  return n;
}

/** "Peter, Jana" (also | or ; between names) -> ['Peter', 'Jana']; empty -> undefined. */
function parsePartners(v: string | undefined): string[] | undefined {
  const names: string[] = [];
  for (const raw of (v ?? '').split(/[|,;]/)) {
    const n = raw.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (n && !names.some((x) => x.toLowerCase() === n.toLowerCase())) names.push(n);
  }
  return names.length ? names : undefined;
}

export interface CsvImportResult {
  workouts: Workout[];
  errors: { row: number; message: string }[];
}

/**
 * @param missingTimestamp value for rows without created_at / updated_at. Imports use "now";
 *   the linked-file sync passes an old date so such rows never override newer edits when merging.
 */
export function csvToWorkouts(text: string, missingTimestamp = new Date().toISOString()): CsvImportResult {
  const rows = parseCsv(text);
  if (rows.length === 0) return { workouts: [], errors: [{ row: 0, message: 'The file is empty.' }] };
  const headers = rows[0].map(normHeader);
  for (const required of ['date', 'exercise_time_sec']) {
    if (!headers.includes(required)) {
      return { workouts: [], errors: [{ row: 1, message: `Missing required column "${required}".` }] };
    }
  }
  const workouts: Workout[] = [];
  const errors: CsvImportResult['errors'] = [];
  const now = missingTimestamp;
  for (let r = 1; r < rows.length; r++) {
    const rec: Record<string, string> = {};
    headers.forEach((h, i) => {
      rec[h] = rows[r][i] ?? '';
    });
    try {
      const date = normaliseDate(rec.date ?? '');
      if (!date) throw new Error(`invalid date "${rec.date}"`);
      const songsRaw = (rec.completed_songs ?? '').trim();
      const completedSongs = songsRaw === '' ? 0 : Number(songsRaw);
      if (!Number.isInteger(completedSongs) || completedSongs < 0) throw new Error(`invalid completed songs "${songsRaw}"`);
      const startTime = (rec.start_time ?? '').trim();
      if (startTime && !/^\d{1,2}:\d{2}$/.test(startTime)) throw new Error(`invalid start time "${startTime}"`);
      const sourceRaw = (rec.source ?? '').trim().toLowerCase();
      const source: WorkoutSource = sourceRaw === 'tracked' || sourceRaw === 'automatic' ? 'tracked' : 'manual';
      workouts.push({
        id: (rec.id ?? '').trim() || newId(),
        exercise: (rec.exercise ?? '').trim() || 'bsu',
        date,
        startTime: startTime ? startTime.padStart(5, '0') : undefined,
        exerciseTimeSec: parseDur(rec.exercise_time_sec, 'exercise time', true)!,
        completedSongs,
        finalSongSec: parseDur(rec.final_song_sec, 'final song duration', false),
        sessionDurationSec: parseDur(rec.session_duration_sec, 'session duration', false),
        restDurationSec: parseDur(rec.rest_duration_sec, 'rest duration', false),
        notes: rec.notes ?? '',
        feeling: parseNum(rec.feeling, 'feeling', 1, 5, true),
        effort: parseNum(rec.effort, 'effort', 1, 10, true),
        sleepHours: parseNum(rec.sleep_hours, 'sleep hours', 0, 24, false),
        partners: parsePartners(rec.partners),
        source,
        createdAt: (rec.created_at ?? '').trim() || now,
        updatedAt: (rec.updated_at ?? '').trim() || now,
      });
    } catch (err) {
      errors.push({ row: r + 1, message: (err as Error).message });
    }
  }
  return { workouts, errors };
}

/**
 * Content fingerprint used to skip duplicates when the same data is imported
 * twice – even from files that carry no id column.
 */
export function fingerprint(w: Pick<Workout, 'date' | 'startTime' | 'exerciseTimeSec' | 'completedSongs' | 'notes'>): string {
  return [w.date, w.startTime ?? '', w.exerciseTimeSec.toFixed(1), w.completedSongs, (w.notes ?? '').trim()].join('|');
}

/** Split incoming records into new ones and duplicates of existing/earlier rows. */
export function dedupeImport(existing: Workout[], incoming: Workout[]): { fresh: Workout[]; duplicates: number } {
  const ids = new Set(existing.map((w) => w.id));
  const prints = new Set(existing.map(fingerprint));
  const fresh: Workout[] = [];
  let duplicates = 0;
  for (const w of incoming) {
    const fp = fingerprint(w);
    if (ids.has(w.id) || prints.has(fp)) {
      duplicates++;
      continue;
    }
    ids.add(w.id);
    prints.add(fp);
    fresh.push(w);
  }
  return { fresh, duplicates };
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
