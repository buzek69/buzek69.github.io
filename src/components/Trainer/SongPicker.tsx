import { useRef, useState, useSyncExternalStore } from 'react';
import { getAudio } from '../../services/audioService';
import { HOSTED } from '../../config';

/** Hidden file input + button to choose the song file this browser plays. */
export function useSongPicker() {
  const audio = getAudio();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = '';
    if (!file) return;
    setError(null);
    try {
      await audio.chooseFile(file);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const input = (
    <input ref={inputRef} type="file" accept="audio/*,.mp3,.m4a" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
  );
  return { open: () => inputRef.current?.click(), input, error, clearError: () => setError(null) };
}

/** First-run banner when no song has been chosen yet (hosted version). */
export function SongMissingBanner() {
  const picker = useSongPicker();
  return (
    <div className="banner song-setup">
      <div>
        <strong>Choose your song file to start.</strong> Pick the Bring Sally Up MP3 on this device.
        It is remembered in this browser, so you only do this once. The file never leaves your device.
        {picker.error && <p className="error-text small">{picker.error}</p>}
      </div>
      <button className="btn primary" onClick={picker.open}>Choose song file</button>
      {picker.input}
    </div>
  );
}

/** "Song file" section (History page, under Backup & song file): shows the current song and lets the user change or remove it. */
export function SongPanel({ disabled }: { disabled: boolean }) {
  const audio = getAudio();
  useSyncExternalStore(audio.subscribe, () => audio.status);
  const picker = useSongPicker();
  const label = audio.songName ?? (HOSTED ? 'none chosen' : 'bring-sally-up.mp3 (app folder)');
  return (
    <div className="song-setting">
      <h3>Song file</h3>
      <div className="row gap-sm wrap">
        <span className="song-name" title={label}>{label}</span>
        <button className="btn ghost" onClick={picker.open} disabled={disabled}>{audio.songName || !HOSTED ? 'Change' : 'Choose'}</button>
        {audio.songName && (
          <button className="btn ghost" onClick={() => void audio.forgetFile()} disabled={disabled}
            title={HOSTED ? 'Forget this song file' : 'Go back to the MP3 in the app folder'}>
            {HOSTED ? 'Remove' : 'Use default'}
          </button>
        )}
      </div>
      {disabled && <span className="muted small">Locked during a workout</span>}
      {picker.error && <span className="error-text small">{picker.error}</span>}
      {picker.input}
    </div>
  );
}
