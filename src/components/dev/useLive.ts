import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, isFresh, keepAnswer, lastAnswer, read } from '../../lib/devApi';
import { errorText } from './ui';

/** Seconds between tries while something doesn't load. */
const TRIES = [3, 10, 30, 60];

/** Seconds until another try makes sense, or null when it doesn't (logged out, not found, a missing permission). */
const nextTry = (e: unknown, n: number) =>
  e instanceof ApiError && !e.temporary ? null : (e instanceof ApiError && e.retryAfter) || TRIES[Math.min(n, TRIES.length - 1)];

/** Calls `load` again by itself while it fails. `load` says whether it worked by throwing or not. */
export function useRetry(load: () => Promise<unknown>) {
  const latest = useRef(load);
  latest.current = load;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gone = useRef(false);
  const run = useCallback((n = 0): Promise<void> => {
    clearTimeout(timer.current);
    return latest.current().then(() => {}, e => {
      const s = nextTry(e, n);
      if (s === null || gone.current) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => run(n + 1), s * 1000);
    });
  }, []);
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; clearTimeout(timer.current); };
  }, []);
  return run;
}

/**
 * One dashboard answer, kept up to date. Shows the last known one at once, then the new one; when loading fails it
 * keeps what's on screen and tries again by itself. `reload` going up asks again. `path` null: nothing to load.
 * `good`: false for an answer that says GitHub failed, which is shown only when there's nothing better.
 */
export function useLive<T>(path: string | null, reload = 0, good: (r: T) => boolean = () => true) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string; loading: boolean }>(
    () => ({ path, data: path ? lastAnswer<T>(path) : null, error: '', loading: Boolean(path) }));
  const check = useRef(good);
  check.current = good;
  const first = useRef<string | null>(null);

  useEffect(() => {
    if (!path) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const opened = first.current !== path;
    first.current = path;
    const kept = lastAnswer<T>(path);
    if (opened && kept && isFresh(path)) {
      setState({ path, data: kept, error: '', loading: false });
      return;
    }
    const again = (e: unknown, n: number) => {
      const s = nextTry(e, n);
      if (s !== null) timer = setTimeout(() => go(n + 1), s * 1000);
    };
    const go = (n: number) => {
      setState(s => ({ path, data: s.path === path ? s.data : kept, error: s.path === path ? s.error : '', loading: true }));
      read<T>(path, r => check.current(r)).then(r => {
        if (!live) return;
        const ok = check.current(r);
        setState(s => ({ path, data: ok || !s.data || !check.current(s.data) ? r : s.data, error: '', loading: false }));
        if (!ok) again(null, n);
      }).catch(e => {
        if (!live) return;
        setState(s => ({ ...s, error: errorText(e) + (nextTry(e, n) === null ? '' : ' Trying again by itself.'), loading: false }));
        again(e, n);
      });
    };
    go(0);
    return () => { live = false; clearTimeout(timer); };
  }, [path, reload]);

  /** Keeps the answer in step with something just done here, without asking again. */
  const setData = useCallback((change: (d: T) => T) => setState(s => {
    if (!s.data || !s.path) return s;
    const data = change(s.data);
    keepAnswer(s.path, data);
    return { ...s, data };
  }), []);

  const current = state.path === path;
  return {
    data: current ? state.data : path ? lastAnswer<T>(path) : null,
    error: current ? state.error : '',
    loading: current ? state.loading : Boolean(path),
    setData,
  };
}
