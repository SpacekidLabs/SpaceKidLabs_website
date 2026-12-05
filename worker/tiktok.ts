/**
 * TikTok (@spacekidlabs) in /dev (TikTok tab) and the MCP connector: sign in, and send draft videos to the TikTok
 * inbox. A sent video is never posted: TikTok shows it as a notification in the app, where the owner adds the caption
 * and taps Post. Direct posting needs TikTok's app review and is not done here.
 *
 * App: "SpaceKidLabs Dev" on developers.tiktok.com, its Sandbox "dev" (Login Kit + Content Posting API, scopes
 * user.info.basic and video.upload, @spacekidlabs as the sandbox target user). Secrets TIKTOK_CLIENT_KEY and
 * TIKTOK_CLIENT_SECRET (docs/HOSTING.md); neither is ever put in a response or a log line.
 *
 * Tokens: TikTok's access token lasts 24 hours and its refresh token a year; a refresh may hand back a new refresh
 * token. Both are kept together in D1 (`settings`, `tiktok_tokens`), encrypted with a key made from
 * TIKTOK_CLIENT_SECRET, so the database alone gives access to nothing. The access token is refreshed 10 minutes early.
 *
 * Sending (push by file, no domain verification): only videos in the Drive draft videos folder (worker/videodrafts.ts).
 * The Worker opens the upload at TikTok, then copies the file from Drive one chunk per call (`sendNext`), so no call
 * runs long or holds much in memory; /dev calls it until done and shows the progress, the MCP tool loops. TikTok then
 * processes the video; `checkSend` asks how far it is. D1 `tiktok_sends` keeps each send (the upload link encrypted).
 */
import { dbReady, ideasDb } from './ideas';
import { delSetting, getSetting, api as googleUrl, openWith, sealWith, setSetting, siteOrigin } from './google';
import { API as DRIVE_API, driveToken, type DriveEnv } from './drive';
import { draftFile, listDraftVideos, startDraftUpload } from './videodrafts';
import { postVideo, type InstagramEnv } from './instagram';

export interface TikTokEnv extends DriveEnv, InstagramEnv {
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
  /** Only for local tests: a mock that answers for www.tiktok.com and open.tiktokapis.com. */
  TIKTOK_MOCK?: string;
}

export class TikTokError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const SCOPES = ['user.info.basic', 'video.upload'];
const CALLBACK = '/api/dev/tiktok-callback';
const AUTHORIZE = 'https://www.tiktok.com/v2/auth/authorize/';
const OPEN = 'https://open.tiktokapis.com/v2';
const TOKENS = 'tiktok_tokens';
const ACCOUNT = 'tiktok_account';
const TOKEN_LABEL = 'tiktok-tokens';
const LINK_LABEL = 'tiktok-upload-link';
/** Chunk size for copying from Drive: TikTok wants 5–64 MB chunks, the last one up to 128 MB (it takes the rest). */
const CHUNK = 10 * 1024 * 1024;
/** TikTok takes videos up to 4 GB. */
const MAX_SIZE = 4 * 1024 ** 3;
const WHERE = '/dev → TikTok';

const url = (env: TikTokEnv, u: string) => (env.TIKTOK_MOCK ? u.replace(/^https:\/\/[^/]+/, env.TIKTOK_MOCK) : u);

export const isConfigured = (env: TikTokEnv) => Boolean(env.TIKTOK_CLIENT_KEY?.trim() && env.TIKTOK_CLIENT_SECRET?.trim());

