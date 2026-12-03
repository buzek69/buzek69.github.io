import { useState, useSyncExternalStore } from 'react';
import {
  clearRoomError, createRoom, getMyName, getRoomState, joinRoom, leaveRoom, subscribeRoom, type RoomMember,
} from '../../services/roomService';
import { CODE_ALPHABET, normalizeCode } from '../../services/roomSchedule';
import { MAX_NAME } from '../../services/friendsService';
import { formatDuration } from '../../utils/time';

export function useRoom() {
  return useSyncExternalStore(subscribeRoom, getRoomState);
}

/** "Train together": create or join a room by code; in a room, shows who's there and how they're doing. */
export default function TrainTogether({ songLen }: { songLen: number }) {
  const room = useRoom();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(getMyName);
  const [code, setCode] = useState('');

  if (room.status === 'in-room') {
    const mismatch = room.members.some((m) => m.songLen && songLen && Math.abs(m.songLen - songLen) > 0.5);
    return (
      <section className="card together in-room" aria-label="Train together">
        <div className="together-head">
          <div>
            <div className="eyebrow">Train together · room</div>
            <div className="room-code mono" aria-label={`Room code ${room.code?.split('').join(' ')}`}>{room.code}</div>
          </div>
          <button className="btn ghost" onClick={() => {
            if (room.isHost && room.members.length > 1 && !window.confirm('Leaving closes the room for everyone. Leave?')) return;
            void leaveRoom();
          }}>{room.isHost ? 'Close room' : 'Leave'}</button>
        </div>
        <p className="small muted">
          Friends open the app, tap Train together and type this code. START begins the song for everyone at the same moment;
          PAUSE pauses everyone. FAIL only ends your own workout.
        </p>
        <ul className="member-list">
          {room.members.map((m) => <MemberRow key={m.uid} m={m} me={m.uid === room.uid} />)}
        </ul>
        {room.members.length < 2 && <p className="small muted">Waiting for friends to join...</p>}
        {mismatch && (
          <p className="small warn-text">
            Someone's song file has a different length. You'll stay in step, but the ends of songs may not line up.
          </p>
        )}
        {room.error && <p className="error-text small">{room.error}</p>}
      </section>
    );
  }

  if (!open) {
    return (
      <button className="btn ghost together-open" onClick={() => { setOpen(true); clearRoomError(); }}>
        👥 Train together
      </button>
    );
  }

  const busy = room.status === 'connecting';
  const validCode = normalizeCode(code).length === 4;
  return (
    <section className="card together" aria-label="Train together">
      <div className="together-head">
        <h3>Train together</h3>
        <button className="btn ghost icon" onClick={() => setOpen(false)} aria-label="Close">✕</button>
      </div>
      <p className="small muted">
        Do the workout at the same time as friends somewhere else: the song starts, pauses and rests in step on every phone.
        Everyone needs their own song file.
      </p>
      <label className="field">
        <span>Your name</span>
        <input value={name} maxLength={MAX_NAME} placeholder="So friends see who joined" onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="together-actions">
        <button className="btn primary" disabled={busy || !name.trim()} onClick={() => void createRoom(name)}>
          {busy ? 'Connecting...' : 'Create a room'}
        </button>
        <span className="muted small">or</span>
        <span className="row gap-sm">
          <input className="code-input mono" value={code} placeholder="CODE" aria-label="Room code" maxLength={4}
            autoCapitalize="characters" autoComplete="off" spellCheck={false}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            onKeyDown={(e) => { if (e.key === 'Enter' && validCode && name.trim()) void joinRoom(code, name); }} />
          <button className="btn" disabled={busy || !validCode || !name.trim()} onClick={() => void joinRoom(code, name)}>Join</button>
        </span>
      </div>
      {room.error && <p className="error-text small">{room.error}</p>}
      <p className="small muted">
        Rooms use Google Firebase: your name and live workout status (round, time) are shared with the room while you're in it.
        Codes use {CODE_ALPHABET.length} letters and digits, no O/0 or I/1.
      </p>
    </section>
  );
}

function MemberRow({ m, me }: { m: RoomMember; me: boolean }) {
  const status = m.phase === 'song' ? `Round ${m.round ?? 1}`
    : m.phase === 'rest' ? 'Resting'
      : m.phase === 'review' ? 'Finished'
        : 'Ready';
  return (
    <li className={`member ${m.phase === 'song' || m.phase === 'rest' ? 'going' : ''}`}>
      <span className="member-name">{m.name}{me && <em className="muted"> (you)</em>}</span>
      <span className="muted small">{status}</span>
      <span className="mono small">{m.exerciseSec ? formatDuration(m.exerciseSec) : ''}</span>
    </li>
  );
}
