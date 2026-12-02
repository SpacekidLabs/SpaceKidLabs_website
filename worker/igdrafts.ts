/**
 * Instagram drafts and publishing (#98, #99), for @spacekidlabs only.
 *
 * Instagram has no private drafts: publishing makes a post public at once. So a draft lives only here until the user
 * says yes. Its files wait in a private folder of the connected Google Drive ("SpaceKidLabs Instagram drafts"; no R2,
 * no billing) and are streamed to Instagram from /api/ig-media/<key>/<file>, where <key> is random, made only when
 * publishing starts and removed once the post is out; then the files go to the Drive trash. Instagram fetches media
 * from a public URL; that's the only way in for images. The Drive files themselves are never shared.
 *
 * Publishing is Meta's three steps: a container per file (and one for a carousel), wait until each is FINISHED, then
 * media_publish. A Reel takes a while to process, so the Cron Trigger (every 5 minutes) takes over from the request:
 * it also publishes scheduled drafts, since Instagram's API has no scheduling of its own. Nothing here deletes posts.
 *
 * Files go straight to Google in resumable uploads (the Worker only opens them): from the browser on /dev, or from the
 * Mac with Claude Code. An upload link lets anyone who has it upload: it is kept encrypted, never logged, and is never
 * put in an issue or commit.
 */
import { fileInfo, openLink, ownFolder, sealLink, startUpload, streamFile, trashFile, uploadState, type DriveEnv } from './drive';
import { dbReady, ideasDb } from './ideas';
import { forgetPosts, IG_USER_ID, InstagramError, linkPost, read, send, type InstagramEnv } from './instagram';

/** Instagram's own limits for the API: videos up to 300 MB, JPEGs up to 8 MB. */
const MAX_VIDEO = 300 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_FILES = 10;
const DAY = 86_400_000;
const FOLDER = 'SpaceKidLabs Instagram drafts';

type Env = InstagramEnv & DriveEnv;

/** A Story is one JPEG or video, shown for 24 hours, with no caption (needs a Business account). */
export type DraftKind = 'reel' | 'image' | 'carousel' | 'story';
type State = 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed';
/** As stored: `session` is the sealed upload link, `driveId` set once the file is all there. */
interface StoredFile { id: string; name: string; type: string; size: number; received: number; driveId?: string; session?: string }
type DraftFile = Omit<StoredFile, 'session' | 'driveId'> & { uploaded: boolean }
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
];
let schemaReady: Promise<unknown> | null = null;

async function db(env: Env) {
  const d = ideasDb(env);
  await dbReady();
  schemaReady ??= d.batch(SCHEMA.map(s => d.prepare(s))).catch(err => { schemaReady = null; throw err; });
  await schemaReady;
  return d;
}

const randomId = (bytes = 16) => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');

const stored = (r: Row) => JSON.parse(r.files) as StoredFile[];

function shape(r: Row): Draft {
  const all = stored(r);
  const files = all.map(({ session: _s, driveId, ...f }) => ({ ...f, uploaded: Boolean(driveId) }));
  return {
    id: r.id, kind: r.kind, caption: r.caption, shareToFeed: Boolean(r.share_to_feed), coverMs: r.cover_ms, ref: r.ref, label: r.label,
    files, ready: all.length > 0 && all.every(f => f.driveId) && fits(r.kind, all.length),
    state: r.state, publishAt: r.publish_at, mediaId: r.media_id, permalink: r.permalink, error: r.error, created: r.created, updated: r.updated,
  };
}
const fits = (kind: DraftKind, n: number) => (kind === 'carousel' ? n >= 2 && n <= MAX_FILES : n === 1);

