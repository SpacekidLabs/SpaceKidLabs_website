import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, CalendarClock, ChevronDown, Eye, Link2, MessageSquare, RefreshCw, ThumbsUp, Upload, Youtube } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, keepAnswer, lastAnswer, postJson, read } from '../../lib/devApi';
import { useProjects } from './useProjects';
import { useMomentum, type PromoItem } from './Momentum';
import { button, errorText, Field, ghostButton, input, label } from './ui';

/**
 * YouTube: the channel's videos and numbers, what each video shows, comments, and uploading, editing and publishing
 * (worker/youtube.ts). Uploads are always private; only Publish and Schedule change that.
 */

interface Status { configured: boolean; connected: boolean; account: string | null }
interface Video {
  id: string; url: string; title: string; description: string; tags: string[]; privacy: 'public' | 'unlisted' | 'private';
  published: string; publishAt: string | null; processing: boolean; embeddable: boolean; duration: string;
  views: number; likes: number; comments: number; thumbnail: string;
}
interface VideoLink { videoId: string; ref: string; label: string }
type Numbers = Record<string, number> | null;
interface Overview {
  at: number; channel: { title: string; url: string; subscribers: number; views: number; videos: number }; videos: Video[]; links: VideoLink[];
  numbers: { last7Days?: Numbers; last28Days?: Numbers; error?: string };
  uploads: Array<{ id: string; name: string; size: number; title: string; created: number }>;
}
interface Comment {
  id: string; videoId: string; video: string; text: string; author: string; likes: number; published: string; url: string; isReply: boolean;
  threadId: string; mine: boolean; replied: boolean; saved: { kind: string; label: string; url: string } | null;
}
interface Tool { slug: string; title: string; video: string | null }

const nf = new Intl.NumberFormat();
const day = (s: string | number) => new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const small = cn(ghostButton, 'py-1.5 px-3 text-[11px] inline-flex items-center gap-1.5');

// ---------- Connection ----------

function Connection({ status, notice, onChange }: { status: Status; notice: string; onChange: () => void }) {
  const [error, setError] = useState('');
  async function connect() {
    try { location.href = (await api<{ url: string }>('youtube-connect')).url; } catch (err) { setError(errorText(err)); }
  }
  async function disconnect() {
    if (!confirm('Disconnect YouTube? The numbers and Claude\'s YouTube tools stop until you connect again.')) return;
    try { await postJson('youtube-disconnect', {}); onChange(); } catch (err) { setError(errorText(err)); }
  }
  return (
    <div className="flex flex-wrap items-center gap-3 border border-zinc-800 bg-zinc-950/40 px-4 py-3">
      <Youtube className={cn('w-4 h-4', status.connected ? 'text-emerald-400' : 'text-zinc-500')} aria-hidden />
      {!status.configured ? (
        <span className="text-sm text-zinc-400">Google isn't set up yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET, see docs/HOSTING.md).</span>
      ) : status.connected ? (
        <>
          <span className="text-sm text-zinc-300">Connected to the channel <span className="font-mono text-zinc-100">{status.account}</span></span>
          <span className="flex-grow" />
          <button type="button" onClick={disconnect} className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">Disconnect</button>
        </>
      ) : (
        <>
          <span className="text-sm text-zinc-400">Connect with the SpaceKidLabs Google account. Other channels are refused.</span>
          <span className="flex-grow" />
          <button type="button" onClick={connect} className={cn(button, 'py-2')}>Connect YouTube</button>
        </>
      )}
      {(notice || error) && (
        <p role="status" className={cn('w-full font-mono text-xs', error || notice !== 'connected' ? 'text-red-400' : 'text-emerald-400')}>
          {error || (notice === 'connected' ? 'YouTube connected.' : notice)}
        </p>
      )}
    </div>
  );
}

// ---------- Numbers ----------

