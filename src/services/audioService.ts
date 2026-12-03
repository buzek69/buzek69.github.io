import { HOSTED } from '../config';
import { deleteMeta, getMeta, setMeta } from './storageService';

/** Bundled song for the local version (git-ignored, never part of the hosted build). */
export const AUDIO_URL = 'audio/bring-sally-up.mp3';
const SONG_KEY = 'songFile';

/** `missing`: no song chosen yet (hosted version before the user picks a file). */
export type AudioStatus = 'loading' | 'ready' | 'error' | 'missing';

interface StoredSong {
  name: string;
  blob: Blob;
}

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;

/** Accept audio files by MIME type, or by extension when the OS reports no type (common on phones). */
export function isAudioFile(file: { name: string; type: string }): boolean {
  return file.type.startsWith('audio/') || ((file.type === '' || file.type === 'application/octet-stream') && AUDIO_EXT.test(file.name));
}

/**
 * Thin wrapper around a single shared HTMLAudioElement. The element's
 * `currentTime` is the source of truth for all song timing.
 *
 * The song is either a file the user picked (stored as a Blob in IndexedDB, so
 * it survives restarts and works offline) or, in the local version only, the
 * bundled public/audio/bring-sally-up.mp3.
 */
class AudioService {
  readonly el: HTMLAudioElement;
  status: AudioStatus = 'loading';
  errorMessage = '';
  /** Name of the user-picked song file, or null when using the bundled MP3 / none. */
  songName: string | null = null;
  private objectUrl: string | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.addEventListener('loadedmetadata', () => this.setStatus('ready'));
    this.el.addEventListener('error', () => {
      if (!this.el.getAttribute('src')) return; // cleared on purpose
      const code = this.el.error?.code;
      if (this.songName) {
        this.errorMessage = `"${this.songName}" could not be played. Choose another audio file (MP3 works everywhere).`;
      } else {
        this.errorMessage = code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
          ? `Audio file not found or unsupported. Place the MP3 at public/${AUDIO_URL}, or choose a song file.`
          : `Audio error (code ${code ?? '?'}). Check public/${AUDIO_URL}, or choose a song file.`;
      }
      this.setStatus('error');
    });
    void this.init();
  }

  private async init(): Promise<void> {
    let stored: StoredSong | undefined;
    try {
      stored = await getMeta<StoredSong>(SONG_KEY);
    } catch {
      /* IndexedDB unavailable: fall back below */
    }
    if (stored?.blob) this.setBlob(stored.blob, stored.name);
    else if (!HOSTED) this.setSrc(AUDIO_URL, null);
    else this.setStatus('missing');
  }

  private setSrc(url: string, name: string | null): void {
    if (this.objectUrl && this.objectUrl !== url) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = url.startsWith('blob:') ? url : null;
    this.songName = name;
    this.errorMessage = '';
    this.setStatus('loading');
    this.el.src = url;
    this.el.load();
  }

  private setBlob(blob: Blob, name: string): void {
    this.setSrc(URL.createObjectURL(blob), name);
  }

  /** Use a song file picked by the user and remember it in this browser. */
  async chooseFile(file: File): Promise<void> {
    if (!isAudioFile(file)) throw new Error(`"${file.name}" is not an audio file.`);
    // Copy into a plain Blob: some browsers cannot store a File from a picker after the picker closes.
    const blob = new Blob([await file.arrayBuffer()], { type: file.type || 'audio/mpeg' });
    this.setBlob(blob, file.name);
    try {
      await setMeta(SONG_KEY, { name: file.name, blob } satisfies StoredSong);
    } catch (err) {
      throw new Error(`The song plays now, but could not be saved in this browser (${(err as Error).message}). You may need to pick it again next time.`);
    }
  }

  /** Forget the picked song (local version: go back to the bundled MP3). */
  async forgetFile(): Promise<void> {
    await deleteMeta(SONG_KEY);
    if (!HOSTED) {
      this.setSrc(AUDIO_URL, null);
      return;
    }
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.songName = null;
    this.el.removeAttribute('src');
    this.el.load();
    this.setStatus('missing');
  }

  private setStatus(s: AudioStatus) {
    this.status = s;
    this.listeners.forEach((l) => l());
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  get duration(): number {
    const d = this.el.duration;
    return Number.isFinite(d) ? d : 0;
  }

  get currentTime(): number {
    return this.el.currentTime;
  }

  /** Start from a position. Rejects if the browser blocks playback or the file fails. */
  async playFrom(position: number): Promise<void> {
    this.el.currentTime = position;
    await this.el.play();
  }

  async resume(): Promise<void> {
    await this.el.play();
  }

  pause(): void {
    this.el.pause();
  }

  /**
   * Call inside a tap. Plays a muted instant and stops, so a later play() that is not
   * inside a tap (Train together starts the song on a timer) is allowed on iPhone.
   */
  unlock(): void {
    const el = this.el;
    if (!el.paused || this.status !== 'ready') return;
    const t = el.currentTime;
    el.muted = true;
    el.play()
      .then(() => { if (el.muted) { el.pause(); el.currentTime = t; } })
      .catch(() => { /* not allowed: playback will ask for a tap later */ })
      .finally(() => { el.muted = false; });
  }

  retry(): void {
    if (this.status === 'missing') return;
    this.setStatus('loading');
    this.el.load();
  }
}

let instance: AudioService | null = null;
export function getAudio(): AudioService {
  if (!instance) instance = new AudioService();
  return instance;
}
export type { AudioService };
