/**
 * Google sign-in shared by Drive (worker/drive.ts) and YouTube (worker/youtube.ts): OAuth 2.0 with one app
 * (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET), and a separate connection for each service. They can be different Google
 * accounts: each keeps its own refresh token in D1 (`settings`), encrypted with a key derived from
 * GOOGLE_CLIENT_SECRET, so the database alone gives access to nothing. Access tokens live in memory for under an hour.
 */
import { dbReady, ideasDb, type IdeasEnv } from './ideas';

export interface GoogleEnv extends IdeasEnv {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Public address of the site; only set for local tests (e.g. http://localhost:8787). */
  SITE_ORIGIN?: string;
  /** Only for local tests: a mock that answers for every Google API host. */
  GOOGLE_MOCK?: string;
}

export class GoogleError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface Service {
  /** Prefix of its rows in `settings`, and part of its encryption key. Never change it: the stored token is lost. */
  id: 'drive' | 'youtube' | 'gmail';
  name: string;
  scopes: string[];
  /** Path Google sends the browser back to; must be listed on the OAuth client. */
  callback: string;
  /** Where to connect, for messages. */
  where: string;
  /** Pick an account each time, and don't add scopes given to another service. */
  ownAccount?: boolean;
}

/** The site's own address for Google's redirect and upload CORS: always https, except a local test origin. */
export const siteOrigin = (env: GoogleEnv, url: URL) => env.SITE_ORIGIN || `https://${url.host}`;

/** A Google API address, or the mock's in local tests. */
export const api = (env: GoogleEnv, url: string) => (env.GOOGLE_MOCK ? url.replace(/^https:\/\/[^/]+/, env.GOOGLE_MOCK) : url);

const enc = new TextEncoder();

export async function db(env: GoogleEnv) {
  const d = ideasDb(env);
  await dbReady();
  return d;
}
export const getSetting = async (d: D1Database, key: string) =>
  (await d.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>())?.value ?? null;
export const setSetting = (d: D1Database, key: string, value: string) =>
  d.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(key, value).run();
export const delSetting = (d: D1Database, key: string) => d.prepare('DELETE FROM settings WHERE key = ?').bind(key).run();

/** A slow answer kept in `settings` for `ms`, so opening a /dev tab doesn't wait on Google or Meta each time. `fresh` asks again. */
export async function remembered<T>(d: D1Database, key: string, ms: number, fresh: boolean, load: () => Promise<T>): Promise<T> {
  if (!fresh) {
    const text = await getSetting(d, key);
    try {
      const kept = text ? (JSON.parse(text) as { at: number; value: T }) : null;
      if (kept && Date.now() - kept.at < ms) return kept.value;
    } catch { /* not readable: ask again */ }
  }
  const value = await load();
  await setSetting(d, key, JSON.stringify({ at: Date.now(), value }));
  return value;
}

export const isConfigured = (env: GoogleEnv) => Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());

function configured(env: GoogleEnv, s: Service): { id: string; secret: string } {
  const id = env.GOOGLE_CLIENT_ID?.trim();
  const secret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!id || !secret) throw new GoogleError(503, `${s.name} is not set up yet: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing (docs/HOSTING.md).`);
  return { id, secret };
}

// ---------- At rest ----------