function Tile({ name, value, sub }: { key?: string; name: string; value: string; sub?: string }) {
  return (
    <div className="border border-zinc-900 px-4 py-3">
      <dt className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">{name}</dt>
      <dd className="mt-1 text-2xl text-white tabular-nums">{value}</dd>
      {sub && <dd className="font-mono text-[11px] text-zinc-500">{sub}</dd>}
    </div>
  );
}

function ChannelNumbers({ data }: { data: Overview }) {
  const w = data.numbers.last7Days;
  const m = data.numbers.last28Days;
  const pair = (k: string, scale = 1) => ({ value: nf.format(Math.round((m?.[k] ?? 0) / scale)), sub: `${nf.format(Math.round((w?.[k] ?? 0) / scale))} in 7 days` });
  return (
    <section>
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Tile name="Subscribers" value={nf.format(data.channel.subscribers)} sub={`${nf.format(m?.subscribersGained ?? 0)} gained in 28 days`} />
        <Tile name="Views, 28 days" {...pair('views')} />
        <Tile name="Minutes watched, 28 days" {...pair('estimatedMinutesWatched')} />
        <Tile name="Views, all time" value={nf.format(data.channel.views)} sub={`${nf.format(data.channel.videos)} public videos`} />
      </dl>
      <p className={cn('mt-2 font-mono text-[11px]', data.numbers.error ? 'text-red-400' : 'text-zinc-600')}>
        {data.numbers.error ? `YouTube Analytics: ${data.numbers.error}` : 'YouTube Analytics runs a day or two behind.'}
      </p>
    </section>
  );
}

// ---------- Upload ----------

/** Sends a file to YouTube, going on where it stopped when the connection drops. Returns the new video's id. */
async function sendFile(upload: string, url: string, file: File, from: number, onProgress: (f: number) => void): Promise<string> {
  let start = from;
  for (let attempt = 0; ; attempt++) {
    const r = await new Promise<{ status: number; text: string }>(resolve => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', url);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      if (start) xhr.setRequestHeader('Content-Range', `bytes ${start}-${file.size - 1}/${file.size}`);
      xhr.upload.onprogress = e => { if (e.loaded) attempt = 0; onProgress((start + e.loaded) / file.size); };
      xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
      xhr.onerror = () => resolve({ status: 0, text: '' });
      xhr.send(start ? file.slice(start) : file);
    });
    if (r.status === 200 || r.status === 201) return (JSON.parse(r.text) as { id: string }).id;
    if (r.status !== 0 && r.status !== 308 && r.status < 500) {
      let message = String(r.status);
      try { message = (JSON.parse(r.text) as { error?: { message?: string } }).error?.message ?? message; } catch { /* keep the status */ }
      throw new Error(`YouTube refused the upload: ${message}`);
    }
    if (attempt >= 6) throw new Error('The connection kept dropping. Choose the same file again to go on from where it stopped.');
    await new Promise(res => setTimeout(res, Math.min(30_000, 1500 * 2 ** attempt)));
    // The Worker asks YouTube how much arrived (the browser isn't allowed to read that header everywhere).
    const s = await api<{ state: string; received?: number; video?: { id: string } }>(`youtube-upload?id=${encodeURIComponent(upload)}`).catch(() => null);
    if (s?.state === 'done' && s.video) return s.video.id;
    if (s?.state === 'ended') throw new Error('The upload session ended. Start the upload again.');
    if (s?.state === 'partial') start = s.received ?? start;
  }
}

