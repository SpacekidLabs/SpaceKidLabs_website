import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, CalendarClock, ChevronDown, Heart, Instagram, Link2, MessageSquare, RefreshCw, Upload } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, keepAnswer, lastAnswer, postJson, read } from '../../lib/devApi';
import { useProjects } from './useProjects';
import { useMomentum, type PromoItem } from './Momentum';
import { button, errorText, Field, ghostButton, input, label } from './ui';
import { PromoSets } from './PromoSets';

/**
 * Instagram: @spacekidlabs (worker/instagram.ts). The token is the INSTAGRAM_TOKEN secret, made on the Meta app's
 * dashboard, so there is no Connect button here. The account and its numbers, every post with what it shows (which
 * ticks the ship's Instagram promo box), comments saved as ideas or issues, and drafts: Instagram has none of its own, so
 * a post waits here (files in a private Google Drive folder) until Publish or Schedule.
 */

interface Status {
  configured: boolean;
  connected: boolean;
  problem?: string;
  account?: { id: string; username: string; name: string | null; followers: number | null; posts: number | null; picture: string | null };
  token?: { host: 'facebook' | 'instagram'; expiresAt: number | null; scopes: string[] | null; insights: { ok: boolean; message?: string } };
}
interface Post {
  id: string; url: string; type: 'image' | 'video' | 'carousel'; reel: boolean; caption: string; published: string;
  likes: number | null; comments: number | null; thumbnail: string | null; numbers: Record<string, number> | null;
}
interface PostLink { postId: string; ref: string; label: string }
interface Overview {
  status: Status; at: number; posts: Post[]; links: PostLink[];
  numbers: { last28Days?: Record<string, number>; error?: string };
}
interface Comment {
  id: string; postId: string; post: string; postUrl: string; text: string; author: string; likes: number; published: string; isReply: boolean;
  threadId: string; mine: boolean; replied: boolean; saved: { kind: string; label: string; url: string } | null;
}
interface Tool { slug: string; title: string }

const nf = new Intl.NumberFormat();
const num = (n: number | null | undefined) => (n === null || n === undefined ? '–' : nf.format(n));
const day = (s: string) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const small = cn(ghostButton, 'py-1.5 px-3 text-[11px] inline-flex items-center gap-1.5');

