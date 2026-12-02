/**
 * The private idea inbox on /dev (Launchpad tab) and the MCP `capture_idea` tool. Ideas live in Cloudflare D1
 * (binding IDEAS_DB), never in the website repository, so nothing here is public until you promote it to an
 * issue, a sketch or a post.
 *
 * An idea is some text plus any number of files (audio as MP3, images, anything else), and tags (what kind of idea
 * it is: "sound", "plugin", "post"…). Files are stored in D1 in chunks, because one D1 row holds at most 2 MB.
 * Ideas about the same thing can be merged: texts joined, files and tags moved to one idea.
 */

export interface IdeasEnv {
  IDEAS_DB?: D1Database;
}

export type IdeaStatus = 'inbox' | 'promoted' | 'binned';

export interface IdeaFile { id: string; name: string; type: string; size: number }
export interface Idea {
  id: string;
  text: string;
  project: string | null;
  /** Lowercase, short: what kind of idea it is. */
  tags: string[];
  status: IdeaStatus;
  /** Where it went when promoted: { kind: "issue" | "sketch" | "post", label, url }. */
  promotedTo: { kind: string; label: string; url: string } | null;
  /** GitHub issues made from this idea, as "repo#number" (one from promoting it, more made by Claude with from_idea). */
  issues: string[];
  source: string;
  created: number;
  updated: number;
  files: IdeaFile[];
}

export class IdeaError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const MAX_FILE_BYTES = 25_000_000;
const CHUNK = 1_900_000;
const MAX_TEXT = 20_000;
const STATUSES: IdeaStatus[] = ['inbox', 'promoted', 'binned'];
export const MAX_TAGS = 8;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ideas (
    id TEXT PRIMARY KEY, text TEXT NOT NULL, project TEXT, status TEXT NOT NULL DEFAULT 'inbox',
    promoted_to TEXT, source TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS ideas_status ON ideas (status, created)',
  `CREATE TABLE IF NOT EXISTS idea_files (
    id TEXT PRIMARY KEY, idea_id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS idea_files_idea ON idea_files (idea_id)',
  'CREATE TABLE IF NOT EXISTS idea_chunks (file_id TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (file_id, n))',
  // Promo checklists (worker/ship.ts): one row per ticked channel of a shipped thing ("skip" = no promo needed).
  `CREATE TABLE IF NOT EXISTS promo_ticks (
    ref TEXT NOT NULL, channel TEXT NOT NULL, label TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (ref, channel))`,
  'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  // Contact form messages (worker/messages.ts). `answered` is when it was marked answered, or NULL.
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY, created INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, service TEXT NOT NULL,
    links TEXT NOT NULL, page TEXT NOT NULL, message TEXT NOT NULL, answered INTEGER)`,
  'CREATE INDEX IF NOT EXISTS messages_open ON messages (answered, created)',
  // Sample releases queued by Claude from a Drive folder, waiting for /dev to make the previews (worker/drive.ts).
  `CREATE TABLE IF NOT EXISTS releases (
    id TEXT PRIMARY KEY, pack TEXT NOT NULL, category TEXT NOT NULL, max_seconds INTEGER NOT NULL, files TEXT NOT NULL, created INTEGER NOT NULL)`,
  // Weekly reviews written by Claude (worker/focus.ts), newest shown on the Launchpad.
  'CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, created INTEGER NOT NULL, markdown TEXT NOT NULL)',
  // The morning pick (worker/morning.ts): what Claude suggested for a day, and what was accepted of it.
  `CREATE TABLE IF NOT EXISTS today_picks (
    day TEXT PRIMARY KEY, created INTEGER NOT NULL, picks TEXT NOT NULL, note TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending', accepted TEXT, decided INTEGER)`,
  // YouTube (worker/youtube.ts): what each video shows (a ship's ref or a site page), promo boxes unticked by hand so a
  // linked video doesn't tick them again, comments saved as ideas or issues, and uploads (the session link is encrypted).
  `CREATE TABLE IF NOT EXISTS video_links (
    video_id TEXT NOT NULL, ref TEXT NOT NULL, label TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (video_id, ref))`,
  'CREATE TABLE IF NOT EXISTS promo_off (ref TEXT NOT NULL, channel TEXT NOT NULL, PRIMARY KEY (ref, channel))',
  `CREATE TABLE IF NOT EXISTS saved_comments (
    comment_id TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, url TEXT NOT NULL, created INTEGER NOT NULL)`,
  // Instagram (worker/instagram.ts): what each post shows (a ship's ref or a site page). Saved comments share saved_comments.
  `CREATE TABLE IF NOT EXISTS ig_links (
    media_id TEXT NOT NULL, ref TEXT NOT NULL, label TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (media_id, ref))`,
  // The decisions log (worker/decisions.ts): rules per project, or "*" for every project. Replaced or retired rows stay.
  `CREATE TABLE IF NOT EXISTS decisions (
    id TEXT PRIMARY KEY, repo TEXT NOT NULL, text TEXT NOT NULL, why TEXT NOT NULL, created INTEGER NOT NULL,
    source TEXT NOT NULL, superseded_by TEXT, retired INTEGER)`,
  'CREATE INDEX IF NOT EXISTS decisions_repo ON decisions (repo, created)',
  `CREATE TABLE IF NOT EXISTS video_uploads (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL,
    session TEXT, video_id TEXT, origin TEXT NOT NULL, created INTEGER NOT NULL)`,
];

