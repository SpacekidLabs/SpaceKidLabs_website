/**
 * Draft videos (/dev → Video drafts): showcase takes, edits, Reels and Stories waiting to be reviewed, kept in a
 * private folder of the connected Google Drive ("SpaceKidLabs draft videos", made on first use like the Instagram
 * drafts folder). Subfolders are groups (Showcase, Edit, Reels, Stories…). Nothing here is shared or published.
 *
 * /dev plays a draft from /api/dev/vdraft-file, which streams it from Drive with the browser's Range header, so seeking
 * works and the file never has to be shared. Uploads go straight to Google in resumable uploads (the Worker only opens
 * them): from the browser on /dev, or from the Mac with curl (the connector's start_draft_video_upload).
 *
 * Video/promo issues (worker/videoissues.ts) can link a draft by its Drive file id.
 */
import { api as googleUrl } from './google';
import { API, call, DriveError, driveToken, FOLDER, ownFolder, startUpload, trashFile, type DriveEnv } from './drive';

const FOLDER_NAME = 'SpaceKidLabs draft videos';
const FOLDER_KEY = 'video_drafts_folder';
/** Suggested groups; any subfolder name works. */
export const DRAFT_GROUPS = ['Showcase', 'Edit', 'Reels', 'Stories'];
const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
const MAX_SIZE = 5e9;

export interface DraftVideo {
  id: string; name: string;
  /** Subfolder it's in ("" at the top). */
  group: string;
  size: number; type: string; durationMs: number | null; width: number | null; height: number | null;
  created: string; modified: string; driveUrl: string; hasThumbnail: boolean;
}

interface DriveItem {
  id: string; name: string; size?: string; mimeType: string; parents?: string[]; createdTime: string; modifiedTime: string;
  webViewLink?: string; hasThumbnail?: boolean; videoMediaMetadata?: { durationMillis?: string; width?: number; height?: number };
}

const FIELDS = 'nextPageToken, files(id, name, size, mimeType, parents, createdTime, modifiedTime, webViewLink, hasThumbnail, videoMediaMetadata(durationMillis, width, height))';

export const draftsFolder = (env: DriveEnv) => ownFolder(env, FOLDER_NAME, FOLDER_KEY);

async function children(env: DriveEnv, parents: string[]): Promise<DriveItem[]> {
  if (!parents.length) return [];
  const out: DriveItem[] = [];
  let page = '';
  do {
    const q = new URLSearchParams({
      q: `(${parents.map(p => `'${p}' in parents`).join(' or ')}) and trashed = false`,
      fields: FIELDS, pageSize: '1000', orderBy: 'modifiedTime desc', ...(page && { pageToken: page }),
    });
    const r = await call<{ nextPageToken?: string; files: DriveItem[] }>(env, `/files?${q}`);
    out.push(...r.files);
    page = r.nextPageToken ?? '';
  } while (page && out.length < 5_000);
  return out;
}

const isVideo = (f: DriveItem) => f.mimeType !== FOLDER && (f.mimeType.startsWith('video/') || VIDEO.test(f.name));

const shape = (f: DriveItem, group: string): DraftVideo => ({
  id: f.id, name: f.name, group, size: Number(f.size ?? 0), type: f.mimeType,
  durationMs: f.videoMediaMetadata?.durationMillis ? Number(f.videoMediaMetadata.durationMillis) : null,
  width: f.videoMediaMetadata?.width ?? null, height: f.videoMediaMetadata?.height ?? null,
  created: f.createdTime, modified: f.modifiedTime,
  driveUrl: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`, hasThumbnail: Boolean(f.hasThumbnail),
});

/** Every draft video in the folder and its subfolders (one level down), newest change first. */
export async function listDraftVideos(env: DriveEnv) {
  const root = await draftsFolder(env);
  const top = await children(env, [root]);
  const subs = new Map(top.filter(f => f.mimeType === FOLDER).map(f => [f.id, f.name]));
  const inside = await children(env, [...subs.keys()].slice(0, 40));
  const drafts = [
    ...top.filter(isVideo).map(f => shape(f, '')),
    ...inside.filter(isVideo).map(f => shape(f, subs.get(f.parents?.find(p => subs.has(p)) ?? '') ?? '')),
  ].sort((a, b) => b.modified.localeCompare(a.modified));
  return {
    folderUrl: `https://drive.google.com/drive/folders/${root}`,
    groups: [...new Set([...DRAFT_GROUPS, ...subs.values()])],
    drafts,
  };
}

