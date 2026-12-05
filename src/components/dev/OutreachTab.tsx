import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Check, Inbox, Mail, Pencil, Plus, RefreshCw, Reply, Search, Send, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, postJson } from '../../lib/devApi';
import { button, errorText, Field, ghostButton, input } from './ui';

/**
 * Outreach: the places the plugins were offered to (worker/outreach.ts) and the spacekidlabs@gmail.com mailbox
 * (worker/gmail.ts), its own Google connection beside Drive's and YouTube's.
 * Address: #outreach (places), #outreach/mail, #outreach/thread:<id>, #outreach/compose:<email>.
 */

const KINDS = ['youtube', 'instagram', 'news', 'directory', 'forum', 'other'] as const;
const STATUSES = ['todo', 'sent', 'replied', 'posted', 'skipped'] as const;
type Kind = (typeof KINDS)[number];
type PlaceStatus = (typeof STATUSES)[number];

interface Place {
  id: string; name: string; kind: Kind; contact: string; link: string; plugins: string; note: string; status: PlaceStatus;
  sentAt: number | null; threadId: string | null; replyAt: number | null; postedUrl: string | null; postedAt: number | null;
}
interface PlacesAnswer { places: Place[]; counts: Record<PlaceStatus, number>; total: number; replies: { checked: number | null; error?: string } }
interface Connection { configured: boolean; connected: boolean; account: string | null }
interface ThreadRow { id: string; subject: string; from: string; to: string; fromAddress: string; toAddress: string; date: number; count: number; unread: boolean; snippet: string; lastFromMe: boolean }
type ByAddress = Record<string, { id: string; name: string; status: PlaceStatus }>;
interface Message { id: string; from: string; fromAddress: string; to: string; cc: string; date: number; subject: string; text: string; attachments: string[]; fromMe: boolean }

const small = cn(ghostButton, 'py-1.5 px-3 text-[11px] inline-flex items-center gap-1.5');
const chip = 'px-1.5 py-0.5 border font-mono text-[10px] uppercase tracking-widest';
const STATUS_STYLE: Record<PlaceStatus, string> = {
  todo: 'border-zinc-700 text-zinc-400', sent: 'border-sky-800 text-sky-300', replied: 'border-amber-700 text-amber-300',
  posted: 'border-emerald-700 text-emerald-300', skipped: 'border-zinc-800 text-zinc-600',
};
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const when = (t: number) => (Date.now() - t < 86_400_000 ? new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : day(t));
const addr = (v: string) => (/<([^>]+)>/.exec(v)?.[1] ?? v).trim().toLowerCase();

// ---------- Places ----------

