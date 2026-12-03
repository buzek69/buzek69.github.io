/**
 * "Train together": a room code that friends join so everyone's song plays in step,
 * wherever they are. Uses Firebase (Realtime Database + anonymous sign-in), loaded only
 * when the user creates or joins a room. Only the room's plan and each member's name and
 * live status go to Firebase; workouts stay on the device.
 *
 * Database layout (see firebase/database.rules.json):
 *   rooms/{CODE}: { host, createdAt, state: RoomPlan, members: { uid: { name, ...status } } }
 */
import { FIREBASE_CONFIG } from '../config';
import { getAudio } from './audioService';
import { primeChime } from '../utils/chime';
import { getEngine } from './timerService';
import { normalizeName } from './friendsService';
import { CODE_RE, normalizeCode, pausePlan, randomCode, resumePlan, targetAt, type RoomPlan, type RoomTarget } from './roomSchedule';

type Fb = {
  db: import('firebase/database').Database;
  uid: string;
  m: typeof import('firebase/database');
};

export interface RoomMember {
  uid: string;
  name: string;
  phase?: string;
  round?: number;
  exerciseSec?: number;
  songLen?: number;
  updatedAt?: number;
}

export interface RoomState {
  status: 'off' | 'connecting' | 'in-room';
  code: string | null;
  uid: string | null;
  isHost: boolean;
  members: RoomMember[];
  plan: RoomPlan | null;
  /** Where the shared timeline is now (null without a plan). */
  target: RoomTarget | null;
  /** This device is following the current plan with its trainer. */
  following: boolean;
  error: string | null;
}

export const roomsAvailable = !!FIREBASE_CONFIG.apiKey;

const NAME_KEY = 'bsu.myName';
const START_DELAY_MS = 5000;
const RESUME_DELAY_MS = 2000;
const LOOP_MS = 250;
const STATUS_MS = 2000;
/** Joining after this much of a session has passed only happens if someone is still going. */
const LATE_JOIN_MS = 15000;

let fb: Fb | null = null;
let serverOffset = 0;
let unsubs: (() => void)[] = [];
let loopTimer: ReturnType<typeof setInterval> | null = null;
let lastStatusAt = 0;
let followSeq: number | null = null;
let doneSeq: number | null = null;
/** Other members seen while following the latest session: prefills "Trained with". */
let sessionNames = new Set<string>();
/** Trainer session id of the workout done in the room. */
let sessionWorkoutId = '';

let state: RoomState = {
  status: 'off', code: null, uid: null, isHost: false, members: [], plan: null, target: null, following: false, error: null,
};
const listeners = new Set<() => void>();

function set(patch: Partial<RoomState>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const subscribeRoom = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
export const getRoomState = () => state;

export const serverNow = () => Date.now() + serverOffset;

export function getMyName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; }
}

/** Names of the people in the room during workout `workoutId` (not you); [] for a solo workout. */
export function roomPartners(workoutId: string): string[] {
  return workoutId && workoutId === sessionWorkoutId ? [...sessionNames] : [];
}

async function connect(): Promise<Fb> {
  if (fb) return fb;
  const [{ initializeApp, getApps }, auth, m] = await Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/database'),
  ]);
  const app = getApps()[0] ?? initializeApp(FIREBASE_CONFIG);
  const a = auth.getAuth(app);
  const cred = a.currentUser ?? (await auth.signInAnonymously(a)).user;
  const db = m.getDatabase(app);
  m.onValue(m.ref(db, '.info/serverTimeOffset'), (snap) => { serverOffset = Number(snap.val()) || 0; });
  fb = { db, uid: cred.uid, m };
  return fb;
}

function friendlyError(err: unknown): string {
  const msg = (err as Error)?.message ?? String(err);
  if (/permission/i.test(msg)) return 'The room server refused that. The room may have closed; try another code.';
  if (/network|offline|fetch/i.test(msg)) return 'No connection to the room server. Check your internet.';
  return msg;
}

function checkName(raw: string): string {
  const name = normalizeName(raw);
  if (!name) throw new Error('Type your name first, so friends know who joined.');
  try { localStorage.setItem(NAME_KEY, name); } catch { /* ignore */ }
  return name;
}

