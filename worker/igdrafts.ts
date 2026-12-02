/**
 * Instagram drafts and publishing (#98, #99), for @spacekidlabs only.
 *
 * Instagram has no private drafts: publishing makes a post public at once. So a draft lives only here until the user
 * says yes. Its files wait in D1 (`ig_chunks`, 1.9 MB a row: R2 isn't enabled on the account) and are served to
 * Instagram at /api/ig-media/<key>/<file>, where <key> is random, made only when publishing starts and removed with
 * the files once the post is out. Instagram fetches media from a public URL; that's the only way in for images.
 *
 * Publishing is Meta's three steps: a container per file (and one for a carousel), wait until each is FINISHED, then
 * media_publish. A Reel takes a while to process, so the Cron Trigger (every 5 minutes) takes over from the request:
 * it also publishes scheduled drafts, since Instagram's API has no scheduling of its own. Nothing here deletes posts.
 *
 * Files come from the browser in chunks (/dev, logged in), or from the Mac (Claude Code) to an upload link that only
 * works for that draft, for a day. The link is a secret: never log it or put it in an issue or commit.
 */
import { dbReady, ideasDb } from './ideas';
import { forgetPosts, IG_USER_ID, InstagramError, linkPost, read, send, type InstagramEnv } from './instagram';

export const CHUNK = 1_900_000;
/** Per file. Bigger would strain D1 (500 MB a database on the free plan) and the Worker's memory. */
export const MAX_FILE = 95 * 1024 * 1024;
const MAX_FILES = 10;
const UPLOAD_HOURS = 24;
const DAY = 86_400_000;