function configured(env: TikTokEnv): { key: string; secret: string } {
  const key = env.TIKTOK_CLIENT_KEY?.trim();
  const secret = env.TIKTOK_CLIENT_SECRET?.trim();
  if (!key || !secret) throw new TikTokError(503, 'TikTok is not set up yet: TIKTOK_CLIENT_KEY or TIKTOK_CLIENT_SECRET is missing (docs/HOSTING.md).');
  return { key, secret };
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS tiktok_sends (
    id TEXT PRIMARY KEY, draft_id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, publish_id TEXT, link TEXT,
    chunk_size INTEGER NOT NULL, chunks INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL,
    note TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL)`,
];
let schemaReady: Promise<unknown> | null = null;

async function db(env: TikTokEnv) {
  const d = ideasDb(env);
  await dbReady();
  schemaReady ??= d.batch(SCHEMA.map(s => d.prepare(s))).catch(err => { schemaReady = null; throw err; });
  await schemaReady;
  return d;
}

// ---------- Connection ----------

interface Tokens { access: string; until: number; refresh: string; refreshUntil: number; openId: string }
interface TokenAnswer {
  access_token?: string; expires_in?: number; refresh_token?: string; refresh_expires_in?: number; open_id?: string; scope?: string;
  error?: string; error_description?: string;
}
export interface Account { name: string; avatar: string; openId: string }

const toTokens = (t: TokenAnswer): Tokens => ({
  access: t.access_token!, until: Date.now() + (t.expires_in ?? 86_400) * 1000,
  refresh: t.refresh_token!, refreshUntil: Date.now() + (t.refresh_expires_in ?? 365 * 86_400) * 1000, openId: t.open_id ?? '',
});

async function saveTokens(env: TikTokEnv, d: D1Database, t: Tokens) {
  await setSetting(d, TOKENS, await sealWith(configured(env).secret, TOKEN_LABEL, JSON.stringify(t)));
}

async function tokenCall(env: TikTokEnv, body: Record<string, string>): Promise<{ ok: boolean; status: number; t: TokenAnswer }> {
  const { key, secret } = configured(env);
  const res = await fetch(url(env, `${OPEN}/oauth/token/`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
    body: new URLSearchParams({ client_key: key, client_secret: secret, ...body }),
  });
  const t = (await res.json().catch(() => ({}))) as TokenAnswer;
  return { ok: res.ok && !t.error && Boolean(t.access_token && t.refresh_token), status: res.status, t };
}

/** The TikTok sign-in page to send the browser to. The state is single-use and expires in 10 minutes. */
export async function connectUrl(env: TikTokEnv, origin: string): Promise<string> {
  const { key } = configured(env);
  const d = await db(env);
  const state = crypto.randomUUID();
  await setSetting(d, `tiktok_state:${state}`, String(Date.now() + 10 * 60_000));
  const p = new URLSearchParams({ client_key: key, scope: SCOPES.join(','), response_type: 'code', redirect_uri: `${origin}${CALLBACK}`, state });
  return `${url(env, AUTHORIZE)}?${p}`;
}

async function fetchAccount(env: TikTokEnv, token: string): Promise<Account> {
  const res = await fetch(url(env, `${OPEN}/user/info/?fields=open_id,display_name,avatar_url`), { headers: { Authorization: `Bearer ${token}` } });
  const body = (await res.json().catch(() => ({}))) as { data?: { user?: { open_id?: string; display_name?: string; avatar_url?: string } }; error?: ApiErr };
  if (!res.ok || (body.error && body.error.code !== 'ok')) throw failure(res.status, body.error, 'user info');
  const u = body.data?.user ?? {};
  return { name: u.display_name ?? '', avatar: u.avatar_url ?? '', openId: u.open_id ?? '' };
}

/**
 * TikTok sends the browser back here. The login cookie isn't sent on this cross-site redirect (SameSite=Strict), so
 * the single-use state from connectUrl is what proves the owner started it. Ends on /dev#tiktok/<message>.
 */
export async function callback(env: TikTokEnv, reqUrl: URL): Promise<Response> {
  const back = (msg: string) => Response.redirect(`${siteOrigin(env, reqUrl)}/dev#tiktok/${encodeURIComponent(msg)}`, 302);
  try {
    const d = await db(env);
    const state = reqUrl.searchParams.get('state') ?? '';
    const expires = Number(await getSetting(d, `tiktok_state:${state}`));
    await delSetting(d, `tiktok_state:${state}`);
    if (!state || !expires || expires < Date.now()) return back('That sign-in link expired. Try Connect again.');
    if (reqUrl.searchParams.get('error')) return back(`TikTok said: ${(reqUrl.searchParams.get('error_description') || reqUrl.searchParams.get('error'))!.slice(0, 200)}`);
    const r = await tokenCall(env, {
      code: reqUrl.searchParams.get('code') ?? '', grant_type: 'authorization_code', redirect_uri: `${siteOrigin(env, reqUrl)}${CALLBACK}`,
    });
    if (!r.ok) return back(`TikTok refused: ${(r.t.error_description || r.t.error || r.status).toString().slice(0, 200)}`);
    const given = new Set((r.t.scope ?? '').split(/[ ,]+/));
    if (SCOPES.some(x => !given.has(x))) return back('Some permissions were left unticked on TikTok\'s page. Connect again and allow all of them.');
    const tokens = toTokens(r.t);
    const account = await fetchAccount(env, tokens.access);
    await saveTokens(env, d, tokens);
    await setSetting(d, ACCOUNT, JSON.stringify(account));
    return back('connected');
  } catch (err) {
    console.error('TikTok callback:', err instanceof Error ? err.message : String(err));
    return back(err instanceof TikTokError ? err.message : 'Connecting failed. See the Worker logs.');
  }
}