async function key(secret: string, label: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`${label}:${secret}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** Encrypts text with a key made from `secret` and `label` (also used by worker/tiktok.ts with its own secret). */
export async function sealWith(secret: string, label: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(secret, label), enc.encode(text)));
  return `${b64(iv)}.${b64(data)}`;
}
export async function openWith(secret: string, label: string, sealed: string): Promise<string> {
  const [iv, data] = sealed.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(secret, label), unb64(data)));
}

/** Encrypts something for D1. `label` keeps each use's key apart. */
export const seal = (env: GoogleEnv, s: Service, label: string, text: string) => sealWith(configured(env, s).secret, label, text);
export const open = (env: GoogleEnv, s: Service, label: string, sealed: string) => openWith(configured(env, s).secret, label, sealed);
const refreshLabel = (s: Service) => `${s.id}-refresh-token`;

// ---------- Connect ----------

const cached = new Map<string, { token: string; until: number }>();
const remember = (s: Service, token: string, seconds = 3600) => cached.set(s.id, { token, until: Date.now() + (seconds - 120) * 1000 });

/** The Google sign-in page to send the browser to. The state is single-use and expires in 10 minutes. */
export async function connectUrl(env: GoogleEnv, s: Service, origin: string): Promise<string> {
  const { id } = configured(env, s);
  const d = await db(env);
  const state = crypto.randomUUID();
  await setSetting(d, `${s.id}_state:${state}`, String(Date.now() + 10 * 60_000));
  const p = new URLSearchParams({
    client_id: id, redirect_uri: `${origin}${s.callback}`, response_type: 'code', scope: s.scopes.join(' '),
    access_type: 'offline', prompt: s.ownAccount ? 'select_account consent' : 'consent',
    include_granted_scopes: s.ownAccount ? 'false' : 'true', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

/**
 * Google sends the browser back here. The login cookie isn't sent on this cross-site redirect (SameSite=Strict),
 * so the single-use state from connectUrl is what proves the owner started it.
 * `account` looks up whose account it is with the new token, and throws to refuse it. Returns what to tell the owner.
 */
export async function finishConnect(env: GoogleEnv, s: Service, url: URL, account: (token: string) => Promise<string>): Promise<string> {
  try {
    const { id, secret } = configured(env, s);
    const d = await db(env);
    const state = url.searchParams.get('state') ?? '';
    const expires = Number(await getSetting(d, `${s.id}_state:${state}`));
    await delSetting(d, `${s.id}_state:${state}`);
    if (!state || !expires || expires < Date.now()) return 'That sign-in link expired. Try Connect again.';
    if (url.searchParams.get('error')) return `Google said: ${url.searchParams.get('error')}`;
    const res = await fetch(api(env, 'https://oauth2.googleapis.com/token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: url.searchParams.get('code') ?? '', client_id: id, client_secret: secret,
        redirect_uri: `${siteOrigin(env, url)}${s.callback}`, grant_type: 'authorization_code',
      }),
    });
    const t = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error_description?: string };
    if (!res.ok || !t.refresh_token || !t.access_token) return `Google refused: ${t.error_description ?? res.status}`;
    // Google lets people untick single permissions on the consent page.
    const given = new Set((t.scope ?? '').split(' '));
    // A refused token is only forgotten, not revoked: Google revokes everything the account gave this app, so picking
    // the Drive account here by mistake would end the Drive connection too.
    if (s.scopes.some(x => !given.has(x))) return 'Some permissions were left unticked on Google\'s page. Connect again and tick all of them.';
    const who = await account(t.access_token);
    await setSetting(d, `${s.id}_refresh`, await seal(env, s, refreshLabel(s), t.refresh_token));
    await setSetting(d, `${s.id}_account`, who);
    remember(s, t.access_token, t.expires_in);
    return 'connected';
  } catch (err) {
    console.error(`${s.name} callback:`, err instanceof Error ? err.message : String(err));
    return err instanceof GoogleError ? err.message : 'Connecting failed. See the Worker logs.';
  }
}

const revoke = (env: GoogleEnv, token: string) =>
  fetch(api(env, `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`), { method: 'POST' }).catch(() => {});

export async function connection(env: GoogleEnv, s: Service) {
  if (!isConfigured(env)) return { configured: false, connected: false, account: null };
  const d = await db(env);
  const account = await getSetting(d, `${s.id}_account`);
  return { configured: true, connected: Boolean(account && (await getSetting(d, `${s.id}_refresh`))), account };
}

/**
 * Forgets the connection. `revoke` also ends the token at Google, but Google then ends everything that account gave this
 * app: pass false when another service may be connected with the same account (Gmail and YouTube both use SpaceKidLabs).
 */
export async function disconnect(env: GoogleEnv, s: Service, revokeAtGoogle = true) {
  const d = await db(env);
  const sealed = await getSetting(d, `${s.id}_refresh`);
  if (sealed && isConfigured(env) && revokeAtGoogle) {
    // Also revoke at Google, so the old token is useless even if it leaked.
    const token = await open(env, s, refreshLabel(s), sealed).catch(() => null);
    if (token) await revoke(env, token);
  }
  await delSetting(d, `${s.id}_refresh`);
  await delSetting(d, `${s.id}_account`);
  cached.delete(s.id);
  return { connected: false };
}

// ---------- Tokens ----------

export async function accessToken(env: GoogleEnv, s: Service): Promise<string> {
  const d = await db(env);
  // Read first: another Worker instance may have disconnected while this one still remembers a token.
  const sealed = await getSetting(d, `${s.id}_refresh`);
  if (!sealed) {
    cached.delete(s.id);
    throw new GoogleError(409, `${s.name} is not connected. Press "Connect ${s.name}" in ${s.where}.`);
  }
  const hit = cached.get(s.id);
  if (hit && hit.until > Date.now()) return hit.token;
  const { id, secret } = configured(env, s);
  const res = await fetch(api(env, 'https://oauth2.googleapis.com/token'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: await open(env, s, refreshLabel(s), sealed), grant_type: 'refresh_token' }),
  });
  const t = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !t.access_token) {
    if (t.error === 'invalid_grant') {
      await delSetting(d, `${s.id}_refresh`);
      throw new GoogleError(409, `Google ended the ${s.name} connection (password change or access removed). Connect again in ${s.where}.`);
    }
    throw new GoogleError(502, `Google token refresh failed (${res.status})`);
  }
  remember(s, t.access_token, t.expires_in);
  return t.access_token;
}
