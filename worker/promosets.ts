/**
 * Promo sets (website#100): the Story, Reel and carousel made for a release, as one batch approved once.
 *
 * A promo recipe per project says how to cut its showcase video: which local file, the Story and Reel clips, the
 * carousel frames, the crop, and notes for captions (credits that must be in them). The cutting happens on the Mac
 * (scripts/promo-set.mjs, ffmpeg), never in the Worker. make_promo_set then makes the three Instagram drafts, all
 * linked to the release, and returns their upload links; publish_promo_set publishes or schedules every draft in the
 * set, only after the user's yes. Nothing here publishes on its own.
 */
import { dbReady, ideasDb } from './ideas';
import { createDraft, dropDraft, getDraft, publishDraft, type Draft } from './igdrafts';
import { InstagramError, type InstagramEnv } from './instagram';
import type { DriveEnv } from './drive';
import { allLinks, type YouTubeEnv } from './youtube';
import { SKIP } from './ship';

type Env = InstagramEnv & DriveEnv & YouTubeEnv;

export class PromoError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface Clip { start: number; end: number }
export interface Recipe {
  /** Showcase video on the Mac (absolute path). */
  video: string;
  story: Clip;
  reel: Clip & { coverMs?: number };
  /** Seconds into the video, 2–10 of them. */
  frames: number[];
  /** ffmpeg crop "w:h:x:y" in the source's pixels, or empty for none. Applied to the carousel frames. */
  crop: string;
  /** Crop for the Story and Reel (scaled to 1080 wide, centred on black at 1080x1920). Default: `crop`. */
  verticalCrop?: string;
  /** Carousel width in pixels (height follows the crop). Default 1440. */
  width?: number;
  /** What every caption must say or avoid (credits, wording). */
  captionNotes: string;
}

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS promo_recipes (repo TEXT PRIMARY KEY, recipe TEXT NOT NULL, updated INTEGER NOT NULL)',
  `CREATE TABLE IF NOT EXISTS promo_sets (
    id TEXT PRIMARY KEY, repo TEXT NOT NULL, ref TEXT NOT NULL, label TEXT NOT NULL, drafts TEXT NOT NULL, created INTEGER NOT NULL)`,
];
let schemaReady: Promise<unknown> | null = null;

async function db(env: Env) {
  const d = ideasDb(env);
  await dbReady();
  schemaReady ??= d.batch(SCHEMA.map(s => d.prepare(s))).catch(err => { schemaReady = null; throw err; });
  await schemaReady;
  return d;
}

const randomId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

function cleanRepo(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(v)) throw new PromoError(400, 'Unknown project');
  return v;
}

function cleanClip(v: unknown, what: string, maxLength: number): Clip {
  const c = (v ?? {}) as Record<string, unknown>;
  const start = Number(c.start), end = Number(c.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) throw new PromoError(400, `${what}: start and end are seconds, end after start`);
  if (end - start > maxLength) throw new PromoError(400, `${what} is longer than ${maxLength} seconds`);
  return { start, end };
}

export function cleanRecipe(v: unknown): Recipe {
  const r = (v ?? {}) as Record<string, unknown>;
  const video = String(r.video ?? '').trim();
  if (!video.startsWith('/') || video.length > 500) throw new PromoError(400, 'video is the absolute path of the showcase video on the Mac');
  const frames = Array.isArray(r.frames) ? r.frames.map(Number) : [];
  if (frames.length < 2 || frames.length > 10 || frames.some(f => !Number.isFinite(f) || f < 0)) throw new PromoError(400, 'frames: 2 to 10 times in seconds');
  const crop = String(r.crop ?? '').trim();
  if (crop && !/^\d+:\d+:\d+:\d+$/.test(crop)) throw new PromoError(400, 'crop is "w:h:x:y" in pixels, or empty');
  const verticalCrop = String(r.verticalCrop ?? '').trim();
  if (verticalCrop && !/^\d+:\d+:\d+:\d+$/.test(verticalCrop)) throw new PromoError(400, 'verticalCrop is "w:h:x:y" in pixels, or empty');
  const width = r.width === undefined || r.width === null ? undefined : Number(r.width);
  if (width !== undefined && (!Number.isInteger(width) || width < 320 || width > 1440)) throw new PromoError(400, 'width is 320 to 1440 pixels');
  const reelRaw = (r.reel ?? {}) as Record<string, unknown>;
  const reel = cleanClip(reelRaw, 'The Reel', 90);
  const coverMs = reelRaw.coverMs === undefined || reelRaw.coverMs === null ? undefined : Math.max(0, Math.round(Number(reelRaw.coverMs)) || 0);
  return {
    video, story: cleanClip(r.story, 'The Story', 60), reel: { ...reel, ...(coverMs !== undefined ? { coverMs } : {}) }, frames, crop,
    ...(verticalCrop ? { verticalCrop } : {}), ...(width ? { width } : {}), captionNotes: String(r.captionNotes ?? '').trim().slice(0, 2000),
  };
}