async function storedTokens(env: TikTokEnv, d: D1Database): Promise<Tokens | null> {
  const sealed = await getSetting(d, TOKENS);
  if (!sealed) return null;
  try { return JSON.parse(await openWith(configured(env).secret, TOKEN_LABEL, sealed)) as Tokens; } catch { return null; }
}

export async function tiktokStatus(env: TikTokEnv) {
  if (!isConfigured(env)) return { configured: false, connected: false, account: null };
  const d = await db(env);
  const [tokens, account] = await Promise.all([storedTokens(env, d), getSetting(d, ACCOUNT)]);
  const connected = Boolean(tokens && tokens.refreshUntil > Date.now());
  let acc: Account | null = null;
  try { acc = account ? (JSON.parse(account) as Account) : null; } catch { /* unreadable: shown as unknown */ }
  return { configured: true, connected, account: connected ? acc : null, ...(connected && { refreshUntil: new Date(tokens!.refreshUntil).toISOString() }) };
}

/** Forgets the connection and revokes the token at TikTok, so it is useless even if it leaked. */
export async function disconnect(env: TikTokEnv) {
  const d = await db(env);
  const tokens = isConfigured(env) ? await storedTokens(env, d) : null;
  if (tokens) {
    const { key, secret } = configured(env);
    await fetch(url(env, `${OPEN}/oauth/revoke/`), {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: key, client_secret: secret, token: tokens.access }),
    }).catch(() => {});
  }
  await delSetting(d, TOKENS);
  await delSetting(d, ACCOUNT);
  return { connected: false };
}

/** A valid access token, refreshed when it has less than 10 minutes left. */
export async function accessToken(env: TikTokEnv): Promise<string> {
  const d = await db(env);
  const t = await storedTokens(env, d);
  if (!t) throw new TikTokError(409, `TikTok is not connected. Press "Connect TikTok" in ${WHERE}.`);
  if (t.until - 10 * 60_000 > Date.now()) return t.access;
  const r = await tokenCall(env, { grant_type: 'refresh_token', refresh_token: t.refresh });
  if (!r.ok) {
    if (r.t.error === 'invalid_grant' || r.status === 400 || r.status === 401) {
      await delSetting(d, TOKENS);
      throw new TikTokError(409, `TikTok ended the connection. Connect again in ${WHERE}.`);
    }
    throw new TikTokError(502, `TikTok token refresh failed (${r.status})`);
  }
  const next = toTokens(r.t);
  await saveTokens(env, d, { ...next, openId: next.openId || t.openId });
  return next.access;
}

// ---------- Calls ----------

interface ApiErr { code?: string; message?: string; log_id?: string }

function failure(status: number, e: ApiErr | undefined, what: string): TikTokError {
  const code = e?.code ?? '';
  console.error(`TikTok ${what}: ${status} ${code} ${(e?.message ?? '').slice(0, 200)} ${e?.log_id ?? ''}`);
  if (code === 'access_token_invalid' || code === 'scope_not_authorized') return new TikTokError(409, `TikTok refused the sign-in (${code}). Connect again in ${WHERE}.`);
  if (code === 'spam_risk_too_many_pending_share') return new TikTokError(429, 'TikTok holds at most 5 unposted videos in the inbox per day. Post or delete some in the TikTok app, then try again.');
  if (code === 'rate_limit_exceeded' || status === 429) return new TikTokError(429, 'TikTok says too many requests. Wait a minute and try again.');
  if (code === 'spam_risk_user_banned_from_posting') return new TikTokError(403, 'TikTok says this account can\'t post right now.');
  const msg = (e?.message ?? '').slice(0, 200);
  return new TikTokError(status >= 400 && status < 500 ? 400 : 502, `TikTok said ${status}${code ? ` ${code}` : ''}${msg ? `: ${msg}` : ''}`);
}

async function post<T>(env: TikTokEnv, path: string, body: object, what: string): Promise<T> {
  const res = await fetch(url(env, `${OPEN}${path}`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken(env)}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(body),
  });
  const r = (await res.json().catch(() => ({}))) as { data?: T; error?: ApiErr };
  if (!res.ok || (r.error?.code && r.error.code !== 'ok')) throw failure(res.status, r.error, what);
  return r.data as T;
}

// ---------- Sending to the inbox ----------

