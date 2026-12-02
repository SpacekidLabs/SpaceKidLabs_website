import { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronDown, Heart, Instagram, Link2, MessageSquare, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, postJson } from '../../lib/devApi';
import { useProjects } from './useProjects';
import { useMomentum, type PromoItem } from './Momentum';
import { button, errorText, ghostButton, input, label } from './ui';

/**
 * Instagram: @spacekidlabs (worker/instagram.ts). The token is the INSTAGRAM_TOKEN secret, made on the Meta app's
 * dashboard, so there is no Connect button here. The account and its numbers, every post with what it shows (which
 * ticks the ship's Instagram promo box), and comments saved as ideas or issues.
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
  saved: { kind: string; label: string; url: string } | null;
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
  const [repo, setRepo] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(data: object) {
    setBusy(true); setError('');
    try { await postJson('instagram-comment', { comment: c.id, post: c.postId, ...data }); setIssue(false); onSaved(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <li className={cn('border border-zinc-900 p-4', c.isReply && 'ml-6')}>
      <p className="flex flex-wrap items-baseline gap-x-3 font-mono text-[11px] text-zinc-500">
        <span className="text-zinc-300">{c.author}</span><span>{day(c.published)}</span>
        <a href={c.postUrl} target="_blank" rel="noreferrer" className="truncate hover:text-white">{c.post}</a>
      </p>
      <p className="mt-2 text-sm text-zinc-200 whitespace-pre-wrap break-words">{c.text}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {c.saved ? <a href={c.saved.url} className="font-mono text-[11px] text-emerald-500 hover:text-emerald-300">Saved: {c.saved.label}</a> : (
          <>
            <button type="button" className={small} disabled={busy} onClick={() => save({ target: 'idea' })}>Save as idea</button>
            <button type="button" className={small} disabled={busy} onClick={() => setIssue(i => !i)} aria-expanded={issue}>Make an issue</button>
          </>
        )}
      </div>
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
  const [data, setData] = useState<{ comments: Comment[] } | null>(null);
  const [error, setError] = useState('');
  const projects = useProjects();
  const repos = projects.data?.ok ? projects.data.items.filter(p => !p.archived && !p.fork).map(p => p.name) : [];
  const load = () => api<{ comments: Comment[] }>('instagram-comments').then(r => { setData(r); setError(''); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  return (
    <section>
      <h2 className="font-display font-bold text-xl text-white tracking-wide mb-4">Comments</h2>
      {error ? <p className="font-mono text-xs text-red-400">{error}</p>
        : !data ? <p className="text-sm text-zinc-500">Loading…</p>
        : !data.comments.length ? <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">No comments yet.</p>
        : <ul className="space-y-3">{data.comments.map(c => <CommentRow key={c.id} c={c} repos={repos} onSaved={load} />)}</ul>}
      <p className="mt-3 font-mono text-[11px] text-zinc-600">Replying and deleting stay in Instagram. Issues quote the comment without the name.</p>
    </section>
  );
}

// ---------- Tab ----------

export function InstagramTab() {
  const [status, setStatus] = useState<Status | null>(null);
  const [data, setData] = useState<Overview | null>(null);
  const [tools, setTools] = useState<Tool[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const m = useMomentum(() => {});

  const load = (fresh = false) => {
    setBusy(true);
    return api<Overview>(`instagram-overview${fresh ? '?fresh=1' : ''}`)
      .then(r => { setData(r); setStatus(r.status); setError(''); }).catch(e => setError(errorText(e))).finally(() => setBusy(false));
  };
  const check = () => {
    setBusy(true);
    api<Status>('instagram-status').then(s => { setStatus(s); if (s.connected) load(); else setData(null); })
      .catch(e => setError(errorText(e))).finally(() => setBusy(false));
  };
  useEffect(() => {
    check();
    api<{ tools: Tool[] }>('youtube-tools').then(r => setTools(r.tools)).catch(() => {});
  }, []);

  return (
    <div className="space-y-10">
      <Connection status={status} busy={busy} onCheck={check} />
      {error && <p role="status" className="font-mono text-xs text-red-400">{error}</p>}
      {status?.connected && !data && !error && <p className="text-sm text-zinc-500">Loading from Instagram…</p>}
      {status?.connected && data && (
        <>
          <AccountNumbers data={data} />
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