function PlaceForm({ place, onDone, onCancel }: { place?: Place; onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({
    name: place?.name ?? '', kind: place?.kind ?? 'youtube', contact: place?.contact ?? '', link: place?.link ?? '',
    plugins: place?.plugins ?? '', note: place?.note ?? '', status: place?.status ?? 'todo',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await postJson('outreach-save', { ...(place && { id: place.id }), ...f }); onDone(); } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <form onSubmit={save} className="border border-zinc-800 bg-zinc-950/60 p-4 grid gap-3 md:grid-cols-2">
      <Field name="Name"><input className={input} value={f.name} onChange={set('name')} required placeholder="Venus Theory" /></Field>
      <Field name="Kind">
        <select className={input} value={f.kind} onChange={set('kind')}>{KINDS.map(k => <option key={k} value={k}>{k}</option>)}</select>
      </Field>
      <Field name="Contact" hint="Email address, or a contact page link"><input className={input} value={f.contact} onChange={set('contact')} /></Field>
      <Field name="Link" hint="The channel, site or listing"><input className={input} value={f.link} onChange={set('link')} placeholder="https://" /></Field>
      <Field name="Plugins"><input className={input} value={f.plugins} onChange={set('plugins')} placeholder="BIRD, GENDY" /></Field>
      <Field name="Status">
        <select className={input} value={f.status} onChange={set('status')}>{STATUSES.map(s => <option key={s} value={s}>{s}</option>)}</select>
      </Field>
      <div className="md:col-span-2"><Field name="Note"><textarea className={cn(input, 'min-h-16')} value={f.note} onChange={set('note')} /></Field></div>
      <div className="md:col-span-2 flex items-center gap-3">
        <button type="submit" disabled={busy} className={cn(button, 'py-2')}>{place ? 'Save' : 'Add place'}</button>
        <button type="button" onClick={onCancel} className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">Cancel</button>
        {error && <span className="font-mono text-xs text-red-400">{error}</span>}
      </div>
    </form>
  );
}

function PlaceRow({ p, onChange, onSub }: { key?: string; p: Place; onChange: () => void; onSub: (s: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  async function run(path: string, data: object) {
    setError('');
    try { await postJson(path, data); onChange(); } catch (err) { setError(errorText(err)); }
  }
  function posted() {
    const url = prompt(`Link to what ${p.name} posted:`, p.postedUrl ?? 'https://');
    if (url && url !== 'https://') run('outreach-save', { id: p.id, postedUrl: url });
  }
  if (editing) return <li><PlaceForm place={p} onDone={() => { setEditing(false); onChange(); }} onCancel={() => setEditing(false)} /></li>;
  const email = p.contact.includes('@') && !p.contact.startsWith('http');
  return (
    <li className={cn('border px-4 py-3', p.status === 'skipped' ? 'border-zinc-900 opacity-60' : 'border-zinc-800 bg-zinc-950/40')}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {p.link ? <a href={p.link} target="_blank" rel="noreferrer" className="text-zinc-100 font-medium hover:text-brand-orange">{p.name}</a>
          : <span className="text-zinc-100 font-medium">{p.name}</span>}
        <span className={cn(chip, 'border-zinc-800 text-zinc-500')}>{p.kind}</span>
        <span className={cn(chip, STATUS_STYLE[p.status])}>{p.status}</span>
        {p.plugins && <span className="font-mono text-xs text-zinc-400">{p.plugins}</span>}
        <span className="ml-auto font-mono text-[11px] text-zinc-500">
          {[p.sentAt && `sent ${day(p.sentAt)}`, p.replyAt && `replied ${day(p.replyAt)}`, p.postedAt && `posted ${day(p.postedAt)}`].filter(Boolean).join(' · ')}
        </span>
      </div>
      {(p.contact || p.note) && (
        <p className="mt-1 text-xs text-zinc-500 break-words">
          {p.contact && (p.contact.startsWith('http') ? <a href={p.contact} target="_blank" rel="noreferrer" className="font-mono hover:text-white">{p.contact}</a> : <span className="font-mono">{p.contact}</span>)}
          {p.contact && p.note && ' · '}{p.note}
        </p>
      )}
      {p.postedUrl && (
        <a href={p.postedUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-emerald-400 hover:underline break-all">
          {p.postedUrl} <ArrowUpRight className="w-3 h-3" aria-hidden />
        </a>
      )}
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {p.threadId && <button type="button" onClick={() => onSub(`thread:${p.threadId}`)} className={small}><Inbox className="w-3.5 h-3.5" aria-hidden /> Thread</button>}
        {email && <button type="button" onClick={() => onSub(`compose:${p.contact}`)} className={small}><Mail className="w-3.5 h-3.5" aria-hidden /> Email</button>}
        {p.status !== 'posted' && <button type="button" onClick={posted} className={small}><Check className="w-3.5 h-3.5" aria-hidden /> They posted</button>}
        <select aria-label={`Status of ${p.name}`} value={p.status} onChange={e => run('outreach-save', { id: p.id, status: e.target.value })}
          className="bg-transparent border border-zinc-800 px-2 py-1 font-mono text-[11px] text-zinc-400">
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <span className="flex-grow" />
        <button type="button" aria-label={`Edit ${p.name}`} onClick={() => setEditing(true)} className="p-2 text-zinc-500 hover:text-white"><Pencil className="w-4 h-4" aria-hidden /></button>
        <button type="button" aria-label={`Delete ${p.name}`} onClick={() => confirm(`Delete ${p.name} from the list?`) && run('outreach-delete', { id: p.id })}
          className="p-2 text-zinc-500 hover:text-red-400"><Trash2 className="w-4 h-4" aria-hidden /></button>
      </div>
      {error && <p className="mt-2 font-mono text-xs text-red-400">{error}</p>}
    </li>
  );
}

function Places({ onSub }: { onSub: (s: string) => void }) {
  const [status, setStatus] = useState<'all' | PlaceStatus>('all');
  const [data, setData] = useState<PlacesAnswer | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(false);
  const load = (fresh = false) => {
    setLoading(true);
    return api<PlacesAnswer>(`outreach${fresh ? '?fresh=1' : ''}`).then(r => { setData(r); setError(''); }).catch(e => setError(errorText(e))).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);
  const shown = data ? (status === 'all' ? data.places : data.places.filter(p => p.status === status)) : [];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1 font-mono text-[11px] uppercase tracking-widest">
          {(['all', ...STATUSES] as const).map(s => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}
              className={cn('px-3 py-1.5 border transition-colors', status === s ? 'border-brand-orange text-brand-orange bg-brand-orange/10' : 'border-zinc-800 text-zinc-400 hover:text-white')}>
              {s} {data ? `(${s === 'all' ? data.total : data.counts[s]})` : ''}
            </button>
          ))}
        </div>
        <span className="flex-grow" />
        <button type="button" onClick={() => load(true)} disabled={loading} className={small}><RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} aria-hidden /> Check replies</button>
        <button type="button" onClick={() => setAdding(true)} className={small}><Plus className="w-3.5 h-3.5" aria-hidden /> Add place</button>
      </div>
      {data && (
        <p className="mb-3 font-mono text-[11px] text-zinc-600">
          {data.replies.error ? `Replies not checked: ${data.replies.error}.` : data.replies.checked ? `Replies checked in spacekidlabs@gmail.com at ${new Date(data.replies.checked).toLocaleTimeString()}.` : ''}
        </p>
      )}
      {adding && <div className="mb-4"><PlaceForm onDone={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} /></div>}
      {error ? <p className="font-mono text-xs text-red-400">{error}</p>
        : !data ? <p className="text-sm text-zinc-500">Loading…</p>
        : !shown.length ? <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">Nothing here.</p>
        : <ul className="space-y-2">{shown.map(p => <PlaceRow key={p.id} p={p} onChange={() => load()} onSub={onSub} />)}</ul>}
    </>
  );
}