/** Columns added after the table first went live. ALTER fails with "duplicate column" once it's done: that's fine. */
const COLUMNS = [
  "ALTER TABLE ideas ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'",
  "ALTER TABLE ideas ADD COLUMN issues TEXT NOT NULL DEFAULT '[]'",
];

/** Tables are created on first use in each Worker instance (cheap: IF NOT EXISTS), so no migration step is needed. */
let ready: Promise<unknown> | null = null;

async function setUp(db: D1Database) {
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  for (const sql of COLUMNS) {
    try {
      await db.prepare(sql).run();
    } catch (err) {
      if (!/duplicate column/i.test(err instanceof Error ? err.message : String(err))) throw err;
    }
  }
}

/** Waits for the tables (call before the first query in a request). */
export const dbReady = () => ready;

export function ideasDb(env: IdeasEnv): D1Database {
  const db = env.IDEAS_DB;
  if (!db) throw new IdeaError(503, 'The idea inbox has no database (IDEAS_DB binding missing; see docs/HOSTING.md).');
  if (!ready) ready = setUp(db).catch(err => { ready = null; throw err; });
  return db;
}

const id = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);

function cleanText(v: unknown): string {
  const s = typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : '';
  if (s.length > MAX_TEXT) throw new IdeaError(400, `The idea is longer than ${MAX_TEXT} characters`);
  return s;
}

function cleanProject(v: unknown): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(v)) throw new IdeaError(400, 'Unknown project');
  return v;
}

/** Tags: lowercase words or short phrases, no duplicates, at most MAX_TAGS. */
export function cleanTags(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  const tags = list.map(t => String(t).toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N} &+.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30)).filter(Boolean);
  return [...new Set(tags)].slice(0, MAX_TAGS);
}