export type DraftKind = 'reel' | 'image' | 'carousel';
type State = 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed';
interface DraftFile { id: string; name: string; type: string; size: number; received: number }
interface Row {
  id: string; kind: DraftKind; caption: string; share_to_feed: number; cover_ms: number | null; ref: string | null; label: string | null;
  files: string; upload_key: string | null; upload_until: number | null; serve_key: string | null; state: State; containers: string | null;
  publish_at: number | null; media_id: string | null; permalink: string | null; error: string | null; created: number; updated: number;
}
export interface Draft {
  id: string; kind: DraftKind; caption: string; shareToFeed: boolean; coverMs: number | null; ref: string | null; label: string | null;
  files: DraftFile[]; ready: boolean; state: State; publishAt: number | null; mediaId: string | null; permalink: string | null; error: string | null;
  created: number; updated: number;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ig_drafts (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, caption TEXT NOT NULL, share_to_feed INTEGER NOT NULL DEFAULT 1, cover_ms INTEGER,
    ref TEXT, label TEXT, files TEXT NOT NULL DEFAULT '[]', upload_key TEXT, upload_until INTEGER, serve_key TEXT,
    state TEXT NOT NULL DEFAULT 'draft', containers TEXT, publish_at INTEGER, media_id TEXT, permalink TEXT, error TEXT,
    created INTEGER NOT NULL, updated INTEGER NOT NULL)`,
  'CREATE TABLE IF NOT EXISTS ig_chunks (file_id TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (file_id, n))',
];
let schemaReady: Promise<unknown> | null = null;

async function db(env: InstagramEnv) {
  const d = ideasDb(env);
  await dbReady();
  schemaReady ??= d.batch(SCHEMA.map(s => d.prepare(s))).catch(err => { schemaReady = null; throw err; });
  await schemaReady;
  return d;
}

const randomId = (bytes = 16) => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');

function shape(r: Row): Draft {
  const files = JSON.parse(r.files) as DraftFile[];
  return {
    id: r.id, kind: r.kind, caption: r.caption, shareToFeed: Boolean(r.share_to_feed), coverMs: r.cover_ms, ref: r.ref, label: r.label,
    files, ready: files.length > 0 && files.every(f => f.received >= f.size) && fits(r.kind, files.length),
    state: r.state, publishAt: r.publish_at, mediaId: r.media_id, permalink: r.permalink, error: r.error, created: r.created, updated: r.updated,
  };
}
const fits = (kind: DraftKind, n: number) => (kind === 'carousel' ? n >= 2 && n <= MAX_FILES : n === 1);

async function row(env: InstagramEnv, id: unknown): Promise<Row> {
  const s = String(id ?? '');
  if (!/^[0-9a-f]{32}$/.test(s)) throw new InstagramError(400, 'Bad draft id');
  const r = await (await db(env)).prepare('SELECT * FROM ig_drafts WHERE id = ?').bind(s).first<Row>();
  if (!r) throw new InstagramError(404, 'No such draft');
  return r;
}

// ---------- Text ----------

function cleanCaption(v: unknown): string {
  const s = String(v ?? '').replace(/\r\n/g, '\n').trim();
  if ([...s].length > 2200) throw new InstagramError(400, 'A caption is at most 2,200 characters');
  if ((s.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 30) throw new InstagramError(400, 'Instagram allows at most 30 hashtags');
  if ((s.match(/@[\w.]+/g) ?? []).length > 20) throw new InstagramError(400, 'Instagram allows at most 20 @mentions');
  return s;
}
function cleanKind(v: unknown): DraftKind {
  if (v === 'reel' || v === 'image' || v === 'carousel') return v;
  throw new InstagramError(400, 'A draft is a "reel", an "image" or a "carousel"');
}
function cleanRef(v: unknown): string | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (s.length > 500 || !/^https:\/\/(github\.com\/SpacekidLabs\/|spacekidlabs\.com\/)[^\s]+$/i.test(s)) {
    throw new InstagramError(400, 'Link to a ship from the promo checklist, or to a page of spacekidlabs.com');
  }
  return s;
}
function checkFile(kind: DraftKind, name: unknown, type: unknown, size: unknown): Omit<DraftFile, 'id' | 'received'> {
  const n = String(name ?? '').replace(/[^\w .()-]/g, '_').slice(0, 120) || 'file';
  const t = String(type ?? '').toLowerCase();
  const bytes = Number(size);
  if (!Number.isInteger(bytes) || bytes <= 0) throw new InstagramError(400, 'Bad file size');
  if (bytes > MAX_FILE) throw new InstagramError(413, `A file can be at most ${MAX_FILE / 1024 / 1024} MB here. Export a smaller one.`);
  const video = t === 'video/mp4' || t === 'video/quicktime';
  const image = t === 'image/jpeg';
  if (kind === 'reel' && !video) throw new InstagramError(400, 'A Reel is an MP4 or MOV video');
  if (kind === 'image' && !image) throw new InstagramError(400, 'Instagram takes images as JPEG only');
  if (kind === 'carousel' && !video && !image) throw new InstagramError(400, 'A carousel holds JPEG images and MP4 or MOV videos');
  return { name: n, type: t, size: bytes };
}

// ---------- Drafts ----------

export async function listDrafts(env: InstagramEnv, all = false): Promise<Draft[]> {
  const d = await db(env);
  const rows = (await d.prepare(`SELECT * FROM ig_drafts ${all ? '' : "WHERE state != 'published' OR updated > ?"} ORDER BY created DESC LIMIT 50`)
    .bind(...(all ? [] : [Date.now() - 7 * DAY])).all<Row>()).results;
  return rows.map(shape);
}

export async function getDraft(env: InstagramEnv, id: unknown) {
  return shape(await row(env, id));
}

/** A new draft, with the files it will get (they arrive with putChunk). Nothing goes to Instagram. */
export async function createDraft(env: InstagramEnv, input: Record<string, unknown>, origin: string) {
  const kind = cleanKind(input.kind);
  const raw = Array.isArray(input.files) ? input.files as Array<Record<string, unknown>> : [];
  if (!fits(kind, raw.length)) throw new InstagramError(400, kind === 'carousel' ? `A carousel has 2 to ${MAX_FILES} files` : 'A Reel or an image has one file');
  const files: DraftFile[] = raw.map(f => ({ id: randomId(), ...checkFile(kind, f.name, f.type, f.size), received: 0 }));
  const now = Date.now();
  const id = randomId();
  const key = randomId(24);
  const cover = input.coverMs === undefined || input.coverMs === null ? null : Math.max(0, Math.round(Number(input.coverMs)) || 0);
  await (await db(env)).prepare(
    'INSERT INTO ig_drafts (id, kind, caption, share_to_feed, cover_ms, ref, label, files, upload_key, upload_until, state, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, kind, cleanCaption(input.caption), input.shareToFeed === false ? 0 : 1, cover, cleanRef(input.ref), String(input.label ?? '').slice(0, 200) || null,
    JSON.stringify(files), key, now + UPLOAD_HOURS * 3_600_000, 'draft', now, now).run();
  return {
    draft: shape(await row(env, id)),
    upload: {
      url: `${origin}/api/ig-upload/${key}`,
      chunkBytes: CHUNK,
      how: `PUT each ${CHUNK}-byte piece of a file, in order from n=0, to <url>?file=<file id>&n=<n> (the last piece may be shorter). ` +
        `The link works for ${UPLOAD_HOURS} hours, only for this draft. It is a secret: don't show it, log it or save it anywhere.`,
    },
  };
}

