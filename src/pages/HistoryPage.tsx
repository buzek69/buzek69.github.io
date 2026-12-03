import { useMemo, useState } from 'react';
import { useWorkouts } from '../hooks/useWorkouts';
import type { Workout } from '../types/workout';
import { removeWorkout } from '../services/workoutStore';
import Modal from '../components/common/Modal';
import WorkoutDetails, { SourceBadge } from '../components/common/WorkoutDetails';
import ResultImage from '../components/common/ResultImage';
import WorkoutForm from '../components/History/WorkoutForm';
import DataPanel from '../components/History/DataPanel';
import FriendsPanel from '../components/History/FriendsPanel';
import DrivePanel from '../components/History/DrivePanel';
import { SongPanel } from '../components/Trainer/SongPicker';
import { useEngine } from '../hooks/useEngine';
import { formatDateLabel, formatDuration } from '../utils/time';

type SourceFilter = 'all' | 'tracked' | 'manual';

/** Workouts shown before "Show all", so the sections below the list stay within reach. */
const COLLAPSED_COUNT = 5;

export default function HistoryPage() {
  const { workouts, loaded, error } = useWorkouts();
  const [imageFor, setImageFor] = useState<string | null>(null);
  const engine = useEngine();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<SourceFilter>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<Workout | 'new' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workouts.filter((w) =>
      (!from || w.date >= from) &&
      (!to || w.date <= to) &&
      (source === 'all' || w.source === source) &&
      (!q || w.notes.toLowerCase().includes(q) || w.date.includes(q) || !!w.partners?.some((p) => p.toLowerCase().includes(q))));
  }, [workouts, from, to, query, source]);

  const totalSec = filtered.reduce((s, w) => s + w.exerciseTimeSec, 0);
  const hasFilters = from || to || query || source !== 'all';
  // While filtering, show every match; otherwise only the latest few until "Show all".
  const visible = showAll || hasFilters ? filtered : filtered.slice(0, COLLAPSED_COUNT);
  const hidden = filtered.length - visible.length;

  const del = async (w: Workout) => {
    if (!window.confirm(`Delete the workout from ${formatDateLabel(w.date)}${w.startTime ? ` ${w.startTime}` : ''} (${formatDuration(w.exerciseTimeSec)})?`)) return;
    try {
      await removeWorkout(w.id);
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>History</h1>
        <button className="btn primary" onClick={() => setEditing('new')}>+ Add workout</button>
      </div>

      {(error || actionError) && <div className="banner error">{error ?? actionError}</div>}

      <section className="card">
        <div className="filter-row">
          <input type="search" placeholder="Search notes or friends..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search notes" />
          <div className="row gap-sm wrap">
            <label className="field inline"><span>From</span><input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field inline"><span>To</span><input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
            <select value={source} onChange={(e) => setSource(e.target.value as SourceFilter)} aria-label="Source">
              <option value="all">All sources</option>
              <option value="tracked">Tracked</option>
              <option value="manual">Manual</option>
            </select>
            {hasFilters && <button className="btn ghost" onClick={() => { setFrom(''); setTo(''); setQuery(''); setSource('all'); }}>Clear</button>}
          </div>
        </div>
        <p className="small muted">{filtered.length} of {workouts.length} workouts · {formatDuration(totalSec)} exercise time</p>

        {!loaded ? (
          <p className="muted">Loading...</p>
        ) : filtered.length === 0 ? (
          <div className="empty">
            {workouts.length === 0
              ? <p className="muted">No workouts saved yet. Complete one on the <a href="#/trainer">Trainer</a>, add one manually, or import a CSV under Backup below.</p>
              : <p className="muted">No workouts match the filters.</p>}
          </div>
        ) : (
          <ul className="workout-list">
            {visible.map((w) => {
              const open = expanded === w.id;
              return (
                <li key={w.id} className={open ? 'open' : ''}>
                  <button className="wl-row" onClick={() => setExpanded(open ? null : w.id)} aria-expanded={open}>
                    <span className="wl-date">
                      <strong>{formatDateLabel(w.date)}</strong>
                      <span className="muted small">{w.startTime ?? ''}</span>
                    </span>
                    <span className="wl-time mono">{formatDuration(w.exerciseTimeSec)}</span>
                    <span className="wl-songs muted small">{w.completedSongs} song{w.completedSongs === 1 ? '' : 's'}</span>
                    <span className="wl-notes muted small">{w.notes}</span>
                    <SourceBadge source={w.source} />
                  </button>
                  {open && (
                    <div className="wl-details">
                      <WorkoutDetails w={w} />
                      <div className="row gap">
                        <button className="btn" onClick={() => setEditing(w)}>Edit</button>
                        <button className="btn ghost" onClick={() => setImageFor(imageFor === w.id ? null : w.id)}>📸 Image</button>
                        <button className="btn danger" onClick={() => del(w)}>Delete</button>
                      </div>
                      {imageFor === w.id && <ResultImage workouts={workouts} workout={w} />}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {hidden > 0 && (
          <button className="btn ghost show-all" onClick={() => setShowAll(true)}>
            Show all {filtered.length} workouts ▾
          </button>
        )}
        {showAll && !hasFilters && filtered.length > COLLAPSED_COUNT && (
          <button className="btn ghost show-all" onClick={() => setShowAll(false)}>Show only the latest {COLLAPSED_COUNT} ▴</button>
        )}
      </section>

      <DrivePanel />

      <details className="card more-panel">
        <summary>Friends, backup &amp; song file</summary>
        <div className="more-body">
          <FriendsPanel />
          <DataPanel />
          <SongPanel disabled={engine.phase === 'song' || engine.phase === 'rest'} />
        </div>
      </details>

      {editing && (
        <Modal title={editing === 'new' ? 'Add workout' : 'Edit workout'} onClose={() => setEditing(null)}>
          <WorkoutForm existing={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}