/** File names are shown and sent back in a header: keep them plain. */
const cleanName = (s: string) => s.replace(/[\x00-\x1f"\\/]+/g, ' ').trim().slice(0, 120) || 'file';
const cleanType = (s: string) => (/^[a-z]+\/[a-z0-9.+-]+$/i.test(s) ? s.toLowerCase() : 'application/octet-stream');

type Row = { id: string; text: string; project: string | null; tags: string | null; issues: string | null; status: IdeaStatus; promoted_to: string | null; source: string; created: number; updated: number };
type FileRow = IdeaFile & { idea_id: string };

const ISSUE_REF = /^[A-Za-z0-9._-]{1,100}#[1-9]\d{0,9}$/;

/**
 * Linked issues: the stored ones plus the one an idea was promoted to before links were stored (its label is
 * "repo#number"), so older promoted ideas show their issue too.
 */
function issueRefs(r: Pick<Row, 'issues' | 'promoted_to'>): string[] {
  const stored = JSON.parse(r.issues || '[]') as string[];
  const promoted = r.promoted_to ? (JSON.parse(r.promoted_to) as { kind: string; label: string }) : null;
  const fromPromotion = promoted?.kind === 'issue' && ISSUE_REF.test(promoted.label) ? [promoted.label] : [];
  return [...new Set([...fromPromotion, ...stored])];
}

function toIdea(r: Row, files: FileRow[]): Idea {
  return {
    issues: issueRefs(r),
    id: r.id, text: r.text, project: r.project, tags: JSON.parse(r.tags || '[]') as string[], status: r.status, source: r.source, created: r.created, updated: r.updated,
    promotedTo: r.promoted_to ? JSON.parse(r.promoted_to) : null,
    files: files.filter(f => f.idea_id === r.id).map(({ id, name, type, size }) => ({ id, name, type, size })),
  };
}

export async function listIdeas(env: IdeasEnv, status: unknown = 'inbox', limit = 200) {
  const db = ideasDb(env);
  await ready;
  const s = STATUSES.includes(status as IdeaStatus) ? (status as IdeaStatus) : 'inbox';
  const order = s === 'inbox' ? 'created DESC' : 'updated DESC';
  const rows = (await db.prepare(`SELECT * FROM ideas WHERE status = ? ORDER BY ${order} LIMIT ?`).bind(s, Math.min(500, limit)).all<Row>()).results;
  const files = rows.length
    ? (await db.prepare(`SELECT id, idea_id, name, type, size FROM idea_files WHERE idea_id IN (${rows.map(() => '?').join(',')}) ORDER BY created`)
      .bind(...rows.map(r => r.id)).all<FileRow>()).results
    : [];
  const counts = (await db.prepare('SELECT status, COUNT(*) AS n, MIN(created) AS oldest FROM ideas GROUP BY status').all<{ status: IdeaStatus; n: number; oldest: number }>()).results;
  const count = Object.fromEntries(STATUSES.map(st => [st, counts.find(c => c.status === st)?.n ?? 0])) as Record<IdeaStatus, number>;
  const oldestInbox = counts.find(c => c.status === 'inbox')?.oldest ?? null;
  const ideas = rows.map(r => toIdea(r, files));
  /** Every tag in this list, most used first (for the filter and suggestions). */
  const tagCounts = new Map<string, number>();
  for (const i of ideas) for (const t of i.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const tags = [...tagCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag, n]) => ({ tag, n }));
  return { ideas, count, oldestInbox, tags };
}

export async function getIdea(env: IdeasEnv, ideaId: unknown): Promise<Idea> {
  const db = ideasDb(env);
  await ready;
  const r = await db.prepare('SELECT * FROM ideas WHERE id = ?').bind(String(ideaId)).first<Row>();
  if (!r) throw new IdeaError(404, 'No such idea');
  const files = (await db.prepare('SELECT id, idea_id, name, type, size FROM idea_files WHERE idea_id = ? ORDER BY created').bind(r.id).all<FileRow>()).results;
  return toIdea(r, files);
}

/** Saves a new idea with its files. Needs text or at least one file. */
export async function addIdea(env: IdeasEnv, input: { text?: unknown; project?: unknown; tags?: unknown; source: string }, files: File[] = []): Promise<Idea> {
  const db = ideasDb(env);
  await ready;
  const text = cleanText(input.text);
  const project = cleanProject(input.project);
  const tags = cleanTags(input.tags);
  if (!text && !files.length) throw new IdeaError(400, 'Type something or add a file');
  if (files.length > 20) throw new IdeaError(400, 'At most 20 files per idea');
  for (const f of files) if (f.size > MAX_FILE_BYTES) throw new IdeaError(413, `${f.name} is over ${MAX_FILE_BYTES / 1e6} MB`);

  const now = Date.now();
  const ideaId = id();
  const statements = [
    db.prepare('INSERT INTO ideas (id, text, project, tags, status, source, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(ideaId, text, project, JSON.stringify(tags), 'inbox', input.source, now, now),
  ];
  for (const [i, f] of files.entries()) {
    const fileId = id();
    const bytes = new Uint8Array(await f.arrayBuffer());
    statements.push(db.prepare('INSERT INTO idea_files (id, idea_id, name, type, size, created) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(fileId, ideaId, cleanName(f.name), cleanType(f.type), bytes.length, now + i));
    for (let n = 0; n * CHUNK < bytes.length; n++) {
      statements.push(db.prepare('INSERT INTO idea_chunks (file_id, n, data) VALUES (?, ?, ?)').bind(fileId, n, bytes.subarray(n * CHUNK, (n + 1) * CHUNK)));
    }
  }
  await db.batch(statements); // one transaction: all of it or nothing
  return getIdea(env, ideaId);
}

/** Changes text, project, tags or status. `promotedTo` is set with status "promoted" and cleared otherwise. */
export async function updateIdea(env: IdeasEnv, input: Record<string, unknown>): Promise<Idea> {
  const db = ideasDb(env);
  const current = await getIdea(env, input.id);
  const text = 'text' in input ? cleanText(input.text) : current.text;
  const project = 'project' in input ? cleanProject(input.project) : current.project;
  const tags = 'tags' in input ? cleanTags(input.tags) : current.tags;
  const status = 'status' in input ? (STATUSES.includes(input.status as IdeaStatus) ? (input.status as IdeaStatus) : null) : current.status;
  if (!status) throw new IdeaError(400, 'Unknown status');
  if (!text && !current.files.length) throw new IdeaError(400, 'An idea without files needs some text');
  let promotedTo = status === 'promoted' ? current.promotedTo : null;
  if (status === 'promoted' && input.promotedTo) {
    const p = input.promotedTo as Record<string, unknown>;
    promotedTo = { kind: String(p.kind ?? '').slice(0, 20), label: String(p.label ?? '').slice(0, 200), url: String(p.url ?? '').slice(0, 500) };
  }
  await db.prepare('UPDATE ideas SET text = ?, project = ?, tags = ?, status = ?, promoted_to = ?, updated = ? WHERE id = ?')
    .bind(text, project, JSON.stringify(tags), status, promotedTo ? JSON.stringify(promotedTo) : null, Date.now(), current.id).run();
  return getIdea(env, current.id);
}

/**
 * Merges inbox ideas into one (`into`): their texts are added under its text (oldest first, separated by a line),
 * their files and tags move to it, it keeps the earliest date, and the merged ideas are removed. One transaction.
 */
export async function mergeIdeas(env: IdeasEnv, input: { into?: unknown; ids?: unknown }): Promise<Idea> {
  const db = ideasDb(env);
  const target = await getIdea(env, input.into);
  const ids = [...new Set((Array.isArray(input.ids) ? input.ids : []).map(String))].filter(i => i !== target.id).slice(0, 20);
  if (!ids.length) throw new IdeaError(400, 'Pick at least one other idea to merge');
  const others = await Promise.all(ids.map(i => getIdea(env, i)));
  for (const i of [target, ...others]) if (i.status !== 'inbox') throw new IdeaError(400, 'Only ideas in the inbox can be merged');
  others.sort((a, b) => a.created - b.created);
  const text = [target.text, ...others.map(o => o.text)].filter(Boolean).join('\n\n---\n\n');
  if (text.length > MAX_TEXT) throw new IdeaError(400, `Together the texts are longer than ${MAX_TEXT} characters`);
  if (target.files.length + others.reduce((n, o) => n + o.files.length, 0) > 40) throw new IdeaError(400, 'Too many files for one idea');
  const tags = cleanTags([...target.tags, ...others.flatMap(o => o.tags)]);
  const project = target.project ?? others.find(o => o.project)?.project ?? null;
  const created = Math.min(target.created, ...others.map(o => o.created));
  const issues = [...new Set([target, ...others].flatMap(i => i.issues))];
  await db.batch([
    db.prepare('UPDATE ideas SET text = ?, project = ?, tags = ?, issues = ?, created = ?, updated = ? WHERE id = ?')
      .bind(text, project, JSON.stringify(tags), JSON.stringify(issues), created, Date.now(), target.id),
    ...others.map(o => db.prepare('UPDATE idea_files SET idea_id = ? WHERE idea_id = ?').bind(target.id, o.id)),
    ...others.map(o => db.prepare('DELETE FROM ideas WHERE id = ?').bind(o.id)),
  ]);
  return getIdea(env, target.id);
}

/** Records that an issue ("repo#number") was made from an idea. The idea keeps its status. */
export async function linkIssue(env: IdeasEnv, ideaId: unknown, ref: string): Promise<Idea> {
  if (!ISSUE_REF.test(ref)) throw new IdeaError(400, 'An issue is "repo#number"');
  const db = ideasDb(env);
  const idea = await getIdea(env, ideaId);
  if (!idea.issues.includes(ref)) {
    await db.prepare('UPDATE ideas SET issues = ?, updated = ? WHERE id = ?').bind(JSON.stringify([...idea.issues, ref]), Date.now(), idea.id).run();
  }
  return getIdea(env, idea.id);
}

/** Every linked issue and the idea it came from (for the Issues tab): "repo#number" → idea. */
export async function issueLinks(env: IdeasEnv) {
  const db = ideasDb(env);
  await ready;
  const rows = (await db.prepare(
    `SELECT id, text, status, issues, promoted_to, created FROM ideas WHERE issues != '[]' OR promoted_to LIKE '%"kind":"issue"%'`,
  ).all<Row>()).results;
  const links: Record<string, { id: string; text: string; status: IdeaStatus; created: number }> = {};
  for (const r of rows) for (const ref of issueRefs(r)) links[ref] = { id: r.id, text: r.text.slice(0, 300), status: r.status, created: r.created };
  return { links };
}

/** Deletes an idea and its files for good. Only binned ideas, so nothing in the inbox goes by accident. */
export async function deleteIdea(env: IdeasEnv, ideaId: unknown) {
  const db = ideasDb(env);
  const idea = await getIdea(env, ideaId);
  if (idea.status !== 'binned') throw new IdeaError(400, 'Bin the idea first');
  await db.batch([
    ...idea.files.map(f => db.prepare('DELETE FROM idea_chunks WHERE file_id = ?').bind(f.id)),
    db.prepare('DELETE FROM idea_files WHERE idea_id = ?').bind(idea.id),
    db.prepare('DELETE FROM ideas WHERE id = ?').bind(idea.id),
  ]);
  return { deleted: idea.id };
}

export async function readIdeaFile(env: IdeasEnv, fileId: unknown) {
  const db = ideasDb(env);
  await ready;
  const f = await db.prepare('SELECT id, idea_id, name, type, size FROM idea_files WHERE id = ?').bind(String(fileId)).first<FileRow>();
  if (!f) throw new IdeaError(404, 'No such file');
  const chunks = (await db.prepare('SELECT data FROM idea_chunks WHERE file_id = ? ORDER BY n').bind(f.id).all<{ data: ArrayBuffer | number[] }>()).results;
  const bytes = new Uint8Array(f.size);
  let at = 0;
  for (const c of chunks) {
    const part = c.data instanceof ArrayBuffer ? new Uint8Array(c.data) : Uint8Array.from(c.data);
    bytes.set(part, at);
    at += part.length;
  }
  return { file: f as IdeaFile & { idea_id: string }, bytes };
}

/** Types the browser may show inline; anything else (HTML, SVG, PDFs…) downloads, so it can't run on this site. */
const INLINE = /^(audio\/(mpeg|mp4|wav|x-wav|ogg|webm|aac|flac)|image\/(png|jpeg|gif|webp|avif))$/;

/** A file as an HTTP response, with Range support (Safari won't play audio without it). */
export async function ideaFileResponse(env: IdeasEnv, fileId: unknown, request: Request): Promise<Response> {
  const { file, bytes } = await readIdeaFile(env, fileId);
  const inline = INLINE.test(file.type);
  const headers: Record<string, string> = {
    'Content-Type': inline ? file.type : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Accept-Ranges': 'bytes',
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') ?? '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
    if (start >= bytes.length || start > end) {
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${bytes.length}` } });
    }
    return new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${bytes.length}` } });
  }
  return new Response(bytes, { headers });
}
