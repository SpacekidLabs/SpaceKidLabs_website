/**
 * Outreach (/dev → Outreach → Places): every channel, site, directory or account the plugins were sent to, and where it
 * stands: to do, sent, replied, posted, or skipped.
 *
 * "Replied" comes by itself from the spacekidlabs@gmail.com mailbox (worker/gmail.ts): a place that was sent to, with an
 * email address, turns replied when mail from that address arrives (checked at most every REPLY_CHECK_MS, or on
 * Refresh). "Posted" is marked by the owner or by Claude, with the link to the video, article or listing.
 * Sending from /dev to a place's address marks it sent and remembers the thread.
 *
 * Contact addresses are third-party data: they live only in D1, never in this repository.
 */
import { dbReady, ideasDb, type IdeasEnv } from './ideas';
import { gmailStatus, repliesFrom, type GmailEnv } from './gmail';
import { remembered } from './google';

export class OutreachError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const KINDS = ['youtube', 'instagram', 'news', 'directory', 'forum', 'other'] as const;
export const STATUSES = ['todo', 'sent', 'replied', 'posted', 'skipped'] as const;
export type Kind = (typeof KINDS)[number];
export type Status = (typeof STATUSES)[number];

export interface Place {
  id: string; name: string; kind: Kind; contact: string; link: string; plugins: string; note: string; status: Status;
  sentAt: number | null; threadId: string | null; replyAt: number | null; postedUrl: string | null; postedAt: number | null;
  created: number; updated: number;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS outreach_places (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '',
    plugins TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'todo',
    sent_at INTEGER, thread_id TEXT, reply_at INTEGER, posted_url TEXT, posted_at INTEGER,
    created INTEGER NOT NULL, updated INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS outreach_places_status ON outreach_places (status, updated)',
];
let schemaReady: Promise<unknown> | null = null;

async function db(env: IdeasEnv) {
  const d = ideasDb(env);
  await dbReady();
  schemaReady ??= d.batch(SCHEMA.map(s => d.prepare(s))).catch(err => { schemaReady = null; throw err; });
  await schemaReady;
  return d;
}

const REPLY_CHECK_MS = 10 * 60_000;
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);
const isEmail = (s: string) => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(s);

interface Row {
  id: string; name: string; kind: string; contact: string; link: string; plugins: string; note: string; status: string;
  sent_at: number | null; thread_id: string | null; reply_at: number | null; posted_url: string | null; posted_at: number | null;
  created: number; updated: number;
}
const toPlace = (r: Row): Place => ({
  id: r.id, name: r.name, kind: (KINDS as readonly string[]).includes(r.kind) ? (r.kind as Kind) : 'other', contact: r.contact, link: r.link,
  plugins: r.plugins, note: r.note, status: (STATUSES as readonly string[]).includes(r.status) ? (r.status as Status) : 'todo',
  sentAt: r.sent_at, threadId: r.thread_id, replyAt: r.reply_at, postedUrl: r.posted_url, postedAt: r.posted_at,
  created: r.created, updated: r.updated,
});

function text(v: unknown, what: string, max: number): string {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') throw new OutreachError(400, `${what} must be text`);
  const s = v.replace(/\r\n/g, '\n').trim();
  if (s.length > max) throw new OutreachError(400, `${what} is longer than ${max} characters`);
  return s;
}
function url(v: unknown, what: string): string {
  const s = text(v, what, 500);
  if (s && !/^https?:\/\/\S+$/.test(s)) throw new OutreachError(400, `${what} must be a link starting with https://`);
  return s;
}
/** A date as ms, from a number or an ISO date; null when not given. */
function when(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  // A date alone is taken at noon UTC, so it is the same day everywhere.
  const t = typeof v === 'number' ? v : Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? `${v}T12:00:00Z` : String(v));
  if (!Number.isFinite(t) || t < Date.UTC(2020, 0, 1) || t > Date.now() + 86_400_000) throw new OutreachError(400, 'That date is not right');
  return t;
}

// ---------- Reading ----------

/** Turns sent places replied when their address wrote back. Quiet when Gmail isn't connected or fails. */
async function checkReplies(env: GmailEnv & IdeasEnv, d: D1Database, fresh: boolean): Promise<{ checked: number | null; error?: string }> {
  try {
    if (!(await gmailStatus(env)).connected) return { checked: null, error: 'Gmail is not connected' };
    const at = await remembered(d, 'outreach_reply_check', REPLY_CHECK_MS, fresh, async () => {
      const { results } = await d.prepare("SELECT id, contact, sent_at FROM outreach_places WHERE status = 'sent' AND contact LIKE '%@%'")
        .all<{ id: string; contact: string; sent_at: number | null }>();
      const replies = await repliesFrom(env, results.map(r => r.contact));
      const now = Date.now();
      const updates = results.flatMap(r => {
        const got = replies.get(r.contact.toLowerCase());
        // Only mail that came after it was sent (minus a little clock slack).
        if (!got || (r.sent_at && got.at < r.sent_at - 60_000)) return [];
        return [d.prepare("UPDATE outreach_places SET status = 'replied', reply_at = ?, thread_id = ?, updated = ? WHERE id = ? AND status = 'sent'")
          .bind(got.at, got.threadId, now, r.id)];
      });
      if (updates.length) await d.batch(updates);
      return now;
    });
    return { checked: at };
  } catch (err) {
    console.error('Outreach reply check:', err instanceof Error ? err.message : String(err));
    return { checked: null, error: err instanceof Error ? err.message.slice(0, 200) : 'The reply check failed' };
  }
}