/** Create a room with a new code. Call from a click (unlocks audio on iPhone). */
export async function createRoom(rawName: string): Promise<void> {
  getAudio().unlock();
  primeChime();
  try {
    const name = checkName(rawName);
    set({ status: 'connecting', error: null });
    const { db, uid, m } = await connect();
    for (let i = 0; i < 8; i++) {
      const code = randomCode();
      try {
        // Multi-path update: each child is checked by its own rule; `host` only writes if the room is new.
        await m.update(m.ref(db, `rooms/${code}`), {
          host: uid,
          createdAt: m.serverTimestamp(),
          [`members/${uid}`]: { name, joinedAt: m.serverTimestamp(), updatedAt: m.serverTimestamp() },
        });
        await enter(code, uid, true);
        return;
      } catch (err) {
        if (!/permission/i.test((err as Error).message)) throw err; // taken code -> try another
      }
    }
    throw new Error('Could not find a free room code. Try again.');
  } catch (err) {
    set({ status: 'off', error: friendlyError(err) });
  }
}

/** Join a friend's room by its code. Call from a click (unlocks audio on iPhone). */
export async function joinRoom(rawCode: string, rawName: string): Promise<void> {
  getAudio().unlock();
  primeChime();
  try {
    const name = checkName(rawName);
    const code = normalizeCode(rawCode);
    if (!CODE_RE.test(code)) throw new Error('A room code is 4 letters or digits.');
    set({ status: 'connecting', error: null });
    const { db, uid, m } = await connect();
    const host = await m.get(m.ref(db, `rooms/${code}/host`));
    if (!host.exists()) throw new Error(`There is no room ${code}. Check the code with your friend.`);
    await m.set(m.ref(db, `rooms/${code}/members/${uid}`), {
      name, joinedAt: m.serverTimestamp(), updatedAt: m.serverTimestamp(),
    });
    await enter(code, uid, host.val() === uid);
  } catch (err) {
    set({ status: 'off', error: friendlyError(err) });
  }
}

async function enter(code: string, uid: string, isHost: boolean): Promise<void> {
  const { db, m } = fb!;
  const me = m.ref(db, `rooms/${code}/members/${uid}`);
  await m.onDisconnect(me).remove();
  followSeq = null;
  doneSeq = null;
  set({ status: 'in-room', code, uid, isHost, members: [], plan: null, target: null, following: false, error: null });

  unsubs.push(m.onValue(m.ref(db, `rooms/${code}`), (snap) => {
    const room = snap.val() as { state?: RoomPlan; members?: Record<string, Omit<RoomMember, 'uid'>> } | null;
    if (!room || !room.members?.[uid]) {
      // The host closed the room (or we were removed).
      void leaveRoom(room ? null : 'The room was closed.');
      return;
    }
    const members = Object.entries(room.members)
      .map(([id, v]) => ({ uid: id, ...v }))
      .sort((a, b) => (a.uid === uid ? -1 : b.uid === uid ? 1 : a.name.localeCompare(b.name)));
    const plan = room.state ? { ...room.state, pausedTotal: room.state.pausedTotal ?? 0 } : null;
    if (followSeq !== null && plan?.seq === followSeq) {
      members.forEach((mb) => { if (mb.uid !== uid) sessionNames.add(mb.name); });
    }
    set({ members, plan });
  }, (err) => { void leaveRoom(friendlyError(err)); }));

  loopTimer = setInterval(loop, LOOP_MS);
}

/** Leave the room. The host's leaving closes it for everyone. */
export async function leaveRoom(error: string | null = null): Promise<void> {
  if (loopTimer) clearInterval(loopTimer);
  loopTimer = null;
  unsubs.forEach((u) => u());
  unsubs = [];
  const { code, uid, isHost } = state;
  set({ status: 'off', code: null, isHost: false, members: [], plan: null, target: null, following: false, error });
  followSeq = null;
  if (!fb || !code || !uid) return;
  const { db, m } = fb;
  try {
    if (isHost) await m.remove(m.ref(db, `rooms/${code}`));
    else await m.remove(m.ref(db, `rooms/${code}/members/${uid}`));
    await m.onDisconnect(m.ref(db, `rooms/${code}/members/${uid}`)).cancel();
  } catch {
    /* already gone */
  }
}