// ---------- Mail ----------

function ConnectionBar({ status, notice, onChange }: { status: Connection | null; notice: string; onChange: () => void }) {
  const [error, setError] = useState('');
  async function connect() {
    try { location.href = (await api<{ url: string }>('gmail-connect')).url; } catch (err) { setError(errorText(err)); }
  }
  async function disconnect() {
    if (!confirm('Disconnect the mailbox? /dev and Claude stop reading spacekidlabs@gmail.com until you connect again. Drive and YouTube stay connected.')) return;
    try { await postJson('gmail-disconnect', {}); onChange(); } catch (err) { setError(errorText(err)); }
  }
  if (!status) return null;
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-3 border border-zinc-800 bg-zinc-950/40 px-4 py-3">
        <Mail className={cn('w-4 h-4', status.connected ? 'text-emerald-400' : 'text-zinc-500')} aria-hidden />
        {!status.configured ? <span className="text-sm text-zinc-400">Google isn't set up yet (docs/HOSTING.md).</span>
          : status.connected ? (
            <>
              <span className="text-sm text-zinc-300">Connected to <span className="font-mono text-zinc-100">{status.account}</span></span>
              <span className="flex-grow" />
              <button type="button" onClick={disconnect} className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">Disconnect</button>
            </>
          ) : (
            <>
              <span className="text-sm text-zinc-400">Connect spacekidlabs@gmail.com. Drive stays on its own account.</span>
              <span className="flex-grow" />
              <button type="button" onClick={connect} className={cn(button, 'py-2')}>Connect Gmail</button>
            </>
          )}
      </div>
      {notice && notice !== 'connected' && <p className="mt-2 font-mono text-xs text-amber-400">{notice}</p>}
      {error && <p className="mt-2 font-mono text-xs text-red-400">{error}</p>}
    </div>
  );
}