/** Caption, share to feed, cover frame, ship. Only before publishing starts. */
export async function updateDraft(env: InstagramEnv, input: Record<string, unknown>) {
  const r = await row(env, input.id);
  if (r.state !== 'draft' && r.state !== 'failed') throw new InstagramError(409, `That draft is ${r.state}; it can't change now`);
  const caption = input.caption === undefined ? r.caption : cleanCaption(input.caption);
  const share = input.shareToFeed === undefined ? r.share_to_feed : input.shareToFeed ? 1 : 0;
  const cover = input.coverMs === undefined ? r.cover_ms : input.coverMs === null ? null : Math.max(0, Math.round(Number(input.coverMs)) || 0);
  const ref = input.ref === undefined ? r.ref : cleanRef(input.ref);
  const label = input.label === undefined ? r.label : String(input.label ?? '').slice(0, 200) || null;
  await (await db(env)).prepare('UPDATE ig_drafts SET caption = ?, share_to_feed = ?, cover_ms = ?, ref = ?, label = ?, updated = ? WHERE id = ?')
    .bind(caption, share, cover, ref, label, Date.now(), r.id).run();
  return shape(await row(env, r.id));
}

/** Drops a draft that isn't out, with its files. */
export async function dropDraft(env: InstagramEnv, id: unknown) {
  const r = await row(env, id);
  if (r.state === 'publishing') throw new InstagramError(409, 'It is being published right now');
  await removeFiles(env, r);
  await (await db(env)).prepare('DELETE FROM ig_drafts WHERE id = ?').bind(r.id).run();
  return { dropped: r.id };
}

async function removeFiles(env: InstagramEnv, r: Row) {
  const d = await db(env);
  const files = JSON.parse(r.files) as DraftFile[];
  if (files.length) await d.batch(files.map(f => d.prepare('DELETE FROM ig_chunks WHERE file_id = ?').bind(f.id)));
}

// ---------- Files ----------

