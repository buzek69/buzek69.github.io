export const AUDIO_URL = '/audio/bring-sally-up.mp3';

export type AudioStatus = 'loading' | 'ready' | 'error';

/**
 * Thin wrapper around a single shared HTMLAudioElement. The element's
 * `currentTime` is the source of truth for all song timing.
 */
class AudioService {
  readonly el: HTMLAudioElement;
  status: AudioStatus = 'loading';
  errorMessage = '';
  private listeners = new Set<() => void>();

  constructor(url: string) {
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.addEventListener('loadedmetadata', () => this.setStatus('ready'));
    this.el.addEventListener('error', () => {
      const code = this.el.error?.code;
      this.errorMessage = code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
        ? `Audio file not found or unsupported. Place the MP3 at public${url}.`
        : `Audio error (code ${code ?? '?'}). Check public${url}.`;
      this.setStatus('error');
    });
    this.el.src = url;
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

  retry(): void {
    this.setStatus('loading');
    this.el.load();
  }
}

let instance: AudioService | null = null;
export function getAudio(): AudioService {
  if (!instance) instance = new AudioService(AUDIO_URL);
  return instance;
}
export type { AudioService };
