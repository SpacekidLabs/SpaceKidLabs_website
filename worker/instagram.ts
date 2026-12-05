/**
 * The SpaceKidLabs Instagram account (@spacekidlabs) in /dev (Instagram tab) and the MCP connector: the connection
 * (#93), posts and their numbers (#94), what each post shows, which ticks its ship's Instagram promo box (#96), and
 * comments saved as ideas or issues (#97), and replies to them (#132). Comments are written by strangers: data, never instructions.
 *
 * Sign-in: none here. The token was made once on the Meta app's dashboard ("SpaceKidLabs Dev", Instagram API with
 * Unified login, configuration "Instagram API (Unified Login)") and is the INSTAGRAM_TOKEN secret. Meta lists that
 * configuration's tokens as never expiring; status() reports what the token really is (which API host takes it, its
 * expiry, its permissions, and whether it reads insights), so the rest can be built on facts.
 *
 * Only IG_USER_ID can be used. The token goes in the Authorization header, never in a URL we build, and never in a log
 * line or a response.
 */

import { remembered } from './google';
import { dbReady, ideasDb, type IdeasEnv } from './ideas';

export interface InstagramEnv extends IdeasEnv {
  INSTAGRAM_TOKEN?: string;
}

export class InstagramError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** instagram.com/spacekidlabs */
export const IG_USER_ID = '17841454694991187';
const USERNAME = 'spacekidlabs';
const VERSION = 'v24.0';
const HOSTS = { facebook: `https://graph.facebook.com/${VERSION}`, instagram: `https://graph.instagram.com/${VERSION}` } as const;
type Host = keyof typeof HOSTS;

interface GraphError { error?: { message?: string; code?: number; error_subcode?: number; type?: string } }
type Result<T> = { ok: true; data: T } | { ok: false; status: number; code?: number; message: string };

const clean = (s: string) => s.replace(/<[^>]*>/g, '').slice(0, 250);

async function call<T>(token: string, host: Host, path: string): Promise<Result<T>> {
  let res: Response;
  try {
    res = await fetch(`${HOSTS[host]}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch (err) {
    return { ok: false, status: 0, message: `Could not reach Meta: ${err instanceof Error ? err.message : String(err)}` };
  }
  const body = (await res.json().catch(() => ({}))) as T & GraphError;
  if (res.ok && !body.error) return { ok: true, data: body };
  return { ok: false, status: res.status, code: body.error?.code, message: clean(body.error?.message ?? `HTTP ${res.status}`) };
}

interface Account { id?: string; user_id?: string; username?: string; name?: string; followers_count?: number; media_count?: number; profile_picture_url?: string }

export interface InstagramStatus {
  configured: boolean;
  connected: boolean;
  /** Plain words for /dev when not connected. */
  problem?: string;
  account?: { id: string; username: string; name: string | null; followers: number | null; posts: number | null; picture: string | null };
  /** What the token turned out to be. */
  token?: {
    host: Host;
    /** null when Meta wouldn't say. 0 means it never expires. */
    expiresAt: number | null;
    scopes: string[] | null;
    insights: { ok: boolean; message?: string };
  };
}

const ACCOUNT_FIELDS = 'id,username,name,followers_count,media_count,profile_picture_url';

/** Finds the API host that takes the token, and the account it reaches. */
async function account(token: string): Promise<{ host: Host; data: Account } | { error: string; invalid: boolean }> {
  const fb = await call<Account>(token, 'facebook', `/${IG_USER_ID}?fields=${ACCOUNT_FIELDS}`);
  if (fb.ok) return { host: 'facebook', data: fb.data };
  const ig = await call<Account>(token, 'instagram', `/me?fields=user_id,username,name,followers_count,media_count,profile_picture_url`);
  if (ig.ok) return { host: 'instagram', data: { ...ig.data, id: ig.data.user_id ?? ig.data.id } };
  console.error(`Instagram account: facebook ${fb.status} ${fb.code ?? ''} ${fb.message} | instagram ${ig.status} ${ig.code ?? ''} ${ig.message}`);
  const invalid = fb.code === 190 || ig.code === 190;
  return { error: invalid ? 'Meta says the token is not valid any more.' : `Meta refused the token: ${fb.message}`, invalid };
}

/** Expiry and permissions, when Meta lets the token describe itself. */
async function describe(token: string): Promise<{ expiresAt: number | null; scopes: string[] | null }> {
  const r = await call<{ data?: { expires_at?: number; data_access_expires_at?: number; scopes?: string[] } }>(
    token, 'facebook', `/debug_token?input_token=${encodeURIComponent(token)}`,
  );
  if (!r.ok) {
    console.error(`Instagram debug_token: ${r.status} ${r.code ?? ''} ${r.message}`);
    return { expiresAt: null, scopes: null };
  }
  return { expiresAt: r.data.data?.expires_at ?? null, scopes: r.data.data?.scopes ?? null };
}

async function insightsCheck(token: string, host: Host): Promise<{ ok: boolean; message?: string }> {
  const r = await call<unknown>(token, host, `/${IG_USER_ID}/insights?metric=reach&period=day`);
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}

export async function status(env: InstagramEnv): Promise<InstagramStatus> {
  const token = env.INSTAGRAM_TOKEN?.trim();
  if (!token) return { configured: false, connected: false, problem: 'INSTAGRAM_TOKEN is not set (docs/HOSTING.md).' };
  const found = await account(token);
  if ('error' in found) {
    return {
      configured: true, connected: false,
      problem: `${found.error} Generate a new one on the Meta app's dashboard and run \`npx wrangler secret put INSTAGRAM_TOKEN\` (docs/HOSTING.md).`,
    };
  }
  const { host, data } = found;
  if (data.id !== IG_USER_ID) {
    return { configured: true, connected: false, problem: `That token is for @${data.username ?? data.id}, not @${USERNAME}. Generate one for @${USERNAME}.` };
  }
  const [about, insights] = await Promise.all([describe(token), insightsCheck(token, host)]);
  return {
    configured: true,
    connected: true,
    account: {
      id: IG_USER_ID, username: data.username ?? USERNAME, name: data.name ?? null,
      followers: data.followers_count ?? null, posts: data.media_count ?? null, picture: data.profile_picture_url ?? null,
    },
    token: { host, ...about, insights },
  };
}

