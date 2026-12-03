/**
 * Video/promo issues (/dev → Video drafts): a small issue tracker just for video and promo work, numbered V-1, V-2…
 *
 * Kept completely apart from the dev issues (GitHub issues across the repositories, worker/issues.ts): their own D1
 * tables, their own numbers, their own /dev API (vissue-*) and connector tools (*_video_issue*). Nothing that counts or
 * lists dev issues (Issues tab, milestones, triage, stale issues, momentum, the morning pick) reads these tables.
 *
 * An issue can link a draft video (its Drive file id, worker/videodrafts.ts), a promo set, a YouTube video, an
 * Instagram post or draft, or any https link.
 */
import { dbReady, ideasDb, type IdeasEnv } from './ideas';

export class VideoIssueError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Suggested labels; others are allowed. */
export const VIDEO_LABELS = ['video', 'promo', 'reel', 'story', 'short', 'showcase', 'edit', 'thumbnail'];
export const LINK_KINDS = ['draft', 'promo_set', 'youtube', 'instagram', 'ig_draft', 'url'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export interface VideoLink { kind: LinkKind; id: string; label: string }

export interface VideoIssue {
  number: number;
  /** "V-12": how it is written everywhere, so it is never mistaken for a GitHub issue. */
  ref: string;
  title: string; body: string; state: 'open' | 'closed'; reason: 'completed' | 'not_planned' | null;
  labels: string[]; links: VideoLink[]; comments: number; source: string;
  created: number; updated: number; closed: number | null;
}
export interface VideoComment { id: string; number: number; body: string; source: string; created: number }

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS video_issues (
    number INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', reason TEXT,
    labels TEXT NOT NULL DEFAULT '[]', links TEXT NOT NULL DEFAULT '[]', source TEXT NOT NULL,
    created INTEGER NOT NULL, updated INTEGER NOT NULL, closed INTEGER)`,
  'CREATE INDEX IF NOT EXISTS video_issues_state ON video_issues (state, updated)',
  `CREATE TABLE IF NOT EXISTS video_issue_comments (
    id TEXT PRIMARY KEY, number INTEGER NOT NULL, body TEXT NOT NULL, source TEXT NOT NULL, created INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS video_issue_comments_number ON video_issue_comments (number, created)',
  // Draft videos marked ready for posting (Drive file id → when). Kept here, not on Drive, so any file in the folder can be marked.
  'CREATE TABLE IF NOT EXISTS video_draft_ready (id TEXT PRIMARY KEY, at INTEGER NOT NULL)',
  // Draft videos already posted (Drive file id → when, and where if known). They leave the drafts list for the Posted view.
  'CREATE TABLE IF NOT EXISTS video_draft_posted (id TEXT PRIMARY KEY, at INTEGER NOT NULL, url TEXT)',
];
let schemaReady: Promise<unknown> | null = null;

async function db(env: IdeasEnv) {
  const d = ideasDb(env);
  await dbReady();
  schemaReady ??= d.batch(SCHEMA.map(s => d.prepare(s))).catch(err => { schemaReady = null; throw err; });
  await schemaReady;
  return d;
}

const MAX_TITLE = 200;
const MAX_TEXT = 20_000;

/** 12, "12", "V-12", "v12", "#12" → 12. */
export function issueNumber(v: unknown): number {
  const m = /^\s*(?:v-?|#)?(\d{1,9})\s*$/i.exec(String(v ?? ''));
  if (!m || Number(m[1]) < 1) throw new VideoIssueError(400, 'A video issue is V-<number>, e.g. V-3');
  return Number(m[1]);
}

function text(v: unknown, what: string, max: number, required: boolean): string {
  const s = typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : v === undefined || v === null ? '' : null;
  if (s === null) throw new VideoIssueError(400, `${what} must be text`);
  if (required && !s) throw new VideoIssueError(400, `${what} is empty`);
  if (s.length > max) throw new VideoIssueError(400, `${what} is longer than ${max} characters`);
  return s;
}

function cleanLabels(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new VideoIssueError(400, 'labels is a list');
  const out = [...new Set(v.map(l => String(l).trim().toLowerCase()).filter(Boolean))];
  for (const l of out) if (!/^[a-z0-9][a-z0-9 _-]{0,29}$/.test(l)) throw new VideoIssueError(400, `Bad label "${l.slice(0, 40)}"`);
  if (out.length > 8) throw new VideoIssueError(400, 'At most 8 labels');
  return out;
}

const ID_RULES: Record<LinkKind, RegExp> = {
  draft: /^[A-Za-z0-9_-]{10,100}$/, // Drive file id
  promo_set: /^[0-9a-f]{8,32}$/,
  youtube: /^[A-Za-z0-9_-]{11}$/,
  instagram: /^\d{5,30}$/, // media id
  ig_draft: /^[0-9a-f]{8,48}$/,
  url: /^https:\/\/\S{3,500}$/,
};

function cleanLink(v: unknown): VideoLink {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const kind = x.kind as LinkKind;
  if (!LINK_KINDS.includes(kind)) throw new VideoIssueError(400, `A link's kind is one of ${LINK_KINDS.join(', ')}`);
  let id = String(x.id ?? '').trim();
  // A YouTube link or a Drive file link is fine too.
  if (kind === 'youtube') id = /(?:youtu\.be\/|v=|shorts\/)([A-Za-z0-9_-]{11})/.exec(id)?.[1] ?? id;
  if (kind === 'draft') id = /\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(id)?.[1] ?? id;
  if (!ID_RULES[kind].test(id)) throw new VideoIssueError(400, `That is not a ${kind} id`);
  return { kind, id, label: String(x.label ?? '').trim().slice(0, 200) };
}

function cleanLinks(v: unknown): VideoLink[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new VideoIssueError(400, 'links is a list');
  const seen = new Map<string, VideoLink>();
  for (const l of v.map(cleanLink)) seen.set(`${l.kind}:${l.id}`, l);
  if (seen.size > 20) throw new VideoIssueError(400, 'At most 20 links');
  return [...seen.values()];
}

const cleanSource = (v: unknown) => (v === 'dev' ? 'dev' : 'chat');

interface Row {
  number: number; title: string; body: string; state: string; reason: string | null; labels: string; links: string; source: string;
  created: number; updated: number; closed: number | null; comments?: number;
}
const toIssue = (r: Row): VideoIssue => ({
  number: r.number, ref: `V-${r.number}`, title: r.title, body: r.body, state: r.state === 'closed' ? 'closed' : 'open',
  reason: r.reason === 'completed' || r.reason === 'not_planned' ? r.reason : null,
  labels: JSON.parse(r.labels), links: JSON.parse(r.links), comments: r.comments ?? 0, source: r.source,
  created: r.created, updated: r.updated, closed: r.closed,
});

const SELECT = 'SELECT i.*, (SELECT COUNT(*) FROM video_issue_comments c WHERE c.number = i.number) AS comments FROM video_issues i';

async function row(d: D1Database, n: unknown): Promise<Row> {
  const r = await d.prepare(`${SELECT} WHERE i.number = ?`).bind(issueNumber(n)).first<Row>();
  if (!r) throw new VideoIssueError(404, `No video issue V-${issueNumber(n)}`);
  return r;
}

/** Issues, most recently changed first. `label` and `draft` (a Drive file id) narrow the list. */
export async function listVideoIssues(env: IdeasEnv, input: { state?: unknown; label?: unknown; draft?: unknown } = {}) {
  const d = await db(env);
  const state = input.state === 'closed' || input.state === 'all' ? input.state : 'open';
  const rows = (await d.prepare(`${SELECT} ${state === 'all' ? '' : 'WHERE i.state = ?'} ORDER BY i.updated DESC LIMIT 500`)
    .bind(...(state === 'all' ? [] : [state])).all<Row>()).results;
  const label = typeof input.label === 'string' ? input.label.trim().toLowerCase() : '';
  const draft = typeof input.draft === 'string' ? input.draft.trim() : '';
  const issues = rows.map(toIssue)
    .filter(i => !label || i.labels.includes(label))
    .filter(i => !draft || i.links.some(l => l.kind === 'draft' && l.id === draft));
  const counts = (await d.prepare('SELECT state, COUNT(*) AS n FROM video_issues GROUP BY state').all<{ state: string; n: number }>()).results;
  const used = (await d.prepare('SELECT labels FROM video_issues').all<{ labels: string }>()).results.flatMap(r => JSON.parse(r.labels) as string[]);
  return {
    issues,
    counts: { open: counts.find(c => c.state === 'open')?.n ?? 0, closed: counts.find(c => c.state === 'closed')?.n ?? 0 },
    labels: [...new Set([...VIDEO_LABELS, ...used])],
  };
}

/** Open issues per linked draft video (Drive file id → refs), for the drafts grid. */
export async function openIssuesByDraft(env: IdeasEnv): Promise<Record<string, Array<{ ref: string; title: string }>>> {
  const out: Record<string, Array<{ ref: string; title: string }>> = {};
  for (const i of (await listVideoIssues(env, { state: 'open' })).issues) {
    for (const l of i.links) if (l.kind === 'draft') (out[l.id] ??= []).push({ ref: i.ref, title: i.title });
  }
  return out;
}

export async function getVideoIssue(env: IdeasEnv, n: unknown) {
  const d = await db(env);
  const issue = toIssue(await row(d, n));
  const comments = (await d.prepare('SELECT * FROM video_issue_comments WHERE number = ? ORDER BY created').bind(issue.number).all<VideoComment>()).results;
  return { issue, comments };
}

export async function createVideoIssue(env: IdeasEnv, input: Record<string, unknown>): Promise<VideoIssue> {
  const d = await db(env);
  const now = Date.now();
  const made = await d.prepare(
    'INSERT INTO video_issues (title, body, state, labels, links, source, created, updated) VALUES (?, ?, \'open\', ?, ?, ?, ?, ?) RETURNING number',
  ).bind(
    text(input.title, 'Title', MAX_TITLE, true), text(input.body, 'Text', MAX_TEXT, false),
    JSON.stringify(cleanLabels(input.labels)), JSON.stringify(cleanLinks(input.links)), cleanSource(input.source), now, now,
  ).first<{ number: number }>();
  return toIssue(await row(d, made!.number));
}

/**
 * Edits an issue. Anything left out stays. `links` replaces the list; `addLinks` / `removeLinks` change it.
 * `state` closes ("closed", with `reason` completed or not_planned) or reopens ("open").
 */
export async function updateVideoIssue(env: IdeasEnv, input: Record<string, unknown>): Promise<VideoIssue> {
  const d = await db(env);
  const r = await row(d, input.number);
  const title = 'title' in input && input.title !== undefined ? text(input.title, 'Title', MAX_TITLE, true) : r.title;
  const body = 'body' in input && input.body !== undefined ? text(input.body, 'Text', MAX_TEXT, false) : r.body;
  const labels = 'labels' in input && input.labels !== undefined ? cleanLabels(input.labels) : (JSON.parse(r.labels) as string[]);
  let links = 'links' in input && input.links !== undefined ? cleanLinks(input.links) : (JSON.parse(r.links) as VideoLink[]);
  if (input.addLinks !== undefined) links = cleanLinks([...links, ...(Array.isArray(input.addLinks) ? input.addLinks : [input.addLinks])]);
  if (input.removeLinks !== undefined) {
    const drop = new Set((Array.isArray(input.removeLinks) ? input.removeLinks : [input.removeLinks]).map(x => {
      const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
      return `${o.kind}:${o.id}`;
    }));
    links = links.filter(l => !drop.has(`${l.kind}:${l.id}`));
  }
  let { state, reason, closed } = r;
  if (input.state === 'closed' && r.state !== 'closed') {
    state = 'closed'; closed = Date.now();
  } else if (input.state === 'open' && r.state !== 'open') {
    state = 'open'; reason = null; closed = null;
  } else if (input.state !== undefined && input.state !== 'open' && input.state !== 'closed') {
    throw new VideoIssueError(400, 'state is "open" or "closed"');
  }
  if (state === 'closed' && (input.state === 'closed' || input.reason !== undefined)) reason = input.reason === 'not_planned' ? 'not_planned' : 'completed';
  await d.prepare('UPDATE video_issues SET title = ?, body = ?, labels = ?, links = ?, state = ?, reason = ?, closed = ?, updated = ? WHERE number = ?')
    .bind(title, body, JSON.stringify(labels), JSON.stringify(links), state, reason, closed, Date.now(), r.number).run();
  return toIssue(await row(d, r.number));
}

export async function commentVideoIssue(env: IdeasEnv, input: Record<string, unknown>): Promise<VideoComment> {
  const d = await db(env);
  const r = await row(d, input.number);
  const c: VideoComment = {
    id: crypto.randomUUID().replace(/-/g, '').slice(0, 16), number: r.number,
    body: text(input.body, 'Comment', MAX_TEXT, true), source: cleanSource(input.source), created: Date.now(),
  };
  await d.batch([
    d.prepare('INSERT INTO video_issue_comments (id, number, body, source, created) VALUES (?, ?, ?, ?, ?)').bind(c.id, c.number, c.body, c.source, c.created),
    d.prepare('UPDATE video_issues SET updated = ? WHERE number = ?').bind(c.created, c.number),
  ]);
  return c;
}

/** Closes an issue, with an optional closing comment. */
export async function closeVideoIssue(env: IdeasEnv, input: Record<string, unknown>) {
  const comment = typeof input.comment === 'string' && input.comment.trim()
    ? await commentVideoIssue(env, { number: input.number, body: input.comment, source: input.source }) : null;
  return { issue: await updateVideoIssue(env, { number: input.number, state: 'closed', reason: input.reason }), comment };
}

// ---------- Ready for posting ----------

const DRAFT_ID = /^[A-Za-z0-9_-]{10,100}$/;

/** Draft videos marked ready for posting: Drive file id → when it was marked (ms). */
export async function readyDrafts(env: IdeasEnv): Promise<Record<string, number>> {
  const d = await db(env);
  const rows = (await d.prepare('SELECT id, at FROM video_draft_ready').all<{ id: string; at: number }>()).results;
  return Object.fromEntries(rows.map(r => [r.id, r.at]));
}

/** Marks a draft video ready for posting, or takes the mark off. The caller checks that the id is a draft. */
export async function setDraftReady(env: IdeasEnv, idIn: unknown, ready: unknown) {
  const id = String(idIn ?? '').trim();
  if (!DRAFT_ID.test(id)) throw new VideoIssueError(400, 'Bad draft id');
  const d = await db(env);
  if (ready === false) {
    await d.prepare('DELETE FROM video_draft_ready WHERE id = ?').bind(id).run();
    return { id, ready: false as const, at: null };
  }
  const at = Date.now();
  await d.prepare('INSERT INTO video_draft_ready (id, at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING').bind(id, at).run();
  const r = await d.prepare('SELECT at FROM video_draft_ready WHERE id = ?').bind(id).first<{ at: number }>();
  return { id, ready: true as const, at: r?.at ?? at };
}

// ---------- Posted ----------

export interface PostedMark { at: number; url?: string }

/** Draft videos marked as posted: Drive file id → when (ms) and the post's link, if given. */
export async function postedDrafts(env: IdeasEnv): Promise<Record<string, PostedMark>> {
  const d = await db(env);
  const rows = (await d.prepare('SELECT id, at, url FROM video_draft_posted').all<{ id: string; at: number; url: string | null }>()).results;
  return Object.fromEntries(rows.map(r => [r.id, r.url ? { at: r.at, url: r.url } : { at: r.at }]));
}

/** Marks a draft video as posted (it moves to the Posted view and loses its ready mark), or takes the mark off. The caller checks that the id is a draft. */
export async function setDraftPosted(env: IdeasEnv, idIn: unknown, posted: unknown, urlIn?: unknown) {
  const id = String(idIn ?? '').trim();
  if (!DRAFT_ID.test(id)) throw new VideoIssueError(400, 'Bad draft id');
  const d = await db(env);
  if (posted === false) {
    await d.prepare('DELETE FROM video_draft_posted WHERE id = ?').bind(id).run();
    return { id, posted: false as const, at: null, url: null };
  }
  const raw = String(urlIn ?? '').trim();
  let url: string | null = null;
  if (raw) {
    try { const u = new URL(raw); if (u.protocol === 'https:' && raw.length <= 500) url = u.toString(); } catch { /* checked below */ }
    if (!url) throw new VideoIssueError(400, 'The link must be an https address');
  }
  const at = Date.now();
  await d.batch([
    d.prepare('INSERT INTO video_draft_posted (id, at, url) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET url = COALESCE(excluded.url, video_draft_posted.url)').bind(id, at, url),
    d.prepare('DELETE FROM video_draft_ready WHERE id = ?').bind(id),
  ]);
  const r = await d.prepare('SELECT at, url FROM video_draft_posted WHERE id = ?').bind(id).first<{ at: number; url: string | null }>();
  return { id, posted: true as const, at: r?.at ?? at, url: r?.url ?? null };
}