type State = 'uploading' | 'processing' | 'inbox' | 'posted' | 'failed';
interface SendRow {
  id: string; draft_id: string; name: string; size: number; publish_id: string | null; link: string | null;
  chunk_size: number; chunks: number; sent: number; state: State; note: string | null; created: number; updated: number;
}
export interface Send {
  id: string; draftId: string; name: string; size: number; state: State;
  /** Share of the bytes sent to TikTok, 0–1. */
  progress: number; note: string | null; created: string; updated: string;
}

const shape = (r: SendRow): Send => ({
  id: r.id, draftId: r.draft_id, name: r.name, size: r.size, state: r.state,
  progress: r.state === 'uploading' ? Math.min(r.sent * r.chunk_size, r.size) / r.size : 1,
  note: r.note, created: new Date(r.created).toISOString(), updated: new Date(r.updated).toISOString(),
});

/** TikTok's chunk rules: under 5 MB one chunk; otherwise whole chunks of CHUNK, the last one taking the rest. */
export function chunking(size: number) {
  if (size <= CHUNK) return { chunkSize: size, chunks: 1 };
  return { chunkSize: CHUNK, chunks: Math.floor(size / CHUNK) };
}

async function row(env: TikTokEnv, id: unknown): Promise<SendRow> {
  const r = await (await db(env)).prepare('SELECT * FROM tiktok_sends WHERE id = ?').bind(String(id ?? '')).first<SendRow>();
  if (!r) throw new TikTokError(404, 'No such TikTok send');
  return r;
}

async function setRow(env: TikTokEnv, id: string, change: Partial<Pick<SendRow, 'sent' | 'state' | 'note' | 'link'>>) {
  const keys = Object.keys(change) as Array<keyof typeof change>;
  await (await db(env)).prepare(`UPDATE tiktok_sends SET ${keys.map(k => `${k} = ?`).join(', ')}, updated = ? WHERE id = ?`)
    .bind(...keys.map(k => change[k] ?? null), Date.now(), id).run();
}

/** Opens an inbox upload at TikTok for a draft video on Drive. Nothing is posted. */
export async function startSend(env: TikTokEnv, draft: unknown): Promise<Send> {
  const f = await draftFile(env, draft);
  const size = Number(f.size ?? 0);
  if (!size) throw new TikTokError(400, 'Drive gives no size for that file yet. Try again in a minute.');
  if (size > MAX_SIZE) throw new TikTokError(400, 'TikTok takes videos up to 4 GB.');
  const { chunkSize, chunks } = chunking(size);
  const data = await post<{ publish_id: string; upload_url: string }>(env, '/post/publish/inbox/video/init/', {
    source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunkSize, total_chunk_count: chunks },
  }, 'inbox init');
  if (!data?.publish_id || !data.upload_url) throw new TikTokError(502, 'TikTok opened no upload.');
  const now = Date.now();
  const id = crypto.randomUUID();
  await (await db(env)).prepare(
    'INSERT INTO tiktok_sends (id, draft_id, name, size, publish_id, link, chunk_size, chunks, sent, state, note, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?, ?)',
  ).bind(id, f.id, f.name, size, data.publish_id, await sealWith(configured(env).secret, LINK_LABEL, data.upload_url), chunkSize, chunks, 'uploading', now, now).run();
  return shape(await row(env, id));
}

/** Copies the next chunk from Drive to TikTok. After the last one, TikTok processes the video. */
export async function sendNext(env: TikTokEnv, id: unknown): Promise<Send> {
  const r = await row(env, id);
  if (r.state !== 'uploading' || !r.link) return shape(r);
  // TikTok's upload link lasts an hour.
  if (Date.now() - r.created > 55 * 60_000) {
    await setRow(env, r.id, { state: 'failed', note: 'The upload link expired (an hour). Send it again.', link: null });
    return shape(await row(env, r.id));
  }
  const i = r.sent;
  const first = i * r.chunk_size;
  const last = i === r.chunks - 1 ? r.size - 1 : first + r.chunk_size - 1;
  const length = last - first + 1;
  const src = await fetch(googleUrl(env, `${DRIVE_API}/files/${r.draft_id}?alt=media`), {
    headers: { Authorization: `Bearer ${await driveToken(env)}`, Range: `bytes=${first}-${last}` },
  });
  if (!src.ok || !src.body) throw new TikTokError(502, `Drive did not give the file (${src.status}).`);
  if (src.status !== 206 && r.chunks > 1) throw new TikTokError(502, 'Drive ignored the byte range.');
  // A known length, so TikTok gets a Content-Length and the bytes stream through without being held in memory.
  const body = new FixedLengthStream(length);
  // Not awaited: if TikTok answers without reading it all, waiting here would hang.
  src.body.pipeTo(body.writable).catch(() => {});
  const res = await fetch(await openWith(configured(env).secret, LINK_LABEL, r.link), {
    method: 'PUT',
    headers: { 'Content-Type': /^video\//.test(src.headers.get('Content-Type') ?? '') ? src.headers.get('Content-Type')! : 'video/mp4', 'Content-Range': `bytes ${first}-${last}/${r.size}` },
    body: body.readable,
  });
  if (res.status !== 201 && res.status !== 206 && !res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 200);
    console.error(`TikTok chunk ${i + 1}/${r.chunks}: ${res.status} ${text}`);
    if (res.status === 404 || res.status === 403) {
      await setRow(env, r.id, { state: 'failed', note: `TikTok closed the upload (${res.status}). Send it again.`, link: null });
      return shape(await row(env, r.id));
    }
    throw new TikTokError(502, `TikTok refused chunk ${i + 1} of ${r.chunks} (${res.status}). Try again.`);
  }
  const done = i + 1 >= r.chunks;
  await setRow(env, r.id, done ? { sent: i + 1, state: 'processing', link: null } : { sent: i + 1 });
  return shape(await row(env, r.id));
}

