/**
 * Keys for iOS Shortcuts, which can't use the /dev login cookie: `Authorization: Bearer <key>`. Each kind is separate,
 * made in /dev (Launchpad) and shown once; only its SHA-256 is stored (D1 `settings`). Making a new key replaces the
 * old one, so a lost phone is one click away from locked out.
 *   capture  adds ideas to the inbox, nothing else (worker/capture.ts)
 *   today    reads today's issues and the streak, and marks those issues done or not today (worker/today.ts)
 */
import { dbReady, ideasDb, type IdeasEnv } from './ideas';

export type KeyKind = 'capture' | 'today';
const PREFIX: Record<KeyKind, string> = { capture: 'skl_', today: 'sklt_' };
const hashName = (kind: KeyKind) => `${kind}_key_hash`;
const madeName = (kind: KeyKind) => `${kind}_key_created`;

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function db(env: IdeasEnv) {
  const d = ideasDb(env);
  await dbReady();
  return d;
}

const UPSERT = 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value';

export async function getSetting(env: IdeasEnv, key: string) {
  return (await (await db(env)).prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>())?.value ?? null;
}

/** Whether a key exists, and when it was made. */
export async function keyStatus(env: IdeasEnv, kind: KeyKind) {
  const made = await getSetting(env, madeName(kind));
  return { hasKey: Boolean(await getSetting(env, hashName(kind))), created: made ? Number(made) : null };
}

/** Makes a new key (replacing any old one) and returns it. It can't be read back later. */
export async function newKey(env: IdeasEnv, kind: KeyKind) {
  const d = await db(env);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = PREFIX[kind] + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const now = Date.now();
  await d.batch([d.prepare(UPSERT).bind(hashName(kind), await sha256(key)), d.prepare(UPSERT).bind(madeName(kind), String(now))]);
  return { key, created: now };
}

/** Turns it off: no key works until a new one is made. */
export async function removeKey(env: IdeasEnv, kind: KeyKind) {
  await (await db(env)).prepare('DELETE FROM settings WHERE key IN (?, ?)').bind(hashName(kind), madeName(kind)).run();
  return { hasKey: false, created: null };
}

/** Checks a request's key: "ok", "wrong", or "off" when no key was made. */
export async function checkKey(env: IdeasEnv, kind: KeyKind, request: Request): Promise<'ok' | 'wrong' | 'off'> {
  const stored = await getSetting(env, hashName(kind));
  if (!stored) return 'off';
  const given = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  return given && (await sha256(given)) === stored ? 'ok' : 'wrong';
}
