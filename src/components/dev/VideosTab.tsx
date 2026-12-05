import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Circle, CircleDot, CircleSlash, ExternalLink, Film, MessageSquare, Play, Plus, RefreshCw, Send, Trash2, Upload, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, lastAnswer, postJson, read } from '../../lib/devApi';
import { button, errorText, Field, ghostButton, input } from './ui';
import { ago } from './RepoPanels';
import { TikTokButton } from './TikTokTab';

/**
 * Video drafts: draft videos from the private Drive folder "SpaceKidLabs draft videos" (worker/videodrafts.ts), played
 * in place, and the video/promo issue tracker (V-1, V-2…; worker/videoissues.ts). These issues are their own thing:
 * they never show up in the Issues tab or anything that counts GitHub issues.
 *
 * The address holds what's open: #videos/draft:<drive id> plays a draft, #videos/V-3 opens an issue.
 */

interface Draft {
  id: string; name: string; group: string; size: number; type: string; durationMs: number | null; width: number | null; height: number | null;
  created: string; modified: string; driveUrl: string; hasThumbnail: boolean;
}
/** The draft's change time is in the address, so the browser keeps the picture until the file changes. */
const thumbUrl = (d: Draft) => `/api/dev/vdraft-thumb?id=${encodeURIComponent(d.id)}&v=${encodeURIComponent(d.modified)}`;

interface DraftList {
  folderUrl: string; groups: string[]; drafts: Draft[]; issues: Record<string, Array<{ ref: string; title: string }>>;
  /** Drafts marked ready for posting: Drive file id → when (ms). */
  ready: Record<string, number>;
  /** Drafts already posted: Drive file id → when (ms) and where. They show only in the Posted view. */
  posted?: Record<string, { at: number; url?: string }>;
}
type LinkKind = 'draft' | 'promo_set' | 'youtube' | 'instagram' | 'ig_draft' | 'url';
interface VLink { kind: LinkKind; id: string; label: string }
interface VIssue {
  number: number; ref: string; title: string; body: string; state: 'open' | 'closed'; reason: 'completed' | 'not_planned' | null;
  labels: string[]; links: VLink[]; comments: number; source: string; created: number; updated: number; closed: number | null;
}
interface VComment { id: string; body: string; source: string; created: number }
interface IssueList { issues: VIssue[]; counts: { open: number; closed: number }; labels: string[] }

const iso = (t: number) => new Date(t).toISOString();
const mb = (b: number) => `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
const secs = (ms: number | null) => {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const chip = 'inline-flex items-center gap-1 px-1.5 py-0.5 border font-mono text-[10px] uppercase tracking-widest';
const toggle = (on: boolean) => cn('px-3 py-1.5 border font-mono text-[11px] uppercase tracking-widest transition-colors',
  on ? 'border-brand-orange text-brand-orange bg-brand-orange/10' : 'border-zinc-800 text-zinc-400 hover:text-white');

const LINK_NAMES: Record<LinkKind, string> = {
  draft: 'Draft video', promo_set: 'Promo set', youtube: 'YouTube', instagram: 'Instagram post', ig_draft: 'Instagram draft', url: 'Link',
};
function linkHref(l: VLink): string | null {
  if (l.kind === 'draft') return `#videos/draft:${l.id}`;
  if (l.kind === 'youtube') return `https://youtu.be/${l.id}`;
  if (l.kind === 'url') return l.id;
  if (l.kind === 'promo_set' || l.kind === 'ig_draft' || l.kind === 'instagram') return '#instagram';
  return null;
}

// ---------- Versions ----------
// One piece of video often has several files: a 16:9 YouTube cut, a Reel and a Short. The list shows each piece once.