/** Asks TikTok how far a sent video is. "inbox": it waits in the TikTok app's notifications. */
export async function checkSend(env: TikTokEnv, id: unknown): Promise<Send> {
  const r = await row(env, id);
  if (r.state !== 'processing' && r.state !== 'inbox') return shape(r);
  const data = await post<{ status?: string; fail_reason?: string }>(env, '/post/publish/status/fetch/', { publish_id: r.publish_id }, 'status');
  const s = data?.status ?? '';
  if (s === 'SEND_TO_USER_INBOX') await setRow(env, r.id, { state: 'inbox', note: 'In the TikTok inbox: open the TikTok app, tap the notification, add the caption and post.' });
  else if (s === 'PUBLISH_COMPLETE') await setRow(env, r.id, { state: 'posted', note: 'Posted from the TikTok app.' });
  else if (s === 'FAILED') await setRow(env, r.id, { state: 'failed', note: `TikTok could not use it: ${data?.fail_reason ?? 'no reason given'}` });
  return shape(await row(env, r.id));
}

/** Sends a draft video all the way (for the MCP tool): every chunk, then a few looks at the processing. */
export async function sendDraft(env: TikTokEnv, draft: unknown): Promise<Send> {
  let s = await startSend(env, draft);
  while (s.state === 'uploading') s = await sendNext(env, s.id);
  for (let n = 0; n < 5 && s.state === 'processing'; n++) {
    await new Promise(res => setTimeout(res, 3000));
    s = await checkSend(env, s.id);
  }
  return s;
}

/** The last 20 sends, newest first. */
export async function listSends(env: TikTokEnv): Promise<Send[]> {
  const rows = (await (await db(env)).prepare('SELECT * FROM tiktok_sends ORDER BY created DESC LIMIT 20').all<SendRow>()).results;
  return rows.map(shape);
}

// ---------- Instagram Reels ----------

/**
 * Copies an Instagram Reel's video (the exact file that was posted) into the Drive draft videos folder, group "Reels",
 * so it can go to TikTok like any draft. A Reel copied before is found by its name and not copied again.
 */
export async function reelToDraft(env: TikTokEnv, post: unknown): Promise<{ draft: string; name: string; copied: boolean }> {
  const v = await postVideo(env, post);
  // A readable name (the caption's start), with the Reel's code so a copy is found again (also by /dev → TikTok).
  const title = (v.caption.split('\n')[0] ?? '').replace(/[\\/:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  const name = `${title || 'Instagram Reel'} (Reel ${v.published.slice(0, 10)} ${v.code}).mp4`;
  const known = (await listDraftVideos(env)).drafts.find(d => d.name.includes(v.code));
  if (known) return { draft: known.id, name, copied: false };
  const src = await fetch(v.videoUrl);
  const size = Number(src.headers.get('Content-Length') ?? 0);
  if (!src.ok || !src.body || !size) throw new TikTokError(502, `Instagram did not give the video file (${src.status}).`);
  const { uploadUrl } = await startDraftUpload(env, { name, size, type: 'video/mp4', group: 'Reels' });
  const body = new FixedLengthStream(size);
  src.body.pipeTo(body.writable).catch(() => {});
  const res = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: body.readable });
  const file = (await res.json().catch(() => ({}))) as { id?: string };
  if (!res.ok || !file.id) throw new TikTokError(502, `Drive did not take the copy (${res.status}).`);
  return { draft: file.id, name, copied: true };
}