function Composer({ to: to0 = '', subject: subject0 = '', replyTo, onSent, onCancel }: {
  key?: string; to?: string; subject?: string; replyTo?: string; onSent: (threadId: string) => void; onCancel?: () => void;
}) {
  const [to, setTo] = useState(to0);
  const [subject, setSubject] = useState(subject0);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!confirm(`Send this email to ${to} from spacekidlabs@gmail.com?`)) return;
    setBusy(true); setError('');
    try {
      const r = await postJson<{ threadId: string }>('gmail-send', { to, subject, body, ...(replyTo && { replyTo }) });
      onSent(r.threadId);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <form onSubmit={send} className="border border-zinc-800 bg-zinc-950/60 p-4 space-y-3">
      <Field name="To"><input className={input} value={to} onChange={e => setTo(e.target.value)} required /></Field>
      {!replyTo && <Field name="Subject"><input className={input} value={subject} onChange={e => setSubject(e.target.value)} required /></Field>}
      <Field name={replyTo ? 'Reply' : 'Message'}>
        <textarea dir="ltr" className={cn(input, 'min-h-48 font-sans')} value={body} onChange={e => setBody(e.target.value)} required />
      </Field>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={cn(button, 'py-2 inline-flex items-center gap-2')}><Send className="w-4 h-4" aria-hidden /> {busy ? 'Sending…' : 'Send'}</button>
        {onCancel && <button type="button" onClick={onCancel} className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">Cancel</button>}
        <span className="font-mono text-[11px] text-zinc-600">Plain text, from spacekidlabs@gmail.com</span>
      </div>
      {error && <p className="font-mono text-xs text-red-400">{error}</p>}
    </form>
  );
}

const PRESETS = [
  { label: 'Inbox', q: 'in:inbox' }, { label: 'Unread', q: 'is:unread in:inbox' }, { label: 'Sent', q: 'in:sent' }, { label: 'All mail', q: '' },
];