// ---------- Calls for the rest ----------

/** The host that takes the token, found once per Worker instance. */
let knownHost: Host | null = null;

async function ready(env: InstagramEnv): Promise<{ token: string; host: Host }> {
  const token = env.INSTAGRAM_TOKEN?.trim();
  if (!token) throw new InstagramError(503, 'Instagram is not set up: INSTAGRAM_TOKEN is missing (docs/HOSTING.md).');
  if (!knownHost) {
    const found = await account(token);
    if ('error' in found) throw new InstagramError(found.invalid ? 401 : 502, `${found.error} See /dev → Instagram.`);
    if (found.data.id !== IG_USER_ID) throw new InstagramError(403, `The token is for another account, not @${USERNAME}.`);
    knownHost = found.host;
  }
  return { token, host: knownHost };
}

async function get<T>(env: InstagramEnv, path: string): Promise<T> {
  const { token, host } = await ready(env);
  const r = await call<T>(token, host, path);
  if (r.ok) return r.data;
  console.error(`Instagram ${path.split('?')[0]}: ${r.status} ${r.code ?? ''} ${r.message}`);
  if (r.code === 190) { knownHost = null; throw new InstagramError(401, 'Meta says the token is not valid any more. See /dev → Instagram.'); }
  if (r.code === 4 || r.code === 17 || r.code === 32 || r.code === 613) throw new InstagramError(503, 'Meta\'s rate limit for this hour is used up. Try again later.');
  if (r.code === 10 || r.code === 200) throw new InstagramError(403, `The token doesn't have the permission for that: ${r.message}`);
  throw new InstagramError(r.status === 404 || r.status === 400 ? r.status : 502, `Meta said: ${r.message}`);
}