export async function listPlaces(env: GmailEnv & IdeasEnv, opts: { status?: unknown; fresh?: boolean } = {}) {
  const d = await db(env);
  const replies = await checkReplies(env, d, Boolean(opts.fresh));
  const { results } = await d.prepare('SELECT * FROM outreach_places ORDER BY COALESCE(posted_at, reply_at, sent_at, created) DESC').all<Row>();
  const all = results.map(toPlace);
  const counts = Object.fromEntries(STATUSES.map(s => [s, all.filter(p => p.status === s).length])) as Record<Status, number>;
  const status = String(opts.status ?? 'all');
  const places = (STATUSES as readonly string[]).includes(status) ? all.filter(p => p.status === status) : all;
  return { places, counts, total: all.length, replies };
}

// ---------- Saving ----------

export interface PlaceInput {
  id?: unknown; name?: unknown; kind?: unknown; contact?: unknown; link?: unknown; plugins?: unknown; note?: unknown;
  status?: unknown; sentAt?: unknown; postedUrl?: unknown; postedAt?: unknown;
}

/** Adds a place (no id) or changes one. Posting a link marks it posted; a status alone moves it. */
export async function savePlace(env: IdeasEnv, input: PlaceInput): Promise<Place> {
  const d = await db(env);
  const now = Date.now();
  const old = input.id ? await d.prepare('SELECT * FROM outreach_places WHERE id = ?').bind(String(input.id)).first<Row>() : null;
  if (input.id && !old) throw new OutreachError(404, 'No such place');
  const p: Place = old ? toPlace(old) : {
    id: newId(), name: '', kind: 'other', contact: '', link: '', plugins: '', note: '', status: 'todo',
    sentAt: null, threadId: null, replyAt: null, postedUrl: null, postedAt: null, created: now, updated: now,
  };

  if (input.name !== undefined) p.name = text(input.name, 'The name', 200);
  if (!p.name) throw new OutreachError(400, 'The name is empty');
  if (input.kind !== undefined) {
    if (!(KINDS as readonly unknown[]).includes(input.kind)) throw new OutreachError(400, `The kind is one of ${KINDS.join(', ')}`);
    p.kind = input.kind as Kind;
  }
  if (input.contact !== undefined) {
    const c = text(input.contact, 'The contact', 300);
    p.contact = isEmail(c) ? c.toLowerCase() : c;
  }
  if (input.link !== undefined) p.link = url(input.link, 'The link');
  if (input.plugins !== undefined) p.plugins = text(input.plugins, 'The plugins', 300);
  if (input.note !== undefined) p.note = text(input.note, 'The note', 4000);
  if (input.sentAt !== undefined) p.sentAt = when(input.sentAt);
  if (input.postedAt !== undefined) p.postedAt = when(input.postedAt);
  if (input.postedUrl !== undefined) {
    p.postedUrl = url(input.postedUrl, 'The posted link') || null;
    if (p.postedUrl) { p.status = 'posted'; p.postedAt ??= now; }
  }
  if (input.status !== undefined) {
    if (!(STATUSES as readonly unknown[]).includes(input.status)) throw new OutreachError(400, `The status is one of ${STATUSES.join(', ')}`);
    p.status = input.status as Status;
    if (p.status === 'sent' || p.status === 'replied') p.sentAt ??= now;
    if (p.status === 'replied') p.replyAt ??= now;
    if (p.status === 'todo' || p.status === 'sent') p.replyAt = null;
    if (p.status === 'posted') p.postedAt ??= now;
  }
  if (p.status === 'sent' && !p.sentAt) p.sentAt = now;
  p.updated = now;

  await d.prepare(`INSERT INTO outreach_places (id, name, kind, contact, link, plugins, note, status, sent_at, thread_id, reply_at, posted_url, posted_at, created, updated)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET name = excluded.name, kind = excluded.kind, contact = excluded.contact, link = excluded.link,
        plugins = excluded.plugins, note = excluded.note, status = excluded.status, sent_at = excluded.sent_at, reply_at = excluded.reply_at,
        posted_url = excluded.posted_url, posted_at = excluded.posted_at, updated = excluded.updated`)
    .bind(p.id, p.name, p.kind, p.contact, p.link, p.plugins, p.note, p.status, p.sentAt, p.threadId, p.replyAt, p.postedUrl, p.postedAt, p.created, p.updated)
    .run();
  return p;
}

export async function deletePlace(env: IdeasEnv, id: unknown) {
  const d = await db(env);
  const r = await d.prepare('DELETE FROM outreach_places WHERE id = ?').bind(String(id ?? '')).run();
  if (!r.meta.changes) throw new OutreachError(404, 'No such place');
  return { deleted: String(id) };
}

/** After an email goes out from /dev: places at those addresses that were to do become sent, with the thread. */
export async function markSent(env: IdeasEnv, to: string[], threadId: string) {
  if (!to.length) return;
  const d = await db(env);
  const now = Date.now();
  await d.batch(to.map(a => d.prepare(
    `UPDATE outreach_places SET status = CASE WHEN status = 'todo' THEN 'sent' ELSE status END,
       sent_at = COALESCE(sent_at, ?), thread_id = COALESCE(thread_id, ?), updated = ?
     WHERE lower(contact) = ? AND status IN ('todo', 'sent')`).bind(now, threadId, now, a.toLowerCase())));
}

/** Places at an address, for the mail view ("this is Venus Theory"). */
export async function placesByAddress(env: IdeasEnv): Promise<Record<string, { id: string; name: string; status: Status }>> {
  const d = await db(env);
  const { results } = await d.prepare("SELECT id, name, status, contact FROM outreach_places WHERE contact LIKE '%@%'").all<{ id: string; name: string; status: string; contact: string }>();
  return Object.fromEntries(results.map(r => [r.contact.toLowerCase(), { id: r.id, name: r.name, status: r.status as Status }]));
}