/** One piece of a file. From /dev (logged in, `id` is the draft) or from the upload link (`key`). */
export async function putChunk(env: InstagramEnv, who: { id?: unknown; key?: string }, fileId: unknown, nRaw: unknown, body: ArrayBuffer) {
  const d = await db(env);
  let r: Row;
  if (who.key !== undefined) {
    if (!/^[0-9a-f]{48}$/.test(who.key)) throw new InstagramError(404, 'Not found');
    const found = await d.prepare('SELECT * FROM ig_drafts WHERE upload_key = ?').bind(who.key).first<Row>();
    if (!found || (found.upload_until ?? 0) < Date.now()) throw new InstagramError(404, 'That upload link is not valid any more');
    r = found;
  } else {
    r = await row(env, who.id);
  }
  if (r.state !== 'draft' && r.state !== 'failed') throw new InstagramError(409, `That draft is ${r.state}`);
  const files = JSON.parse(r.files) as DraftFile[];
  const f = files.find(x => x.id === fileId);
  if (!f) throw new InstagramError(404, 'No such file in the draft');
  const n = Number(nRaw);
  const pieces = Math.ceil(f.size / CHUNK);
  if (!Number.isInteger(n) || n < 0 || n >= pieces) throw new InstagramError(400, `n is 0 to ${pieces - 1}`);
  const expected = n === pieces - 1 ? f.size - n * CHUNK : CHUNK;
  if (body.byteLength !== expected) throw new InstagramError(400, `Piece ${n} should be ${expected} bytes, not ${body.byteLength}`);
  if (n * CHUNK > f.received) throw new InstagramError(409, `Send piece ${Math.floor(f.received / CHUNK)} first`);
  await d.prepare('INSERT OR REPLACE INTO ig_chunks (file_id, n, data) VALUES (?, ?, ?)').bind(f.id, n, new Uint8Array(body)).run();
  f.received = Math.max(f.received, n * CHUNK + body.byteLength);
  await d.prepare('UPDATE ig_drafts SET files = ?, updated = ? WHERE id = ?').bind(JSON.stringify(files), Date.now(), r.id).run();
  return { file: f.id, received: f.received, size: f.size, done: f.received >= f.size, draftReady: shape({ ...r, files: JSON.stringify(files) }).ready };
}

