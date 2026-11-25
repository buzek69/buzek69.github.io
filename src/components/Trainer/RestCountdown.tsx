import { formatDuration } from '../../utils/time';

export default function RestCountdown({ remaining, duration, nextRound, paused }: {
  remaining: number;
  duration: number;
  nextRound: number;
  paused: boolean;
}) {
  const frac = duration > 0 ? Math.min(1, remaining / duration) : 0;
  const r = 88;
  const c = 2 * Math.PI * r;
  return (
    <div className={`indicator rest ${paused ? 'is-paused' : ''}`} role="timer" aria-label="Rest countdown">
      <div className="rest-ring">
        <svg viewBox="0 0 200 200" width="230" height="230" aria-hidden="true">
          <circle cx="100" cy="100" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="10" />
          <circle cx="100" cy="100" r={r} fill="none" stroke="var(--rest)" strokeWidth="10" strokeLinecap="round"
            strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform="rotate(-90 100 100)" />
        </svg>
        <div className="rest-center">
          <div className="ind-kicker">REST</div>
          <div className="rest-time mono">{formatDuration(Math.ceil(remaining))}</div>
        </div>
      </div>
      <div className="upcoming"><span className="muted">Next</span><strong>Round {nextRound} starts automatically</strong></div>
      {paused && <div className="paused-badge">PAUSED</div>}
    </div>
  );
}