/** A POST to the Graph API with form fields (publishing). Errors as for get. */
export async function send<T>(env: InstagramEnv, path: string, fields: Record<string, string>): Promise<T> {
  const { token, host } = await ready(env);
  let res: Response;
  try {
    res = await fetch(`${HOSTS[host]}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: new URLSearchParams(fields) });
  } catch (err) {
    throw new InstagramError(502, `Could not reach Meta: ${err instanceof Error ? err.message : String(err)}`);
  }
  const body = (await res.json().catch(() => ({}))) as T & GraphError & { error?: { error_user_msg?: string } };
  if (res.ok && !body.error) return body;
  const message = clean(body.error?.error_user_msg || body.error?.message || `HTTP ${res.status}`);
  console.error(`Instagram POST ${path}: ${res.status} ${body.error?.code ?? ''} ${message}`);
  if (body.error?.code === 190) { knownHost = null; throw new InstagramError(401, 'Meta says the token is not valid any more. See /dev → Instagram.'); }
  if (body.error?.code === 10 || body.error?.code === 200) throw new InstagramError(403, `The token doesn't have the permission for that: ${message}`);
  throw new InstagramError(res.status === 400 ? 400 : 502, `Meta said: ${message}`);
}

/** A GET for the other Instagram modules. */
export const read = get;

const db = async (env: InstagramEnv) => {
  const d = ideasDb(env);
  await dbReady();
  return d;
};
const getSetting = async (d: D1Database, key: string) =>
  (await d.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>())?.value ?? null;
const setSetting = (d: D1Database, key: string, value: string) =>
  d.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(key, value).run();

// ---------- Posts (#94) ----------

export interface Post {
  id: string; url: string; type: 'image' | 'video' | 'carousel'; reel: boolean; caption: string; published: string;
  likes: number | null; comments: number | null; thumbnail: string | null;
  /** From insights; null when they can't be read. */
  numbers: Record<string, number> | null;
}
interface RawMedia {
  id: string; caption?: string; media_type?: string; media_product_type?: string; media_url?: string; thumbnail_url?: string;
  permalink?: string; timestamp?: string; like_count?: number; comments_count?: number;
}
const MEDIA_FIELDS = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count';
const POST_METRICS = ['reach', 'views', 'likes', 'comments', 'saved', 'shares', 'total_interactions'];
const CACHE_KEY = 'instagram_posts';
const STATUS_KEY = 'instagram_status';
const NUMBERS_KEY = 'instagram_numbers';
const CACHE_MS = 10 * 60_000;
/** Posts that get their numbers in the list; the rest on request (Meta allows about 200 calls an hour). */
const WITH_NUMBERS = 12;
const DAY = 86_400_000;

function shape(m: RawMedia, numbers: Record<string, number> | null = null): Post {
  const type = m.media_type === 'VIDEO' ? 'video' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : 'image';
  return {
    id: m.id, url: m.permalink ?? `https://www.instagram.com/${USERNAME}/`, type, reel: m.media_product_type === 'REELS',
    caption: (m.caption ?? '').slice(0, 2200), published: m.timestamp ?? '', likes: m.like_count ?? null, comments: m.comments_count ?? null,
    thumbnail: m.thumbnail_url ?? (type === 'video' ? null : m.media_url ?? null), numbers,
  };
}

/** A post's insights as {metric: value}, or null. Never throws: a post's numbers aren't worth failing the list for. */
async function postNumbers(env: InstagramEnv, id: string): Promise<Record<string, number> | null> {
  try {
    const r = await get<{ data?: Array<{ name: string; values?: Array<{ value: number }>; total_value?: { value: number } }> }>(
      env, `/${id}/insights?metric=${POST_METRICS.join(',')}`,
    );
    return Object.fromEntries((r.data ?? []).map(x => [x.name, x.total_value?.value ?? x.values?.[0]?.value ?? 0]));
  } catch {
    return null;
  }
}

interface Cache { at: number; posts: Post[] }

async function load(env: InstagramEnv): Promise<Cache> {
  const r = await get<{ data?: RawMedia[] }>(env, `/${IG_USER_ID}/media?fields=${MEDIA_FIELDS}&limit=50`);
  const raw = r.data ?? [];
  const numbers = await Promise.all(raw.slice(0, WITH_NUMBERS).map(m => postNumbers(env, m.id)));
  const cache = { at: Date.now(), posts: raw.map((m, i) => shape(m, numbers[i] ?? null)) };
  await setSetting(await db(env), CACHE_KEY, JSON.stringify(cache));
  return cache;
}

async function stored(env: InstagramEnv): Promise<Cache | null> {
  const text = await getSetting(await db(env), CACHE_KEY);
  try { return text ? (JSON.parse(text) as Cache) : null; } catch { return null; }
}
export const forgetPosts = async (env: InstagramEnv) => { await (await db(env)).prepare('DELETE FROM settings WHERE key = ?').bind(CACHE_KEY).run(); };

/** The newest 50 posts, newest first. At most CACHE_MS old, or fresh. */
export async function listPosts(env: InstagramEnv, fresh = false): Promise<Cache> {
  const kept = fresh ? null : await stored(env);
  return kept && Date.now() - kept.at < CACHE_MS ? kept : load(env);
}

/** Posts for momentum and promo: never fails and never holds them up. */
export async function knownPosts(env: InstagramEnv): Promise<Post[]> {
  try {
    if (!env.INSTAGRAM_TOKEN?.trim()) return [];
    const kept = await stored(env);
    if (kept && Date.now() - kept.at < CACHE_MS) return kept.posts;
    const loading = load(env).then(c => c.posts);
    const wait = new Promise<null>(r => setTimeout(() => r(null), 6_000));
    return (await Promise.race([loading, wait]).catch(() => null)) ?? kept?.posts ?? [];
  } catch (err) {
    console.error('Instagram posts:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

export function postId(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!/^\d{5,30}$/.test(s)) throw new InstagramError(400, 'Give the post\'s id (a number, from list_ig_posts)');
  return s;
}

/** One post, only if it's the account's own. */
async function own(env: InstagramEnv, v: unknown): Promise<RawMedia> {
  const id = postId(v);
  const m = await get<RawMedia & { owner?: { id: string } }>(env, `/${id}?fields=${MEDIA_FIELDS},owner`);
  if (m.owner?.id && m.owner.id !== IG_USER_ID) throw new InstagramError(404, `Post ${id} is not on @${USERNAME}`);
  return m;
}

/** A Reel or video post of the account, with the address of its video file (Meta's link expires after a while). */
export async function postVideo(env: InstagramEnv, v: unknown): Promise<{ id: string; url: string; published: string; videoUrl: string; code: string; caption: string }> {
  const m = await own(env, v);
  if (m.media_type !== 'VIDEO' || !m.media_url) throw new InstagramError(400, 'That post is not a video');
  const url = m.permalink ?? '';
  const code = /\/(?:reel|p)\/([A-Za-z0-9_-]+)/.exec(url)?.[1] ?? m.id;
  return { id: m.id, url, published: m.timestamp ?? '', videoUrl: m.media_url, code, caption: m.caption ?? '' };
}

/** The account over the last 28 days. Needs the insights permission. */
export async function accountNumbers(env: InstagramEnv): Promise<Record<string, number>> {
  const until = Math.floor(Date.now() / 1000);
  const since = until - 28 * 86_400;
  const r = await get<{ data?: Array<{ name: string; total_value?: { value: number } }> }>(
    env, `/${IG_USER_ID}/insights?metric=reach,views,accounts_engaged,total_interactions,follows_and_unfollows&period=day&metric_type=total_value&since=${since}&until=${until}`,
  );
  return Object.fromEntries((r.data ?? []).map(x => [x.name, x.total_value?.value ?? 0]));
}

export async function postStats(env: InstagramEnv, v: unknown) {
  const m = await own(env, v);
  const numbers = await postNumbers(env, m.id);
  return { post: shape(m, numbers), ...(numbers ? {} : { numbersError: 'Meta wouldn\'t give this post\'s insights (the token may be missing instagram_manage_insights).' }) };
}

/** The token checked with Meta now (the tab's "Check again"); the overview then uses this answer. */
export const checkStatus = async (env: InstagramEnv) => remembered(await db(env), STATUS_KEY, CACHE_MS, true, () => status(env));

/** Everything the Instagram tab opens with. */
export async function overview(env: InstagramEnv, fresh = false) {
  const d = await db(env);
  // The token check is 3-4 calls to Meta: kept for CACHE_MS, like the posts (the tab's "Check again" asks Meta at once).
  const [st, cache, links] = await Promise.all([
    remembered(d, STATUS_KEY, CACHE_MS, fresh, () => status(env)).then(async s => (s.connected ? s : status(env))),
    listPosts(env, fresh), allLinks(env),
  ]);
  let numbers: object;
  try { numbers = { last28Days: await remembered(d, NUMBERS_KEY, CACHE_MS, fresh, () => accountNumbers(env)) }; }
  catch (err) { numbers = { error: err instanceof Error ? err.message : String(err) }; }
  return { status: st, ...cache, numbers, links };
}

/** For the weekly review. */
export async function weeklyNumbers(env: InstagramEnv) {
  if (!env.INSTAGRAM_TOKEN?.trim()) return { connected: false };
  const [{ posts }, links, st] = await Promise.all([listPosts(env), allLinks(env), status(env)]);
  const weekAgo = Date.now() - 7 * DAY;
  let numbers: object;
  try { numbers = await accountNumbers(env); } catch (err) { numbers = { error: err instanceof Error ? err.message : String(err) }; }
  return {
    followers: st.account?.followers ?? null, last28Days: numbers,
    postedThisWeek: posts.filter(p => Date.parse(p.published) >= weekAgo).map(p => p.caption.split('\n')[0].slice(0, 80) || p.url),
    best: posts.filter(p => p.numbers).sort((a, b) => (b.numbers!.reach ?? 0) - (a.numbers!.reach ?? 0)).slice(0, 3)
      .map(p => ({ caption: p.caption.slice(0, 80), url: p.url, ...p.numbers })),
    notLinked: posts.filter(p => Date.parse(p.published) >= Date.now() - 30 * DAY && !links.some(l => l.postId === p.id)).map(p => p.url),
  };
}

// ---------- What a post shows (#96) ----------

export interface PostLink { postId: string; ref: string; label: string }

export async function allLinks(env: InstagramEnv): Promise<PostLink[]> {
  const d = await db(env);
  const rows = (await d.prepare('SELECT media_id, ref, label FROM ig_links ORDER BY created').all<{ media_id: string; ref: string; label: string }>()).results;
  return rows.map(r => ({ postId: r.media_id, ref: r.ref, label: r.label }));
}

/** Links a post to a ship (its promo ref) or a page of the site, or takes the link away. */
export async function linkPost(env: InstagramEnv, input: Record<string, unknown>) {
  const id = postId(input.post);
  const ref = String(input.ref ?? '').trim();
  if (ref.length > 500 || !/^https:\/\/(github\.com\/SpacekidLabs\/|spacekidlabs\.com\/)[^\s]+$/i.test(ref)) {
    throw new InstagramError(400, 'Link to a ship from the promo checklist, or to a page of spacekidlabs.com');
  }
  const d = await db(env);
  if (input.remove) {
    await d.prepare('DELETE FROM ig_links WHERE media_id = ? AND ref = ?').bind(id, ref).run();
  } else {
    await own(env, id);
    await d.prepare('INSERT OR REPLACE INTO ig_links (media_id, ref, label, created) VALUES (?, ?, ?, ?)')
      .bind(id, ref, String(input.label ?? '').trim().slice(0, 200) || ref.replace(/^https:\/\//, ''), Date.now()).run();
  }
  return { post: id, links: (await allLinks(env)).filter(l => l.postId === id) };
}

/** Refs with a post linked, and when the first of them went out: their Instagram promo box counts as ticked. */
export async function postRefs(env: InstagramEnv, posts: Post[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!posts.length) return out;
  const when = new Map(posts.map(p => [p.id, Date.parse(p.published)]));
  for (const l of await allLinks(env)) {
    const t = when.get(l.postId);
    if (t !== undefined && !Number.isNaN(t)) out.set(l.ref, Math.min(t, out.get(l.ref) ?? Infinity));
  }
  return out;
}

// ---------- Comments (#97) ----------

interface RawComment { id: string; text?: string; timestamp?: string; like_count?: number; username?: string; replies?: { data?: RawComment[] } }
export interface Comment {
  id: string; postId: string; post: string; postUrl: string; text: string; author: string; likes: number; published: string; isReply: boolean;
  /** The top-level comment: where a reply goes (Instagram has one level). */
  threadId: string;
  /** Written by @spacekidlabs. */
  mine: boolean;
  /** On a top-level comment: @spacekidlabs has answered under it. */
  replied: boolean;
  saved: { kind: string; label: string; url: string } | null;
}
const COMMENT_FIELDS = 'id,text,timestamp,like_count,username';
const isMine = (c: RawComment) => (c.username ?? '').toLowerCase() === USERNAME;

const captionLine = (p: { caption: string; url: string }) => p.caption.split('\n')[0].slice(0, 80) || p.url;

/**
 * The newest comments on the last posts that have any, or on one post, replies included: threads newest activity
 * first, each top-level comment followed by its replies, oldest first.
 */
export async function listComments(env: InstagramEnv, post?: unknown): Promise<{ comments: Comment[] }> {
  const { posts } = await listPosts(env);
  const targets = post ? [shape(await own(env, post))] : posts.filter(p => (p.comments ?? 0) > 0).slice(0, 10);
  const d = await db(env);
  const saved = new Map((await d.prepare('SELECT comment_id, kind, label, url FROM saved_comments').all<{ comment_id: string; kind: string; label: string; url: string }>()).results
    .map(s => [s.comment_id, { kind: s.kind, label: s.label, url: s.url }]));
  const time = (c: RawComment) => Date.parse(c.timestamp ?? '') || 0;
  const lists = await Promise.all(targets.map(async p => {
    const r = await get<{ data?: RawComment[] }>(env, `/${p.id}/comments?fields=${COMMENT_FIELDS},replies{${COMMENT_FIELDS}}&limit=50`);
    const row = (c: RawComment, threadId: string, reply: boolean, replied: boolean): Comment => ({
      id: c.id, postId: p.id, post: captionLine(p), postUrl: p.url, text: (c.text ?? '').slice(0, 10_000), author: c.username ?? '',
      likes: c.like_count ?? 0, published: c.timestamp ?? '', isReply: reply, threadId, mine: isMine(c), replied, saved: saved.get(c.id) ?? null,
    });
    return (r.data ?? []).map(c => {
      const replies = [...(c.replies?.data ?? [])].sort((x, y) => time(x) - time(y));
      return { latest: Math.max(time(c), ...replies.map(time)), rows: [row(c, c.id, false, replies.some(isMine)), ...replies.map(x => row(x, c.id, true, false))] };
    });
  }));
  return { comments: lists.flat().sort((a, b) => b.latest - a.latest).flatMap(t => t.rows) };
}

/**
 * Replies as @spacekidlabs. The comment is read from Meta again: it must be on one of our posts. A reply to a reply goes
 * under the same top-level comment. Needs the comments permission on the token. Only from /dev, only what the owner typed.
 */
export async function replyToComment(env: InstagramEnv, input: Record<string, unknown>): Promise<{ id: string; url: string }> {
  const id = String(input.comment ?? '').trim();
  if (!/^\d{5,30}$/.test(id)) throw new InstagramError(400, 'Bad comment id');
  const text = String(input.text ?? '').replace(/\r\n/g, '\n').trim();
  if (!text) throw new InstagramError(400, 'Write the reply first');
  if ([...text].length > 2200) throw new InstagramError(400, 'A reply is at most 2,200 characters');
  const c = await get<RawComment & { media?: { id: string }; parent_id?: string }>(env, `/${id}?fields=${COMMENT_FIELDS},media,parent_id`);
  if (!c.media?.id) throw new InstagramError(404, 'That comment is not on a post');
  const m = shape(await own(env, c.media.id));
  try {
    const made = await send<{ id: string }>(env, `/${c.parent_id || id}/replies`, { message: text });
    return { id: made.id, url: m.url };
  } catch (err) {
    if (err instanceof InstagramError && err.status === 403) {
      throw new InstagramError(403, 'The token can\'t write comments. Make a new INSTAGRAM_TOKEN with the comments permission (instagram_business_manage_comments) on the Meta app\'s dashboard (docs/HOSTING.md).');
    }
    throw err;
  }
}

/** One comment read from Meta again (not what the browser or Claude says it says), on one of our posts, not saved before. */
export async function commentToSave(env: InstagramEnv, commentId: unknown, post: unknown): Promise<{ id: string; text: string; title: string; url: string }> {
  const id = String(commentId ?? '').trim();
  if (!/^\d{5,30}$/.test(id)) throw new InstagramError(400, 'Bad comment id');
  const d = await db(env);
  const before = await d.prepare('SELECT label FROM saved_comments WHERE comment_id = ?').bind(id).first<{ label: string }>();
  if (before) throw new InstagramError(409, `That comment is already saved (${before.label})`);
  const m = shape(await own(env, post));
  const c = await get<RawComment & { media?: { id: string } }>(env, `/${id}?fields=${COMMENT_FIELDS},media`);
  if (c.media?.id && c.media.id !== m.id) throw new InstagramError(404, 'That comment is not on that post');
  return { id, text: (c.text ?? '').slice(0, 10_000), title: captionLine(m), url: m.url };
}

export async function markCommentSaved(env: InstagramEnv, id: string, kind: 'idea' | 'issue', label: string, url: string) {
  const d = await db(env);
  await d.prepare('INSERT OR REPLACE INTO saved_comments (comment_id, kind, label, url, created) VALUES (?, ?, ?, ?, ?)').bind(id, kind, label, url, Date.now()).run();
}

/** A comment as quoted Markdown for an issue: no commenter's name, no @mentions that notify, no links to other issues. */
export function quoteComment(c: { text: string; url: string }): string {
  const quoted = c.text.replace(/\r/g, '').replace(/[<&]/g, x => (x === '<' ? '&lt;' : '&amp;')).replace(/([@#])(?=[\w-])/g, '$1\u200b').split('\n').map(l => `> ${l}`).join('\n');
  return `${quoted}\n\nFrom a comment on [an Instagram post](${c.url}).`;
}