/** Start a new session for everyone, a few seconds from now. */
export async function startTogether(): Promise<void> {
  getAudio().unlock();
  primeChime();
  const { code, plan } = state;
  if (!fb || !code) return;
  const engine = getEngine();
  const snap = engine.getSnapshot();
  const songLen = getAudio().duration;
  if (!songLen) {
    set({ error: 'Load your song file first.' });
    return;
  }
  const next: RoomPlan = {
    startAt: Math.round(serverNow() + START_DELAY_MS),
    rest: snap.restDuration,
    songLen: Math.round(songLen * 1000) / 1000,
    pausedTotal: 0,
    seq: (plan?.seq ?? 0) + 1,
  };
  try {
    await fb.m.set(fb.m.ref(fb.db, `rooms/${code}/state`), next);
  } catch (err) {
    set({ error: friendlyError(err) });
  }
}

/** PAUSE / RESUME for the whole room. Call from a click. */
export async function togglePauseTogether(): Promise<void> {
  const { code, plan } = state;
  if (!fb || !code || !plan) return;
  const now = serverNow();
  const t = targetAt(plan, now);
  const engine = getEngine();
  const snap = engine.getSnapshot();
  // Playback was blocked on this device while the room plays: the tap is "join in", not pause.
  if (followSeq === plan.seq && t.kind !== 'countdown' && !t.paused && snap.paused) {
    engine.syncTo(t, plan.rest, true);
    return;
  }
  const patch = t.kind !== 'countdown' && t.paused && plan.pausedAt !== undefined
    ? resumePlan(plan, now, RESUME_DELAY_MS)
    : pausePlan(plan, now);
  if (!patch || Object.keys(patch).length === 0) return;
  const update: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(patch)) update[k] = v === undefined ? null : (v as number);
  try {
    await fb.m.update(fb.m.ref(fb.db, `rooms/${code}/state`), update);
  } catch (err) {
    set({ error: friendlyError(err) });
  }
}

export function clearRoomError(): void {
  set({ error: null });
}

/** True while this device's trainer follows the room (PAUSE goes to the room). */
export function isFollowingRoom(): boolean {
  return state.status === 'in-room' && state.following;
}

function loop(): void {
  const { plan, members, uid } = state;
  const engine = getEngine();
  const snap = engine.getSnapshot();
  const active = snap.phase === 'song' || snap.phase === 'rest';
  const now = serverNow();
  const target = plan ? targetAt(plan, now) : null;

  if (plan && target) {
    if (followSeq !== null && followSeq !== plan.seq) {
      followSeq = null; // a new session started while this one was still going: leave the trainer alone
    }
    if (followSeq === plan.seq) {
      if (!active) { doneSeq = followSeq; followSeq = null; } // this device pressed FAIL
      else engine.syncTo(target, plan.rest);
    } else if (followSeq === null && plan.seq !== doneSeq && snap.phase === 'idle' && target.kind !== 'countdown') {
      const elapsed = now - plan.startAt - plan.pausedTotal;
      const othersGoing = members.some((mb) => mb.uid !== uid && (mb.phase === 'song' || mb.phase === 'rest')
        && (mb.updatedAt ?? 0) > now - 3 * STATUS_MS);
      if (elapsed < LATE_JOIN_MS || othersGoing) {
        sessionNames = new Set(members.filter((mb) => mb.uid !== uid).map((mb) => mb.name));
        if (engine.syncTo(target, plan.rest)) {
          followSeq = plan.seq;
          sessionWorkoutId = engine.sessionKey;
        }
        else doneSeq = plan.seq; // no song file: don't keep trying for this session
      }
    }
  } else if (followSeq !== null) {
    followSeq = null;
  }

  set({ target, following: followSeq !== null && followSeq === plan?.seq });
  publishStatus(now);
}

function publishStatus(now: number): void {
  if (!fb || !state.code || !state.uid || Date.now() - lastStatusAt < STATUS_MS) return;
  lastStatusAt = Date.now();
  const s = getEngine().getSnapshot();
  const songLen = getAudio().duration;
  const { m, db } = fb;
  void m.update(m.ref(db, `rooms/${state.code}/members/${state.uid}`), {
    phase: s.phase,
    round: s.round,
    exerciseSec: Math.round(s.exerciseTimeSec),
    ...(songLen ? { songLen: Math.round(songLen * 10) / 10 } : {}),
    updatedAt: Math.round(now),
  }).catch(() => { /* next tick retries */ });
}