async function row(env: Env, id: unknown): Promise<Row> {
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
  if (v === 'reel' || v === 'image' || v === 'carousel' || v === 'story') return v;
  throw new InstagramError(400, 'A draft is a "reel", an "image", a "carousel" or a "story"');
}
function cleanRef(v: unknown): string | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (s.length > 500 || !/^https:\/\/(github\.com\/SpacekidLabs\/|spacekidlabs\.com\/)[^\s]+$/i.test(s)) {
    throw new InstagramError(400, 'Link to a ship from the promo checklist, or to a page of spacekidlabs.com');
  }
  return s;
}
function checkFile(kind: DraftKind, name: unknown, type: unknown, size: unknown): Pick<StoredFile, 'name' | 'type' | 'size'> {
  const n = String(name ?? '').replace(/[^\w .()-]/g, '_').slice(0, 120) || 'file';
  const t = String(type ?? '').toLowerCase();
  const bytes = Number(size);
  if (!Number.isInteger(bytes) || bytes <= 0) throw new InstagramError(400, 'Bad file size');
  const video = t === 'video/mp4' || t === 'video/quicktime';
  const image = t === 'image/jpeg';
  if (video && bytes > MAX_VIDEO) throw new InstagramError(413, 'Instagram takes videos up to 300 MB. Export a smaller one.');
  if (image && bytes > MAX_IMAGE) throw new InstagramError(413, 'Instagram takes JPEGs up to 8 MB. Export a smaller one.');
  if (kind === 'reel' && !video) throw new InstagramError(400, 'A Reel is an MP4 or MOV video');
  if (kind === 'image' && !image) throw new InstagramError(400, 'Instagram takes images as JPEG only');
  if ((kind === 'carousel' || kind === 'story') && !video && !image) throw new InstagramError(400, `A ${kind} holds JPEG images and MP4 or MOV videos`);
  return { name: n, type: t, size: bytes };
}

// ---------- Drafts ----------

export async function listDrafts(env: Env, all = false): Promise<Draft[]> {
  const d = await db(env);
  const rows = (await d.prepare(`SELECT * FROM ig_drafts ${all ? '' : "WHERE state != 'published' OR updated > ?"} ORDER BY created DESC LIMIT 50`)
    .bind(...(all ? [] : [Date.now() - 7 * DAY])).all<Row>()).results;
  // Uploads that finished since the last look.
  const out: Draft[] = [];
  for (const r of rows) out.push(shape(r.state === 'draft' && stored(r).some(f => !f.driveId) ? await checkUploads(env, r) : r));
  return out;
}

export async function getDraft(env: Env, id: unknown) {
  const r = await row(env, id);
  return shape(r.state === 'draft' ? await checkUploads(env, r) : r);
}

/**
 * Asks Google how far each unfinished upload got, and takes the finished ones (checked: right size, in the folder).
 * Google is asked, not the browser or Claude, so a draft is only ready when the files really are on Drive.
 */
async function checkUploads(env: Env, r: Row): Promise<Row> {
  const files = stored(r);
  let changed = false;
  for (const f of files) {
    if (f.driveId || !f.session) continue;
    try {
      const s = await uploadState(await openLink(env, f.session), f.size);
      if (s.state === 'partial' && s.received !== f.received) { f.received = s.received; changed = true; }
      if (s.state === 'done') {
        const info = await fileInfo(env, s.file.id);
        const folder = await ownFolder(env, FOLDER, 'ig_drive_folder');
        if (Number(info.size) !== f.size || !info.parents?.includes(folder)) throw new InstagramError(409, `${f.name} on Drive isn't the file that was announced`);
        f.driveId = info.id; f.received = f.size; delete f.session; changed = true;
      }
    } catch (err) {
      console.error(`Instagram draft ${r.id} upload:`, err instanceof Error ? err.message : String(err));
    }
  }
  if (!changed) return r;
  const next = { ...r, files: JSON.stringify(files), updated: Date.now() };
  await (await db(env)).prepare('UPDATE ig_drafts SET files = ?, updated = ? WHERE id = ?').bind(next.files, next.updated, r.id).run();
  return next;
}