function MailList({ onSub, compose }: { onSub: (s: string) => void; compose: string | null }) {
  const [q, setQ] = useState('in:inbox');
  const [typed, setTyped] = useState('in:inbox');
  const [threads, setThreads] = useState<ThreadRow[] | null>(null);
  const [places, setPlaces] = useState<ByAddress>({});
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load(query: string, page?: string) {
    setBusy(true); setError('');
    try {
      const r = await api<{ threads: ThreadRow[]; next: string | null; places: ByAddress }>(`gmail-threads?${new URLSearchParams({ q: query, ...(page && { page }) })}`);
      setThreads(t => (page && t ? [...t, ...r.threads] : r.threads)); setNext(r.next); setPlaces(r.places);
    } catch (err) { setError(errorText(err)); }
    setBusy(false);
  }
  useEffect(() => { setThreads(null); load(q); }, [q]);
  const placeOf = (t: ThreadRow) => places[t.fromAddress] ?? places[t.toAddress];

  return (
    <>
      {compose !== null && (
        <div className="mb-5">
          <Composer key={compose} to={compose} onSent={id => onSub(`thread:${id}`)} onCancel={() => onSub('mail')} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div role="group" aria-label="Folders" className="flex flex-wrap gap-1 font-mono text-[11px] uppercase tracking-widest">
          {PRESETS.map(p => (
            <button key={p.label} type="button" aria-pressed={q === p.q} onClick={() => { setTyped(p.q); setQ(p.q); }}
              className={cn('px-3 py-1.5 border transition-colors', q === p.q ? 'border-brand-orange text-brand-orange bg-brand-orange/10' : 'border-zinc-800 text-zinc-400 hover:text-white')}>
              {p.label}
            </button>
          ))}
        </div>
        <form onSubmit={e => { e.preventDefault(); setQ(typed); }} className="flex flex-grow min-w-56 items-center gap-2">
          <input aria-label="Search mail" className={cn(input, 'py-1.5')} value={typed} onChange={e => setTyped(e.target.value)} placeholder="Gmail search, e.g. from:someone@site.com" />
          <button type="submit" className={small}><Search className="w-3.5 h-3.5" aria-hidden /> Search</button>
        </form>
        {compose === null && <button type="button" onClick={() => onSub('compose:')} className={small}><Plus className="w-3.5 h-3.5" aria-hidden /> New email</button>}
      </div>
      {error ? <p className="font-mono text-xs text-red-400">{error}</p>
        : !threads ? <p className="text-sm text-zinc-500">Loading…</p>
        : !threads.length ? <p className="text-sm text-zinc-500 border border-dashed border-zinc-800 px-4 py-8 text-center">No mail here.</p>
        : (
          <ul className="border border-zinc-800 divide-y divide-zinc-900">
            {threads.map(t => {
              const place = placeOf(t);
              return (
                <li key={t.id}>
                  <button type="button" onClick={() => onSub(`thread:${t.id}`)} className="w-full text-left px-4 py-3 hover:bg-zinc-900/60 flex flex-col gap-0.5">
                    <span className="flex items-baseline gap-2 min-w-0">
                      <span className={cn('truncate', t.unread ? 'text-white font-semibold' : 'text-zinc-300')}>{t.lastFromMe ? `To: ${t.to.replace(/<[^>]+>/g, '').trim() || t.to}` : t.from}</span>
                      {t.count > 1 && <span className="font-mono text-[11px] text-zinc-500">{t.count}</span>}
                      {place && <span className={cn(chip, STATUS_STYLE[place.status])}>{place.name}</span>}
                      <span className="ml-auto shrink-0 font-mono text-[11px] text-zinc-500">{when(t.date)}</span>
                    </span>
                    <span className={cn('truncate text-sm', t.unread ? 'text-zinc-100' : 'text-zinc-400')}>{t.subject}</span>
                    <span className="truncate text-xs text-zinc-600">{t.snippet}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      {next && <button type="button" disabled={busy} onClick={() => load(q, next)} className={cn(small, 'mt-3')}>{busy ? 'Loading…' : 'More'}</button>}
    </>
  );
}

function Thread({ id, onSub }: { id: string; onSub: (s: string) => void }) {
  const [data, setData] = useState<{ subject: string; messages: Message[]; places: ByAddress } | null>(null);
  const [error, setError] = useState('');
  const [replying, setReplying] = useState(false);
  const [sent, setSent] = useState(false);
  const load = () => api<{ subject: string; messages: Message[]; places: ByAddress }>(`gmail-thread?id=${encodeURIComponent(id)}`).then(setData).catch(e => setError(errorText(e)));
  useEffect(() => { setData(null); setReplying(false); load(); }, [id]);
  const last = data?.messages[data.messages.length - 1];
  const other = data && [...data.messages].reverse().find(m => !m.fromMe);
  const replyTo = other ? other.fromAddress : last ? addr(last.to.split(',')[0]) : '';
  const place = data && (Object.entries(data.places) as Array<[string, ByAddress[string]]>).find(([a]) => data.messages.some(m => m.fromAddress === a || m.to.toLowerCase().includes(a)))?.[1];

  return (
    <>
      <button type="button" onClick={() => onSub('mail')} className="mb-4 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden /> Mail
      </button>
      {error ? <p className="font-mono text-xs text-red-400">{error}</p> : !data ? <p className="text-sm text-zinc-500">Loading…</p> : (
        <>
          <h3 className="font-display font-bold text-lg text-white mb-1 break-words">{data.subject}</h3>
          {place && <p className="mb-4 font-mono text-[11px] text-zinc-500">Outreach place: <span className="text-zinc-300">{place.name}</span> · {place.status}</p>}
          <ol className="space-y-3">
            {data.messages.map(m => (
              <li key={m.id} className={cn('border p-4', m.fromMe ? 'border-zinc-900 bg-zinc-950/20' : 'border-zinc-800 bg-zinc-950/50')}>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-2">
                  <span className="text-zinc-100 font-medium">{m.fromMe ? 'You' : m.from}</span>
                  {!m.fromMe && <span className="font-mono text-xs text-zinc-500">{m.fromAddress}</span>}
                  <span className="font-mono text-xs text-zinc-600 truncate">to {m.to}</span>
                  <span className="ml-auto font-mono text-[11px] text-zinc-500">{new Date(m.date).toLocaleString()}</span>
                </div>
                <p dir="auto" className="text-sm text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">{m.text || '(no text)'}</p>
                {m.attachments.length > 0 && <p className="mt-2 font-mono text-[11px] text-zinc-500">Attached: {m.attachments.join(', ')} (open in Gmail)</p>}
              </li>
            ))}
          </ol>
          <div className="mt-4">
            {sent && <p className="mb-3 font-mono text-xs text-emerald-400">Sent.</p>}
            {replying && last ? (
              <Composer to={replyTo} replyTo={last.id} onSent={() => { setReplying(false); setSent(true); load(); }} onCancel={() => setReplying(false)} />
            ) : (
              <button type="button" onClick={() => { setReplying(true); setSent(false); }} className={cn(button, 'py-2 inline-flex items-center gap-2')}>
                <Reply className="w-4 h-4" aria-hidden /> Reply
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

function MailView({ sub, onSub }: { sub: string; onSub: (s: string) => void }) {
  const [status, setStatus] = useState<Connection | null>(null);
  const [error, setError] = useState('');
  const loadStatus = () => api<Connection>('gmail-status').then(setStatus).catch(e => setError(errorText(e)));
  useEffect(() => { loadStatus(); }, []);
  const notice = sub.startsWith('mail:') ? sub.slice(5) : '';
  const thread = sub.startsWith('thread:') ? sub.slice(7) : '';
  const compose = sub.startsWith('compose:') ? sub.slice(8) : null;
  return (
    <>
      <ConnectionBar status={status} notice={notice} onChange={loadStatus} />
      {error && <p className="font-mono text-xs text-red-400">{error}</p>}
      {status?.connected && (thread ? <Thread id={thread} onSub={onSub} /> : <MailList onSub={onSub} compose={compose} />)}
    </>
  );
}

// ---------- Tab ----------

export function OutreachTab({ sub, onSub }: { sub: string; onSub: (s: string) => void }) {
  const mail = /^(mail|thread:|compose:)/.test(sub);
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <h2 className="font-display font-bold text-xl text-white tracking-wide">Outreach</h2>
          <p className="mt-1 text-xs text-zinc-500">Where the plugins were offered, who answered, who posted. Mail is spacekidlabs@gmail.com.</p>
        </div>
        <div role="group" aria-label="View" className="flex gap-1 font-mono text-[11px] uppercase tracking-widest">
          {([['', 'Places'], ['mail', 'Mail']] as const).map(([s, l]) => (
            <button key={l} type="button" aria-pressed={mail === Boolean(s)} onClick={() => onSub(s)}
              className={cn('px-3 py-1.5 border transition-colors', mail === Boolean(s) ? 'border-brand-orange text-brand-orange bg-brand-orange/10' : 'border-zinc-800 text-zinc-400 hover:text-white')}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {mail ? <MailView sub={sub} onSub={onSub} /> : <Places onSub={onSub} />}
    </section>
  );
}
