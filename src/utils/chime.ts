/** Short celebration sounds over the song (Web Audio, no files). Prime inside a tap so iPhones allow it. */
let ctx: AudioContext | null = null;

export function primeChime(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* no audio: celebrations stay silent */
  }
}

/** A rising arpeggio: 3 notes for a milestone, 5 for a record. Plus a buzz on phones. */
export function playChime(big: boolean): void {
  try { navigator.vibrate?.(big ? [90, 50, 90, 50, 160] : [70]); } catch { /* ignore */ }
  const c = ctx;
  if (!c || c.state !== 'running') return;
  const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [659.25, 880, 1174.7];
  const t0 = c.currentTime + 0.02;
  notes.forEach((f, i) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.value = f;
    const t = t0 + i * 0.09;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.4);
  });
}
