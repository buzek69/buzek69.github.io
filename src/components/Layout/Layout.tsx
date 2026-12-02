import type { ReactNode } from 'react';
import type { Route } from '../../hooks/useHashRoute';
import { useEngine } from '../../hooks/useEngine';
import { useWakeLock } from '../../hooks/useWakeLock';

const NAV: { route: Route; label: string }[] = [
  { route: 'trainer', label: 'Trainer' },
  { route: 'progress', label: 'Progress' },
  { route: 'history', label: 'History' },
];

export default function Layout({ route, children }: { route: Route; children: ReactNode }) {
  const engine = useEngine();
  const live = engine.phase === 'song' || engine.phase === 'rest';
  const unsaved = engine.phase === 'review';
  useWakeLock(live);

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/trainer" aria-label="Bring Sally Up Trainer">
          <svg viewBox="0 0 64 64" width="26" height="26" aria-hidden="true">
            <rect width="64" height="64" rx="14" fill="var(--surface-3)" />
            <path d="M32 10 L50 30 H38 V54 H26 V30 H14 Z" fill="var(--up)" />
          </svg>
          <span>Bring Sally Up</span>
        </a>
        <nav className="nav">
          {NAV.map((n) => (
            <a key={n.route} href={`#/${n.route}`} className={route === n.route ? 'active' : ''}
              aria-current={route === n.route ? 'page' : undefined}>
              {n.label}
              {n.route === 'trainer' && route !== 'trainer' && (live || unsaved) && (
                <span className={`live-dot ${unsaved ? 'warn' : ''}`} title={unsaved ? 'Unsaved workout result' : 'Workout in progress'} />
              )}
            </a>
          ))}
        </nav>
      </header>
      <main className="main">{children}</main>
    </div>
  );
}
