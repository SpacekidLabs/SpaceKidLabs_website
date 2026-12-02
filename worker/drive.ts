/**
 * Google Drive for releasing samples: /dev uploads originals straight into a pack's Drive folder and fills in the
 * Drive IDs, and Claude (the MCP connector) can check a folder, link missing IDs and queue a release.
 *
 * Sign-in: OAuth 2.0 with the owner's Google account ("Connect Google Drive" in /dev), scope `drive`, offline access
 * (worker/google.ts, which keeps the token).
 *
 * Config: GOOGLE_CLIENT_ID (var in wrangler.jsonc), GOOGLE_CLIENT_SECRET (secret). See docs/HOSTING.md.
 *
 * Uploads don't pass through the Worker (it has a 100 MB request limit and little CPU): the Worker opens a
 * resumable upload session for the browser's origin, and the browser sends the file straight to Google.
 */
import {
  accessToken as googleToken, api as googleUrl, connection, connectUrl as googleConnect, db, disconnect as googleDisconnect,
  finishConnect, getSetting, GoogleError as DriveError, open, seal, setSetting, siteOrigin, type GoogleEnv, type Service,
} from './google';

export type DriveEnv = GoogleEnv;
export { DriveError, siteOrigin };

const DRIVE: Service = {
  id: 'drive', name: 'Google Drive', scopes: ['https://www.googleapis.com/auth/drive'],
  callback: '/api/dev/google-callback', where: '/dev → Samples',
};
export const API = 'https://www.googleapis.com/drive/v3';

export const connectUrl = (env: DriveEnv, origin: string) => googleConnect(env, DRIVE, origin);
export const driveStatus = (env: DriveEnv) => connection(env, DRIVE);
export const disconnect = (env: DriveEnv) => googleDisconnect(env, DRIVE);

export async function callback(env: DriveEnv, url: URL): Promise<Response> {
  const msg = await finishConnect(env, DRIVE, url, async token => {
    const res = await fetch(googleUrl(env, `${API}/about?fields=user(emailAddress)`), { headers: { Authorization: `Bearer ${token}` } });
    return ((await res.json()) as { user?: { emailAddress?: string } }).user?.emailAddress ?? 'unknown';
  });
  return Response.redirect(`${siteOrigin(env, url)}/dev#samples/drive:${encodeURIComponent(msg)}`, 302);
}

// ---------- Calls ----------

const accessToken = (env: DriveEnv) => googleToken(env, DRIVE);
/** The Drive access token, for streaming a file with the browser's Range header (worker/videodrafts.ts). */
export const driveToken = accessToken;