/** What makes files versions of one piece: the V- number (in the name or a linked issue), else the name without its format words. */
function pieceKey(d: Draft, issues: DraftList['issues']): string {
  const v = /^\s*V-(\d+)\b/i.exec(d.name)?.[1] ?? (issues[d.id]?.length === 1 ? /^V-(\d+)$/i.exec(issues[d.id][0].ref)?.[1] : undefined);
  if (v) return `V-${v}`;
  return d.name.toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(reel|reels|short|shorts|story|stories|vertical|16x9|9x16|4k|1080p|final)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

const VERSION_NAMES: Record<string, string> = { YouTube: 'YouTube', Reels: 'Reel', Shorts: 'Short', Stories: 'Story', Edit: 'Edit', Showcase: 'Showcase', '': 'Top' };
const versionName = (d: Draft) => VERSION_NAMES[d.group] ?? d.group;
/** The version a card shows first: the big YouTube one, then any landscape one, then Reel, Short, the rest. */
function versionRank(d: Draft): number {
  if (d.group === 'YouTube') return 0;
  if ((d.width ?? 0) > (d.height ?? 0)) return 1;
  return ({ Reels: 2, Shorts: 3, Stories: 4 } as Record<string, number>)[d.group] ?? 5;
}

interface Piece { key: string; versions: Draft[] }

/** Groups the drafts into pieces, each with its versions in order (the default first), newest piece first. */
function piecesOf(drafts: Draft[], issues: DraftList['issues']): Piece[] {
  const byKey = new Map<string, Draft[]>();
  for (const d of drafts) {
    const k = pieceKey(d, issues);
    byKey.set(k, [...(byKey.get(k) ?? []), d]);
  }
  const newest = (p: Piece) => Math.max(...p.versions.map(v => Date.parse(v.modified)));
  return [...byKey].map(([key, vs]) => ({ key, versions: vs.sort((a, b) => versionRank(a) - versionRank(b) || Date.parse(b.modified) - Date.parse(a.modified)) }))
    .sort((a, b) => newest(b) - newest(a));
}

/** A piece's versions by format (Reel, Short, …): takes of one format sit together, newest first. */
function formatsOf(versions: Draft[]): Draft[][] {
  const by = new Map<string, Draft[]>();
  for (const v of versions) by.set(v.group, [...(by.get(v.group) ?? []), v]);
  return [...by.values()];
}

/** A piece is posted once each of its formats has a posted take. Older takes of a format don't hold it back. */
function piecePosted(versions: Draft[], posted: NonNullable<DraftList['posted']>): boolean {
  return formatsOf(versions).every(takes => takes.some(v => posted[v.id]));
}

/**
 * One chip per format: ticked blue when a take of it is posted, green when one is ready to post.
 * Pressing one plays the posted take, else the ready one, else the newest. With `takes`, every take gets its own chip, numbered.
 */
function VersionChips({ versions, playing, ready, posted, onPlay, takes = false }: {
  versions: Draft[]; playing?: string; ready: DraftList['ready']; posted: NonNullable<DraftList['posted']>; onPlay: (id: string) => void; takes?: boolean;
}) {
  const chips = formatsOf(versions).flatMap(group => {
    if (takes) return group.map((v, i) => ({ v, label: group.length > 1 ? `${versionName(v)} ${group.length - i}` : versionName(v), count: 1, posted: !!posted[v.id], ready: !!ready[v.id] }));
    const v = group.find(x => posted[x.id]) ?? group.find(x => ready[x.id]) ?? group[0];
    return [{ v, label: versionName(v), count: group.length, posted: group.some(x => posted[x.id]), ready: group.some(x => ready[x.id]) }];
  });
  return (
    <span className="flex flex-wrap gap-1">
      {chips.map(({ v, label, count, posted: isPosted, ready: isReady }) => {
        const state = isPosted ? 'posted' : isReady ? 'ready' : '';
        const here = takes ? playing === v.id : versions.some(x => x.group === v.group && x.id === playing);
        return (
          <span key={v.id} role="button" tabIndex={0} title={`${v.name}${count > 1 ? ` · ${count} takes` : ''}${state ? ` · ${state === 'posted' ? 'posted' : 'ready to post'}` : ''}`}
            onClick={e => { e.stopPropagation(); onPlay(v.id); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onPlay(v.id); } }}
            className={cn(chip, 'cursor-pointer normal-case tracking-normal',
              state === 'posted' ? 'border-sky-800 text-sky-300' : state === 'ready' ? 'border-emerald-800 text-emerald-300' : 'border-zinc-800 text-zinc-400 hover:text-white',
              here && 'ring-1 ring-brand-orange')}>
            {state ? <CheckCircle2 className="w-3 h-3" aria-hidden /> : <Circle className="w-3 h-3" aria-hidden />}
            {label}
            {count > 1 && <span className="text-zinc-500">×{count}</span>}
            <span className="sr-only">{state === 'posted' ? ', posted' : state === 'ready' ? ', ready to post' : ''}</span>
          </span>
        );
      })}
    </span>
  );
}

/** Sends one file straight to Google; the Worker only opens the upload. */
async function uploadDraft(file: File, group: string, onProgress: (f: number) => void) {
  const type = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4');
  const { uploadUrl } = await postJson<{ uploadUrl: string }>('vdraft-upload', { name: file.name, size: file.size, type, group });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', type);
    xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Drive upload of ${file.name} failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error(`Drive upload of ${file.name} failed (network)`));
    xhr.send(file);
  });
}

/** Closes a V- issue as done, after asking. True when it closed. */
async function closeAsDone(ref: string, title: string): Promise<boolean> {
  if (!confirm(`Close ${ref} "${title}" as done?`)) return false;
  await postJson('vissue-save', { number: ref, state: 'closed', reason: 'completed' });
  return true;
}

const readyChip = cn(chip, 'border-emerald-700 text-emerald-300 bg-emerald-950/40');
const postedChip = cn(chip, 'border-sky-700 text-sky-300 bg-sky-950/40');

// ---------- Drafts ----------

