/** Calls the /dev dashboard's API (worker/dev.ts) with the login cookie. */

export class ApiError extends Error {
  /** `status` 0: no answer at all. `retryAfter`: seconds to wait, when GitHub is limiting requests. */
  constructor(message: string, public status: number, public retryAfter?: number) { super(message); }
  /** Asking again later can work: no answer, a limit, or a failure on the other side. */
  get temporary() { return this.status === 0 || this.status === 429 || this.status >= 500; }
}

const TIMEOUT = 40_000;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

async function once<T>(path: string, init: RequestInit | undefined, reading: boolean): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/dev/${path}`, { credentials: 'same-origin', ...(reading ? { signal: AbortSignal.timeout(TIMEOUT) } : {}), ...init });
  } catch (e) {
    const slow = e instanceof Error && e.name === 'TimeoutError';
    throw new ApiError(slow ? 'No answer in time.' : `No connection to the dashboard (${e instanceof Error ? e.message : String(e)}).`, 0);
  }
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) {
    if (res.status >= 500) throw new ApiError(`The dashboard API failed (${res.status}).`, res.status);
    throw new ApiError('The dashboard API is not running here. It works on the live site, or locally with `npm run preview:cf`.', res.status);
  }
  let body: T & { error?: string; retryAfter?: number };
  try {
    body = await res.json();
  } catch {
    throw new ApiError('The answer was cut off.', 0);
  }
  if (!res.ok) throw new ApiError(body.error || `Error ${res.status}`, res.status, body.retryAfter);
  return body;
}

/** A read that fails for a moment is asked again twice, quickly. Anything that changes something is sent once. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const reading = !init?.method || init.method === 'GET';
  if (!reading) changes++;
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        return await once<T>(path, init, reading);
      } catch (e) {
        if (!reading || attempt === 2 || !(e instanceof ApiError) || !e.temporary || e.retryAfter || e.message === 'No answer in time.') throw e;
        await wait(attempt ? 3_000 : 800);
      }
    }
  } finally {
    if (!reading) changes++;
  }
}

export const postJson = <T,>(path: string, data: unknown) =>
  api<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

// ---------- The last answers ----------

/** Goes up when something is saved, so no answer from before counts as fresh. */
let changes = 0;
/** Answers this new aren't asked for again when a tab opens. */
const FRESH = 15_000;

interface Entry { data: unknown; at: number; changes: number }
const memory = new Map<string, Entry>();
const running = new Map<string, { promise: Promise<unknown>; changes: number }>();
/** Per path, so an older answer that arrives late can't replace a newer one. */
const started = new Map<string, number>();

/** Slow GitHub answers also kept in this browser, so the next visit starts with them. Removed on logout. */
const KEPT = [
  'momentum', 'projects', 'milestones', 'issues?repo=*&state=open', 'github', 'releases',
  // The YouTube, Instagram and Video drafts tabs: shown at once, then the new answer from Google or Meta.
  'youtube-status', 'youtube-overview', 'youtube-comments', 'youtube-tools',
  'instagram-overview', 'instagram-drafts', 'instagram-comments',
  'vdraft-list', 'vissues?state=open',
];
const PREFIX = 'dev-last:';
const storageKey = (path: string) => `${PREFIX}${__BUILD_COMMIT__}:${path}`;

export function clearLast() {
  memory.clear();
  forget(() => true);
}
function forget(which: (key: string) => boolean) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX) && which(k)) localStorage.removeItem(k);
  } catch { /* no storage: nothing kept */ }
}

/** The last answer for a path, if there is one. */
export function lastAnswer<T>(path: string): T | null {
  const e = memory.get(path);
  if (e) return e.data as T;
  if (!KEPT.includes(path)) return null;
  try {
    const text = localStorage.getItem(storageKey(path));
    if (!text) return null;
    const data = JSON.parse(text) as T;
    memory.set(path, { data, at: 0, changes: -1 });
    return data;
  } catch {
    return null;
  }
}
export function keepAnswer(path: string, data: unknown) {
  memory.set(path, { data, at: Date.now(), changes });
  if (!KEPT.includes(path)) return;
  try {
    // Answers from another build may have another shape.
    forget(k => !k.startsWith(`${PREFIX}${__BUILD_COMMIT__}:`));
    localStorage.setItem(storageKey(path), JSON.stringify(data));
  } catch { /* full or blocked: only this page remembers it */ }
}
export const isFresh = (path: string) => {
  const e = memory.get(path);
  return Boolean(e && e.changes === changes && Date.now() - e.at < FRESH);
};

/** Reads a path; panels asking for the same thing at the same time share one request. */
export function read<T>(path: string, good: (r: T) => boolean): Promise<T> {
  const now = running.get(path);
  if (now && now.changes === changes) return now.promise as Promise<T>;
  const n = (started.get(path) ?? 0) + 1;
  started.set(path, n);
  const promise = api<T>(path).then(r => {
    if (started.get(path) === n && good(r)) keepAnswer(path, r);
    return r;
  }).finally(() => { if (running.get(path)?.promise === promise) running.delete(path); });
  running.set(path, { promise, changes });
  return promise;
}
