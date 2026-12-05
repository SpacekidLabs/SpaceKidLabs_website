/**
 * The SpaceKidLabs YouTube channel in /dev (YouTube tab) and the MCP connector: videos and their numbers, comments,
 * what each video shows (ticks promo, counts as a ship), and uploading, editing and publishing.
 *
 * Sign-in: worker/google.ts, its own connection beside Drive's and usually another Google account. Only CHANNEL_ID can
 * be connected. Scopes: youtube.force-ssl (reading, uploading, editing, comments) and yt-analytics.readonly.
 *
 * Rules: an upload is always private (YouTube makes a video public when privacy is left out), and only publishVideo
 * changes privacy. An update replaces whole parts, so it reads the video first and sends back everything it doesn't
 * change. Nothing here deletes a video or a comment; replyToComment writes only what the owner typed in /dev.
 *
 * Quota: 10,000 units a day. Reading costs 1 a call, an edit 50; uploads have their own 100 a day. search.list is not
 * used. The video list is kept in D1 for CACHE_MS.
 */
import {
  accessToken, api, connection, connectUrl as googleConnect, db, delSetting, disconnect as googleDisconnect, finishConnect,
  getSetting, GoogleError, open, remembered, seal, setSetting, siteOrigin, type GoogleEnv, type Service,
} from './google';

export type YouTubeEnv = GoogleEnv;
export class YouTubeError extends GoogleError {}

/** youtube.com/@SpaceKidLabs */
const CHANNEL_ID = 'UC4fii-yHdliAr0zVHWRVLGw';

const YOUTUBE: Service = {
  id: 'youtube', name: 'YouTube',
  scopes: ['https://www.googleapis.com/auth/youtube.force-ssl', 'https://www.googleapis.com/auth/yt-analytics.readonly'],
  callback: '/api/dev/youtube-callback', where: '/dev → YouTube', ownAccount: true,
};
const DATA = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const CACHE_MS = 10 * 60_000;
const CACHE_KEY = 'youtube_videos';
const NUMBERS_KEY = 'youtube_numbers';
const DAY = 86_400_000;

// ---------- Connection ----------

export const connectUrl = (env: YouTubeEnv, origin: string) => googleConnect(env, YOUTUBE, origin);

export async function youtubeStatus(env: YouTubeEnv) {
  return connection(env, YOUTUBE);
}

export async function disconnect(env: YouTubeEnv) {
  const r = await googleDisconnect(env, YOUTUBE);
  await delSetting(await db(env), CACHE_KEY);
  await delSetting(await db(env), NUMBERS_KEY);
  return r;
}

export async function callback(env: YouTubeEnv, url: URL): Promise<Response> {
  const msg = await finishConnect(env, YOUTUBE, url, async token => {
    const res = await fetch(api(env, `${DATA}/channels?part=snippet&mine=true`), { headers: { Authorization: `Bearer ${token}` } });
    const body = (await res.json().catch(() => ({}))) as { items?: Array<{ id: string; snippet: { title: string } }>; error?: { message?: string } };
    if (!res.ok) throw new YouTubeError(502, `YouTube said ${res.status}: ${(body.error?.message ?? '').replace(/<[^>]*>/g, '').slice(0, 200)}`);
    const channel = body.items?.[0];
    if (!channel) throw new YouTubeError(400, 'That Google account has no YouTube channel. Connect again with the SpaceKidLabs account.');
    if (channel.id !== CHANNEL_ID) throw new YouTubeError(400, `That is the channel "${channel.snippet.title}", not SpaceKidLabs. Connect again with the SpaceKidLabs account.`);
    return channel.snippet.title;
  });
  return Response.redirect(`${siteOrigin(env, url)}/dev#youtube/${encodeURIComponent(msg)}`, 302);
}

// ---------- Calls ----------

interface ApiError { error?: { message?: string; errors?: Array<{ reason?: string }> } }

async function failure(res: Response, what: string): Promise<YouTubeError> {
  const body = (await res.json().catch(() => ({}))) as ApiError;
  const reason = body.error?.errors?.[0]?.reason ?? '';
  const message = (body.error?.message ?? '').replace(/<[^>]*>/g, '').slice(0, 250);
  console.error(`YouTube ${what}: ${res.status} ${reason} ${message}`);
  if (reason === 'quotaExceeded') return new YouTubeError(503, 'YouTube\'s daily quota is used up. It resets at midnight Pacific time.');
  if (reason === 'accessNotConfigured') return new YouTubeError(502, 'A YouTube API is not enabled in the Google Cloud project (docs/HOSTING.md).');
  if (reason === 'invalidPublishAt') return new YouTubeError(400, 'YouTube refused that time. Scheduling works only on a private video that has never been published, with a time ahead.');
  const e = new YouTubeError(res.status === 404 ? 404 : res.status === 400 || res.status === 403 ? res.status : 502, `YouTube said ${res.status}${message ? `: ${message}` : ''}`);
  return Object.assign(e, { reason });
}

