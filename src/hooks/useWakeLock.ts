import { useEffect } from 'react';

/**
 * Keep the screen on while `active` (phones would otherwise dim and lock mid-workout,
 * which pauses timers and can block the next song from starting). The browser drops
 * the lock whenever the page is hidden, so it is re-requested when the page is visible again.
 * Silently does nothing where the Screen Wake Lock API is unsupported.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;

    const request = async () => {
      if (cancelled || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (cancelled) void l.release();
        else lock = l;
      } catch {
        /* denied (e.g. battery saver) - not fatal */
      }
    };
    const onVisible = () => void request();

    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (lock && !lock.released) void lock.release();
    };
  }, [active]);
}
