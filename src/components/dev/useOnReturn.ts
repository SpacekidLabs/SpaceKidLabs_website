import { useEffect, useRef } from 'react';

/** Runs `fn` when you come back to this browser tab: GitHub may have changed meanwhile (Claude closing issues, pushes). */
export function useOnReturn(fn: () => void) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') latest.current(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
}