export async function getRecipe(env: Env, repo: unknown): Promise<{ repo: string; recipe: Recipe | null; updated: number | null }> {
  const r = cleanRepo(repo);
  const row = await (await db(env)).prepare('SELECT recipe, updated FROM promo_recipes WHERE repo = ?').bind(r).first<{ recipe: string; updated: number }>();
  return { repo: r, recipe: row ? JSON.parse(row.recipe) as Recipe : null, updated: row?.updated ?? null };
}

export async function listRecipes(env: Env) {
  const rows = (await (await db(env)).prepare('SELECT repo, recipe, updated FROM promo_recipes ORDER BY repo').all<{ repo: string; recipe: string; updated: number }>()).results;
  return rows.map(r => ({ repo: r.repo, recipe: JSON.parse(r.recipe) as Recipe, updated: r.updated }));
}

export async function saveRecipe(env: Env, repo: unknown, recipe: unknown) {
  const r = cleanRepo(repo);
  const clean = cleanRecipe(recipe);
  const now = Date.now();
  await (await db(env)).prepare('INSERT OR REPLACE INTO promo_recipes (repo, recipe, updated) VALUES (?, ?, ?)').bind(r, JSON.stringify(clean), now).run();
  return { repo: r, recipe: clean, updated: now };
}

// ---------- Sets ----------

type FileIn = { name: string; type: string; size: number };
interface SetRow { id: string; repo: string; ref: string; label: string; drafts: string; created: number }
type Part = 'story' | 'reel' | 'carousel';
interface StoredPart { part: Part; draftId: string }

export interface PromoSet {
  id: string; repo: string; ref: string; label: string; created: number;
  parts: Array<{ part: Part; draft: Draft | null }>;
  /** YouTube videos already linked to the release. */
  youtube: string[];
  /** Every draft has all its files and is still a draft. */
  ready: boolean;
  state: 'draft' | 'scheduled' | 'publishing' | 'published' | 'mixed' | 'failed';
}

async function isSkipped(env: Env, ref: string) {
  const r = await (await db(env)).prepare('SELECT 1 FROM promo_ticks WHERE ref = ? AND channel = ?').bind(ref, SKIP).first();
  return Boolean(r);
}

async function shapeSet(env: Env, r: SetRow): Promise<PromoSet> {
  const stored = JSON.parse(r.drafts) as StoredPart[];
  const parts = await Promise.all(stored.map(async p => ({ part: p.part, draft: await getDraft(env, p.draftId).catch(() => null) })));
  const videos = (await allLinks(env).catch(() => [])).filter(l => l.ref === r.ref).map(l => l.videoId);
  const live = parts.map(p => p.draft).filter((d): d is Draft => !!d);
  const states = new Set(live.map(d => d.state));
  const state: PromoSet['state'] = states.has('failed') ? 'failed' : states.size === 1 ? [...states][0] as PromoSet['state'] : states.size ? 'mixed' : 'draft';
  return {
    id: r.id, repo: r.repo, ref: r.ref, label: r.label, created: r.created, parts, youtube: videos,
    ready: live.length > 0 && live.every(d => d.ready && (d.state === 'draft' || d.state === 'failed')), state,
  };
}

async function setRow(env: Env, id: unknown): Promise<SetRow> {
  const s = String(id ?? '');
  if (!/^[0-9a-f]{16}$/.test(s)) throw new PromoError(400, 'Bad set id');
  const r = await (await db(env)).prepare('SELECT * FROM promo_sets WHERE id = ?').bind(s).first<SetRow>();
  if (!r) throw new PromoError(404, 'No such promo set');
  return r;
}

export async function getSet(env: Env, id: unknown) { return shapeSet(env, await setRow(env, id)); }

/** Sets from the last 30 days, newest first. Sets whose drafts were all dropped are left out. */
export async function listSets(env: Env): Promise<PromoSet[]> {
  const rows = (await (await db(env)).prepare('SELECT * FROM promo_sets WHERE created > ? ORDER BY created DESC LIMIT 20')
    .bind(Date.now() - 30 * 86_400_000).all<SetRow>()).results;
  const sets = await Promise.all(rows.map(r => shapeSet(env, r)));
  return sets.filter(s => s.parts.some(p => p.draft));
}