export async function call<T>(env: DriveEnv, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(googleUrl(env, path.startsWith('https://') ? path : `${API}${path}`), {
    ...init, headers: { Authorization: `Bearer ${await accessToken(env)}`, ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const msg = ((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? '';
    console.error(`Drive ${init.method ?? 'GET'} ${path.split('?')[0]}: ${res.status} ${msg}`);
    if (res.status === 404) throw new DriveError(404, 'Not found on Drive, or the connected account can\'t see it.');
    throw new DriveError(502, `Drive said ${res.status}${msg ? `: ${msg.slice(0, 200)}` : ''}`);
  }
  return (await res.json()) as T;
}

/** The folder id in a Drive folder link (…/folders/<id>?usp=sharing), or the id itself. */
export function folderId(linkOrId: string): string {
  const m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(linkOrId) ?? /^([A-Za-z0-9_-]{10,})$/.exec(linkOrId.trim());
  if (!m) throw new DriveError(400, 'That is not a Drive folder link');
  return m[1];
}

export interface DriveFile {
  id: string; name: string; size: number; mimeType: string;
  /** Subfolder path inside the pack folder ("" at the top, "Kicks" or "Drums/Kicks" below). */
  path: string;
}

export const FOLDER = 'application/vnd.google-apps.folder';

/**
 * Every file in a folder and its subfolders. Lists one level at a time, with up to 40 folders per query, so even a
 * pack with many category folders stays far below the free plan's 50 outgoing requests per call.
 */
export async function listFolder(env: DriveEnv, folder: string): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let level = new Map([[folderId(folder), '']]); // folder id → its path
  for (let depth = 0; level.size && depth < 6; depth++) {
    const next = new Map<string, string>();
    const ids = [...level.keys()];
    for (let i = 0; i < ids.length; i += 40) {
      const parents = ids.slice(i, i + 40).map(id => `'${id}' in parents`).join(' or ');
      let page = '';
      do {
        const q = new URLSearchParams({
          q: `(${parents}) and trashed = false`,
          fields: 'nextPageToken, files(id, name, size, mimeType, parents)', pageSize: '1000',
          supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', ...(page && { pageToken: page }),
        });
        const r = await call<{ nextPageToken?: string; files: Array<{ id: string; name: string; size?: string; mimeType: string; parents?: string[] }> }>(env, `/files?${q}`);
        for (const f of r.files) {
          const path = level.get(f.parents?.find(p => level.has(p)) ?? '') ?? '';
          if (f.mimeType === FOLDER) next.set(f.id, path ? `${path}/${f.name}` : f.name);
          else out.push({ id: f.id, name: f.name, size: Number(f.size ?? 0), mimeType: f.mimeType, path });
        }
        page = r.nextPageToken ?? '';
      } while (page && out.length < 10_000);
    }
    level = next;
  }
  return out;
}

/** Whether "anyone with the link" can open the folder (the site's download buttons need that). */
export async function folderIsPublic(env: DriveEnv, folder: string): Promise<boolean> {
  const r = await call<{ permissions?: Array<{ type: string; role: string }> }>(env, `/files/${folderId(folder)}?fields=permissions(type,role)&supportsAllDrives=true`);
  return (r.permissions ?? []).some(p => p.type === 'anyone');
}

/**
 * Opens a resumable upload into a folder for the browser at `origin`, which then PUTs the bytes straight to Google.
 * Google answers that PUT with the new file's id and name.
 */
export async function startUpload(env: DriveEnv, input: { folder: string; name: string; size: number; type: string }, origin?: string) {
  const name = String(input.name ?? '').replace(/[\\/]/g, '-').trim().slice(0, 200);
  if (!name) throw new DriveError(400, 'File name missing');
  const size = Number(input.size);
  if (!Number.isFinite(size) || size <= 0 || size > 5e9) throw new DriveError(400, 'Bad file size');
  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name&supportsAllDrives=true', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await accessToken(env)}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': input.type || 'application/octet-stream',
      'X-Upload-Content-Length': String(size),
      ...(origin && { Origin: origin }), // lets the browser at this origin send the bytes (CORS)
    },
    body: JSON.stringify({ name, parents: [folderId(input.folder)] }),
  });
  const location = res.headers.get('Location');
  if (!res.ok || !location) {
    const msg = ((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? '';
    throw new DriveError(502, `Drive refused the upload (${res.status})${msg ? `: ${msg.slice(0, 200)}` : ''}`);
  }
  return { uploadUrl: location };
}

// ---------- Private files for other features (Instagram drafts) ----------

/** A private folder of the Drive account, made the first time it's asked for and remembered in `settings`. */
export async function ownFolder(env: DriveEnv, name: string, settingKey: string): Promise<string> {
  const d = await db(env);
  const kept = await getSetting(d, settingKey);
  if (kept) {
    const f = await call<{ id: string; trashed?: boolean }>(env, `/files/${kept}?fields=id,trashed`).catch(() => null);
    if (f && !f.trashed) return f.id;
  }
  const made = await call<{ id: string }>(env, '/files?fields=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }),
  });
  await setSetting(d, settingKey, made.id);
  return made.id;
}

/** Encrypts an upload session link for D1 (it lets anyone who has it upload). */
export const sealLink = (env: DriveEnv, text: string) => seal(env, DRIVE, 'upload-session', text);
export const openLink = (env: DriveEnv, sealed: string) => open(env, DRIVE, 'upload-session', sealed);

/**
 * Where a resumable upload stands: done (with the file), partial (bytes received), or ended (Google forgot it).
 * Google answers an empty PUT with Content-Range bytes * /size.
 */
export async function uploadState(session: string, size: number): Promise<{ state: 'done'; file: { id: string; size?: string } } | { state: 'partial'; received: number } | { state: 'ended' }> {
  const res = await fetch(session, { method: 'PUT', headers: { 'Content-Range': `bytes */${size}`, 'Content-Length': '0' } });
  if (res.status === 200 || res.status === 201) return { state: 'done', file: (await res.json()) as { id: string; size?: string } };
  if (res.status === 308) {
    const range = res.headers.get('Range');
    return { state: 'partial', received: range ? Number(range.split('-')[1]) + 1 : 0 };
  }
  return { state: 'ended' };
}

/** Size and type of a file, and whether it's in the folder. */
export async function fileInfo(env: DriveEnv, id: string) {
  return call<{ id: string; size?: string; mimeType?: string; parents?: string[]; trashed?: boolean }>(env, `/files/${id}?fields=id,size,mimeType,parents,trashed&supportsAllDrives=true`);
}

/** Moves a file to the Drive account's trash (Drive empties it after 30 days). */
export async function trashFile(env: DriveEnv, id: string) {
  await call(env, `/files/${id}?fields=id&supportsAllDrives=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
}

/** A file's bytes streamed through, with its real type and length (Instagram fetches media this way). */
export async function streamFile(env: DriveEnv, id: string, type: string, size: number): Promise<Response> {
  const res = await fetch(`${API}/files/${id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${await accessToken(env)}` } });
  if (!res.ok) return new Response('Not found', { status: res.status === 404 ? 404 : 502 });
  return new Response(res.body, { headers: { 'Content-Type': type, 'Content-Length': String(size), 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

/** A Drive file's bytes, streamed through (for making previews of a queued release in the browser). */
export async function downloadFile(env: DriveEnv, fileId: unknown): Promise<Response> {
  const id = String(fileId ?? '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) throw new DriveError(400, 'Bad file id');
  const res = await fetch(`${API}/files/${id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${await accessToken(env)}` } });
  if (!res.ok) throw new DriveError(res.status === 404 ? 404 : 502, `Drive download failed (${res.status})`);
  return new Response(res.body, {
    headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

// ---------- Releases queued by Claude ----------

export interface QueuedRelease {
  id: string; pack: string; category: string; maxSeconds: number; created: number; files: Array<{ id: string; name: string; size: number }>;
}

export async function queueRelease(env: DriveEnv, r: Omit<QueuedRelease, 'id' | 'created'>) {
  const d = await db(env);
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  await d.prepare('INSERT INTO releases (id, pack, category, max_seconds, files, created) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, r.pack, r.category, r.maxSeconds, JSON.stringify(r.files), Date.now()).run();
  return id;
}

export async function listReleases(env: DriveEnv): Promise<QueuedRelease[]> {
  const d = await db(env);
  const rows = (await d.prepare('SELECT * FROM releases ORDER BY created').all<{ id: string; pack: string; category: string; max_seconds: number; files: string; created: number }>()).results;
  return rows.map(r => ({ id: r.id, pack: r.pack, category: r.category, maxSeconds: r.max_seconds, created: r.created, files: JSON.parse(r.files) }));
}

export async function removeRelease(env: DriveEnv, id: unknown) {
  const d = await db(env);
  await d.prepare('DELETE FROM releases WHERE id = ?').bind(String(id ?? '')).run();
  return { ok: true };
}