function UploadForm({ uploads, onDone }: { uploads: Overview['uploads']; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [kids, setKids] = useState('');
  const [synthetic, setSynthetic] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [fileKey, setFileKey] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setMessage(null);
    try {
      setBusy('Opening the upload…');
      const s = await postJson<{ upload: string; uploadUrl: string; received: number; resumed: boolean; title: string }>('youtube-upload', {
        name: file.name, size: file.size, type: file.type, title, description, tags: tags.split(','), madeForKids: kids === 'yes', synthetic: synthetic === 'yes',
      });
      await sendFile(s.upload, s.uploadUrl, file, s.received, f => setBusy(`${s.resumed ? 'Going on with' : 'Uploading'} ${file.name}: ${Math.floor(f * 100)}%`));
      setBusy('Checking that it arrived private…');
      const r = await api<{ state: string; warning?: string; video?: Video }>(`youtube-upload?id=${encodeURIComponent(s.upload)}`);
      setMessage(r.warning ? { ok: false, text: r.warning } : { ok: true, text: `Uploaded "${r.video?.title ?? s.title}", private. YouTube may take a while to process it.` });
      setFile(null); setTitle(''); setDescription(''); setTags(''); setKids(''); setSynthetic(''); setFileKey(k => k + 1);
      onDone();
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) });
    } finally {
      setBusy('');
    }
  }

  const yesNo = (value: string, set: (v: string) => void, name: string) => (
    <select className={input} value={value} onChange={e => set(e.target.value)} required aria-label={name}>
      <option value="">Choose…</option><option value="no">No</option><option value="yes">Yes</option>
    </select>
  );
  return (
    <section className="border border-zinc-900 p-4">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full flex items-center gap-2 text-left text-zinc-100 hover:text-white">
        <Upload className="w-4 h-4 text-brand-orange" aria-hidden /> Upload a video
        {uploads.length > 0 && <span className="font-mono text-[11px] text-amber-400">{uploads.length} not finished</span>}
        <ChevronDown className={cn('w-4 h-4 ml-auto transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <form onSubmit={submit} className="mt-4 space-y-4 max-w-xl">
          {uploads.map(u => (
            <p key={u.id} className="font-mono text-[11px] text-amber-300">"{u.title}" ({u.name}) stopped part way. Choose the same file again to go on with it.</p>
          ))}
          <Field name="File" hint="Goes straight from your browser to YouTube, as a private video.">
            <input key={fileKey} type="file" accept="video/*" required disabled={busy !== ''}
              onChange={e => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, '').slice(0, 100)); }}
              className="block w-full text-sm text-zinc-400 file:mr-4 file:px-4 file:py-2 file:border-0 file:bg-zinc-800 file:text-zinc-200 file:font-mono file:text-xs file:uppercase" />
          </Field>
          <Field name="Title"><input className={input} value={title} onChange={e => setTitle(e.target.value)} required maxLength={100} /></Field>
          <Field name="Description"><textarea className={cn(input, 'min-h-28')} value={description} onChange={e => setDescription(e.target.value)} /></Field>
          <Field name="Tags" hint="Comma separated"><input className={input} value={tags} onChange={e => setTags(e.target.value)} /></Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field name="Made for kids?">{yesNo(kids, setKids, 'Made for kids')}</Field>
            <Field name="Realistic altered or synthetic content?">{yesNo(synthetic, setSynthetic, 'Realistic altered or synthetic content')}</Field>
          </div>
          <button className={button} disabled={busy !== '' || !file || !title || !kids || !synthetic}>Upload private</button>
          {busy && <p role="status" className="font-mono text-xs text-zinc-400">{busy}. Keep this page open.</p>}
          {message && <p role="status" className={cn('font-mono text-xs', message.ok ? 'text-emerald-400' : 'text-red-400')}>{message.text}</p>}
        </form>
      )}
    </section>
  );
}

// ---------- One video ----------