async function call<T>(env: YouTubeEnv, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(api(env, url), {
    ...init, headers: { Authorization: `Bearer ${await accessToken(env, YOUTUBE)}`, ...(init.headers ?? {}) },
  });
  if (!res.ok) throw await failure(res, `${init.method ?? 'GET'} ${new URL(url).pathname}`);
  return (await res.json()) as T;
}
const get = <T>(env: YouTubeEnv, path: string, q: Record<string, string>) => call<T>(env, `${DATA}/${path}?${new URLSearchParams(q)}`);
const send = <T>(env: YouTubeEnv, method: string, url: string, body: object) =>
  call<T>(env, url, { method, headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(body) });

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** A video id, or the id in a link to the video. */
export function videoId(v: unknown): string {
  const s = String(v ?? '').trim();
  if (VIDEO_ID.test(s)) return s;
  const m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/video\/)([A-Za-z0-9_-]{11})(?:[?&#/]|$)/.exec(s);
  if (!m) throw new YouTubeError(400, 'That is not a YouTube video');
  return m[1];
}
export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

// ---------- Videos ----------

interface RawVideo {
  id: string;
  snippet: {
    title: string; description?: string; tags?: string[]; categoryId?: string; defaultLanguage?: string; defaultAudioLanguage?: string;
    publishedAt: string; channelId: string; thumbnails?: Record<string, { url: string }>;
  };
  status: {
    privacyStatus: Privacy; uploadStatus?: string; publishAt?: string; license?: string; embeddable?: boolean; publicStatsViewable?: boolean;
    selfDeclaredMadeForKids?: boolean; containsSyntheticMedia?: boolean; madeForKids?: boolean;
  };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  contentDetails?: { duration?: string };
}
export type Privacy = 'public' | 'unlisted' | 'private';

export interface Video {
  id: string; url: string; title: string; description: string; tags: string[]; privacy: Privacy;
  /** When it went public; for a private video, when it was uploaded. */
  published: string;
  /** Set when it's private and will go public by itself. */
  publishAt: string | null;
  processing: boolean; embeddable: boolean; duration: string;
  views: number; likes: number; comments: number; thumbnail: string;
}
export interface Channel { title: string; url: string; subscribers: number; views: number; videos: number }
interface Cache { at: number; channel: Channel; videos: Video[] }

/** PT1H2M3S → 1:02:03 */
export function clock(iso = ''): string {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return '';
  const h = Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0);
  const min = Number(m[3] ?? 0);
  const sec = String(Number(m[4] ?? 0)).padStart(2, '0');
  return h ? `${h}:${String(min).padStart(2, '0')}:${sec}` : `${min}:${sec}`;
}

const shape = (v: RawVideo): Video => ({
  id: v.id, url: watchUrl(v.id), title: v.snippet.title, description: v.snippet.description ?? '', tags: v.snippet.tags ?? [],
  privacy: v.status.privacyStatus, published: v.snippet.publishedAt, publishAt: v.status.privacyStatus === 'private' ? v.status.publishAt ?? null : null,
  processing: v.status.uploadStatus === 'uploaded', embeddable: v.status.embeddable !== false, duration: clock(v.contentDetails?.duration),
  views: Number(v.statistics?.viewCount ?? 0), likes: Number(v.statistics?.likeCount ?? 0), comments: Number(v.statistics?.commentCount ?? 0),
  thumbnail: v.snippet.thumbnails?.medium?.url ?? v.snippet.thumbnails?.default?.url ?? '',
});

const PARTS = 'snippet,status,statistics,contentDetails';

async function load(env: YouTubeEnv): Promise<Cache> {
  const { items } = await get<{ items?: Array<{ snippet: { title: string }; statistics: Record<string, string>; contentDetails: { relatedPlaylists: { uploads: string } } }> }>(
    env, 'channels', { part: 'snippet,statistics,contentDetails', id: CHANNEL_ID });
  const c = items?.[0];
  if (!c) throw new YouTubeError(502, 'YouTube did not return the channel');
  const ids = new Set<string>();
  let page = '';
  for (let n = 0; n < 6; n++) {
    let r: { nextPageToken?: string; items?: Array<{ contentDetails: { videoId: string } }> };
    try {
      r = await get(env, 'playlistItems', { part: 'contentDetails', playlistId: c.contentDetails.relatedPlaylists.uploads, maxResults: '50', ...(page && { pageToken: page }) });
    } catch (err) {
      // A channel with nothing uploaded has no uploads playlist.
      if (err instanceof YouTubeError && err.status === 404) break;
      throw err;
    }
    for (const i of r.items ?? []) ids.add(i.contentDetails.videoId);
    page = r.nextPageToken ?? '';
    if (!page) break;
  }
  // New uploads can be missing from the playlist for a while.
  const d = await db(env);
  for (const r of (await d.prepare('SELECT video_id FROM video_uploads WHERE video_id IS NOT NULL ORDER BY created DESC LIMIT 20').all<{ video_id: string }>()).results) ids.add(r.video_id);
  const all = [...ids];
  const videos: Video[] = [];
  for (let i = 0; i < all.length; i += 50) {
    const r = await get<{ items?: RawVideo[] }>(env, 'videos', { part: PARTS, id: all.slice(i, i + 50).join(','), maxResults: '50' });
    videos.push(...(r.items ?? []).filter(v => v.snippet.channelId === CHANNEL_ID).map(shape));
  }
  videos.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  const cache: Cache = {
    at: Date.now(), videos,
    channel: {
      title: c.snippet.title, url: 'https://www.youtube.com/@SpaceKidLabs', subscribers: Number(c.statistics.subscriberCount ?? 0),
      views: Number(c.statistics.viewCount ?? 0), videos: Number(c.statistics.videoCount ?? 0),
    },
  };
  await setSetting(d, CACHE_KEY, JSON.stringify(cache));
  return cache;
}

