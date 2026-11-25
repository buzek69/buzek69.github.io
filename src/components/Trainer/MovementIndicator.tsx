import type { MovementAction } from '../../types/timeline';
import type { TimelineLoadResult } from '../../services/timelineService';
import { getInstructionAt } from '../../services/timelineService';

const LABEL: Record<MovementAction, { main: string; sub: string }> = {
  DOWN: { main: 'DOWN', sub: 'Move down' },
  HOLD_DOWN: { main: 'HOLD', sub: 'Stay down' },
  UP: { main: 'UP', sub: 'Move up' },
  HOLD_UP: { main: 'HOLD', sub: 'Stay up' },
};

const CLASS: Record<MovementAction, string> = {
  DOWN: 'move-down',
  HOLD_DOWN: 'hold-down',
  UP: 'move-up',
  HOLD_UP: 'hold-up',
};

/** Large arrow. Movement = solid arrow; hold = outlined arrow pressed against a bar. */
export function Arrow({ action, size = 200 }: { action: MovementAction; size?: number }) {
  const isUp = action === 'UP' || action === 'HOLD_UP';
  const hold = action === 'HOLD_UP' || action === 'HOLD_DOWN';
  return (
    <svg className="arrow" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true"
      style={{ transform: isUp ? undefined : 'rotate(180deg)' }}>
      {hold ? (
        <>
          <rect x="10" y="4" width="80" height="10" rx="3" fill="currentColor" />
          <polygon points="50,24 86,60 64,60 64,94 36,94 36,60 14,60" fill="none" stroke="currentColor"
            strokeWidth="6" strokeLinejoin="round" />
        </>
      ) : (
        <polygon points="50,6 94,52 66,52 66,94 34,94 34,52 6,52" fill="currentColor" />
      )}
    </svg>
  );
}

interface Props {
  timeline: TimelineLoadResult | null;
  position: number;
  paused: boolean;
  idle: boolean;
}

export default function MovementIndicator({ timeline, position, paused, idle }: Props) {
  if (!timeline) {
    return <div className="indicator setup"><p>Loading movement timeline...</p></div>;
  }
  if (timeline.status !== 'ok') {
    return (
      <div className="indicator setup">
        <h3>{timeline.status === 'empty' ? 'Movement timeline not configured' : 'Movement timeline has an error'}</h3>
        {timeline.status === 'error' && <p className="error-text">{timeline.message}</p>}
        <p>
          Movement arrows follow <code>public/data/bsu-timeline.json</code>. Create it with the
          <strong> Timeline recorder</strong> below (tap along with the song), or edit the file by hand,
          then press <strong>Reload timeline</strong>.
        </p>
        <p className="muted">The workout timer works without a timeline. Only the arrows are disabled.</p>
      </div>
    );
  }

  const state = getInstructionAt(timeline.events, position);
  // Before START, show a neutral "ready" panel previewing the first movement.
  const { current, next, secondsToNext, progress } = idle
    ? { current: null, next: timeline.events[0] ?? null, secondsToNext: null, progress: 0 }
    : state;

  if (!current) {
    // Before the first cue (song intro, or idle preview).
    return (
      <div className="indicator neutral">
        <div className="ind-main">
          <div className="ind-text">
            <div className="ind-label">{idle ? 'READY' : 'GET READY'}</div>
            <div className="ind-sub">{idle ? 'Press START (or Space)' : 'Get into the start position'}</div>
          </div>
        </div>
        {next && <Upcoming action={next.action} seconds={idle ? null : secondsToNext} />}
      </div>
    );
  }

  const isHold = current.action === 'HOLD_DOWN' || current.action === 'HOLD_UP';
  return (
    <div className={`indicator ${CLASS[current.action]} ${paused ? 'is-paused' : ''}`}
      role="status" aria-live="assertive" aria-label={`${LABEL[current.action].sub}`}>
      <div className="ind-main">
        <div className="ind-arrow" key={`${current.time}-${current.action}`}>
          <Arrow action={current.action} />
        </div>
        <div className="ind-text">
          {isHold && <div className="ind-kicker">{current.action === 'HOLD_DOWN' ? 'DOWN' : 'UP'}</div>}
          <div className="ind-label">{LABEL[current.action].main}</div>
          <div className="ind-sub">{LABEL[current.action].sub}</div>
        </div>
      </div>
      {next ? <Upcoming action={next.action} seconds={secondsToNext} /> : <div className="upcoming muted">Last movement</div>}
      <div className="ind-progress"><span style={{ width: `${progress * 100}%` }} /></div>
      {paused && <div className="paused-badge">PAUSED</div>}
    </div>
  );
}

function Upcoming({ action, seconds }: { action: MovementAction; seconds: number | null }) {
  const name = action === 'HOLD_DOWN' ? 'HOLD DOWN' : action === 'HOLD_UP' ? 'HOLD UP' : action;
  return (
    <div className={`upcoming ${CLASS[action]}`}>
      <span className="muted">Next</span>
      <Arrow action={action} size={28} />
      <strong>{name}</strong>
      {seconds != null && <span className="mono">in {seconds.toFixed(1)}s</span>}
    </div>
  );
}
