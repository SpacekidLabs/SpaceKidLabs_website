import { useEffect, useRef } from 'react';

/** Coming back fires both `visibilitychange` and `focus`; one reload is enough. Not shorter: GitHub allows 30 searches a minute. */
const MIN_GAP = 15_000;
/** For a panel that should keep up while it stays on screen (the Launchpad next to a Claude window). */
export const KEEP_UP = 2 * 60_000;

/**
 * Runs `fn` when you come back to this browser tab or window: GitHub may have changed meanwhile (Claude closing
 * issues, pushes). With `every` (ms) it also runs on that interval while the tab is visible.
 */
export function useOnReturn(fn: () => void, every = 0) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    let last = 0;
    const on = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < MIN_GAP) return;
      last = Date.now();
      latest.current();
    };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('focus', on);
    const t = every ? setInterval(on, every) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', on);
      window.removeEventListener('focus', on);
      clearInterval(t);
    };
  }, [every]);
}