function expiry(at: number | null | undefined): string {
  if (at === null || at === undefined) return 'Meta didn\'t say when the token expires.';
  if (at === 0) return 'The token never expires.';
  const days = Math.floor((at * 1000 - Date.now()) / 86_400_000);
  const date = new Date(at * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return days < 0 ? `The token expired on ${date}.` : `The token expires on ${date}, in ${days} day${days === 1 ? '' : 's'}.`;
}

// ---------- Connection and numbers ----------

function Connection({ status, busy, onCheck }: { status: Status | null; busy: boolean; onCheck: () => void }) {
  const a = status?.account;
  return (
    <div className="flex flex-wrap items-center gap-3 border border-zinc-800 bg-zinc-950/40 px-4 py-3">
      <Instagram className={cn('w-4 h-4', status?.connected ? 'text-emerald-400' : 'text-zinc-500')} aria-hidden />
      {!status ? <span className="text-sm text-zinc-500">{busy ? 'Asking Meta…' : ''}</span>
        : status.connected && a ? (
          <span className="text-sm text-zinc-300">
            Connected to{' '}
            <a href={`https://www.instagram.com/${a.username}/`} target="_blank" rel="noreferrer" className="font-mono text-zinc-100 hover:text-brand-orange inline-flex items-center gap-1">
              @{a.username}<ArrowUpRight className="w-3 h-3" aria-hidden />
            </a>
          </span>
        ) : <span className="text-sm text-red-400">{status.problem}</span>}
      <span className="flex-grow" />
      <button type="button" onClick={onCheck} disabled={busy} className={small}>
        <RefreshCw className={cn('w-3 h-3', busy && 'animate-spin')} aria-hidden /> Check again
      </button>
      {status?.token && (
        <div className="w-full space-y-1 font-mono text-[11px] text-zinc-500">
          <p className={status.token.expiresAt ? 'text-amber-400' : ''}>{expiry(status.token.expiresAt)}</p>
          {!status.token.insights.ok && (
            <p className="text-amber-400">
              Numbers (insights) can't be read: {status.token.insights.message ?? 'no reason given'}. Add instagram_manage_insights to the login
              configuration on the Meta app, generate a new token and put it in INSTAGRAM_TOKEN again (docs/HOSTING.md).
            </p>
          )}
          <p>API host: graph.{status.token.host}.com{status.token.scopes ? ` · permissions: ${status.token.scopes.join(', ')}` : ''}</p>
        </div>
      )}
    </div>
  );
}

function Tile({ name, value, sub }: { name: string; value: string; sub?: string }) {
  return (
    <div className="border border-zinc-900 px-4 py-3">
      <dt className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">{name}</dt>
      <dd className="mt-1 text-2xl text-white tabular-nums">{value}</dd>
      {sub && <dd className="font-mono text-[11px] text-zinc-500">{sub}</dd>}
    </div>
  );
}

function AccountNumbers({ data }: { data: Overview }) {
  const a = data.status.account;
  const m = data.numbers.last28Days;
  return (
    <section>
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Tile name="Followers" value={num(a?.followers)} sub={m?.follows_and_unfollows !== undefined ? `${nf.format(m.follows_and_unfollows)} follows and unfollows in 28 days` : undefined} />
        <Tile name="Reach, 28 days" value={num(m?.reach)} />
        <Tile name="Views, 28 days" value={num(m?.views)} />
        <Tile name="Posts" value={num(a?.posts)} sub={m?.total_interactions !== undefined ? `${nf.format(m.total_interactions)} interactions in 28 days` : undefined} />
      </dl>
      {data.numbers.error && <p className="mt-2 font-mono text-[11px] text-amber-400">Account numbers: {data.numbers.error}</p>}
    </section>
  );
}

// ---------- Posts ----------

const METRIC_NAMES: Record<string, string> = { reach: 'Reach', views: 'Views', likes: 'Likes', comments: 'Comments', saved: 'Saves', shares: 'Shares', total_interactions: 'Interactions' };

function PostCard({ post, links, promo, tools, onChange }: { key?: string; post: Post; links: PostLink[]; promo: PromoItem[]; tools: Tool[]; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [numbers, setNumbers] = useState(post.numbers);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setNumbers(post.numbers), [post]);

  async function run(path: string, data: object, ok: string) {
    setBusy(true); setMessage(null);
    try { await postJson(path, data); setMessage({ ok: true, text: ok }); onChange(); } catch (err) { setMessage({ ok: false, text: errorText(err) }); } finally { setBusy(false); }
  }
  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !numbers) {
      api<{ post: Post }>(`instagram-stats?post=${post.id}`).then(r => setNumbers(r.post.numbers)).catch(() => {});
    }
  }
  const linkable = promo.filter(p => !links.some(l => l.ref === p.ref));
  const kind = post.reel ? 'reel' : post.type;

  return (
    <li className="border border-zinc-900">
      <button type="button" onClick={toggle} aria-expanded={open} className="w-full flex items-center gap-4 p-3 text-left hover:bg-zinc-950/60">
        {post.thumbnail ? <img src={post.thumbnail} alt="" loading="lazy" className="w-16 aspect-square object-cover bg-zinc-900 shrink-0" />
          : <span className="w-16 aspect-square bg-zinc-900 shrink-0" aria-hidden />}
        <span className="min-w-0 flex-grow">
          <span className="block truncate text-zinc-100">{post.caption.split('\n')[0] || <span className="text-zinc-500">No caption</span>}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-zinc-500">
            <span className="px-1.5 py-0.5 border border-zinc-700 uppercase tracking-widest text-[9px] text-zinc-300">{kind}</span>
            <span>{day(post.published)}</span>
            <span className="inline-flex items-center gap-1"><Heart className="w-3 h-3" aria-label="Likes" /> {num(post.likes)}</span>
            <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" aria-label="Comments" /> {num(post.comments)}</span>
            {post.numbers?.reach !== undefined && <span>reach {nf.format(post.numbers.reach)}</span>}
            {links.length > 0 ? <span className="inline-flex items-center gap-1 text-zinc-400"><Link2 className="w-3 h-3" aria-hidden /> {links.map(l => l.label).join(', ')}</span>
              : <span className="text-zinc-600">not linked</span>}
          </span>
        </span>
        <ChevronDown className={cn('w-4 h-4 text-zinc-500 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-zinc-900 p-4 grid lg:grid-cols-2 gap-8">
          <div className="space-y-4 min-w-0">
            {numbers ? (
              <dl className="grid grid-cols-3 gap-2">
                {Object.entries(numbers as Record<string, number>).map(([k, v]) => (
                  <div key={k} className="border border-zinc-900 px-3 py-2">
                    <dt className="font-mono text-[9px] uppercase tracking-widest text-zinc-500">{METRIC_NAMES[k] ?? k}</dt>
                    <dd className="text-lg text-white tabular-nums">{nf.format(v)}</dd>
                  </div>
                ))}
              </dl>
            ) : <p className="font-mono text-[11px] text-zinc-500">No insights for this post (see the note at the top).</p>}
            {post.caption && <p className="text-sm text-zinc-300 whitespace-pre-wrap break-words">{post.caption}</p>}
            <a href={post.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 hover:text-white">
              Open on Instagram <ArrowUpRight className="w-3 h-3" aria-hidden />
            </a>
          </div>
          <fieldset disabled={busy} className="space-y-2 min-w-0">
            <p className={label}>Shows (ticks that ship's Instagram promo)</p>
            {links.map(l => (
              <p key={l.ref} className="flex items-center gap-3 text-sm text-zinc-300">
                <a href={l.ref} target="_blank" rel="noreferrer" className="truncate hover:text-white">{l.label}</a>
                <button type="button" className="font-mono text-[11px] text-zinc-500 hover:text-red-400" onClick={() => run('instagram-link', { post: post.id, ref: l.ref, remove: true }, 'Link removed.')}>remove</button>
              </p>
            ))}
            <select className={input} value="" aria-label="Link to" onChange={e => {
              const p = promo.find(x => x.ref === e.target.value);
              const t = tools.find(x => x.slug === e.target.value);
              if (p) run('instagram-link', { post: post.id, ref: p.ref, label: p.label }, 'Linked.');
              if (t) run('instagram-link', { post: post.id, ref: `https://spacekidlabs.com/tools/${t.slug}`, label: t.title }, 'Linked.');
            }}>
              <option value="">Link to…</option>
              <optgroup label="Ships">{linkable.map(p => <option key={p.ref} value={p.ref}>{p.label}</option>)}</optgroup>
              <optgroup label="Tools">{tools.filter(t => !links.some(l => l.ref.endsWith(`/tools/${t.slug}`))).map(t => <option key={t.slug} value={t.slug}>{t.title}</option>)}</optgroup>
            </select>
          </fieldset>
          {message && <p role="status" className={cn('lg:col-span-2 font-mono text-xs', message.ok ? 'text-emerald-400' : 'text-red-400')}>{message.text}</p>}
        </div>
      )}
    </li>
  );
}

// ---------- Comments ----------

function CommentRow({ c, repos, onSaved }: { key?: string; c: Comment; repos: string[]; onSaved: () => void }) {
  const [issue, setIssue] = useState(false);
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState('');
  const [repo, setRepo] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(data: object) {
    setBusy(true); setError('');
    try { await postJson('instagram-comment', { comment: c.id, post: c.postId, ...data }); setIssue(false); onSaved(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  function openReply() {
    // Instagram has one level of replies: a reply to a reply goes under the same comment, so name who it answers.
    if (!replying && !reply && c.isReply && c.author) setReply(`@${c.author} `);
    setReplying(r => !r); setIssue(false);
  }
  async function sendReply(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await postJson('instagram-reply', { comment: c.id, text: reply }); setReply(''); setReplying(false); onSaved(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <li className={cn('border p-4', c.isReply && 'ml-6', c.mine ? 'border-zinc-800 bg-zinc-950' : 'border-zinc-900')}>
      <p className="flex flex-wrap items-baseline gap-x-3 font-mono text-[11px] text-zinc-500">
        <span className={c.mine ? 'text-pink-400' : 'text-zinc-300'}>{c.mine ? '@spacekidlabs (you)' : c.author}</span><span>{day(c.published)}</span>
        <a href={c.postUrl} target="_blank" rel="noreferrer" className="truncate hover:text-white">{c.post}</a>
        {c.replied && <span className="text-emerald-500">Replied</span>}
      </p>
      <p className="mt-2 text-sm text-zinc-200 whitespace-pre-wrap break-words">{c.text}</p>
      {!c.mine && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={small} disabled={busy} onClick={openReply} aria-expanded={replying}><MessageSquare className="w-3 h-3" /> Reply</button>
          {c.saved ? <a href={c.saved.url} className="font-mono text-[11px] text-emerald-500 hover:text-emerald-300">Saved: {c.saved.label}</a> : (
            <>
              <button type="button" className={small} disabled={busy} onClick={() => save({ target: 'idea' })}>Save as idea</button>
              <button type="button" className={small} disabled={busy} onClick={() => { setIssue(i => !i); setReplying(false); }} aria-expanded={issue}>Make an issue</button>
            </>
          )}
        </div>
      )}
      {replying && (
        <form className="mt-3 space-y-2" onSubmit={sendReply}>
          <textarea className={cn(input, 'min-h-20')} value={reply} onChange={e => setReply(e.target.value)} maxLength={2200} aria-label="Reply" placeholder="Your reply, public on Instagram as @spacekidlabs" autoFocus required />
          <div className="flex items-center gap-2">
            <button className={cn(button, 'py-2')} disabled={busy || !reply.trim()}>{busy ? 'Sending…' : 'Send reply'}</button>
            <button type="button" className={small} onClick={() => setReplying(false)}>Cancel</button>
          </div>
        </form>
      )}
      {issue && !c.saved && (
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); save({ target: 'issue', repo, title }); }}>
          <select className={cn(input, 'w-auto')} value={repo} onChange={e => setRepo(e.target.value)} required aria-label="Project">
            <option value="">Project…</option>{repos.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
          <input className={cn(input, 'w-72')} value={title} onChange={e => setTitle(e.target.value)} placeholder="Issue title" aria-label="Issue title" required maxLength={256} />
          <button className={cn(button, 'py-2')} disabled={busy}>Create</button>
        </form>
      )}
      {error && <p className="mt-2 font-mono text-xs text-red-400">{error}</p>}
    </li>
  );
}

function Comments() {
  const [data, setData] = useState<{ comments: Comment[] } | null>(() => lastAnswer('instagram-comments'));
  const [error, setError] = useState('');
  const projects = useProjects();
  const repos = projects.data?.ok ? projects.data.items.filter(p => !p.archived && !p.fork).map(p => p.name) : [];
  const load = () => read<{ comments: Comment[] }>('instagram-comments', () => true).then(r => { setData(r); setError(''); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  return (
    <section>
      <h2 className="font-display font-bold text-xl text-white tracking-wide mb-4">Comments</h2>
      {error ? <p className="font-mono text-xs text-red-400">{error}</p>
        : !data ? <p className="text-sm text-zinc-500">Loading…</p>
        : !data.comments.length ? <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">No comments yet.</p>
        : <ul className="space-y-3">{data.comments.map(c => <CommentRow key={c.id} c={c} repos={repos} onSaved={load} />)}</ul>}
      <p className="mt-3 font-mono text-[11px] text-zinc-600">Replies go out at once, in public, as @spacekidlabs. Deleting stays in Instagram. Issues quote the comment without the name.</p>
    </section>
  );
}

// ---------- Drafts ----------

interface DraftFile { id: string; name: string; type: string; size: number; received: number; uploaded: boolean }
interface Draft {
  id: string; kind: 'reel' | 'image' | 'carousel' | 'story'; caption: string; shareToFeed: boolean; coverMs: number | null; ref: string | null; label: string | null;
  files: DraftFile[]; ready: boolean; state: 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed'; publishAt: number | null;
  mediaId: string | null; permalink: string | null; error: string | null; created: number;
}
const MAX_VIDEO = 300 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;
const ACCEPT = { reel: 'video/mp4,video/quicktime', image: 'image/jpeg', carousel: 'image/jpeg,video/mp4,video/quicktime', story: 'image/jpeg,video/mp4,video/quicktime' } as const;

function withZone(local: string): string {
  const off = -new Date(local).getTimezoneOffset();
  const p = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${local}:00${off < 0 ? '-' : '+'}${p(off / 60)}:${p(off % 60)}`;
}

/** Sends one file straight to Google Drive, going on where it stopped when the connection drops. */
async function sendFile(draft: string, upload: { file: string; url: string }, file: File, onProgress: (bytes: number) => void) {
  let start = 0;
  for (let attempt = 0; ; attempt++) {
    const status = await new Promise<number>(resolve => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', upload.url);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      if (start) xhr.setRequestHeader('Content-Range', `bytes ${start}-${file.size - 1}/${file.size}`);
      xhr.upload.onprogress = e => { if (e.loaded) attempt = 0; onProgress(start + e.loaded); };
      xhr.onload = () => resolve(xhr.status);
      xhr.onerror = () => resolve(0);
      xhr.send(start ? file.slice(start) : file);
    });
    if (status === 200 || status === 201) return;
    if (status !== 0 && status !== 308 && status < 500) throw new Error(`Google Drive refused the upload (${status})`);
    if (attempt >= 6) throw new Error('The connection kept dropping. Drop the draft and start again.');
    await new Promise(res => setTimeout(res, Math.min(30_000, 1500 * 2 ** attempt)));
    // The Worker asks Google how much arrived.
    const s = await api<{ state: string; received?: number }>(`instagram-upload?draft=${draft}&file=${upload.file}`).catch(() => null);
    if (s?.state === 'done') return;
    if (s?.state === 'ended') throw new Error('Google ended the upload. Drop the draft and start again.');
    if (s?.state === 'partial') start = s.received ?? start;
  }
}

function NewDraft({ promo, onDone }: { promo: PromoItem[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Draft['kind']>('reel');
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState('');
  const [shareToFeed, setShareToFeed] = useState(true);
  const [cover, setCover] = useState('');
  const [ref, setRef] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const big = files.find(f => f.size > (f.type.startsWith('video/') || f.name.toLowerCase().endsWith('.mov') ? MAX_VIDEO : MAX_IMAGE));
    if (big) { setError(`${big.name} is too big: Instagram takes videos up to 300 MB and JPEGs up to 8 MB.`); return; }
    const ship = promo.find(p => p.ref === ref);
    try {
      setProgress(0);
      const { draft, uploads } = await postJson<{ draft: Draft; uploads: Array<{ file: string; url: string }> }>('instagram-draft', {
        kind, caption, shareToFeed, coverMs: cover ? Math.round(Number(cover) * 1000) : null, ref: ref || undefined, label: ship?.label,
        files: files.map(f => ({ name: f.name, type: f.type || (f.name.toLowerCase().endsWith('.mov') ? 'video/quicktime' : ''), size: f.size })),
      });
      const total = files.reduce((n, f) => n + f.size, 0);
      let before = 0;
      for (const [i, u] of uploads.entries()) {
        await sendFile(draft.id, u, files[i], b => setProgress((before + b) / total));
        before += files[i].size;
      }
      await api(`instagram-draft?id=${draft.id}`);
      setFiles([]); setCaption(''); setCover(''); setRef(''); setOpen(false);
      onDone();
    } catch (err) {
      setError(`${errorText(err)}. The draft keeps what arrived; drop it or try again.`);
      onDone();
    } finally {
      setProgress(null);
    }
  }

  if (!open) return <button type="button" className={cn(button, 'py-2 inline-flex items-center gap-2')} onClick={() => setOpen(true)}><Upload className="w-4 h-4" aria-hidden /> New draft</button>;
  return (
    <form onSubmit={submit} className="border border-zinc-800 p-4 space-y-4">
      <p className="font-mono text-[11px] text-zinc-500">Files go to a private Google Drive folder. Nothing goes to Instagram until you press Publish or Schedule on the draft.</p>
      <div className="flex flex-wrap gap-4">
        {(['reel', 'image', 'carousel', 'story'] as const).map(k => (
          <label key={k} className="inline-flex items-center gap-2 text-sm text-zinc-300">
            <input type="radio" name="kind" checked={kind === k} onChange={() => { setKind(k); setFiles([]); }} /> {k === 'reel' ? 'Reel (MP4/MOV, 9:16)' : k === 'image' ? 'Image (JPEG)' : k === 'carousel' ? 'Carousel (2–10)' : 'Story (9:16, 24 hours)'}
          </label>
        ))}
      </div>
      <Field name="Files">
        <input type="file" accept={ACCEPT[kind]} multiple={kind === 'carousel'} required onChange={e => setFiles([...(e.target.files ?? [])])}
          className="block w-full text-sm text-zinc-400 file:mr-4 file:px-4 file:py-2 file:border-0 file:bg-zinc-800 file:text-zinc-200 file:font-mono file:text-xs file:uppercase" />
      </Field>
      {kind !== 'story' && (
        <Field name="Caption" hint="Up to 2,200 characters, 30 hashtags, 20 @mentions">
          <textarea className={cn(input, 'min-h-32')} value={caption} onChange={e => setCaption(e.target.value)} maxLength={2200} />
        </Field>
      )}
      {kind === 'reel' && (
        <div className="flex flex-wrap gap-6 items-end">
          <label className="inline-flex items-center gap-2 text-sm text-zinc-300"><input type="checkbox" checked={shareToFeed} onChange={e => setShareToFeed(e.target.checked)} /> Also in the feed</label>
          <Field name="Cover frame (seconds in)"><input className={cn(input, 'w-32')} type="number" min="0" step="0.1" value={cover} onChange={e => setCover(e.target.value)} /></Field>
        </div>
      )}
      <Field name="Promotes (its Instagram promo box is ticked once it's out)">
        <select className={input} value={ref} onChange={e => setRef(e.target.value)}>
          <option value="">Nothing</option>{promo.map(p => <option key={p.ref} value={p.ref}>{p.label}</option>)}
        </select>
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button className={cn(button, 'py-2')} disabled={progress !== null || !files.length || (kind === 'carousel' ? files.length < 2 || files.length > 10 : files.length !== 1)}>
          {progress === null ? 'Save draft' : `Uploading ${Math.round(progress * 100)}%`}
        </button>
        <button type="button" className={small} onClick={() => setOpen(false)} disabled={progress !== null}>Cancel</button>
      </div>
      {error && <p role="status" className="font-mono text-xs text-red-400">{error}</p>}
    </form>
  );
}

function DraftCard({ draft, onChange }: { key?: string; draft: Draft; onChange: () => void }) {
  const [caption, setCaption] = useState(draft.caption);
  const [at, setAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setCaption(draft.caption), [draft.caption]);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const editable = draft.state === 'draft' || draft.state === 'failed';
  const first = draft.caption.split('\n')[0].slice(0, 60) || `this ${draft.kind}`;

  async function run(path: string, data: object, ok: string) {
    setBusy(true); setMessage(null);
    try { await postJson(path, data); setMessage({ ok: true, text: ok }); onChange(); } catch (err) { setMessage({ ok: false, text: errorText(err) }); } finally { setBusy(false); }
  }
  const tone = { draft: 'border-amber-700/70 text-amber-300', scheduled: 'border-sky-800 text-sky-300', publishing: 'border-sky-800 text-sky-300', published: 'border-emerald-800 text-emerald-400', failed: 'border-red-800 text-red-400' }[draft.state];

  return (
    <li className="border border-zinc-900 p-4 space-y-3">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-zinc-500">
        <span className={cn('px-1.5 py-0.5 border uppercase tracking-widest text-[9px]', tone)}>{draft.state}</span>
        <span className="uppercase">{draft.kind}</span>
        <span>{draft.files.map(f => `${f.name} (${f.uploaded ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.round((f.received / f.size) * 100)}% uploaded`})`).join(', ')}</span>
        {draft.label && <span className="inline-flex items-center gap-1 text-zinc-400"><Link2 className="w-3 h-3" aria-hidden /> {draft.label}</span>}
        {draft.publishAt && draft.state === 'scheduled' && <span className="text-sky-300">{new Date(draft.publishAt).toLocaleString()}</span>}
      </p>
      {draft.state === 'published' && draft.permalink ? (
        <a href={draft.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-zinc-200 hover:text-white">Out on Instagram <ArrowUpRight className="w-3 h-3" aria-hidden /></a>
      ) : editable ? (
        <textarea className={cn(input, 'min-h-24')} value={caption} onChange={e => setCaption(e.target.value)} maxLength={2200} aria-label="Caption" />
      ) : <p className="text-sm text-zinc-300 whitespace-pre-wrap break-words">{draft.caption}</p>}
      {draft.error && <p className="font-mono text-[11px] text-red-400">{draft.error}</p>}
      {draft.state === 'publishing' && <p className="font-mono text-[11px] text-zinc-500">Instagram is processing it; the Worker publishes it when it's ready (checks every 5 minutes).</p>}
      <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
        {editable && caption !== draft.caption && <button type="button" className={small} onClick={() => run('instagram-draft-update', { id: draft.id, caption }, 'Saved.')}>Save caption</button>}
        {editable && draft.ready && (
          <>
            <button type="button" className={cn(button, 'py-1.5')} onClick={() => confirm(`Publish "${first}" on @spacekidlabs now? It is public at once.`) && run('instagram-publish', { id: draft.id }, 'Publishing.')}>Publish now</button>
            <input type="datetime-local" className={cn(input, 'w-auto')} value={at} onChange={e => setAt(e.target.value)} aria-label={`Schedule (${zone})`} />
            <button type="button" className={small} disabled={!at}
              onClick={() => confirm(`Publish "${first}" on ${new Date(at).toLocaleString()} (${zone})?`) && run('instagram-publish', { id: draft.id, at: withZone(at) }, 'Scheduled.')}>
              <CalendarClock className="w-3.5 h-3.5" aria-hidden /> Schedule
            </button>
          </>
        )}
        {editable && !draft.ready && <span className="font-mono text-[11px] text-amber-400">Not all files are on Drive yet. If an upload stopped, drop this draft and start again.</span>}
        {draft.state === 'scheduled' && <button type="button" className={small} onClick={() => run('instagram-unschedule', { id: draft.id }, 'Back to a draft.')}>Cancel schedule</button>}
        {draft.state !== 'published' && draft.state !== 'publishing' && (
          <button type="button" className="font-mono text-[11px] text-zinc-500 hover:text-red-400" onClick={() => confirm('Drop this draft and its files?') && run('instagram-draft-drop', { id: draft.id }, 'Dropped.')}>drop</button>
        )}
      </fieldset>
      {message && <p role="status" className={cn('font-mono text-xs', message.ok ? 'text-emerald-400' : 'text-red-400')}>{message.text}</p>}
    </li>
  );
}

function Drafts({ promo, onPublished }: { promo: PromoItem[]; onPublished: () => void }) {
  const [drafts, setDrafts] = useState<Draft[] | null>(() => lastAnswer<{ drafts: Draft[] }>('instagram-drafts')?.drafts ?? null);
  const [error, setError] = useState('');
  const [inSets, setInSets] = useState<Set<string>>(new Set());
  const [setsReload, setSetsReload] = useState(0);
  const load = () => read<{ drafts: Draft[] }>('instagram-drafts', () => true).then(r => { setDrafts(r.drafts); setError(''); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  // While something is being published, look again every half minute.
  useEffect(() => {
    if (!drafts?.some(d => d.state === 'publishing')) return;
    const t = setInterval(() => { load(); onPublished(); }, 30_000);
    return () => clearInterval(t);
  }, [drafts]);
  const own = drafts?.filter(d => !inSets.has(d.id)) ?? [];
  const waiting = own.filter(d => d.state !== 'published');
  const out = own.filter(d => d.state === 'published');
  const card = (d: Draft) => <DraftCard key={d.id} draft={d} onChange={() => { load(); setSetsReload(n => n + 1); onPublished(); }} />;
  return (
    <section className="space-y-4">
      <h2 className="font-display font-bold text-xl text-white tracking-wide">Drafts</h2>
      <NewDraft promo={promo} onDone={load} />
      {error && <p className="font-mono text-xs text-red-400">{error}</p>}
      <PromoSets reload={setsReload} onChange={() => { load(); onPublished(); }} onLoaded={setInSets} />
      {waiting.length > 0 && <ul className="space-y-3">{waiting.map(card)}</ul>}
      {drafts && !waiting.length && !out.length && <p className="text-sm text-zinc-500">No drafts waiting.</p>}
      {/* Already out: they're in Posts below too, so they wait here folded instead of pushing Posts down the page. */}
      {out.length > 0 && (
        <details className="border border-zinc-800">
          <summary className="cursor-pointer px-3 py-2 font-mono text-[11px] uppercase tracking-widest text-zinc-400 hover:text-white">
            Published this week ({out.length})
          </summary>
          <ul className="space-y-3 p-3 pt-1">{out.map(card)}</ul>
        </details>
      )}
    </section>
  );
}

// ---------- Tab ----------

export function InstagramTab() {
  // What this browser saw last shows at once; the new answer replaces it.
  const [data, setData] = useState<Overview | null>(() => lastAnswer('instagram-overview'));
  const [status, setStatus] = useState<Status | null>(() => data?.status ?? null);
  const [tools, setTools] = useState<Tool[]>(() => lastAnswer<{ tools: Tool[] }>('youtube-tools')?.tools ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const m = useMomentum(() => {});

  const load = (fresh = false, orCheck = true): Promise<void> => {
    setBusy(true);
    const asked = fresh ? api<Overview>('instagram-overview?fresh=1').then(r => { keepAnswer('instagram-overview', r); return r; }) : read<Overview>('instagram-overview', () => true);
    return asked.then(r => { setData(r); setStatus(r.status); setError(''); })
      // No overview (no token, or Meta refused it): the check says why.
      .catch(e => (orCheck ? check() : setError(errorText(e)))).finally(() => setBusy(false));
  };
  /** Asks Meta about the token now ("Check again"). */
  const check = (): Promise<void> => {
    setBusy(true);
    return api<Status>('instagram-status').then(s => { setStatus(s); if (s.connected) return load(false, false); setData(null); })
      .catch(e => setError(errorText(e))).finally(() => setBusy(false));
  };
  // The overview carries the connection too, so it's one request, not a check and then the overview.
  useEffect(() => {
    load();
    read<{ tools: Tool[] }>('youtube-tools', () => true).then(r => setTools(r.tools)).catch(() => {});
  }, []);

  return (
    <div className="space-y-10">
      <Connection status={status} busy={busy} onCheck={check} />
      {error && <p role="status" className="font-mono text-xs text-red-400">{error}</p>}
      {status?.connected && !data && !error && <p className="text-sm text-zinc-500">Loading from Instagram…</p>}
      {status?.connected && data && (
        <>
          <AccountNumbers data={data} />
          <Drafts promo={m.data?.promo?.items ?? []} onPublished={() => { load(true); m.reload(); }} />
          <section>
            <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
              <h2 className="font-display font-bold text-xl text-white tracking-wide">Posts <span className="text-zinc-500 font-normal">· {data.posts.length}</span></h2>
              <button type="button" className={small} disabled={busy} onClick={() => load(true)}>
                <RefreshCw className={cn('w-3.5 h-3.5', busy && 'animate-spin')} aria-hidden /> As of {new Date(data.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </button>
            </div>
            {data.posts.length ? (
              <ul className="space-y-3">
                {data.posts.map(p => (
                  <PostCard key={p.id} post={p} links={data.links.filter(l => l.postId === p.id)} promo={m.data?.promo?.items ?? []} tools={tools} onChange={() => { load(); m.reload(); }} />
                ))}
              </ul>
            ) : <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">No posts on @{status.account?.username ?? 'spacekidlabs'} yet.</p>}
          </section>
          <Comments />
        </>
      )}
    </div>
  );
}
