import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, ChevronRight, Repeat, SkipForward, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, ApiError, keepAnswer, lastAnswer, postJson } from '../../lib/devApi';
import { useLive, useRetry } from './useLive';
import { KEEP_UP, useOnReturn } from './useOnReturn';
import { button, errorText, ghostButton, input } from './ui';

/**
 * Launchpad: the latest weekly review (written by Claude) and today's issues.
 * Today is the automatic pick (worker/focus.ts) until you accept the one Claude suggests on weekday mornings
 * (worker/morning.ts): the suggestion waits above it, and each issue can be swapped or taken out first.
 * "Not today" on the automatic pick is remembered until midnight, for /dev and the phone alike; "Done" closes the issue as completed.
 */
interface Pick { repo: string; number: number; title: string; url: string; size: string | null; now: boolean; waitedDays: number; why: string }
/** An issue as GitHub has it now (worker/morning.ts). */
interface OpenIssue {
  repo: string; number: number; title: string; url: string; state: 'open' | 'closed'; size: string | null;
  priority: 'now' | 'later' | null; milestone: string | null; waitedDays: number;
}
interface MorningIssue extends OpenIssue { why: string }
interface Morning { day: string; state: 'pending' | 'accepted' | 'dismissed' | null; note: string; picks: MorningIssue[] }
interface Review { id: string; created: number; markdown: string }

interface Today { pick: Pick[]; open: number }

const dayKey = () => new Date().toLocaleDateString('en-CA');