/**
 * Makes the Story, Reel and carousel drafts for a release, linked to it, and returns their upload links (secrets).
 * Captions come from Claude (the Story has none). A release marked "no promo" can't get a set.
 */
export async function makeSet(env: Env, input: {
  repo: unknown; ref: unknown; label: unknown; reelCaption: unknown; carouselCaption: unknown;
  story: FileIn; reel: FileIn; carousel: FileIn[]; coverMs?: number;
}, origin?: string) {
  const repo = cleanRepo(input.repo);
  const ref = String(input.ref ?? '').trim();
  const label = String(input.label ?? '').trim().slice(0, 200);
  if (!label) throw new PromoError(400, 'label is the release\'s name, e.g. "BIRD 0.5.0"');
  if (await isSkipped(env, ref)) throw new PromoError(409, 'That release is marked "no promo needed". Untick that first if the user changed their mind.');
  const recipe = (await getRecipe(env, repo)).recipe;

  const made: StoredPart[] = [];
  const uploads: Array<{ part: Part; file: string; name: string; size: number; type: string; url: string }> = [];
  try {
    const parts: Array<[Part, Record<string, unknown>]> = [
      ['story', { kind: 'story', files: [input.story] }],
      ['reel', { kind: 'reel', caption: input.reelCaption, files: [input.reel], coverMs: input.coverMs ?? recipe?.reel.coverMs }],
      ['carousel', { kind: 'carousel', caption: input.carouselCaption, files: input.carousel }],
    ];
    for (const [part, d] of parts) {
      const r = await createDraft(env, { ...d, ref, label }, origin);
      made.push({ part, draftId: r.draft.id });
      for (const u of r.uploads) uploads.push({ part, ...u });
    }
  } catch (err) {
    // All or nothing: drop the drafts already made.
    for (const p of made) await dropDraft(env, p.draftId).catch(() => {});
    if (err instanceof InstagramError) throw new PromoError(err.status, err.message);
    throw err;
  }
  const id = randomId();
  await (await db(env)).prepare('INSERT INTO promo_sets (id, repo, ref, label, drafts, created) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, repo, ref, label, JSON.stringify(made), Date.now()).run();
  const set = await getSet(env, id);
  return {
    set,
    uploads,
    how: 'Send each file with scripts/promo-set.mjs upload (or curl -T <file> -H "Content-Type: <type>" "<url>"). ' +
      'The links are secrets: don\'t show, log or save them. Then get_promo_set shows the set as ready.',
    youtubeNote: set.youtube.length ? undefined : 'No YouTube video is linked to this release yet: upload the showcase as a private video (start_video_upload) and link it.',
  };
}

/** Publishes (or schedules, with `at`) every draft in the set that isn't out yet. Only after the user's yes. */
export async function publishSet(env: Env, input: { id: unknown; at?: unknown }, origin: string) {
  const s = await getSet(env, input.id);
  const pending = s.parts.filter(p => p.draft && p.draft.state !== 'published' && p.draft.state !== 'publishing' && p.draft.state !== 'scheduled');
  if (!pending.length) return { set: s, note: 'Nothing left to publish in this set' };
  const notReady = pending.filter(p => !p.draft!.ready);
  if (notReady.length) throw new PromoError(409, `Not all files have arrived yet: ${notReady.map(p => p.part).join(', ')}`);
  const results: Array<{ part: Part; ok: boolean; error?: string }> = [];
  for (const p of pending) {
    try {
      await publishDraft(env, { id: p.draft!.id, ...(input.at ? { at: input.at } : {}) }, origin);
      results.push({ part: p.part, ok: true });
    } catch (err) {
      results.push({ part: p.part, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return {
    set: await getSet(env, s.id), results,
    note: input.at ? 'Scheduled. The Worker publishes each within 5 minutes of that time.' : 'Reels take a few minutes to finish; get_promo_set shows when they are out.',
  };
}

/** Drops one part (or, without `part`, every part not yet out) of a set. */
export async function dropFromSet(env: Env, id: unknown, part?: unknown) {
  const s = await getSet(env, id);
  const dropped: string[] = [];
  for (const p of s.parts) {
    if (!p.draft || (part && p.part !== part)) continue;
    if (p.draft.state === 'published' || p.draft.state === 'publishing') continue;
    await dropDraft(env, p.draft.id);
    dropped.push(p.part);
  }
  return { dropped, set: await getSet(env, s.id) };
}
