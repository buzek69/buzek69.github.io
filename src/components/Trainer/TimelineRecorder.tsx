import { useEffect, useMemo, useRef, useState } from 'react';
import Modal from '../common/Modal';
import { getAudio } from '../../services/audioService';
import { buildTimelineFromCues } from '../../services/timelineService';
import { downloadText } from '../../services/csvService';
import { formatDuration } from '../../utils/time';

type Cue = { time: number; dir: 'down' | 'up' };

/**
 * Tap along with the song to generate public/data/bsu-timeline.json.
 * Press D / Down-arrow on "Bring Sally down", U / Up-arrow on "Bring Sally up".
 */
export default function TimelineRecorder({ onClose }: { onClose: () => void }) {
  const audio = getAudio();
  const [recording, setRecording] = useState(false);
  const [cues, setCues] = useState<Cue[]>([]);
  const [position, setPosition] = useState(0);
  const [movementSec, setMovementSec] = useState(1.5);
  const [offsetSec, setOffsetSec] = useState(0.25);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const recordingRef = useRef(false);

  const stop = () => {
    audio.pause();
    recordingRef.current = false;
    setRecording(false);
  };

  const start = async () => {
    setError(null);
    setCues([]);
    try {
      await audio.playFrom(0);
      recordingRef.current = true;
      setRecording(true);
    } catch (err) {
      setError(audio.errorMessage || (err as Error).message);
    }
  };

  const mark = (dir: Cue['dir']) => {
    if (!recordingRef.current) return;
    setCues((c) => [...c, { time: audio.currentTime, dir }]);
  };

  useEffect(() => {
    const id = setInterval(() => setPosition(audio.currentTime), 100);
    const onEnded = () => {
      recordingRef.current = false;
      setRecording(false);
    };
    audio.el.addEventListener('ended', onEnded);
    const onKey = (e: KeyboardEvent) => {
      if (!recordingRef.current || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'd' || e.key === 'ArrowDown') { e.preventDefault(); mark('down'); }
      else if (k === 'u' || e.key === 'ArrowUp') { e.preventDefault(); mark('up'); }
      else if (e.key === 'Backspace') { e.preventDefault(); setCues((c) => c.slice(0, -1)); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(id);
      audio.el.removeEventListener('ended', onEnded);
      window.removeEventListener('keydown', onKey);
      recordingRef.current = false;
      audio.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const events = useMemo(() => buildTimelineFromCues(cues, movementSec, offsetSec), [cues, movementSec, offsetSec]);
  const json = useMemo(() => JSON.stringify(events, null, 2), [events]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Clipboard not available. Use Download instead.');
    }
  };

  return (
    <Modal title="Timeline recorder" onClose={() => { stop(); onClose(); }} wide>
      <ol className="steps">
        <li>Press <strong>Record</strong>. The song plays from the start.</li>
        <li>Tap <kbd>D</kbd> / <kbd>↓</kbd> on every <em>"Bring Sally down"</em> and <kbd>U</kbd> / <kbd>↑</kbd> on every <em>"Bring Sally up"</em>. <kbd>Backspace</kbd> undoes the last tap.</li>
        <li>Download the JSON and save it as <code>public/data/bsu-timeline.json</code> (replace the old file), then press <strong>Reload timeline</strong> on the Trainer page.</li>
      </ol>

      <div className="row gap wrap">
        <label className="field inline">
          <span>Movement time (s)</span>
          <input type="number" min={0.2} max={5} step={0.1} value={movementSec}
            onChange={(e) => setMovementSec(Math.max(0.2, Number(e.target.value) || 0.2))} />
        </label>
        <label className="field inline">
          <span>Reaction compensation (s)</span>
          <input type="number" min={0} max={1} step={0.05} value={offsetSec}
            onChange={(e) => setOffsetSec(Math.min(1, Math.max(0, Number(e.target.value) || 0)))} />
        </label>
      </div>
      <p className="muted small">Each tap creates a DOWN/UP instruction; after the movement time it switches to HOLD.
        Reaction compensation shifts taps earlier to offset your reaction delay.</p>

      <div className="recorder-pad">
        <div className="mono big">{formatDuration(position, { tenths: true })} / {formatDuration(audio.duration)}</div>
        <div className="row gap">
          <button className="btn pad down" onClick={() => mark('down')} disabled={!recording}>↓ DOWN cue</button>
          <button className="btn pad up" onClick={() => mark('up')} disabled={!recording}>↑ UP cue</button>
        </div>
        <div className="row gap">
          {!recording
            ? <button className="btn primary" onClick={start} disabled={audio.status !== 'ready'}>{cues.length ? 'Record again' : 'Record'}</button>
            : <button className="btn" onClick={stop}>Stop</button>}
          <span className="muted">{cues.length} taps · {events.length} timeline events</span>
        </div>
      </div>

      {error && <p className="error-text">{error}</p>}

      {events.length > 0 && !recording && (
        <>
          <textarea className="json-preview mono" readOnly value={json} rows={8} />
          <div className="row gap">
            <button className="btn primary" onClick={() => downloadText('bsu-timeline.json', json + '\n', 'application/json')}>Download bsu-timeline.json</button>
            <button className="btn" onClick={copy}>{copied ? 'Copied' : 'Copy JSON'}</button>
          </div>
        </>
      )}
    </Modal>
  );
}