/** A datetime-local value with this browser's zone offset. */
function withZone(local: string): string {
  const off = -new Date(local).getTimezoneOffset();
  const p = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${local}:00${off < 0 ? '-' : '+'}${p(off / 60)}:${p(off % 60)}`;
}

function Publish({ video, run }: { video: Video; run: (path: string, data: object, ok: string) => Promise<boolean> }) {
  const [at, setAt] = useState('');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const set = (privacy: Video['privacy'], question: string, ok: string) => confirm(question) && run('youtube-publish', { video: video.id, privacy }, ok);
  return (
    <div className="space-y-3">
      <p className={label}>Who can see it: {video.publishAt ? `scheduled for ${new Date(video.publishAt).toLocaleString()}` : video.privacy}</p>
      <div className="flex flex-wrap gap-2">
        {video.privacy !== 'public' && <button type="button" className={cn(button, 'py-1.5')} onClick={() => set('public', `Make "${video.title}" public now?`, 'Public.')}>Publish now</button>}
        {video.privacy !== 'unlisted' && <button type="button" className={small} onClick={() => set('unlisted', `Make "${video.title}" unlisted? Anyone with the link can see it.`, 'Unlisted.')}>Unlisted</button>}
        {(video.privacy !== 'private' || video.publishAt) && (
          <button type="button" className={small} onClick={() => set('private', video.publishAt ? 'Cancel the schedule and keep it private?' : `Make "${video.title}" private? Pages that show it stop playing it.`, 'Private.')}>
            {video.publishAt ? 'Cancel schedule' : 'Make private'}
          </button>
        )}
      </div>
      {video.privacy === 'private' && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={e => {
          e.preventDefault();
          if (confirm(`Make "${video.title}" public on ${new Date(at).toLocaleString()} (${zone})?`)) run('youtube-publish', { video: video.id, privacy: 'public', at: withZone(at) }, 'Scheduled.');
        }}>
          <Field name={`Schedule (${zone})`}><input type="datetime-local" className={input} value={at} onChange={e => setAt(e.target.value)} required /></Field>
          <button className={small}><CalendarClock className="w-3.5 h-3.5" aria-hidden /> Schedule</button>
        </form>
      )}
    </div>
  );
}

function VideoCard({ video, links, promo, tools, onChange }: {
  key?: string; video: Video; links: VideoLink[]; promo: PromoItem[]; tools: Tool[]; onChange: (toolsToo?: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description);
  const [tags, setTags] = useState(video.tags.join(', '));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Another answer from YouTube (reload, or a change from Claude): show it, unless it's being edited.
  const from = useRef(video);
  useEffect(() => {
    const was = from.current;
    setTitle(t => (t === was.title ? video.title : t));
    setDescription(d => (d === was.description ? video.description : d));
    setTags(t => (t === was.tags.join(', ') ? video.tags.join(', ') : t));
    from.current = video;
  }, [video]);

  async function act(fn: () => Promise<unknown>, ok: string, toolsToo = false): Promise<boolean> {
    setBusy(true); setMessage(null);
    try { await fn(); setMessage({ ok: true, text: ok }); onChange(toolsToo); return true; } catch (err) { setMessage({ ok: false, text: errorText(err) }); return false; } finally { setBusy(false); }
  }
  const run = (path: string, data: object, ok: string) => act(() => postJson(path, data), ok);
  const changes = {
    ...(title !== video.title && { title }), ...(description !== video.description && { description }),
    ...(tags !== video.tags.join(', ') && { tags: tags.split(',').map(t => t.trim()).filter(Boolean) }),
  };
  const shownOn = tools.filter(t => t.video === video.id);
  const linkable = promo.filter(p => !links.some(l => l.ref === p.ref));
  const badge = video.publishAt ? 'scheduled' : video.privacy;

  return (
    <li className="border border-zinc-900">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full flex items-center gap-4 p-3 text-left hover:bg-zinc-950/60">
        <img src={video.thumbnail} alt="" loading="lazy" className="w-28 aspect-video object-cover bg-zinc-900 shrink-0" />
        <span className="min-w-0 flex-grow">
          <span className="block truncate text-zinc-100">{video.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-zinc-500">
            <span className={cn('px-1.5 py-0.5 border uppercase tracking-widest text-[9px]',
              badge === 'public' ? 'border-emerald-800 text-emerald-400' : badge === 'scheduled' ? 'border-sky-800 text-sky-300' : 'border-amber-700/70 text-amber-300')}>{badge}</span>
            <span>{day(video.published)}</span>{video.duration && <span>{video.duration}</span>}
            {video.processing && <span className="text-amber-300">processing</span>}
            <span className="inline-flex items-center gap-1"><Eye className="w-3 h-3" aria-label="Views" /> {nf.format(video.views)}</span>
            <span className="inline-flex items-center gap-1"><ThumbsUp className="w-3 h-3" aria-label="Likes" /> {nf.format(video.likes)}</span>
            <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" aria-label="Comments" /> {nf.format(video.comments)}</span>
            {links.length > 0 ? <span className="inline-flex items-center gap-1 text-zinc-400"><Link2 className="w-3 h-3" aria-hidden /> {links.map(l => l.label).join(', ')}</span>
              : video.privacy === 'public' && <span className="text-zinc-600">not linked</span>}
          </span>
        </span>
        <ChevronDown className={cn('w-4 h-4 text-zinc-500 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-zinc-900 p-4 grid lg:grid-cols-2 gap-8">
          <form className="space-y-4" onSubmit={e => { e.preventDefault(); run('youtube-update', { video: video.id, ...changes }, 'Saved.'); }}>
            <Field name="Title"><input className={input} value={title} onChange={e => setTitle(e.target.value)} required maxLength={100} /></Field>
            <Field name="Description"><textarea className={cn(input, 'min-h-40')} value={description} onChange={e => setDescription(e.target.value)} /></Field>
            <Field name="Tags" hint="Comma separated"><input className={input} value={tags} onChange={e => setTags(e.target.value)} /></Field>
            <button className={cn(button, 'py-2')} disabled={busy || !Object.keys(changes).length}>Save text</button>
            <Field name="Thumbnail" hint="JPEG or PNG, up to 2 MB, 1280×720. Replaces the current one at once.">
              <input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={e => {
                const f = e.target.files?.[0];
                const el = e.target;
                if (f) act(() => api(`youtube-thumbnail?video=${video.id}`, { method: 'POST', headers: { 'Content-Type': f.type }, body: f }), 'Thumbnail set.').then(() => { el.value = ''; });
              }} className="block w-full text-sm text-zinc-400 file:mr-4 file:px-4 file:py-2 file:border-0 file:bg-zinc-800 file:text-zinc-200 file:font-mono file:text-xs file:uppercase" />
            </Field>
          </form>
          <fieldset disabled={busy} className="space-y-6 min-w-0">
            <Publish video={video} run={run} />
            <div className="space-y-2">
              <p className={label}>Shows (ticks that ship's YouTube promo when public)</p>
              {links.map(l => (
                <p key={l.ref} className="flex items-center gap-3 text-sm text-zinc-300">
                  <a href={l.ref} target="_blank" rel="noreferrer" className="truncate hover:text-white">{l.label}</a>
                  <button type="button" className="font-mono text-[11px] text-zinc-500 hover:text-red-400" onClick={() => run('youtube-link', { video: video.id, ref: l.ref, remove: true }, 'Link removed.')}>remove</button>
                </p>
              ))}
              <select className={input} value="" aria-label="Link to" onChange={e => {
                const p = promo.find(x => x.ref === e.target.value);
                const t = tools.find(x => x.slug === e.target.value);
                if (p) run('youtube-link', { video: video.id, ref: p.ref, label: p.label }, 'Linked.');
                if (t) run('youtube-link', { video: video.id, ref: `https://spacekidlabs.com/tools/${t.slug}`, label: t.title }, 'Linked.');
              }}>
                <option value="">Link to…</option>
                <optgroup label="Ships">{linkable.map(p => <option key={p.ref} value={p.ref}>{p.label}</option>)}</optgroup>
                <optgroup label="Tools">{tools.filter(t => !links.some(l => l.ref.endsWith(`/tools/${t.slug}`))).map(t => <option key={t.slug} value={t.slug}>{t.title}</option>)}</optgroup>
              </select>
            </div>
            <div className="space-y-2">
              <p className={label}>On the website</p>
              {shownOn.map(t => (
                <p key={t.slug} className="flex items-center gap-3 text-sm text-zinc-300">
                  <a href={`/tools/${t.slug}`} className="hover:text-white">{t.title}</a>
                  <button type="button" className="font-mono text-[11px] text-zinc-500 hover:text-red-400"
                    onClick={() => confirm(`Take the video off the ${t.title} page?`) && act(() => postJson('youtube-attach', { tool: t.slug, video: null }), 'Taken off. Live in about 2 minutes.', true)}>take off</button>
                </p>
              ))}
              {video.privacy === 'private' ? <p className="text-xs text-zinc-500">Private videos can't go on the site.</p> : (
                <select className={input} value="" aria-label="Put on a tool page" onChange={e => {
                  const t = tools.find(x => x.slug === e.target.value);
                  if (t && confirm(`Show this video on the ${t.title} page${t.video ? ', instead of the one there' : ''}? It goes live in about 2 minutes.`)) {
                    act(() => postJson('youtube-attach', { tool: t.slug, video: video.id }), `On the ${t.title} page in about 2 minutes.`, true);
                  }
                }}>
                  <option value="">Put on a tool page…</option>
                  {tools.filter(t => t.video !== video.id).map(t => <option key={t.slug} value={t.slug}>{t.title}{t.video ? ' (has a video)' : ''}</option>)}
                </select>
              )}
            </div>
            <a href={video.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 hover:text-white">
              Open on YouTube <ArrowUpRight className="w-3 h-3" aria-hidden />
            </a>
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
    try { await postJson('youtube-comment', { comment: c.id, video: c.videoId, ...data }); setIssue(false); onSaved(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  function openReply() {
    // A reply to a reply lands in the same thread, so name who it answers.
    if (!replying && !reply && c.isReply) setReply(`${c.author.startsWith('@') ? c.author : `@${c.author}`} `);
    setReplying(r => !r); setIssue(false);
  }
  async function sendReply(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await postJson('youtube-reply', { comment: c.id, text: reply }); setReply(''); setReplying(false); onSaved(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <li className={cn('border p-4', c.isReply && 'ml-6', c.mine ? 'border-zinc-800 bg-zinc-950' : 'border-zinc-900')}>
      <p className="flex flex-wrap items-baseline gap-x-3 font-mono text-[11px] text-zinc-500">
        <span className={c.mine ? 'text-sky-400' : 'text-zinc-300'}>{c.mine ? 'SpaceKidLabs (you)' : c.author}</span><span>{day(c.published)}</span>
        <a href={c.url} target="_blank" rel="noreferrer" className="truncate hover:text-white">{c.video}</a>
        {c.replied && <span className="text-emerald-500">Replied</span>}
      </p>
      <p className="mt-2 text-sm text-zinc-200 whitespace-pre-wrap break-words">{c.text}</p>
      {!c.mine && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={small} disabled={busy} onClick={openReply} aria-expanded={replying}><MessageSquare className="w-3 h-3" /> Reply</button>
          {c.saved ? (
            <a href={c.saved.url} className="font-mono text-[11px] text-emerald-500 hover:text-emerald-300">Saved: {c.saved.label}</a>
          ) : (
            <>
              <button type="button" className={small} disabled={busy} onClick={() => save({ target: 'idea' })}>Save as idea</button>
              <button type="button" className={small} disabled={busy} onClick={() => { setIssue(i => !i); setReplying(false); }} aria-expanded={issue}>Make an issue</button>
            </>
          )}
        </div>
      )}
      {replying && (
        <form className="mt-3 space-y-2" onSubmit={sendReply}>
          <textarea className={cn(input, 'min-h-20')} value={reply} onChange={e => setReply(e.target.value)} maxLength={10_000} aria-label="Reply" placeholder="Your reply, public on YouTube as SpaceKidLabs" autoFocus required />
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
  const [data, setData] = useState<{ comments: Comment[]; note?: string } | null>(() => lastAnswer('youtube-comments'));
  const [error, setError] = useState('');
  const projects = useProjects();
  const repos = projects.data?.ok ? projects.data.items.filter(p => !p.archived && !p.fork).map(p => p.name) : [];
  const load = () => read<{ comments: Comment[]; note?: string }>('youtube-comments', () => true).then(r => { setData(r); setError(''); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  return (
    <section>
      <h2 className="font-display font-bold text-xl text-white tracking-wide mb-4">Comments</h2>
      {error ? <p className="font-mono text-xs text-red-400">{error}</p>
        : !data ? <p className="text-sm text-zinc-500">Loading…</p>
        : !data.comments.length ? <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">{data.note ?? 'No comments yet.'}</p>
        : <ul className="space-y-3">{data.comments.map(c => <CommentRow key={c.id} c={c} repos={repos} onSaved={load} />)}</ul>}
      <p className="mt-3 font-mono text-[11px] text-zinc-600">Replies go out at once, in public, as SpaceKidLabs. Deleting stays in YouTube Studio. Issues quote the comment without the name.</p>
    </section>
  );
}

// ---------- Tab ----------

export function YouTubeTab({ notice }: { notice: string }) {
  // What this browser saw last shows at once; the new answers replace it as they come.
  const [status, setStatus] = useState<Status | null>(() => lastAnswer('youtube-status'));
  const [data, setData] = useState<Overview | null>(() => lastAnswer('youtube-overview'));
  const [tools, setTools] = useState<Tool[]>(() => lastAnswer<{ tools: Tool[] }>('youtube-tools')?.tools ?? []);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const m = useMomentum(() => {});

  const load = (fresh = false) => {
    setLoading(true);
    const asked = fresh ? api<Overview>('youtube-overview?fresh=1').then(r => { keepAnswer('youtube-overview', r); return r; }) : read<Overview>('youtube-overview', () => true);
    return asked.then(r => { setData(r); setError(''); }).catch(e => setError(errorText(e))).finally(() => setLoading(false));
  };
  const loadTools = () => read<{ tools: Tool[] }>('youtube-tools', () => true).then(r => setTools(r.tools)).catch(() => {});
  const check = () => read<Status>('youtube-status', () => true).then(s => {
    setStatus(s);
    if (!s.connected) { setData(null); setError(''); }
    return s;
  }).catch(e => { setError(errorText(e)); return null; });
  // All at once: when it's connected (nearly always) the videos needn't wait for the connection check.
  useEffect(() => {
    const was = lastAnswer<Status>('youtube-status');
    if (was?.connected) { check(); load(); loadTools(); }
    else check().then(s => { if (s?.connected) { load(); loadTools(); } });
  }, []);
  const reconnected = () => check().then(s => { if (s?.connected) { load(); loadTools(); } });

  const changed = (toolsToo = false) => { load(); m.reload(); if (toolsToo) loadTools(); };
  if (!status) return <p className="text-sm text-zinc-500">{error || 'Loading…'}</p>;
  return (
    <div className="space-y-10">
      <Connection status={status} notice={notice} onChange={reconnected} />
      {error && <p role="status" className="font-mono text-xs text-red-400">{error}</p>}
      {status.connected && !data && !error && <p className="text-sm text-zinc-500">Loading from YouTube…</p>}
      {status.connected && data && (
        <>
          <ChannelNumbers data={data} />
          <UploadForm uploads={data.uploads} onDone={() => load(true)} />
          <section>
            <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
              <h2 className="font-display font-bold text-xl text-white tracking-wide">Videos <span className="text-zinc-500 font-normal">· {data.videos.length}</span></h2>
              <button type="button" className={small} disabled={loading} onClick={() => load(true)}>
                <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} aria-hidden /> As of {new Date(data.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </button>
            </div>
            {data.videos.length ? (
              <ul className="space-y-3">
                {data.videos.map(v => (
                  <VideoCard key={v.id} video={v} links={data.links.filter(l => l.videoId === v.id)} promo={m.data?.promo?.items ?? []} tools={tools} onChange={changed} />
                ))}
              </ul>
            ) : <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">No videos on the channel yet.</p>}
          </section>
          <Comments />
        </>
      )}
    </div>
  );
}
