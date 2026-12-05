import { useEffect, useState } from 'react';
import { CheckCircle2, Music2, RefreshCw, Send } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, postJson } from '../../lib/devApi';
import { button, errorText, ghostButton } from './ui';
import { ago } from './RepoPanels';

/**
 * TikTok (@spacekidlabs, worker/tiktok.ts): connect, and send draft videos to the TikTok inbox. Nothing is posted from
 * here: TikTok shows a sent video as a notification in the app, where the caption is added and it is posted.
 */

interface Status { configured: boolean; connected: boolean; account: { name: string; avatar: string } | null }
type State = 'uploading' | 'processing' | 'inbox' | 'posted' | 'failed';
export interface Send { id: string; draftId: string; name: string; size: number; state: State; progress: number; note: string | null; created: string; updated: string }
interface Draft { id: string; name: string; group: string; size: number; durationMs: number | null; width: number | null; height: number | null; modified: string }

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Sends a draft video to the TikTok inbox: opens the upload, has the Worker copy it from Drive chunk by chunk, then
 * watches TikTok process it for up to a minute. Reports each step through `onSend`.
 */
export async function sendToTikTok(draft: string, onSend: (s: Send) => void): Promise<Send> {
  let { send } = await postJson<{ send: Send }>('tiktok-send', { draft });
  onSend(send);
  while (send.state === 'uploading') {
    ({ send } = await postJson<{ send: Send }>('tiktok-next', { id: send.id }));
    onSend(send);
  }
  for (let n = 0; n < 12 && send.state === 'processing'; n++) {
    await wait(5000);
    ({ send } = await postJson<{ send: Send }>('tiktok-check', { id: send.id }));
    onSend(send);
  }
  return send;
}

export const sendLabel = (s: Send) => ({
  uploading: `Sending to TikTok… ${Math.round(s.progress * 100)}%`,
  processing: 'TikTok is processing it…',
  inbox: 'In the TikTok inbox: post it from the app',
  posted: 'Posted on TikTok',
  failed: s.note ?? 'TikTok could not use it',
}[s.state]);

const stateColor = (s: State) => (s === 'failed' ? 'text-red-400' : s === 'inbox' || s === 'posted' ? 'text-emerald-400' : 'text-zinc-400');

/** "Send to TikTok drafts" for one draft video (also used in Video drafts' player). */
export function TikTokButton({ draft, className, onDone }: { key?: string; draft: string; className?: string; onDone?: () => void }) {
  const [send, setSend] = useState<Send | null>(null);
  const [error, setError] = useState('');
  const busy = send?.state === 'uploading' || send?.state === 'processing';
  async function go() {
    if (!confirm('Send this video to the @spacekidlabs TikTok inbox? Nothing is posted: you finish it in the TikTok app.')) return;
    setError(''); setSend(null);
    try { await sendToTikTok(draft, setSend); } catch (e) { setError(errorText(e)); }
    onDone?.();
  }
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-2', className)}>
      <button type="button" disabled={busy} onClick={go} className={cn(ghostButton, 'py-1.5 inline-flex items-center gap-1.5')}>
        <Music2 className="w-3.5 h-3.5" aria-hidden /> {busy ? 'Sending…' : 'Send to TikTok drafts'}
      </button>
      {(send || error) && <span role="status" className={cn('font-mono text-[11px]', error ? 'text-red-400' : stateColor(send!.state))}>{error || sendLabel(send!)}</span>}
    </span>
  );
}

interface Reel { id: string; url: string; type: string; reel: boolean; caption: string; published: string; thumbnail: string | null }

/** "Send to TikTok drafts" for an Instagram Reel: the Worker copies the posted file into Drive drafts (Reels), then sends it. */
function ReelButton({ post, onDone }: { key?: string; post: string; onDone: () => void }) {
  const [send, setSend] = useState<Send | null>(null);
  const [step, setStep] = useState('');
  const [error, setError] = useState('');
  const busy = Boolean(step) || send?.state === 'uploading' || send?.state === 'processing';
  async function go() {
    if (!confirm('Send this Reel to the @spacekidlabs TikTok inbox? Nothing is posted: you finish it in the TikTok app.')) return;
    setError(''); setSend(null); setStep('Copying from Instagram…');
    try {
      const { draft } = await postJson<{ draft: string }>('tiktok-from-ig', { post });
      setStep('');
      await sendToTikTok(draft, setSend);
    } catch (e) { setError(errorText(e)); }
    setStep('');
    onDone();
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy} onClick={go} className={cn(ghostButton, 'py-1.5 inline-flex items-center gap-1.5')}>
        <Music2 className="w-3.5 h-3.5" aria-hidden /> {busy ? 'Sending…' : 'Send to TikTok drafts'}
      </button>
      {(step || send || error) && (
        <span role="status" className={cn('font-mono text-[11px]', error ? 'text-red-400' : send ? stateColor(send.state) : 'text-zinc-400')}>
          {error || step || sendLabel(send!)}
        </span>
      )}
    </span>
  );
}