/** For the browser: how much of one file Google has, to go on after a dropped connection. */
export async function fileState(env: Env, id: unknown, fileId: unknown) {
  const r = await checkUploads(env, await row(env, id));
  const f = stored(r).find(x => x.id === fileId);
  if (!f) throw new InstagramError(404, 'No such file in the draft');
  if (f.driveId) return { state: 'done' as const };
  if (!f.session) return { state: 'ended' as const };
  const s = await uploadState(await openLink(env, f.session), f.size);
  return s.state === 'partial' ? { state: 'partial' as const, received: s.received } : { state: s.state };
}

/**
 * A new draft, with an upload link per file into the Drive folder. Nothing goes to Instagram. `origin`: the browser
 * that will upload (/dev); without it the links are for curl on the Mac.
 */
export async function createDraft(env: Env, input: Record<string, unknown>, origin?: string) {
  const kind = cleanKind(input.kind);
  const raw = Array.isArray(input.files) ? input.files as Array<Record<string, unknown>> : [];
  if (!fits(kind, raw.length)) throw new InstagramError(400, kind === 'carousel' ? `A carousel has 2 to ${MAX_FILES} files` : 'A Reel, an image or a Story has one file');
  const checked = raw.map(f => checkFile(kind, f.name, f.type, f.size));
  // Stories have no caption on Instagram.
  const caption = kind === 'story' ? '' : cleanCaption(input.caption);
  const ref = cleanRef(input.ref);
  const id = randomId();
  const folder = await ownFolder(env, FOLDER, 'ig_drive_folder');
  const files: StoredFile[] = [];
  const uploads: Array<{ file: string; name: string; size: number; type: string; url: string }> = [];
  for (const [i, f] of checked.entries()) {
    const fileId = randomId();
    const { uploadUrl } = await startUpload(env, { folder, name: `${id.slice(0, 8)}-${i + 1}-${f.name}`, size: f.size, type: f.type }, origin);
    files.push({ id: fileId, ...f, received: 0, session: await sealLink(env, uploadUrl) });
    uploads.push({ file: fileId, name: f.name, size: f.size, type: f.type, url: uploadUrl });
  }
  const now = Date.now();
  const cover = input.coverMs === undefined || input.coverMs === null ? null : Math.max(0, Math.round(Number(input.coverMs)) || 0);
  await (await db(env)).prepare(
    'INSERT INTO ig_drafts (id, kind, caption, share_to_feed, cover_ms, ref, label, files, state, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, kind, caption, input.shareToFeed === false ? 0 : 1, cover, ref, String(input.label ?? '').slice(0, 200) || null,
    JSON.stringify(files), 'draft', now, now).run();
  return {
    draft: shape(await row(env, id)),
    uploads,
    how: 'For each file, PUT its bytes to its url (curl -T <file> -H "Content-Type: <type>" "<url>"). Then list_ig_drafts shows it as uploaded. ' +
      'The links are secrets: don\'t show, log or save them.',
  };
}