/** A file for Instagram to fetch, streamed piece by piece (a whole video doesn't fit in the Worker's memory). */
export async function serveMedia(env: InstagramEnv, key: string, fileId: string): Promise<Response> {
  const notFound = new Response('Not found', { status: 404 });
  if (!/^[0-9a-f]{48}$/.test(key) || !/^[0-9a-f]{32}$/.test(fileId)) return notFound;
  const d = await db(env);
  const r = await d.prepare('SELECT * FROM ig_drafts WHERE serve_key = ?').bind(key).first<Row>();
  const f = r && (JSON.parse(r.files) as DraftFile[]).find(x => x.id === fileId);
  if (!r || !f || f.received < f.size) return notFound;
  const pieces = Math.ceil(f.size / CHUNK);
  let n = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (n >= pieces) { controller.close(); return; }
      const c = await d.prepare('SELECT data FROM ig_chunks WHERE file_id = ? AND n = ?').bind(f.id, n).first<{ data: ArrayBuffer | number[] }>();
      if (!c) { controller.error(new Error('missing piece')); return; }
      controller.enqueue(c.data instanceof ArrayBuffer ? new Uint8Array(c.data) : Uint8Array.from(c.data));
      n++;
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': f.type, 'Content-Length': String(f.size), 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}

// ---------- Publishing ----------

interface Containers { children: string[]; main: string | null }

/** Starts publishing now, or schedules it. Only after the user said yes to this draft. */
export async function publishDraft(env: InstagramEnv, input: Record<string, unknown>, origin: string) {
  const r = await row(env, input.id);
  const draft = shape(r);
  if (r.state === 'published') return { draft, note: 'Already published' };
  if (r.state === 'publishing') return { draft, note: 'Already being published' };
  if (!draft.ready) throw new InstagramError(409, 'Not all the files have arrived yet');
  const d = await db(env);
  const at = input.at ? Date.parse(String(input.at)) : NaN;
  if (input.at) {
    if (Number.isNaN(at)) throw new InstagramError(400, 'Give the time as an ISO date with a time zone, e.g. 2026-12-24T18:00:00+01:00');
    if (at < Date.now() + 5 * 60_000) throw new InstagramError(400, 'A scheduled time must be at least 5 minutes ahead');
    if (at > Date.now() + 75 * DAY) throw new InstagramError(400, 'Schedule at most 75 days ahead');
    await d.prepare("UPDATE ig_drafts SET state = 'scheduled', publish_at = ?, error = NULL, updated = ? WHERE id = ?").bind(at, Date.now(), r.id).run();
    return { draft: shape(await row(env, r.id)), note: 'Scheduled. The Worker publishes it within 5 minutes of that time.' };
  }
  await start(env, r, origin);
  await step(env, r.id, origin);
  return { draft: shape(await row(env, r.id)) };
}

/** Back from scheduled to a draft. */
export async function unschedule(env: InstagramEnv, id: unknown) {
  const r = await row(env, id);
  if (r.state !== 'scheduled') throw new InstagramError(409, 'It is not scheduled');
  await (await db(env)).prepare("UPDATE ig_drafts SET state = 'draft', publish_at = NULL, updated = ? WHERE id = ?").bind(Date.now(), r.id).run();
  return shape(await row(env, r.id));
}

async function fail(env: InstagramEnv, id: string, message: string) {
  console.error(`Instagram draft ${id}: ${message}`);
  await (await db(env)).prepare("UPDATE ig_drafts SET state = 'failed', serve_key = NULL, error = ?, updated = ? WHERE id = ?").bind(message.slice(0, 500), Date.now(), id).run();
}

/** Makes Meta's containers: the files are fetched by Instagram from /api/ig-media. */
async function start(env: InstagramEnv, r: Row, origin: string) {
  const limit = await read<{ data?: Array<{ quota_usage?: number; config?: { quota_total?: number } }> }>(env, `/${IG_USER_ID}/content_publishing_limit?fields=quota_usage,config`)
    .catch(() => null);
  const used = limit?.data?.[0];
  if (used?.quota_usage !== undefined && used.config?.quota_total !== undefined && used.quota_usage >= used.config.quota_total) {
    throw new InstagramError(429, `Instagram's limit of ${used.config.quota_total} posts in 24 hours is reached`);
  }
  const d = await db(env);
  const serve = randomId(24);
  await d.prepare("UPDATE ig_drafts SET state = 'publishing', serve_key = ?, error = NULL, updated = ? WHERE id = ?").bind(serve, Date.now(), r.id).run();
  const files = JSON.parse(r.files) as DraftFile[];
  const url = (f: DraftFile) => `${origin}/api/ig-media/${serve}/${f.id}`;
  const isVideo = (f: DraftFile) => f.type.startsWith('video/');
  try {
    const make = (fields: Record<string, string>) => send<{ id: string }>(env, `/${IG_USER_ID}/media`, fields).then(x => x.id);
    let containers: Containers;
    if (r.kind === 'carousel') {
      const children: string[] = [];
      for (const f of files) {
        children.push(await make(isVideo(f) ? { media_type: 'VIDEO', video_url: url(f), is_carousel_item: 'true' } : { image_url: url(f), is_carousel_item: 'true' }));
      }
      containers = { children, main: null };
    } else if (r.kind === 'reel') {
      containers = {
        children: [],
        main: await make({
          media_type: 'REELS', video_url: url(files[0]), caption: r.caption, share_to_feed: r.share_to_feed ? 'true' : 'false',
          ...(r.cover_ms !== null && { thumb_offset: String(r.cover_ms) }),
        }),
      };
    } else {
      containers = { children: [], main: await make({ image_url: url(files[0]), caption: r.caption }) };
    }
    await d.prepare('UPDATE ig_drafts SET containers = ?, updated = ? WHERE id = ?').bind(JSON.stringify(containers), Date.now(), r.id).run();
  } catch (err) {
    await fail(env, r.id, err instanceof Error ? err.message : String(err));
    throw err;
  }
}

const statusOf = (env: InstagramEnv, id: string) =>
  read<{ status_code?: string; status?: string }>(env, `/${id}?fields=status_code,status`);

/**
 * One look at a publishing draft: when every container is FINISHED, publish it. Returns true when it is out or failed.
 * Called right after starting (an image is usually ready at once) and by the Cron Trigger.
 */
export async function step(env: InstagramEnv, id: string, origin: string): Promise<boolean> {
  const r = await row(env, id);
  if (r.state !== 'publishing') return true;
  const c = JSON.parse(r.containers ?? 'null') as Containers | null;
  if (!c) return false;
  try {
    for (const child of [...c.children, ...(c.main ? [c.main] : [])]) {
      const s = await statusOf(env, child);
      if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') { await fail(env, r.id, `Instagram couldn't take a file: ${s.status ?? s.status_code}`); return true; }
      if (s.status_code !== 'FINISHED') {
        if (Date.now() - r.updated > 2 * 3_600_000) { await fail(env, r.id, 'Instagram was still processing after 2 hours'); return true; }
        return false;
      }
    }
    if (!c.main) {
      // A carousel: its own container once the items are done.
      const main = (await send<{ id: string }>(env, `/${IG_USER_ID}/media`, { media_type: 'CAROUSEL', children: c.children.join(','), caption: r.caption })).id;
      await (await db(env)).prepare('UPDATE ig_drafts SET containers = ?, updated = ? WHERE id = ?').bind(JSON.stringify({ ...c, main }), Date.now(), r.id).run();
      return false;
    }
    const { id: media } = await send<{ id: string }>(env, `/${IG_USER_ID}/media_publish`, { creation_id: c.main });
    const p = await read<{ permalink?: string }>(env, `/${media}?fields=permalink`).catch(() => ({ permalink: undefined }));
    const d = await db(env);
    await d.prepare("UPDATE ig_drafts SET state = 'published', serve_key = NULL, upload_key = NULL, media_id = ?, permalink = ?, updated = ? WHERE id = ?")
      .bind(media, p.permalink ?? null, Date.now(), r.id).run();
    await removeFiles(env, r);
    await forgetPosts(env);
    if (r.ref) await linkPost(env, { post: media, ref: r.ref, label: r.label ?? undefined }).catch(err => console.error('Instagram link after publishing:', err instanceof Error ? err.message : String(err)));
    return true;
  } catch (err) {
    // A refused publish is final; a network hiccup is tried again on the next run.
    if (err instanceof InstagramError && err.status !== 502) { await fail(env, r.id, err.message); return true; }
    console.error(`Instagram draft ${r.id}:`, err instanceof Error ? err.message : String(err));
    return false;
  }
}

/** The Cron Trigger: scheduled drafts whose time has come, and drafts being published. */
export async function runSchedule(env: InstagramEnv, origin: string) {
  if (!env.INSTAGRAM_TOKEN?.trim()) return;
  const d = await db(env);
  const due = (await d.prepare("SELECT * FROM ig_drafts WHERE state = 'scheduled' AND publish_at <= ?").bind(Date.now()).all<Row>()).results;
  for (const r of due) {
    try { await start(env, r, origin); } catch { /* fail() recorded it */ }
  }
  const going = (await d.prepare("SELECT id FROM ig_drafts WHERE state = 'publishing'").all<{ id: string }>()).results;
  for (const { id } of going) await step(env, id, origin);
  // Files of drafts never finished and left for a month go.
  const old = (await d.prepare("SELECT * FROM ig_drafts WHERE state IN ('draft', 'failed') AND updated < ?").bind(Date.now() - 30 * DAY).all<Row>()).results;
  for (const r of old) { await removeFiles(env, r); await d.prepare('DELETE FROM ig_drafts WHERE id = ?').bind(r.id).run(); }
}