/** A file's details, only if it is a video in the drafts folder (or one of its subfolders). */
export async function draftFile(env: DriveEnv, idIn: unknown): Promise<DriveItem> {
  const id = String(idIn ?? '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) throw new DriveError(400, 'Bad file id');
  const root = await draftsFolder(env);
  const f = await call<DriveItem & { trashed?: boolean; thumbnailLink?: string }>(env,
    `/files/${id}?fields=id,name,size,mimeType,parents,createdTime,modifiedTime,webViewLink,hasThumbnail,thumbnailLink,trashed,videoMediaMetadata(durationMillis,width,height)`);
  if (f.trashed || !isVideo(f)) throw new DriveError(404, 'Not a draft video');
  if (f.parents?.includes(root)) return f;
  for (const p of f.parents ?? []) {
    const parent = await call<{ parents?: string[] }>(env, `/files/${p}?fields=parents`).catch(() => null);
    if (parent?.parents?.includes(root)) return f;
  }
  throw new DriveError(404, 'That file is not in the draft videos folder');
}

export async function getDraftVideo(env: DriveEnv, id: unknown): Promise<DraftVideo> {
  const f = await draftFile(env, id);
  const root = await draftsFolder(env);
  let group = '';
  if (!f.parents?.includes(root) && f.parents?.[0]) group = (await call<{ name: string }>(env, `/files/${f.parents[0]}?fields=name`)).name;
  return shape(f, group);
}

/** Streams a draft for the /dev player, passing the browser's Range header so seeking works. */
export async function streamDraft(env: DriveEnv, id: unknown, request: Request): Promise<Response> {
  const f = await draftFile(env, id);
  const range = request.headers.get('Range');
  const res = await fetch(googleUrl(env, `${API}/files/${f.id}?alt=media`), {
    headers: { Authorization: `Bearer ${await driveToken(env)}`, ...(range && { Range: range }) },
  });
  if (!res.ok && res.status !== 206) return new Response('Drive refused', { status: res.status === 416 ? 416 : 502 });
  const headers = new Headers({
    'Content-Type': f.mimeType.startsWith('video/') ? f.mimeType : 'video/mp4',
    'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff',
  });
  for (const h of ['Content-Length', 'Content-Range']) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers });
}

/** Drive's thumbnail of a draft, fetched with the token (the link itself only works signed in). */
export async function draftThumbnail(env: DriveEnv, id: unknown, version?: string | null): Promise<Response> {
  const f = await draftFile(env, id) as DriveItem & { thumbnailLink?: string };
  if (!f.thumbnailLink) return new Response('No thumbnail yet', { status: 404 });
  const res = await fetch(googleUrl(env, f.thumbnailLink.replace(/=s\d+$/, '=s640')), { headers: { Authorization: `Bearer ${await driveToken(env)}` } });
  if (!res.ok) return new Response('No thumbnail', { status: 404 });
  return new Response(res.body, {
    headers: { 'Content-Type': res.headers.get('Content-Type') ?? 'image/jpeg',
      // With the file's change time in the address (?v=), the picture can't go stale, so the browser keeps it.
      'Cache-Control': version ? 'private, max-age=31536000, immutable' : 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
  });
}

function cleanGroup(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (!/^[\p{L}\p{N} _&-]{1,40}$/u.test(s)) throw new DriveError(400, 'A group is a short name: letters, digits, spaces, - and _');
  return s;
}

/** The subfolder of the drafts folder with this name, made if there is none. */
async function groupFolder(env: DriveEnv, root: string, name: string): Promise<string> {
  const q = new URLSearchParams({
    q: `'${root}' in parents and name = '${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' and mimeType = '${FOLDER}' and trashed = false`,
    fields: 'files(id)', pageSize: '1',
  });
  const found = (await call<{ files: Array<{ id: string }> }>(env, `/files?${q}`)).files[0];
  if (found) return found.id;
  return (await call<{ id: string }>(env, '/files?fields=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [root] }),
  })).id;
}

/**
 * Opens a resumable upload of one video into the drafts folder (or a group in it). `origin`: the browser that will
 * send the bytes (/dev); without it the link is for curl on the Mac. The link is a secret: anyone with it can upload.
 */
export async function startDraftUpload(env: DriveEnv, input: Record<string, unknown>, origin?: string) {
  const name = String(input.name ?? '').replace(/[\\/]/g, '-').trim().slice(0, 200);
  const type = String(input.type ?? '') || (/\.mov$/i.test(name) ? 'video/quicktime' : 'video/mp4');
  if (!name) throw new DriveError(400, 'File name missing');
  if (!type.startsWith('video/') && !VIDEO.test(name)) throw new DriveError(400, 'Only videos go in the draft videos folder');
  const size = Number(input.size);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_SIZE) throw new DriveError(400, 'Bad file size');
  const root = await draftsFolder(env);
  const group = cleanGroup(input.group);
  const folder = group ? await groupFolder(env, root, group) : root;
  const { uploadUrl } = await startUpload(env, { folder, name, size, type }, origin);
  return { uploadUrl, name, group, type };
}

/** Moves a draft to the Drive trash (Drive empties it after 30 days). */
export async function trashDraft(env: DriveEnv, id: unknown) {
  const f = await draftFile(env, id);
  await trashFile(env, f.id);
  return { trashed: f.id, name: f.name };
}