function Connection({ status, notice, onChange }: { status: Status; notice: string; onChange: () => void }) {
  const [error, setError] = useState('');
  async function connect() {
    try { location.href = (await api<{ url: string }>('tiktok-connect')).url; } catch (err) { setError(errorText(err)); }
  }
  async function disconnect() {
    if (!confirm('Disconnect TikTok? Sending to TikTok stops until you connect again.')) return;
    try { await postJson('tiktok-disconnect', {}); onChange(); } catch (err) { setError(errorText(err)); }
  }
  return (
    <div className="flex flex-wrap items-center gap-3 border border-zinc-800 bg-zinc-950/40 px-4 py-3">
      <Music2 className={cn('w-4 h-4', status.connected ? 'text-emerald-400' : 'text-zinc-500')} aria-hidden />
      {!status.configured ? (
        <span className="text-sm text-zinc-400">TikTok isn't set up yet (TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET, see docs/HOSTING.md).</span>
      ) : status.connected ? (
        <>
          {status.account?.avatar && <img src={status.account.avatar} alt="" className="w-6 h-6 rounded-full" referrerPolicy="no-referrer" />}
          <span className="text-sm text-zinc-300">Connected as <span className="font-mono text-zinc-100">{status.account?.name || 'TikTok account'}</span></span>
          <span className="flex-grow" />
          <button type="button" onClick={disconnect} className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">Disconnect</button>
        </>
      ) : (
        <>
          <span className="text-sm text-zinc-400">Connect with the @spacekidlabs TikTok account (the app's sandbox only lets that account in).</span>
          <span className="flex-grow" />
          <button type="button" onClick={connect} className={cn(button, 'py-2')}>Connect TikTok</button>
        </>
      )}
      {(notice || error) && (
        <p role="status" className={cn('w-full font-mono text-xs', error || notice !== 'connected' ? 'text-red-400' : 'text-emerald-400')}>
          {error || (notice === 'connected' ? 'TikTok connected.' : notice)}
        </p>
      )}
    </div>
  );
}

/** The short code in a Reel's link (instagram.com/reel/<code>/); copies in Drive carry it in their name. */
const codeOf = (url: string) => /\/(?:reel|p)\/([A-Za-z0-9_-]+)/.exec(url)?.[1] ?? '';
const firstLine = (caption: string) => caption.split('\n')[0].trim();

const mb = (n: number) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;

export function TikTokTab({ notice }: { notice: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [sends, setSends] = useState<Send[]>([]);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [ready, setReady] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [draftError, setDraftError] = useState('');
  const [reels, setReels] = useState<Reel[] | null>(null);

  async function load() {
    setError('');
    try {
      const [s, l] = await Promise.all([api<Status>('tiktok-status'), api<{ sends: Send[] }>('tiktok-sends')]);
      setStatus(s); setSends(l.sends);
    } catch (e) { setError(errorText(e)); }
  }
  async function loadDrafts() {
    setDraftError('');
    try {
      const d = await api<{ drafts: Draft[]; ready: Record<string, number>; posted?: Record<string, unknown> }>('vdraft-list');
      setDrafts(d.drafts.filter(x => !d.posted?.[x.id]));
      setReady(d.ready ?? {});
    } catch (e) { setDraftError(errorText(e)); }
  }
  async function loadReels() {
    try {
      const o = await api<{ posts: Reel[] }>('instagram-overview');
      // Oldest first, the order they went out on Instagram.
      setReels(o.posts.filter(p => p.type === 'video').sort((a, b) => a.published.localeCompare(b.published)));
    } catch { setReels([]); }
  }
  useEffect(() => { load(); loadDrafts(); loadReels(); }, []);

  async function check(s: Send) {
    try {
      const { send } = await postJson<{ send: Send }>('tiktok-check', { id: s.id });
      setSends(list => list.map(x => (x.id === send.id ? send : x)));
    } catch (e) { setError(errorText(e)); }
  }

  // Sends of Instagram Reels, found by the Reel's code in the copy's name; the newest send of each Reel wins.
  const reelOf = (s: Send) => reels?.find(r => { const c = codeOf(r.url); return c && s.name.includes(c); });
  const titleOf = (s: Send) => { const r = reelOf(s); return r ? `${firstLine(r.caption) || 'Instagram Reel'} (Reel)` : s.name; };
  const sendOfReel = (r: Reel) => { const c = codeOf(r.url); return c ? sends.find(s => s.state !== 'failed' && s.name.includes(c)) : undefined; };
  const unsent = (reels ?? []).filter(r => !sendOfReel(r));
  const sentReels = (reels ?? []).filter(r => sendOfReel(r));

  // Ready drafts first, then vertical ones (TikTok is 9:16), newest first within each.
  const sorted = [...(drafts ?? [])].sort((a, b) =>
    Number(!!ready[b.id]) - Number(!!ready[a.id])
    || Number((b.height ?? 0) > (b.width ?? 0)) - Number((a.height ?? 0) > (a.width ?? 0))
    || b.modified.localeCompare(a.modified));

  return (
    <div className="space-y-8">
      {status ? <Connection status={status} notice={notice} onChange={load} /> : !error && <p className="font-mono text-xs text-zinc-500">Loading…</p>}
      {error && <p className="font-mono text-xs text-red-400">{error}</p>}

      <section>
        <div className="flex items-baseline gap-3 mb-3">
          <h2 className="font-mono text-xs uppercase tracking-widest text-zinc-400">Sent to TikTok</h2>
          <span className="flex-grow" />
          <button type="button" onClick={load} aria-label="Reload" className="p-1 text-zinc-500 hover:text-white"><RefreshCw className="w-3.5 h-3.5" aria-hidden /></button>
        </div>
        {sends.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing sent yet. A sent video shows up as a notification in the TikTok app: open it, add the caption and post.</p>
        ) : (
          <ul className="divide-y divide-zinc-900 border border-zinc-900">
            {sends.map(s => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                {s.state === 'inbox' || s.state === 'posted' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden /> : <Send className="w-3.5 h-3.5 text-zinc-500" aria-hidden />}
                <span className="text-sm text-zinc-200 line-clamp-1 max-w-[28rem]" title={s.name}>{titleOf(s)}</span>
                <span className={cn('font-mono text-[11px]', stateColor(s.state))}>{sendLabel(s)}</span>
                <span className="flex-grow" />
                <span className="font-mono text-[11px] text-zinc-600">{ago(s.created)}</span>
                {(s.state === 'processing' || s.state === 'inbox') && (
                  <button type="button" onClick={() => check(s)} className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">Check</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {status?.connected && reels && reels.length > 0 && (
        <section>
          <h2 className="font-mono text-xs uppercase tracking-widest text-zinc-400 mb-1">Instagram Reels</h2>
          <p className="text-xs text-zinc-500 mb-3">The exact files posted on Instagram, oldest first. Sending copies one into Video drafts → Reels first.</p>
          {unsent.length === 0 ? (
            <p className="text-sm text-zinc-500">Every Reel is on TikTok or in its inbox.</p>
          ) : (
            <ul className="divide-y divide-zinc-900 border border-zinc-900">
              {unsent.map(r => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
                  <a href={r.url} target="_blank" rel="noreferrer" className="text-sm text-zinc-200 hover:text-white line-clamp-1 max-w-[28rem]">{firstLine(r.caption) || r.url}</a>
                  <span className="font-mono text-[11px] text-zinc-500">{new Date(r.published).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                  <span className="flex-grow" />
                  <ReelButton key={r.id} post={r.id} onDone={load} />
                </li>
              ))}
            </ul>
          )}
          {sentReels.length > 0 && (
            <p className="mt-2 font-mono text-[11px] text-zinc-500">
              <CheckCircle2 className="inline w-3 h-3 mr-1 text-emerald-400" aria-hidden />
              {sentReels.length} sent: {sentReels.map(r => firstLine(r.caption).split(/[:,.]/)[0]).join(' · ')} (see Sent to TikTok above)
            </p>
          )}
        </section>
      )}

      {status?.connected && (
        <section>
          <h2 className="font-mono text-xs uppercase tracking-widest text-zinc-400 mb-1">Send a draft video</h2>
          <p className="text-xs text-zinc-500 mb-3">
            From Video drafts on Drive. Vertical 9:16, 3 seconds to 10 minutes. TikTok holds at most 5 unposted videos a day.
          </p>
          {draftError && <p className="font-mono text-xs text-red-400">{draftError}</p>}
          {!drafts && !draftError && <p className="font-mono text-xs text-zinc-500">Loading drafts…</p>}
          {drafts && drafts.length === 0 && <p className="text-sm text-zinc-500">No draft videos. Add them in Video drafts.</p>}
          {drafts && drafts.length > 0 && (
            <ul className="divide-y divide-zinc-900 border border-zinc-900">
              {sorted.slice(0, 30).map(d => (
                <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
                  <span className="text-sm text-zinc-200 break-all">{d.name}</span>
                  {ready[d.id] && <span className="font-mono text-[10px] uppercase tracking-widest text-emerald-400">ready</span>}
                  <span className="font-mono text-[11px] text-zinc-500">
                    {[d.group, d.width && `${d.width}×${d.height}`, d.durationMs && `${Math.round(d.durationMs / 1000)} s`, mb(d.size)].filter(Boolean).join(' · ')}
                  </span>
                  <span className="flex-grow" />
                  {(() => {
                    const sent = sends.find(x => x.draftId === d.id && x.state !== 'failed');
                    return sent
                      ? <span className={cn('inline-flex items-center gap-1 font-mono text-[11px]', stateColor(sent.state))}><CheckCircle2 className="w-3 h-3" aria-hidden /> {sendLabel(sent)}</span>
                      : <TikTokButton key={d.id} draft={d.id} onDone={load} />;
                  })()}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