function Player({ draft, versions, onPlay, allReady, allPosted, issues, ready, posted, onClose, onNewIssue, onIssue, onTrashed, onGone, onChanged }: {
  draft: Draft; issues: Array<{ ref: string; title: string }>; onClose: () => void; onNewIssue: () => void; onIssue: (ref: string) => void; onTrashed: () => void;
  /** When it was marked ready for posting, if it was. */
  ready: number | undefined;
  /** Every version of this piece (this one included), and how to switch to one. */
  versions: Draft[]; onPlay: (id: string) => void; allReady: DraftList['ready']; allPosted: NonNullable<DraftList['posted']>;
  /** When it was marked posted, and where, if it was. */
  posted: { at: number; url?: string } | undefined;
  /** Something about the draft or its issues changed: ask for the list again. */
  onChanged: () => void;
  /** The file didn't play (trashed or moved since the list loaded): ask for the list again. */
  onGone: () => void;
}) {
  const [error, setError] = useState('');
  async function trash() {
    if (!confirm(`Move "${draft.name}" to the Drive trash? Drive keeps it there for 30 days.`)) return;
    try { await postJson('vdraft-trash', { id: draft.id }); onTrashed(); } catch (e) { setError(errorText(e)); }
  }
  const [busy, setBusy] = useState(false);
  async function mark(on: boolean) {
    setBusy(true); setError('');
    try { await postJson('vdraft-ready', { id: draft.id, ready: on }); onChanged(); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  }
  async function markPosted(on: boolean) {
    setBusy(true); setError('');
    try { await postJson('vdraft-posted', { id: draft.id, posted: on }); onChanged(); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  }
  async function close(i: { ref: string; title: string }) {
    setError('');
    try { if (await closeAsDone(i.ref, i.title)) onChanged(); } catch (e) { setError(errorText(e)); }
  }
  const tall = (draft.height ?? 0) > (draft.width ?? 0);
  return (
    <div className="border border-zinc-800 bg-zinc-950/60 p-4 mb-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
        <h3 className="text-zinc-100 font-medium break-all">{draft.name}</h3>
        {draft.group && <span className={cn(chip, 'border-zinc-800 text-zinc-400')}>{draft.group}</span>}
        {ready && <span className={readyChip}><CheckCircle2 className="w-3 h-3" aria-hidden /> Ready to post</span>}
        {posted && (posted.url
          ? <a href={posted.url} target="_blank" rel="noreferrer" className={cn(postedChip, 'hover:text-white')}><Send className="w-3 h-3" aria-hidden /> Posted {ago(iso(posted.at))} <ExternalLink className="w-3 h-3" aria-hidden /></a>
          : <span className={postedChip}><Send className="w-3 h-3" aria-hidden /> Posted {ago(iso(posted.at))}</span>)}
        <span className="font-mono text-[11px] text-zinc-500">
          {[secs(draft.durationMs), draft.width && `${draft.width}×${draft.height}`, mb(draft.size), `changed ${ago(draft.modified)}`].filter(Boolean).join(' · ')}
        </span>
        <span className="flex-grow" />
        {versions.length > 1 && <VersionChips versions={versions} playing={draft.id} ready={allReady} posted={allPosted} onPlay={onPlay} takes />}
        <button type="button" onClick={onClose} aria-label="Close the player" className="p-1 text-zinc-500 hover:text-white"><X className="w-4 h-4" aria-hidden /></button>
      </div>
      <video key={draft.id} controls autoPlay playsInline preload="metadata"
        onError={() => { setError('This draft didn\'t play: it may have been moved to the trash or out of the folder since the list loaded. Checking the folder again…'); onGone(); }}
        src={`/api/dev/vdraft-file?id=${encodeURIComponent(draft.id)}`}
        poster={draft.hasThumbnail ? thumbUrl(draft) : undefined}
        className={cn('bg-black mx-auto block', tall ? 'max-h-[75vh] w-auto' : 'w-full max-h-[75vh]')} />
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {posted ? (
          <button type="button" disabled={busy} onClick={() => markPosted(false)} title="Back to the drafts"
            className={cn(ghostButton, 'py-1.5 inline-flex items-center gap-1.5 border-sky-800 text-sky-300')}>
            <Send className="w-3.5 h-3.5" aria-hidden /> Posted · undo
          </button>
        ) : ready ? (
          <button type="button" disabled={busy} onClick={() => mark(false)} title={`Marked ready ${ago(iso(ready))}`}
            className={cn(ghostButton, 'py-1.5 inline-flex items-center gap-1.5 border-emerald-800 text-emerald-300')}>
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Ready to post · undo
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => mark(true)} className={cn(button, 'py-1.5 inline-flex items-center gap-1.5')}>
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Mark ready to post
          </button>
        )}
        {!posted && (
          <button type="button" disabled={busy} onClick={() => markPosted(true)} title="Moves it to the Posted view"
            className={cn(ghostButton, 'py-1.5 inline-flex items-center gap-1.5')}>
            <Send className="w-3.5 h-3.5" aria-hidden /> Mark posted
          </button>
        )}
        <button type="button" onClick={onNewIssue} className={cn(ghostButton, 'py-1.5 inline-flex items-center gap-1.5')}><Plus className="w-3.5 h-3.5" aria-hidden /> Issue for this draft</button>
        {!posted && <TikTokButton key={draft.id} draft={draft.id} />}
        <a href={draft.driveUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-zinc-400 hover:text-white">
          Open in Drive <ExternalLink className="w-3 h-3" aria-hidden />
        </a>
        {issues.map(i => (
          <span key={i.ref} className="inline-flex items-stretch">
            <button type="button" onClick={() => onIssue(i.ref)} className={cn(chip, 'border-emerald-900 text-emerald-400 hover:bg-emerald-950/40 normal-case tracking-normal')}>
              <CircleDot className="w-3 h-3" aria-hidden /> {i.ref} {i.title}
            </button>
            <button type="button" onClick={() => close(i)} aria-label={`Close ${i.ref} as done`} title={`Close ${i.ref} as done`}
              className={cn(chip, 'border-l-0 border-emerald-900 text-zinc-400 hover:text-violet-300 hover:bg-violet-950/40')}>
              <CheckCircle2 className="w-3 h-3" aria-hidden /> Close
            </button>
          </span>
        ))}
        <span className="flex-grow" />
        <button type="button" onClick={trash} aria-label={`Move ${draft.name} to the Drive trash`} className="p-2 text-zinc-500 hover:text-red-400"><Trash2 className="w-4 h-4" aria-hidden /></button>
      </div>
      {error && <p className="mt-2 font-mono text-xs text-red-400">{error}</p>}
    </div>
  );
}

function Uploader({ groups, onDone }: { groups: string[]; onDone: () => void }) {
  const [group, setGroup] = useState(groups[0] ?? '');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  async function send(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    try {
      for (const [i, f] of [...files].entries()) {
        await uploadDraft(f, group, p => setStatus(`Uploading ${f.name}${files.length > 1 ? ` (${i + 1}/${files.length})` : ''}: ${Math.round(p * 100)}%`));
      }
      setStatus('Uploaded. Drive takes a minute or two to make the preview.');
      onDone();
    } catch (e) { setError(errorText(e)); setStatus(''); }
    if (ref.current) ref.current.value = '';
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select value={group} onChange={e => setGroup(e.target.value)} aria-label="Upload into" className={cn(input, 'w-auto py-1.5')}>
        {groups.map(g => <option key={g} value={g}>{g}</option>)}
        <option value="">(top of the folder)</option>
      </select>
      <input ref={ref} type="file" accept="video/*,.mov,.mp4,.m4v,.webm" multiple className="hidden" onChange={e => send(e.target.files)} />
      <button type="button" disabled={Boolean(status) && !status.startsWith('Uploaded')} onClick={() => ref.current?.click()}
        className={cn(button, 'py-1.5 inline-flex items-center gap-1.5')}><Upload className="w-3.5 h-3.5" aria-hidden /> Upload</button>
      {status && <span className="font-mono text-[11px] text-zinc-400">{status}</span>}
      {error && <span className="font-mono text-[11px] text-red-400">{error}</span>}
    </div>
  );
}

// ---------- Earlier posts ----------
// What went out on YouTube or Instagram that no draft here is marked posted with: older posts, from before Mark posted, or
// made outside the drafts folder. Read from the YouTube and Instagram tabs' own answers, so it's a backlog, not a second record.

interface EarlierPost { url: string; where: 'YouTube' | 'Instagram'; kind: string; title: string; published: string; thumbnail: string | null }

function EarlierPosts({ posted }: { posted: NonNullable<DraftList['posted']> }) {
  const [posts, setPosts] = useState<EarlierPost[] | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    let gone = false;
    const yt = read<{ videos: Array<{ url: string; title: string; privacy: string; published: string; duration: string; thumbnail: string }> }>('youtube-overview', () => true)
      .then(r => r.videos.filter(v => v.privacy === 'public').map((v): EarlierPost => ({
        url: v.url, where: 'YouTube', kind: /#shorts/i.test(v.title) ? 'Short' : 'Video', title: v.title.replace(/\s*#shorts\b/i, ''), published: v.published, thumbnail: v.thumbnail || null,
      })));
    const ig = read<{ posts: Array<{ url: string; type: string; reel: boolean; caption: string; published: string; thumbnail: string | null }> }>('instagram-overview', () => true)
      .then(r => r.posts.map((p): EarlierPost => ({
        url: p.url, where: 'Instagram', kind: p.reel ? 'Reel' : p.type === 'carousel' ? 'Carousel' : 'Post', title: p.caption.split('\n')[0] || '(no caption)', published: p.published, thumbnail: p.thumbnail,
      })));
    Promise.allSettled([yt, ig]).then(([a, b]) => {
      if (gone) return;
      const failed = [a.status === 'rejected' && 'YouTube', b.status === 'rejected' && 'Instagram'].filter(Boolean);
      setNote(failed.length ? `${failed.join(' and ')} didn't answer, so its posts are missing here.` : '');
      setPosts([...(a.status === 'fulfilled' ? a.value : []), ...(b.status === 'fulfilled' ? b.value : [])]);
    });
    return () => { gone = true; };
  }, []);
  const id = (u: string) => /(?:v=|youtu\.be\/|\/(?:reel|p)\/)([\w-]+)/.exec(u)?.[1] ?? u;
  const marked = new Set(Object.values(posted).flatMap(p => (p.url ? [id(p.url)] : [])));
  const earlier = (posts ?? []).filter(p => !marked.has(id(p.url))).sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  return (
    <div className="mt-8">
      <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 mb-1">Earlier posts{posts && ` (${earlier.length})`}</h3>
      <p className="text-xs text-zinc-500 mb-3">Out on YouTube or Instagram with no draft here marked posted with them.</p>
      {note && <p className="mb-2 font-mono text-xs text-amber-400">{note}</p>}
      {!posts ? <p className="text-sm text-zinc-500">Loading…</p> : !earlier.length ? <p className="text-sm text-zinc-500">None.</p> : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {earlier.map(p => (
            <li key={p.url} className="border border-zinc-800 hover:border-zinc-600 transition-colors">
              <a href={p.url} target="_blank" rel="noreferrer" className="block">
                <span className="relative block aspect-video bg-zinc-900 overflow-hidden">
                  {p.thumbnail
                    ? <img src={p.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                    : <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] text-zinc-600">No preview</span>}
                </span>
                <span className="block px-2 pt-2 pb-2">
                  <span className="block text-xs text-zinc-200 truncate" title={p.title}>{p.title}</span>
                  <span className="flex items-center gap-2 mt-1.5">
                    <span className={cn(chip, 'normal-case tracking-normal border-sky-800 text-sky-300')}><Send className="w-3 h-3" aria-hidden /> {p.where} {p.kind}</span>
                    <span className="font-mono text-[10px] text-zinc-500">{ago(p.published)}</span>
                    <ExternalLink className="ml-auto w-3 h-3 text-zinc-500" aria-hidden />
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Drafts({ data, error, reload, playing, onPlay, onNewIssue, onIssue }: {
  data: DraftList | null; error: string; reload: () => void; playing: string; onPlay: (id: string) => void;
  onNewIssue: (d: Draft) => void; onIssue: (ref: string) => void;
}) {
  const [group, setGroup] = useState('*');
  const [readyOnly, setReadyOnly] = useState(false);
  const [view, setView] = useState<'drafts' | 'posted'>('drafts');
  const posted = data?.posted ?? {};
  const ready = data?.ready ?? {};
  // One card per piece. A piece moves to Posted once each format of it (Reel, Short, …) has a posted take.
  const pieces = data ? piecesOf(data.drafts, data.issues) : [];
  const allPosted = (p: Piece) => piecePosted(p.versions, posted);
  const isReady = (p: Piece) => p.versions.some(v => ready[v.id] && !posted[v.id]);
  const inView = pieces.filter(p => allPosted(p) === (view === 'posted'));
  const postedCount = pieces.filter(allPosted).length;
  const readyCount = pieces.filter(p => !allPosted(p) && isReady(p)).length;
  const readyOn = readyOnly && view === 'drafts';
  const lastPosted = (p: Piece) => Math.max(...p.versions.map(v => posted[v.id]?.at ?? 0));
  const shown = inView.filter(p => (group === '*' || p.versions.some(v => v.group === group)) && (!readyOn || isReady(p)))
    .sort((a, b) => view === 'posted' ? lastPosted(b) - lastPosted(a) : 0)
    // The card shows the version for the group picked, else the default one (YouTube first).
    .map(p => ({ ...p, cover: (group === '*' ? undefined : p.versions.find(v => v.group === group)) ?? p.versions[0] }));
  const usedGroups = [...new Set(inView.flatMap(p => p.versions.map(v => v.group)))].sort();
  const current = data?.drafts.find(d => d.id === playing);
  const currentPiece = current ? pieces.find(p => p.versions.includes(current)) : undefined;
  return (
    <section className="mb-12">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <div>
          <h2 className="font-display font-bold text-xl text-white tracking-wide flex items-center gap-2">
            <Film className="w-5 h-5 text-brand-orange" aria-hidden /> Draft videos{data && <span className="text-zinc-500 font-normal"> · {pieces.length - postedCount}</span>}
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            From the private Drive folder{data && <> <a href={data.folderUrl} target="_blank" rel="noreferrer" className="text-zinc-300 hover:text-white underline">SpaceKidLabs draft videos</a></>}.
            {' '}Subfolders are groups. Nothing here is public.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data && <Uploader groups={data.groups} onDone={reload} />}
          <button type="button" onClick={reload} aria-label="Reload the drafts" className="p-2 text-zinc-500 hover:text-white"><RefreshCw className="w-4 h-4" aria-hidden /></button>
        </div>
      </div>
      {current && data && (
        <Player draft={current} versions={currentPiece?.versions ?? [current]} onPlay={onPlay} allReady={ready} allPosted={posted} issues={data.issues[current.id] ?? []} ready={data.ready[current.id]} posted={posted[current.id]} onClose={() => onPlay('')} onNewIssue={() => onNewIssue(current)} onIssue={onIssue}
          onTrashed={() => { onPlay(''); reload(); }} onGone={reload} onChanged={reload} />
      )}
      {playing && data && !current && <p className="mb-4 font-mono text-xs text-amber-400">That draft is not in the folder any more.</p>}
      {data && (
        <div role="group" aria-label="Drafts or posted" className="flex flex-wrap gap-1 mb-2">
          <button type="button" aria-pressed={view === 'drafts'} onClick={() => setView('drafts')} className={toggle(view === 'drafts')}>
            Drafts ({pieces.length - postedCount})
          </button>
          <button type="button" aria-pressed={view === 'posted'} onClick={() => setView('posted')} className={toggle(view === 'posted')}>
            Posted ({postedCount})
          </button>
        </div>
      )}
      {(usedGroups.length > 1 || (readyCount > 0 && view === 'drafts')) && (
        <div className="flex flex-wrap gap-1 mb-4">
          {usedGroups.length > 1 && (
            <div role="group" aria-label="Group" className="flex flex-wrap gap-1">
              {['*', ...usedGroups].map(g => (
                <button key={g || 'top'} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} className={toggle(group === g)}>
                  {g === '*' ? 'All' : g || 'Top'}
                </button>
              ))}
            </div>
          )}
          {view === 'drafts' && <>
            <span className="w-3" />
            <button type="button" aria-pressed={readyOnly} onClick={() => setReadyOnly(!readyOnly)} className={toggle(readyOnly)}>
              Ready to post ({readyCount})
            </button>
          </>}
        </div>
      )}
      {error ? <p className="font-mono text-xs text-red-400">{error}</p>
        : !data ? <p className="text-sm text-zinc-500">Loading…</p>
        : !shown.length ? (
          <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">
            {view === 'posted' ? 'No draft here is marked posted yet. Open a draft that went out and press Mark posted.'
              : readyOn ? 'No draft here is marked ready to post yet. Open one and press Mark ready to post.' : 'No draft videos yet. Upload one here, or ask Claude to upload one from the Mac.'}
          </p>
        ) : (
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {shown.map(({ key, versions, cover: d }) => {
              const open = [...new Map(versions.flatMap(v => data.issues[v.id] ?? []).map(i => [i.ref, i])).values()];
              const here = versions.some(v => v.id === playing);
              return (
                <li key={key} className={cn('border transition-colors', here ? 'border-brand-orange' : 'border-zinc-800 hover:border-zinc-600')}>
                  <button type="button" onClick={() => onPlay(d.id)} aria-label={`Play ${d.name}`} className="group block w-full text-left">
                    <span className="relative block aspect-video bg-zinc-900 overflow-hidden">
                      {d.hasThumbnail
                        ? <img src={thumbUrl(d)} alt="" loading="lazy" className="w-full h-full object-contain" />
                        : <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] text-zinc-600">Drive is making the preview…</span>}
                      <Play className="absolute inset-0 m-auto w-8 h-8 text-white/80 opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden />
                      {d.durationMs && <span className="absolute bottom-1 right-1 px-1 bg-black/80 font-mono text-[10px] text-zinc-200">{secs(d.durationMs)}</span>}
                    </span>
                    <span className="block px-2 pt-2">
                      <span className="block text-xs text-zinc-200 truncate" title={d.name}>{d.name}</span>
                      <span className="flex items-center gap-2 mt-1 font-mono text-[10px] text-zinc-500">
                        <span>{ago(d.modified)}</span>
                        {open.length > 0 && <span className="ml-auto text-emerald-400">{open.map(i => i.ref).join(' ')}</span>}
                      </span>
                    </span>
                  </button>
                  <div className="px-2 pt-1.5 pb-2">
                    <VersionChips versions={versions} playing={playing} ready={ready} posted={posted} onPlay={onPlay} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      {view === 'posted' && data && <EarlierPosts posted={posted} />}
    </section>
  );
}

// ---------- Issues ----------

function LabelPicker({ all, value, onChange }: { all: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [extra, setExtra] = useState('');
  const options = [...new Set([...all, ...value])];
  return (
    <div className="flex flex-wrap items-center gap-1">
      {options.map(l => (
        <button key={l} type="button" aria-pressed={value.includes(l)} onClick={() => onChange(value.includes(l) ? value.filter(x => x !== l) : [...value, l])}
          className={cn(chip, value.includes(l) ? 'border-brand-orange text-brand-orange bg-brand-orange/10' : 'border-zinc-800 text-zinc-500 hover:text-white')}>{l}</button>
      ))}
      <input value={extra} onChange={e => setExtra(e.target.value)} placeholder="+ label" aria-label="Another label"
        onKeyDown={e => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const l = extra.trim().toLowerCase();
          if (l && !value.includes(l)) onChange([...value, l]);
          setExtra('');
        }}
        className="w-24 bg-transparent border-b border-zinc-800 px-1 py-0.5 font-mono text-[11px] text-zinc-300 focus:outline-none focus:border-zinc-500" />
    </div>
  );
}

function LinkAdder({ drafts, onAdd }: { drafts: Draft[]; onAdd: (l: VLink) => void }) {
  const [kind, setKind] = useState<LinkKind>('draft');
  const [id, setId] = useState('');
  const [text, setText] = useState('');
  function add() {
    const draft = kind === 'draft' ? drafts.find(d => d.id === id) : null;
    if (!id.trim()) return;
    onAdd({ kind, id: id.trim(), label: text.trim() || draft?.name || '' });
    setId(''); setText('');
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select value={kind} onChange={e => { setKind(e.target.value as LinkKind); setId(''); }} aria-label="Link to" className={cn(input, 'w-auto py-1.5')}>
        {(Object.keys(LINK_NAMES) as LinkKind[]).map(k => <option key={k} value={k}>{LINK_NAMES[k]}</option>)}
      </select>
      {kind === 'draft' ? (
        <select value={id} onChange={e => setId(e.target.value)} aria-label="Draft video" className={cn(input, 'w-auto max-w-xs py-1.5')}>
          <option value="">Pick a draft…</option>
          {drafts.map(d => <option key={d.id} value={d.id}>{d.group ? `${d.group} / ` : ''}{d.name}</option>)}
        </select>
      ) : (
        <input value={id} onChange={e => setId(e.target.value)} aria-label="Id or link"
          placeholder={kind === 'url' ? 'https://…' : kind === 'youtube' ? 'Video id or link' : 'Id'} className={cn(input, 'w-48 py-1.5')} />
      )}
      {kind !== 'draft' && <input value={text} onChange={e => setText(e.target.value)} aria-label="Name" placeholder="Name (optional)" className={cn(input, 'w-40 py-1.5')} />}
      <button type="button" onClick={add} disabled={!id.trim()} className={cn(ghostButton, 'py-1.5')}>Add link</button>
    </div>
  );
}

function LinkChips({ links, onRemove, ready = {} }: { links: VLink[]; onRemove?: (l: VLink) => void; ready?: Record<string, number> }) {
  if (!links.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {links.map(l => {
        const href = linkHref(l);
        const name = `${LINK_NAMES[l.kind]}: ${l.label || l.id}`;
        return (
          <span key={`${l.kind}:${l.id}`} className={cn(chip, 'border-zinc-800 text-zinc-300 normal-case tracking-normal')}>
            {l.kind === 'draft' && ready[l.id] && <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-label="Ready to post" />}
            {href ? <a href={href} target={href.startsWith('#') ? undefined : '_blank'} rel="noreferrer" className="hover:text-white">{name}</a> : name}
            {onRemove && <button type="button" onClick={() => onRemove(l)} aria-label={`Remove the link ${name}`} className="text-zinc-600 hover:text-red-400"><X className="w-3 h-3" aria-hidden /></button>}
          </span>
        );
      })}
    </div>
  );
}

function NewIssue({ labels, drafts, preset, onDone, onCancel }: {
  labels: string[]; drafts: Draft[]; preset: Draft | null; onDone: (ref: string) => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState(preset ? `Review ${preset.name}` : '');
  const [body, setBody] = useState('');
  const [picked, setPicked] = useState<string[]>(preset ? ['video'] : []);
  const [links, setLinks] = useState<VLink[]>(preset ? [{ kind: 'draft', id: preset.id, label: preset.name }] : []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { issue } = await postJson<{ issue: VIssue }>('vissue-save', { title, body, labels: picked, links });
      onDone(issue.ref);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="border border-zinc-800 bg-zinc-950/40 p-4 space-y-3 mb-4">
      <Field name="Title"><input value={title} onChange={e => setTitle(e.target.value)} required maxLength={200} className={input} autoFocus /></Field>
      <Field name="Text"><textarea value={body} onChange={e => setBody(e.target.value)} rows={4} className={input} /></Field>
      <LabelPicker all={labels} value={picked} onChange={setPicked} />
      <LinkChips links={links} onRemove={l => setLinks(links.filter(x => x !== l))} />
      <LinkAdder drafts={drafts} onAdd={l => setLinks([...links.filter(x => !(x.kind === l.kind && x.id === l.id)), l])} />
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy || !title.trim()} className={cn(button, 'py-2')}>Open issue</button>
        <button type="button" onClick={onCancel} className={cn(ghostButton, 'py-2')}>Cancel</button>
        {error && <span className="font-mono text-xs text-red-400">{error}</span>}
      </div>
    </form>
  );
}

function IssueDetail({ ref_, labels, drafts, ready, onBack, onChanged }: {
  ref_: string; labels: string[]; drafts: Draft[]; ready: Record<string, number>; onBack: () => void; onChanged: () => void;
}) {
  const [data, setData] = useState<{ issue: VIssue; comments: VComment[] } | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api<{ issue: VIssue; comments: VComment[] }>(`vissue?number=${encodeURIComponent(ref_)}`)
    .then(r => { setData(r); setError(''); }).catch(e => setError(errorText(e)));
  useEffect(() => { setData(null); setEditing(false); load(); }, [ref_]);

  async function save(patch: Record<string, unknown>) {
    if (!data) return;
    setBusy(true); setError('');
    try {
      const { issue } = await postJson<{ issue: VIssue }>('vissue-save', { number: data.issue.number, ...patch });
      setData({ ...data, issue });
      setEditing(false);
      onChanged();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  }
  async function addComment(close?: 'completed' | 'not_planned') {
    if (!data) return;
    setBusy(true); setError('');
    try {
      if (comment.trim()) await postJson('vissue-comment', { number: data.issue.number, body: comment });
      setComment('');
      if (close) await postJson('vissue-save', { number: data.issue.number, state: 'closed', reason: close });
      await load();
      onChanged();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  }

  if (error && !data) return <div><button type="button" onClick={onBack} className="mb-3 font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">← All video issues</button><p className="font-mono text-xs text-red-400">{error}</p></div>;
  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;
  const i = data.issue;
  return (
    <div>
      <button type="button" onClick={onBack} className="mb-3 font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">← All video issues</button>
      <div className="border border-zinc-800 bg-zinc-950/40 p-4 md:p-5">
        {editing ? (
          <div className="space-y-3">
            <Field name="Title"><input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} className={input} /></Field>
            <Field name="Text"><textarea value={body} onChange={e => setBody(e.target.value)} rows={8} className={input} /></Field>
            <div className="flex gap-2">
              <button type="button" disabled={busy || !title.trim()} onClick={() => save({ title, body })} className={cn(button, 'py-2')}>Save</button>
              <button type="button" onClick={() => setEditing(false)} className={cn(ghostButton, 'py-2')}>Cancel</button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start gap-3">
              <h3 className="text-lg text-zinc-100 font-medium break-words flex-1 min-w-0">
                <span className="font-mono text-zinc-500 mr-2">{i.ref}</span>{i.title}
              </h3>
              <span className={cn(chip, i.state === 'open' ? 'border-emerald-800 text-emerald-400' : i.reason === 'not_planned' ? 'border-zinc-700 text-zinc-400' : 'border-violet-800 text-violet-300')}>
                {i.state === 'open' ? <CircleDot className="w-3 h-3" aria-hidden /> : i.reason === 'not_planned' ? <CircleSlash className="w-3 h-3" aria-hidden /> : <CheckCircle2 className="w-3 h-3" aria-hidden />}
                {i.state === 'open' ? 'Open' : i.reason === 'not_planned' ? 'Not planned' : 'Done'}
              </span>
              <button type="button" onClick={() => { setTitle(i.title); setBody(i.body); setEditing(true); }} className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">Edit</button>
            </div>
            <p className="mt-1 font-mono text-[11px] text-zinc-500">
              Opened {ago(iso(i.created))} {i.source === 'chat' ? 'by Claude' : 'on /dev'}{i.closed ? ` · closed ${ago(iso(i.closed))}` : ''}
            </p>
            {i.body ? <p className="mt-4 text-sm text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">{i.body}</p>
              : <p className="mt-4 text-sm text-zinc-600">No text.</p>}
          </>
        )}
        <div className="mt-5 space-y-3 border-t border-zinc-900 pt-4">
          <LabelPicker all={labels} value={i.labels} onChange={v => save({ labels: v })} />
          <LinkChips links={i.links} ready={ready} onRemove={l => save({ links: i.links.filter(x => x !== l) })} />
          <LinkAdder drafts={drafts} onAdd={l => save({ addLinks: [l] })} />
        </div>
      </div>

      <ul className="mt-4 space-y-3">
        {data.comments.map(c => (
          <li key={c.id} className="border border-zinc-800">
            <p className="px-4 py-2 border-b border-zinc-900 font-mono text-[11px] text-zinc-500">
              {c.source === 'chat' ? 'Claude' : 'You'} · <span title={new Date(c.created).toLocaleString()}>{ago(iso(c.created))}</span>
            </p>
            <p className="px-4 py-3 text-sm text-zinc-300 whitespace-pre-wrap break-words">{c.body}</p>
          </li>
        ))}
      </ul>
      <div className="mt-4 space-y-2">
        <textarea value={comment} onChange={e => setComment(e.target.value)} rows={3} placeholder="Add a comment…" aria-label="Comment" className={input} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy || !comment.trim()} onClick={() => addComment()} className={cn(button, 'py-2 inline-flex items-center gap-1.5')}>
            <MessageSquare className="w-3.5 h-3.5" aria-hidden /> Comment
          </button>
          {i.state === 'open' ? (
            <>
              <button type="button" disabled={busy} onClick={() => addComment('completed')} className={cn(ghostButton, 'py-2 inline-flex items-center gap-1.5')}>
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Close{comment.trim() ? ' with comment' : ' as done'}
              </button>
              <button type="button" disabled={busy} onClick={() => addComment('not_planned')} className={cn(ghostButton, 'py-2')}>Not planned</button>
            </>
          ) : (
            <button type="button" disabled={busy} onClick={() => save({ state: 'open' })} className={cn(ghostButton, 'py-2')}>Reopen</button>
          )}
          {error && <span className="font-mono text-xs text-red-400">{error}</span>}
        </div>
      </div>
    </div>
  );
}

function Issues({ open, drafts, ready, newFor, onOpen, onNew, onClearNew, onChanged }: {
  open: string; drafts: Draft[]; ready: Record<string, number>; newFor: Draft | null | 'blank'; onOpen: (ref: string) => void; onNew: () => void; onClearNew: () => void; onChanged: () => void;
}) {
  const [state, setState] = useState<'open' | 'closed'>('open');
  const [labelFilter, setLabelFilter] = useState('');
  const [data, setData] = useState<IssueList | null>(() => lastAnswer<IssueList>('vissues?state=open'));
  const [error, setError] = useState('');
  const load = () => read<IssueList>(`vissues?state=${state}`, () => true).then(r => { setData(r); setError(''); }).catch(e => setError(errorText(e)));
  useEffect(() => { setData(lastAnswer<IssueList>(`vissues?state=${state}`)); load(); }, [state]);
  const changed = () => { load(); onChanged(); };
  const labels = data?.labels ?? ['video', 'promo', 'reel', 'story'];
  const shown = data?.issues.filter(i => !labelFilter || i.labels.includes(labelFilter)) ?? [];
  const byId = new Map(drafts.map(d => [d.id, d]));

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <div>
          <h2 className="font-display font-bold text-xl text-white tracking-wide">
            Video &amp; promo issues{data && data.counts.open > 0 && <span className="text-zinc-500 font-normal"> · {data.counts.open} open</span>}
          </h2>
          <p className="mt-1 text-xs text-zinc-500">Numbered V-1, V-2…, kept apart from the GitHub issues in the Issues tab. Claude has its own tools for them.</p>
        </div>
        {!open && !newFor && <button type="button" onClick={onNew} className={cn(button, 'py-2 inline-flex items-center gap-1.5')}><Plus className="w-3.5 h-3.5" aria-hidden /> New issue</button>}
      </div>
      {open ? <IssueDetail ref_={open} labels={labels} drafts={drafts} ready={ready} onBack={() => onOpen('')} onChanged={changed} /> : (
        <>
          {newFor && <NewIssue labels={labels} drafts={drafts} preset={newFor === 'blank' ? null : newFor} onCancel={onClearNew}
            onDone={ref => { onClearNew(); changed(); onOpen(ref); }} />}
          <div className="flex flex-wrap items-center gap-1 mb-3">
            {(['open', 'closed'] as const).map(s => (
              <button key={s} type="button" aria-pressed={state === s} onClick={() => setState(s)} className={toggle(state === s)}>
                {s} {data ? `(${data.counts[s]})` : ''}
              </button>
            ))}
            <span className="w-3" />
            {labels.map(l => (
              <button key={l} type="button" aria-pressed={labelFilter === l} onClick={() => setLabelFilter(labelFilter === l ? '' : l)}
                className={cn(chip, labelFilter === l ? 'border-brand-orange text-brand-orange' : 'border-zinc-800 text-zinc-500 hover:text-white')}>{l}</button>
            ))}
          </div>
          {error ? <p className="font-mono text-xs text-red-400">{error}</p>
            : !data ? <p className="text-sm text-zinc-500">Loading…</p>
            : !shown.length ? (
              <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">
                {state === 'open' ? 'No open video or promo issues.' : 'Nothing closed yet.'}
              </p>
            ) : (
              <ul className="border border-zinc-800 divide-y divide-zinc-900">
                {shown.map(i => (
                  <li key={i.number} className="flex items-stretch hover:bg-zinc-950/60">
                    <button type="button" onClick={() => onOpen(i.ref)} className="flex-1 min-w-0 text-left px-4 py-3 flex items-start gap-3">
                      {i.state === 'open' ? <CircleDot className="w-4 h-4 mt-0.5 text-emerald-400 shrink-0" aria-hidden />
                        : i.reason === 'not_planned' ? <CircleSlash className="w-4 h-4 mt-0.5 text-zinc-500 shrink-0" aria-hidden />
                        : <CheckCircle2 className="w-4 h-4 mt-0.5 text-violet-400 shrink-0" aria-hidden />}
                      <span className="flex-1 min-w-0">
                        <span className="text-sm text-zinc-100 break-words"><span className="font-mono text-zinc-500 mr-2">{i.ref}</span>{i.title}</span>
                        <span className="flex flex-wrap items-center gap-1.5 mt-1">
                          {i.labels.map(l => <span key={l} className={cn(chip, 'border-zinc-800 text-zinc-400')}>{l}</span>)}
                          {i.links.filter(l => l.kind === 'draft').map(l => (
                            <span key={l.id} className={cn('inline-flex items-center gap-1 font-mono text-[10px]', ready[l.id] ? 'text-emerald-400' : 'text-zinc-500')}>
                              {ready[l.id] ? <CheckCircle2 className="w-3 h-3" aria-label="Ready to post" /> : <Film className="w-3 h-3" aria-hidden />}{byId.get(l.id)?.name ?? l.label ?? 'draft'}
                            </span>
                          ))}
                          <span className="font-mono text-[10px] text-zinc-600">updated {ago(iso(i.updated))}</span>
                        </span>
                      </span>
                      {i.comments > 0 && <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500"><MessageSquare className="w-3.5 h-3.5" aria-hidden />{i.comments}</span>}
                    </button>
                    {i.state === 'open' && (
                      <button type="button" aria-label={`Close ${i.ref} as done`} title="Close as done"
                        onClick={async () => { try { if (await closeAsDone(i.ref, i.title)) changed(); } catch (e) { setError(errorText(e)); } }}
                        className="px-3 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-widest text-zinc-500 hover:text-violet-300 border-l border-zinc-900">
                        <CheckCircle2 className="w-4 h-4" aria-hidden /> Close
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
        </>
      )}
    </section>
  );
}

// ---------- Tab ----------

export function VideosTab({ sub, onSub }: { sub: string; onSub: (sub: string) => void }) {
  // The last list shows at once (kept in this browser), then the one from Drive.
  const [drafts, setDrafts] = useState<DraftList | null>(() => lastAnswer<DraftList>('vdraft-list'));
  const [error, setError] = useState('');
  const [newFor, setNewFor] = useState<Draft | null | 'blank'>(null);
  const load = () => read<DraftList>('vdraft-list', () => true).then(r => { setDrafts(r); setError(''); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  const playing = sub.startsWith('draft:') ? sub.slice(6) : '';
  const issue = /^V-\d+$/i.test(sub) ? sub.toUpperCase() : '';
  // A draft opened from a link (e.g. Claude's) may be newer than the list: ask once more.
  const asked = useRef('');
  useEffect(() => {
    if (!playing || !drafts || drafts.drafts.some(d => d.id === playing) || asked.current === playing) return;
    asked.current = playing;
    load();
  }, [playing, drafts]);
  // Opening an issue goes to the top of the page (the address changes); the issues are below the drafts.
  useEffect(() => {
    if (!issue && !newFor) return;
    const t = setTimeout(() => document.getElementById('video-issues')?.scrollIntoView({ behavior: 'smooth' }), 50);
    return () => clearTimeout(t);
  }, [issue, newFor]);

  return (
    <div>
      <Drafts data={drafts} error={error} reload={load} playing={playing} onPlay={id => onSub(id ? `draft:${id}` : '')}
        onNewIssue={d => setNewFor(d)}
        onIssue={onSub} />
      <div id="video-issues">
        <Issues open={issue} drafts={drafts?.drafts ?? []} ready={drafts?.ready ?? {}} newFor={newFor} onOpen={onSub} onNew={() => setNewFor('blank')} onClearNew={() => setNewFor(null)}
          onChanged={load} />
      </div>
    </div>
  );
}