/** Caption, share to feed, cover frame, ship. Only before publishing starts. */
export async function updateDraft(env: Env, input: Record<string, unknown>) {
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
export async function dropDraft(env: Env, id: unknown) {
  const r = await row(env, id);
  if (r.state === 'publishing') throw new InstagramError(409, 'It is being published right now');
  await removeFiles(env, r);
  await (await db(env)).prepare('DELETE FROM ig_drafts WHERE id = ?').bind(r.id).run();
  return { dropped: r.id };
}

/** The draft's files go to the Drive trash; unfinished uploads are just forgotten (Google drops them in a week). */
async function removeFiles(env: Env, r: Row) {
  for (const f of stored(r)) {
    if (f.driveId) await trashFile(env, f.driveId).catch(err => console.error(`Instagram draft ${r.id} trash:`, err instanceof Error ? err.message : String(err)));
  }
}

// ---------- Files ----------

/** A file for Instagram to fetch while publishing, streamed from Drive. */
export async function serveMedia(env: Env, key: string, fileId: string): Promise<Response> {
  const notFound = new Response('Not found', { status: 404 });
  if (!/^[0-9a-f]{48}$/.test(key) || !/^[0-9a-f]{32}$/.test(fileId)) return notFound;
  const r = await (await db(env)).prepare('SELECT * FROM ig_drafts WHERE serve_key = ?').bind(key).first<Row>();
  const f = r && stored(r).find(x => x.id === fileId);
  if (!r || !f?.driveId) return notFound;
  return streamFile(env, f.driveId, f.type, f.size);
}

// ---------- Publishing ----------

interface Containers { children: string[]; main: string | null }

/** Starts publishing now, or schedules it. Only after the user said yes to this draft. */
export async function publishDraft(env: Env, input: Record<string, unknown>, origin: string) {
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
export async function unschedule(env: Env, id: unknown) {
  const r = await row(env, id);
  if (r.state !== 'scheduled') throw new InstagramError(409, 'It is not scheduled');
  await (await db(env)).prepare("UPDATE ig_drafts SET state = 'draft', publish_at = NULL, updated = ? WHERE id = ?").bind(Date.now(), r.id).run();
  return shape(await row(env, r.id));
}

async function fail(env: Env, id: string, message: string) {
  console.error(`Instagram draft ${id}: ${message}`);
  await (await db(env)).prepare("UPDATE ig_drafts SET state = 'failed', serve_key = NULL, error = ?, updated = ? WHERE id = ?").bind(message.slice(0, 500), Date.now(), id).run();
}

/** Makes Meta's containers: the files are fetched by Instagram from /api/ig-media. */
async function start(env: Env, r: Row, origin: string) {
  const limit = await read<{ data?: Array<{ quota_usage?: number; config?: { quota_total?: number } }> }>(env, `/${IG_USER_ID}/content_publishing_limit?fields=quota_usage,config`)
    .catch(() => null);
  const used = limit?.data?.[0];
  if (used?.quota_usage !== undefined && used.config?.quota_total !== undefined && used.quota_usage >= used.config.quota_total) {
    throw new InstagramError(429, `Instagram's limit of ${used.config.quota_total} posts in 24 hours is reached`);
  }
  const d = await db(env);
  const serve = randomId(24);
  await d.prepare("UPDATE ig_drafts SET state = 'publishing', serve_key = ?, error = NULL, updated = ? WHERE id = ?").bind(serve, Date.now(), r.id).run();
  const files = stored(r);
  const url = (f: StoredFile) => `${origin}/api/ig-media/${serve}/${f.id}`;
  const isVideo = (f: StoredFile) => f.type.startsWith('video/');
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
    } else if (r.kind === 'story') {
      containers = { children: [], main: await make(isVideo(files[0]) ? { media_type: 'STORIES', video_url: url(files[0]) } : { media_type: 'STORIES', image_url: url(files[0]) }) };
    } else {
      containers = { children: [], main: await make({ image_url: url(files[0]), caption: r.caption }) };
    }
    await d.prepare('UPDATE ig_drafts SET containers = ?, updated = ? WHERE id = ?').bind(JSON.stringify(containers), Date.now(), r.id).run();
  } catch (err) {
    await fail(env, r.id, err instanceof Error ? err.message : String(err));
    throw err;
  }
}

const statusOf = (env: Env, id: string) =>
  read<{ status_code?: string; status?: string }>(env, `/${id}?fields=status_code,status`);

/**
 * One look at a publishing draft: when every container is FINISHED, publish it. Returns true when it is out or failed.
 * Called right after starting (an image is usually ready at once) and by the Cron Trigger.
 */
export async function step(env: Env, id: string, origin: string): Promise<boolean> {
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
export async function runSchedule(env: Env, origin: string) {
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