export function WeeklyReview() {
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const review = useLive<{ review: Review | null }>('review', reload).data?.review;
  useOnReturn(() => setReload(n => n + 1), KEEP_UP);
  if (!review) return null;
  const days = Math.floor((Date.now() - review.created) / 86_400_000);
  return (
    <section className="border border-zinc-800 bg-zinc-950/40">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-zinc-900/60">
        {open ? <ChevronDown className="w-4 h-4 text-zinc-500" aria-hidden /> : <ChevronRight className="w-4 h-4 text-zinc-500" aria-hidden />}
        <span className="font-display font-bold text-white tracking-wide">Weekly review</span>
        <span className="font-mono text-[11px] text-zinc-500">by Claude · {days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}</span>
        {!open && <span className="ml-2 truncate text-sm text-zinc-400">{review.markdown.replace(/^#+\s*/gm, '').split('\n').find(l => l.trim()) ?? ''}</span>}
      </button>
      {open && <div className="px-4 pb-4 text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed">{review.markdown}</div>}
    </section>
  );
}

const key = (p: { repo: string; number: number }) => `${p.repo}#${p.number}`;
const small = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-widest border disabled:opacity-40';
const details = (p: OpenIssue) => [p.priority === 'now' && 'now', p.size, p.milestone && `milestone ${p.milestone}`].filter(Boolean).join(' · ');

/** The suggestion waiting for a decision. Swapping and taking out happen here only; Accept sends the result. */
function Suggestion({ morning, onDecide, busy }: { key?: string; morning: Morning; onDecide: (picks: MorningIssue[] | null) => void; busy: boolean }) {
  const [picks, setPicks] = useState(morning.picks);
  const [swapping, setSwapping] = useState('');
  const [options, setOptions] = useState<OpenIssue[] | null>(null);
  const [error, setError] = useState('');

  function openSwap(k: string) {
    setSwapping(swapping === k ? '' : k);
    if (!options) api<{ issues: OpenIssue[] }>('morning-options').then(r => setOptions(r.issues)).catch(e => setError(errorText(e)));
  }
  function swap(from: MorningIssue, to: string) {
    const issue = options?.find(o => key(o) === to);
    if (!issue) return;
    setPicks(picks.map(p => (p === from ? { ...issue, why: 'your swap' } : p)));
    setSwapping('');
  }
  const taken = new Set(picks.map(key));
  const repos: string[] = [...new Set<string>((options ?? []).map(o => o.repo))].sort((a, b) => a.localeCompare(b));
  const open = picks.filter(p => p.state === 'open');

  return (
    <section aria-labelledby="suggested-h" className="border border-brand-orange/50 bg-brand-orange/5 p-4">
      <div className="mb-3">
        <h2 id="suggested-h" className="font-display font-bold text-xl text-white tracking-wide">Suggested for today</h2>
        <p className="mt-1 font-mono text-[11px] text-zinc-500">Nothing is set until you accept.{morning.note && ` ${morning.note}`}</p>
      </div>
      <ul className="grid gap-3 md:grid-cols-3">
        {picks.map(p => (
          <li key={key(p)} className="border border-zinc-800 bg-zinc-950/60 p-4 flex flex-col min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500 mb-1.5">{p.repo} #{p.number}</p>
            <a href={p.url} target="_blank" rel="noreferrer" className={cn('leading-snug flex-grow hover:text-white', p.state === 'open' ? 'text-zinc-100' : 'text-zinc-500 line-through')}>
              {p.title} <ArrowUpRight className="inline w-3 h-3 text-zinc-500" aria-hidden />
            </a>
            {p.why && <p className="mt-2 text-xs text-zinc-400">{p.why}</p>}
            {details(p) && <p className="mt-1 font-mono text-[10px] text-zinc-500">{details(p)}</p>}
            <div className="flex flex-wrap gap-2 mt-3">
              <button type="button" aria-expanded={swapping === key(p)} onClick={() => openSwap(key(p))} className={cn(small, 'border-zinc-800 text-zinc-400 hover:text-white')}>
                <Repeat className="w-3.5 h-3.5" aria-hidden /> Swap
              </button>
              {picks.length > 1 && (
                <button type="button" onClick={() => setPicks(picks.filter(x => x !== p))} aria-label={`Take out ${p.repo} #${p.number}`}
                  className={cn(small, 'border-zinc-800 text-zinc-400 hover:text-white')}>
                  <X className="w-3.5 h-3.5" aria-hidden /> Take out
                </button>
              )}
            </div>
            {swapping === key(p) && (
              <select aria-label={`Swap ${p.repo} #${p.number} for`} value="" disabled={!options} onChange={e => swap(p, e.target.value)} className={cn(input, 'mt-3 w-full')}>
                <option value="">{options ? 'Choose another issue…' : 'Loading…'}</option>
                {repos.map(r => (
                  <optgroup key={r} label={r}>
                    {options!.filter(o => o.repo === r && !taken.has(key(o))).map(o => (
                      <option key={key(o)} value={key(o)}>#{o.number} {o.title}{o.priority === 'now' ? ' (now)' : ''}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="mt-3 font-mono text-xs text-red-400">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 mt-4">
        <button type="button" className={button} disabled={busy || !open.length} onClick={() => onDecide(open)}>
          Accept {open.length === 1 ? 'this one' : `these ${open.length}`}
        </button>
        <button type="button" className={ghostButton} disabled={busy} onClick={() => onDecide(null)}>No thanks</button>
      </div>
    </section>
  );
}

export function TodayPanel({ onChange }: { onChange: () => void }) {
  const [pick, setPick] = useState<Pick[] | null>(() => lastAnswer<Today>(`today:${dayKey()}`)?.pick ?? null);
  const [morning, setMorning] = useState<Morning | null>(null);
  const [open, setOpen] = useState(() => lastAnswer<Today>(`today:${dayKey()}`)?.open ?? 0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  // GitHub's search can still list an issue for a moment after it was closed.
  const closed = useRef<string[]>([]);

  const load = useRetry(() => Promise.all([
    api<Today>(`today?day=${dayKey()}&exclude=${encodeURIComponent(closed.current.slice(0, 50).join(','))}`)
      .then(r => { setPick(r.pick); setOpen(r.open); setError(''); keepAnswer(`today:${dayKey()}`, r); }).catch(e => { setError(errorText(e)); throw e; }),
    // Without a database there is just no suggestion; one already on screen stays.
    api<Morning>(`morning?day=${dayKey()}`).then(setMorning).catch(e => { if (e instanceof ApiError && e.temporary) throw e; }),
  ]));
  useEffect(() => { load(); }, []);
  // Claude may add drafts or close issues while this tab is open.
  useOnReturn(() => load(), KEEP_UP);

  async function skip(p: Pick) {
    setBusy(key(p));
    try {
      await postJson('today-skip', { day: dayKey(), ref: key(p) });
      await load();
    } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  }
  async function done(p: { repo: string; number: number }) {
    setBusy(key(p));
    try {
      await postJson('issue-save', { repo: p.repo, number: p.number, state: 'closed', reason: 'completed' });
      closed.current = [key(p), ...closed.current];
      onChange();
      await load();
    } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  }
  /** The issues to set for the day, or null to dismiss and go back to the automatic pick. */
  async function decide(picks: MorningIssue[] | null) {
    if (!morning) return;
    setBusy('decide');
    try {
      setMorning(await postJson<Morning>('morning', picks?.length
        ? { day: morning.day, accept: true, picks: picks.map(({ repo, number, why }) => ({ repo, number, why })) }
        : { day: morning.day, accept: false }));
      setError('');
    } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  }

  const accepted = morning?.state === 'accepted' && morning.picks.length ? morning.picks : null;
  if (accepted) {
    const left = accepted.filter(p => p.state === 'open').length;
    return (
      <section aria-labelledby="today-h">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
          <h2 id="today-h" className="font-display font-bold text-xl text-white tracking-wide">Today</h2>
          <span className="font-mono text-[11px] text-zinc-500">{left ? `${left} of ${accepted.length} to go` : 'All done'}</span>
          <button type="button" disabled={Boolean(busy)} onClick={() => decide(null)} className="ml-auto font-mono text-[11px] text-zinc-500 hover:text-white underline">Use the automatic pick</button>
        </div>
        {error && <p className="mb-3 font-mono text-xs text-red-400">Today: {error}</p>}
        <ul className="grid gap-3 md:grid-cols-3">
          {accepted.map(p => (
            <IssueCard key={key(p)} repo={p.repo} number={p.number} title={p.title} url={p.url} now={p.priority === 'now'} closed={p.state === 'closed'}
              why={[p.why, details(p)].filter(Boolean).join(' · ')} busy={Boolean(busy)} onDone={() => done(p)}
              onSkip={() => decide(accepted.filter(x => x !== p))} />
          ))}
        </ul>
      </section>
    );
  }

  const suggestion = morning?.state === 'pending' && morning.picks.length ? morning : null;
  const automatic = pick?.length ? pick : null;
  if (error && !automatic && !suggestion) return <p className="font-mono text-xs text-red-400">Today: {error}</p>;
  if (!suggestion && !automatic) return null;
  return (
    <div className="space-y-6">
      {suggestion && <Suggestion key={suggestion.day + suggestion.picks.map(key).join()} morning={suggestion} onDecide={decide} busy={busy === 'decide'} />}
      {error && <p className="font-mono text-xs text-red-400">Today: {error}</p>}
      {automatic && (
        <section aria-labelledby="today-h">
          <div className="flex items-baseline gap-3 mb-3">
            <h2 id="today-h" className="font-display font-bold text-xl text-white tracking-wide">Today</h2>
            <span className="font-mono text-[11px] text-zinc-500">{automatic.length} of {open} open issues not marked "later" · "now" and small ones first</span>
          </div>
          <ul className="grid gap-3 md:grid-cols-3">
            {automatic.map(p => (
              <IssueCard key={key(p)} repo={p.repo} number={p.number} title={p.title} url={p.url} now={p.now} why={p.why}
                busy={busy === key(p)} onDone={() => done(p)} onSkip={() => skip(p)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function IssueCard({ repo, number, title, url, now, why, closed = false, busy, onDone, onSkip }: {
  key?: string; repo: string; number: number; title: string; url: string; now: boolean; why: string; closed?: boolean; busy: boolean;
  onDone: () => void; onSkip: () => void;
}) {
  return (
    <li className={cn('border bg-zinc-950/40 p-4 flex flex-col min-w-0', now && !closed ? 'border-brand-orange/50' : 'border-zinc-800')}>
      <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500 mb-1.5">{repo} #{number}</p>
      <a href={url} target="_blank" rel="noreferrer" className={cn('leading-snug flex-grow hover:text-white', closed ? 'text-zinc-500 line-through' : 'text-zinc-100')}>
        {title} <ArrowUpRight className="inline w-3 h-3 text-zinc-500" aria-hidden />
      </a>
      <p className="mt-2 font-mono text-[10px] text-zinc-500">{why}</p>
      {closed ? (
        <p className="mt-3 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-emerald-400"><Check className="w-3.5 h-3.5" aria-hidden /> Done</p>
      ) : (
        <div className="flex gap-2 mt-3">
          <button type="button" disabled={busy} onClick={onDone} className={cn(small, 'border-emerald-900/70 text-emerald-400 hover:text-emerald-300')}>
            <Check className="w-3.5 h-3.5" aria-hidden /> Done
          </button>
          <button type="button" disabled={busy} onClick={onSkip} className={cn(small, 'border-zinc-800 text-zinc-400 hover:text-white')}>
            <SkipForward className="w-3.5 h-3.5" aria-hidden /> Not today
          </button>
        </div>
      )}
    </li>
  );
}