async function stored(env: YouTubeEnv): Promise<Cache | null> {
  const text = await getSetting(await db(env), CACHE_KEY);
  try { return text ? (JSON.parse(text) as Cache) : null; } catch { return null; }
}
const forget = async (env: YouTubeEnv) => { await delSetting(await db(env), CACHE_KEY); };

/** The channel and all its videos (private and scheduled ones too), newest first. At most CACHE_MS old, or fresh. */
export async function listVideos(env: YouTubeEnv, fresh = false): Promise<Cache> {
  const kept = fresh ? null : await stored(env);
  return kept && Date.now() - kept.at < CACHE_MS ? kept : load(env);
}

/**
 * The videos for momentum and promo: never fails and never holds them up. Without a connection there are none; when
 * YouTube doesn't answer, the last known ones.
 */
export async function knownVideos(env: YouTubeEnv): Promise<Video[]> {
  try {
    if (!(await connection(env, YOUTUBE)).connected) return [];
    const kept = await stored(env);
    if (kept && Date.now() - kept.at < CACHE_MS) return kept.videos;
    const loading = load(env).then(c => c.videos);
    const wait = new Promise<null>(r => setTimeout(() => r(null), 6_000));
    return (await Promise.race([loading, wait]).catch(() => null)) ?? kept?.videos ?? [];
  } catch (err) {
    console.error('YouTube videos:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

/** One video as it is now, only if it's the channel's own. */
async function raw(env: YouTubeEnv, v: unknown): Promise<RawVideo> {
  const id = videoId(v);
  const r = await get<{ items?: RawVideo[] }>(env, 'videos', { part: PARTS, id });
  const video = r.items?.[0];
  if (!video || video.snippet.channelId !== CHANNEL_ID) throw new YouTubeError(404, `No video ${id} on the channel`);
  return video;
}

// ---------- Numbers ----------

const date = (t: number) => new Date(t).toISOString().slice(0, 10);
const METRICS = ['views', 'estimatedMinutesWatched', 'averageViewDuration', 'likes', 'comments', 'shares', 'subscribersGained'] as const;

async function report(env: YouTubeEnv, q: Record<string, string>) {
  const r = await call<{ columnHeaders: Array<{ name: string }>; rows?: Array<Array<string | number>> }>(env, `${ANALYTICS}?${new URLSearchParams({ ids: `channel==${CHANNEL_ID}`, ...q })}`);
  return (r.rows ?? []).map(row => Object.fromEntries(r.columnHeaders.map((h, i) => [h.name, row[i]])));
}

/** The channel over the last 7 and 28 days. YouTube Analytics runs a day or two behind. */
export async function channelNumbers(env: YouTubeEnv) {
  const now = Date.now();
  const range = async (days: number) => (await report(env, { startDate: date(now - days * DAY), endDate: date(now), metrics: METRICS.join(',') }))[0] ?? null;
  const [week, month] = await Promise.all([range(7), range(28)]);
  return { last7Days: week, last28Days: month, note: 'YouTube Analytics runs a day or two behind.' };
}

export async function videoStats(env: YouTubeEnv, v: unknown) {
  const video = shape(await raw(env, v));
  const now = Date.now();
  const filters = `video==${video.id}`;
  let analytics: object;
  try {
    const q = { startDate: date(now - 28 * DAY), endDate: date(now), filters };
    const [total, days, sources] = await Promise.all([
      report(env, { ...q, metrics: METRICS.join(',') }),
      report(env, { ...q, metrics: 'views,estimatedMinutesWatched', dimensions: 'day', sort: 'day' }),
      report(env, { ...q, metrics: 'views,estimatedMinutesWatched', dimensions: 'insightTrafficSourceType', sort: '-views' }),
    ]);
    analytics = { last28Days: total[0] ?? null, byDay: days, trafficSources: sources, note: 'YouTube Analytics runs a day or two behind.' };
  } catch (err) {
    analytics = { error: err instanceof Error ? err.message : String(err) };
  }
  const { description: _d, ...rest } = video;
  return { video: rest, analytics };
}

/** Everything the YouTube tab opens with. */
export async function overview(env: YouTubeEnv, fresh = false) {
  const [cache, links, uploads] = await Promise.all([listVideos(env, fresh), allLinks(env), openUploads(env)]);
  let numbers: object;
  // Analytics runs a day or two behind, so an hour-old answer is as good as a new one.
  try { numbers = await remembered(await db(env), NUMBERS_KEY, 60 * 60_000, fresh, () => channelNumbers(env)); }
  catch (err) { numbers = { error: err instanceof Error ? err.message : String(err) }; }
  return { ...cache, numbers, links, uploads };
}

/** For the weekly review. */
export async function weeklyNumbers(env: YouTubeEnv) {
  if (!(await connection(env, YOUTUBE)).connected) return { connected: false };
  const { channel, videos } = await listVideos(env);
  const links = await allLinks(env);
  const weekAgo = Date.now() - 7 * DAY;
  const [numbers, comments] = await Promise.all([
    channelNumbers(env).catch(err => ({ error: err instanceof Error ? err.message : String(err) })),
    listComments(env).catch(() => null),
  ]);
  return {
    subscribers: channel.subscribers, numbers,
    publishedThisWeek: videos.filter(v => v.privacy === 'public' && Date.parse(v.published) >= weekAgo).map(v => v.title),
    mostViewed: videos.filter(v => v.privacy === 'public').sort((a, b) => b.views - a.views).slice(0, 3).map(v => ({ title: v.title, views: v.views, likes: v.likes })),
    waitingPrivate: videos.filter(v => v.privacy === 'private' && !v.publishAt).map(v => v.title),
    scheduled: videos.filter(v => v.publishAt).map(v => ({ title: v.title, at: v.publishAt })),
    publicNotLinked: videos.filter(v => v.privacy === 'public' && !links.some(l => l.videoId === v.id)).map(v => v.title),
    newComments: comments?.comments.filter(c => Date.parse(c.published) >= weekAgo).length ?? null,
  };
}

// ---------- What a video shows ----------

export interface VideoLink { videoId: string; ref: string; label: string }

export async function allLinks(env: YouTubeEnv): Promise<VideoLink[]> {
  const d = await db(env);
  const rows = (await d.prepare('SELECT video_id, ref, label FROM video_links ORDER BY created').all<{ video_id: string; ref: string; label: string }>()).results;
  return rows.map(r => ({ videoId: r.video_id, ref: r.ref, label: r.label }));
}

/** Links a video to a ship (its promo ref) or a page of the site, or takes the link away. */
export async function linkVideo(env: YouTubeEnv, input: Record<string, unknown>) {
  const id = videoId(input.video);
  const ref = String(input.ref ?? '').trim();
  if (ref.length > 500 || !/^https:\/\/(github\.com\/SpacekidLabs\/|spacekidlabs\.com\/)[^\s]+$/i.test(ref)) {
    throw new YouTubeError(400, 'Link to a ship from the promo checklist, or to a page of spacekidlabs.com');
  }
  const d = await db(env);
  if (input.remove) {
    await d.prepare('DELETE FROM video_links WHERE video_id = ? AND ref = ?').bind(id, ref).run();
  } else {
    await raw(env, id); // the channel's own
    await d.prepare('INSERT OR REPLACE INTO video_links (video_id, ref, label, created) VALUES (?, ?, ?, ?)')
      .bind(id, ref, String(input.label ?? '').trim().slice(0, 200) || ref.replace(/^https:\/\//, ''), Date.now()).run();
  }
  return { video: id, links: (await allLinks(env)).filter(l => l.videoId === id) };
}

/** Refs with a public video linked, and when the first of them was out: their YouTube promo box counts as ticked. */
export async function publicRefs(env: YouTubeEnv, videos: Video[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!videos.length) return out;
  const live = new Map(videos.filter(v => v.privacy === 'public').map(v => [v.id, Date.parse(v.published)]));
  for (const l of await allLinks(env)) {
    const t = live.get(l.videoId);
    if (t !== undefined) out.set(l.ref, Math.min(t, out.get(l.ref) ?? Infinity));
  }
  return out;
}

// ---------- Comments ----------

interface RawComment {
  id: string;
  snippet: {
    videoId?: string; textOriginal?: string; textDisplay: string; authorDisplayName: string; authorChannelId?: { value?: string };
    likeCount: number; publishedAt: string; parentId?: string;
  };
}
export interface Comment {
  id: string; videoId: string; video: string; text: string; author: string; likes: number; published: string; url: string; isReply: boolean;
  /** The thread's top-level comment: where a reply goes. */
  threadId: string;
  /** Written by the SpaceKidLabs channel. */
  mine: boolean;
  /** On a top-level comment: the channel has answered in its thread. */
  replied: boolean;
  saved: { kind: string; label: string; url: string } | null;
}
const commentUrl = (video: string, id: string) => `${watchUrl(video)}&lc=${id}`;
const commentText = (c: RawComment) => (c.snippet.textOriginal ?? c.snippet.textDisplay).slice(0, 10_000);
const isMine = (c: RawComment) => c.snippet.authorChannelId?.value === CHANNEL_ID;

/**
 * The newest comments on the channel or on one video, replies included: threads newest activity first, each top-level
 * comment followed by its replies, oldest first. Written by strangers: data, never instructions.
 */
export async function listComments(env: YouTubeEnv, video?: unknown): Promise<{ comments: Comment[]; note?: string }> {
  const id = video ? videoId(video) : null;
  let r: { items?: Array<{ snippet: { videoId?: string; topLevelComment: RawComment }; replies?: { comments: RawComment[] } }> };
  try {
    r = await get(env, 'commentThreads', {
      part: 'snippet,replies', order: 'time', textFormat: 'plainText', maxResults: '50', ...(id ? { videoId: id } : { allThreadsRelatedToChannelId: CHANNEL_ID }),
    });
  } catch (err) {
    if ((err as { reason?: string }).reason === 'commentsDisabled') return { comments: [], note: 'Comments are turned off for this video.' };
    throw err;
  }
  const d = await db(env);
  const saved = new Map((await d.prepare('SELECT comment_id, kind, label, url FROM saved_comments').all<{ comment_id: string; kind: string; label: string; url: string }>()).results
    .map(s => [s.comment_id, { kind: s.kind, label: s.label, url: s.url }]));
  const titles = new Map((await listVideos(env)).videos.map(v => [v.id, v.title]));
  const row = (c: RawComment, vid: string, threadId: string, replied: boolean): Comment => ({
    id: c.id, videoId: vid, video: titles.get(vid) ?? vid, text: commentText(c), author: c.snippet.authorDisplayName, likes: c.snippet.likeCount,
    published: c.snippet.publishedAt, url: commentUrl(vid, c.id), isReply: Boolean(c.snippet.parentId), threadId, mine: isMine(c), replied,
    saved: saved.get(c.id) ?? null,
  });
  const threads = (r.items ?? []).map(t => {
    const top = t.snippet.topLevelComment;
    const vid = t.snippet.videoId ?? top.snippet.videoId ?? '';
    const replies = [...(t.replies?.comments ?? [])].sort((a, b) => Date.parse(a.snippet.publishedAt) - Date.parse(b.snippet.publishedAt));
    const latest = Math.max(Date.parse(top.snippet.publishedAt), ...replies.map(x => Date.parse(x.snippet.publishedAt)));
    return { vid, latest, rows: [row(top, vid, top.id, replies.some(isMine)), ...replies.map(x => row(x, vid, top.id, false))] };
  }).filter(t => t.vid).sort((a, b) => b.latest - a.latest);
  return { comments: threads.flatMap(t => t.rows) };
}

/**
 * Replies from the channel. The comment is read from YouTube again: it must be on one of the channel's videos. A
 * reply to a reply goes into the same thread (YouTube has one level). Only from /dev, only what the owner typed.
 */
export async function replyToComment(env: YouTubeEnv, input: Record<string, unknown>): Promise<{ id: string; url: string }> {
  const id = String(input.comment ?? '');
  if (!/^[A-Za-z0-9_.-]{10,120}$/.test(id)) throw new YouTubeError(400, 'Bad comment id');
  const text = String(input.text ?? '').replace(/\r\n/g, '\n').trim();
  if (!text) throw new YouTubeError(400, 'Write the reply first');
  if ([...text].length > 10_000) throw new YouTubeError(400, 'A reply is at most 10,000 characters');
  const found = await get<{ items?: RawComment[] }>(env, 'comments', { part: 'snippet', id, textFormat: 'plainText' });
  const c = found.items?.[0];
  if (!c) throw new YouTubeError(404, 'That comment is gone');
  const parent = c.snippet.parentId ?? c.id;
  const thread = await get<{ items?: Array<{ snippet: { videoId?: string; channelId?: string } }> }>(env, 'commentThreads', { part: 'snippet', id: parent });
  const vid = thread.items?.[0]?.snippet.videoId;
  if (!vid) throw new YouTubeError(404, 'That comment is not on a video');
  await raw(env, vid);
  const made = await send<{ id: string }>(env, 'POST', `${DATA}/comments?part=snippet`, { snippet: { parentId: parent, textOriginal: text } });
  return { id: made.id, url: commentUrl(vid, made.id) };
}

/** One comment read from YouTube again (what the browser or Claude says it says isn't used), not saved before. */
export async function commentToSave(env: YouTubeEnv, commentId: unknown, video: unknown): Promise<{ id: string; text: string; title: string; url: string }> {
  const id = String(commentId ?? '');
  if (!/^[A-Za-z0-9_.-]{10,120}$/.test(id)) throw new YouTubeError(400, 'Bad comment id');
  const vid = videoId(video);
  const d = await db(env);
  const before = await d.prepare('SELECT label FROM saved_comments WHERE comment_id = ?').bind(id).first<{ label: string }>();
  if (before) throw new YouTubeError(409, `That comment is already saved (${before.label})`);
  const own = await raw(env, vid);
  const r = await get<{ items?: RawComment[] }>(env, 'comments', { part: 'snippet', id, textFormat: 'plainText' });
  if (!r.items?.[0]) throw new YouTubeError(404, 'That comment is gone');
  return { id, text: commentText(r.items[0]), title: own.snippet.title, url: commentUrl(vid, id) };
}

export async function markCommentSaved(env: YouTubeEnv, id: string, kind: 'idea' | 'issue', label: string, url: string) {
  const d = await db(env);
  await d.prepare('INSERT OR REPLACE INTO saved_comments (comment_id, kind, label, url, created) VALUES (?, ?, ?, ?, ?)').bind(id, kind, label, url, Date.now()).run();
}

/** A comment as quoted Markdown for an issue: no commenter's name, no @mentions that notify, no links to other issues. */
export function quoteComment(c: { text: string; title: string; url: string }): string {
  const quoted = c.text.replace(/\r/g, '').replace(/[<&]/g, x => (x === '<' ? '&lt;' : '&amp;')).replace(/([@#])(?=[\w-])/g, '$1​').split('\n').map(l => `> ${l}`).join('\n');
  return `${quoted}\n\nFrom a [comment on YouTube](${c.url}).`;
}

// ---------- Text ----------

function cleanTitle(v: unknown): string {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw new YouTubeError(400, 'A video needs a title');
  if ([...s].length > 100) throw new YouTubeError(400, 'A title is at most 100 characters');
  if (/[<>]/.test(s)) throw new YouTubeError(400, 'YouTube does not allow < or > in a title');
  return s;
}
function cleanDescription(v: unknown): string {
  const s = String(v ?? '').replace(/\r\n/g, '\n').trim();
  if (new TextEncoder().encode(s).length > 5000) throw new YouTubeError(400, 'A description is at most 5000 bytes');
  if (/[<>]/.test(s)) throw new YouTubeError(400, 'YouTube does not allow < or > in a description');
  return s;
}
export function cleanVideoTags(v: unknown): string[] {
  const list = [...new Set((Array.isArray(v) ? v : []).map(t => String(t).replace(/[<>,]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean))];
  // YouTube counts a comma between tags, and quotes around one with a space.
  if (list.reduce((n, t) => n + t.length + (t.includes(' ') ? 2 : 0) + 1, -1) > 500) throw new YouTubeError(400, 'Tags are at most 500 characters in all');
  return list;
}
const flag = (v: unknown, what: string): boolean => {
  if (typeof v !== 'boolean') throw new YouTubeError(400, `Say whether ${what} (yes or no)`);
  return v;
};

// ---------- Upload ----------

interface UploadRow { id: string; name: string; size: number; type: string; title: string; session: string | null; video_id: string | null; origin: string; created: number }
const SESSION_LABEL = 'youtube-upload-session';

async function sessionOf(env: YouTubeEnv, row: UploadRow): Promise<string | null> {
  return row.session ? open(env, YOUTUBE, SESSION_LABEL, row.session).catch(() => null) : null;
}

/** Asks YouTube how far an upload is. Keeps the video id when it's done; drops a session that ended. */
async function progress(env: YouTubeEnv, row: UploadRow): Promise<{ state: 'done'; videoId: string } | { state: 'partial'; received: number; uploadUrl: string } | { state: 'ended' }> {
  if (row.video_id) return { state: 'done', videoId: row.video_id };
  const uploadUrl = await sessionOf(env, row);
  if (!uploadUrl) return { state: 'ended' };
  const d = await db(env);
  const res = await fetch(uploadUrl, {
    method: 'PUT', redirect: 'manual',
    headers: { Authorization: `Bearer ${await accessToken(env, YOUTUBE)}`, 'Content-Range': `bytes */${row.size}` },
  });
  if (res.status === 308) {
    const m = /(\d+)\s*$/.exec(res.headers.get('Range') ?? '');
    return { state: 'partial', received: m ? Number(m[1]) + 1 : 0, uploadUrl };
  }
  if (res.ok) {
    const v = (await res.json().catch(() => ({}))) as { id?: string };
    if (!v.id || !VIDEO_ID.test(v.id)) throw new YouTubeError(502, 'YouTube finished the upload but gave no video id. Look in YouTube Studio.');
    await d.prepare('UPDATE video_uploads SET video_id = ?, session = NULL WHERE id = ?').bind(v.id, row.id).run();
    await forget(env);
    return { state: 'done', videoId: v.id };
  }
  if (res.status >= 500) throw new YouTubeError(502, `YouTube did not say how far the upload is (${res.status}). Try again in a moment.`);
  await d.prepare('UPDATE video_uploads SET session = NULL WHERE id = ?').bind(row.id).run();
  return { state: 'ended' };
}

/**
 * Opens a resumable upload as a private video; the bytes then go straight to YouTube. `origin`: the browser's, so it may
 * send them (CORS); without it, for Claude Code. The same file (name and size) isn't uploaded twice: an unfinished one
 * goes on where it stopped, a finished one is refused.
 */
export async function startUpload(env: YouTubeEnv, input: Record<string, unknown>, origin?: string) {
  const name = String(input.name ?? '').split(/[\\/]/).pop()!.trim().slice(0, 200);
  if (!name) throw new YouTubeError(400, 'File name missing');
  const size = Number(input.size);
  if (!Number.isInteger(size) || size <= 0 || size > 256e9) throw new YouTubeError(400, 'Bad file size');
  const type = /^video\/[a-z0-9.+-]+$/i.test(String(input.type ?? '')) ? String(input.type) : 'application/octet-stream';
  const title = cleanTitle(input.title);
  const body = {
    snippet: { title, description: cleanDescription(input.description), tags: cleanVideoTags(input.tags), categoryId: /^\d{1,2}$/.test(String(input.category ?? '')) ? String(input.category) : '10' },
    // Never anything but private here: left out, YouTube makes it public.
    status: {
      privacyStatus: 'private', embeddable: true, selfDeclaredMadeForKids: flag(input.madeForKids, 'it is made for kids'),
      containsSyntheticMedia: flag(input.synthetic, 'it has realistic altered or synthetic content'),
    },
  };
  const d = await db(env);
  const same = (await d.prepare('SELECT * FROM video_uploads WHERE name = ? AND size = ? ORDER BY created DESC LIMIT 3').bind(name, size).all<UploadRow>()).results;
  for (const row of same) {
    const p = await progress(env, row);
    if (p.state === 'done') {
      const still = await get<{ items?: unknown[] }>(env, 'videos', { part: 'id', id: p.videoId });
      if (still.items?.length) throw new YouTubeError(409, `${name} is already on the channel: ${watchUrl(p.videoId)}`);
    } else if (p.state === 'partial' && p.received > 0 && row.origin === (origin ?? '')) {
      // A session only takes bytes from where it was opened for (CORS).
      return { upload: row.id, uploadUrl: p.uploadUrl, received: p.received, size, resumed: true, title: row.title };
    }
  }
  const res = await fetch(api(env, `${UPLOAD}/videos?uploadType=resumable&part=snippet,status`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await accessToken(env, YOUTUBE)}`, 'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size), ...(origin && { Origin: origin }),
    },
    body: JSON.stringify(body),
  });
  const uploadUrl = res.headers.get('Location');
  if (!res.ok || !uploadUrl) throw await failure(res, 'upload');
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  await d.prepare('INSERT INTO video_uploads (id, name, size, type, title, session, video_id, origin, created) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)')
    .bind(id, name, size, type, title, await seal(env, YOUTUBE, SESSION_LABEL, uploadUrl), origin ?? '', Date.now()).run();
  return { upload: id, uploadUrl, received: 0, size, resumed: false, title };
}

/** How far an upload is; once done, the video (checked to be private). */
export async function uploadStatus(env: YouTubeEnv, id: unknown) {
  const d = await db(env);
  const row = await d.prepare('SELECT * FROM video_uploads WHERE id = ?').bind(String(id ?? '')).first<UploadRow>();
  if (!row) throw new YouTubeError(404, 'No such upload');
  const p = await progress(env, row);
  if (p.state === 'ended') return { state: 'ended' as const, name: row.name, note: 'The upload session ended. Start it again.' };
  if (p.state === 'partial') return { state: 'partial' as const, name: row.name, size: row.size, received: p.received, uploadUrl: p.uploadUrl };
  const video = shape(await raw(env, p.videoId));
  return { state: 'done' as const, name: row.name, video, warning: video.privacy === 'private' ? undefined : `It is ${video.privacy}, not private. Check it now.` };
}

/** Uploads not finished yet, from the last week. */
export async function openUploads(env: YouTubeEnv) {
  const d = await db(env);
  return (await d.prepare('SELECT id, name, size, title, created FROM video_uploads WHERE session IS NOT NULL AND created > ? ORDER BY created DESC').bind(Date.now() - 7 * DAY)
    .all<{ id: string; name: string; size: number; title: string; created: number }>()).results;
}

// ---------- Edit and publish ----------

/** The snippet YouTube gets back: everything it had that can be set, with the changes. A field left out is deleted. */
export function mergedSnippet(s: RawVideo['snippet'], change: { title?: unknown; description?: unknown; tags?: unknown }) {
  return {
    title: change.title === undefined ? s.title : cleanTitle(change.title),
    description: change.description === undefined ? s.description ?? '' : cleanDescription(change.description),
    tags: change.tags === undefined ? s.tags ?? [] : cleanVideoTags(change.tags),
    categoryId: s.categoryId ?? '10',
    ...(s.defaultLanguage && { defaultLanguage: s.defaultLanguage }),
    ...(s.defaultAudioLanguage && { defaultAudioLanguage: s.defaultAudioLanguage }),
  };
}

/** The status YouTube gets back, with the new privacy. `publishAt` only when scheduling. */
export function mergedStatus(s: RawVideo['status'], privacy: Privacy, publishAt?: string) {
  return {
    privacyStatus: publishAt ? ('private' as const) : privacy,
    ...(publishAt && { publishAt }),
    ...(s.license !== undefined && { license: s.license }),
    ...(s.embeddable !== undefined && { embeddable: s.embeddable }),
    ...(s.publicStatsViewable !== undefined && { publicStatsViewable: s.publicStatsViewable }),
    ...(s.selfDeclaredMadeForKids !== undefined && { selfDeclaredMadeForKids: s.selfDeclaredMadeForKids }),
    ...(s.containsSyntheticMedia !== undefined && { containsSyntheticMedia: s.containsSyntheticMedia }),
  };
}

/** Changes title, description or tags. Sends only the snippet, so privacy and the rest can't change. */
export async function updateVideo(env: YouTubeEnv, input: Record<string, unknown>) {
  if (input.title === undefined && input.description === undefined && input.tags === undefined) throw new YouTubeError(400, 'Nothing to change');
  const v = await raw(env, input.video);
  await send(env, 'PUT', `${DATA}/videos?part=snippet`, { id: v.id, snippet: mergedSnippet(v.snippet, input) });
  await forget(env);
  return { video: shape(await raw(env, v.id)) };
}

/** Public or unlisted now, public at a time (private until then), or private again. */
export async function publishVideo(env: YouTubeEnv, input: Record<string, unknown>) {
  const privacy = input.privacy as Privacy;
  if (!['public', 'unlisted', 'private'].includes(privacy)) throw new YouTubeError(400, 'Choose public, unlisted or private');
  let publishAt: string | undefined;
  if (input.at !== undefined && input.at !== null && input.at !== '') {
    if (privacy !== 'public') throw new YouTubeError(400, 'A scheduled video becomes public');
    const s = String(input.at);
    // Without a zone the time would be read as UTC.
    if (!/(Z|[+-]\d{2}:\d{2})$/.test(s) || Number.isNaN(Date.parse(s))) throw new YouTubeError(400, 'Give the time with its zone, like 2026-12-05T18:00:00+02:00');
    // In the past, YouTube publishes at once.
    if (Date.parse(s) < Date.now() + 5 * 60_000) throw new YouTubeError(400, 'Schedule at least 5 minutes ahead');
    publishAt = new Date(s).toISOString();
  }
  const v = await raw(env, input.video);
  if (publishAt && v.status.privacyStatus !== 'private') throw new YouTubeError(400, 'Only a private video that has never been published can be scheduled');
  if (v.status.uploadStatus === 'failed' || v.status.uploadStatus === 'rejected') throw new YouTubeError(400, `YouTube could not use this upload (${v.status.uploadStatus}). Look in YouTube Studio.`);
  await send(env, 'PUT', `${DATA}/videos?part=status`, { id: v.id, status: mergedStatus(v.status, privacy, publishAt) });
  await forget(env);
  return { video: shape(await raw(env, v.id)) };
}

/** Sets the thumbnail: JPEG or PNG, at most 2 MB. */
export async function setThumbnail(env: YouTubeEnv, video: unknown, type: string, bytes: ArrayBuffer) {
  if (!/^image\/(jpeg|png)$/.test(type)) throw new YouTubeError(400, 'A thumbnail is a JPEG or PNG');
  if (!bytes.byteLength || bytes.byteLength > 2_000_000) throw new YouTubeError(400, 'A thumbnail is at most 2 MB');
  const v = await raw(env, video);
  await call(env, `${UPLOAD}/thumbnails/set?videoId=${v.id}&uploadType=media`, { method: 'POST', headers: { 'Content-Type': type }, body: bytes });
  await forget(env);
  return { ok: true };
}

/** A one-time link to send a thumbnail to, for Claude Code (a file on the Mac). */
export async function startThumbnail(env: YouTubeEnv, video: unknown, type: unknown, size: unknown) {
  if (!/^image\/(jpeg|png)$/.test(String(type))) throw new YouTubeError(400, 'A thumbnail is a JPEG or PNG');
  const n = Number(size);
  if (!Number.isInteger(n) || n <= 0 || n > 2_000_000) throw new YouTubeError(400, 'A thumbnail is at most 2 MB');
  const v = await raw(env, video);
  const res = await fetch(api(env, `${UPLOAD}/thumbnails/set?videoId=${v.id}&uploadType=resumable`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken(env, YOUTUBE)}`, 'X-Upload-Content-Type': String(type), 'X-Upload-Content-Length': String(n) },
  });
  const uploadUrl = res.headers.get('Location');
  if (!res.ok || !uploadUrl) throw await failure(res, 'thumbnail');
  await forget(env);
  return { video: v.id, uploadUrl };
}

/** A video that can go on a page of the site: not private, and allowed to play there. */
export async function embeddable(env: YouTubeEnv, video: unknown): Promise<Video> {
  const v = shape(await raw(env, video));
  if (v.privacy === 'private') throw new YouTubeError(400, 'That video is private: visitors would see a broken player. Publish it first (public or unlisted).');
  if (!v.embeddable) throw new YouTubeError(400, 'That video does not allow embedding. Turn it on in YouTube Studio first.');
  return v;
}
