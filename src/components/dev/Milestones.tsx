import { useEffect, useState, type FormEvent } from 'react';
import { CircleCheck, CircleDot, Flag, Plus } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, postJson } from '../../lib/devApi';
import { errorText, ghostButton, input } from './ui';
import { ago, Empty, ExtLink, Panel, Problem } from './RepoPanels';

/**
 * Roadmap from GitHub milestones (worker/milestones.ts), shown in the Projects tab: the next milestone on each
 * project card, and every milestone with its issues on the project page.
 */

export interface Milestone {
  number: number; title: string; description: string; due: string | null; url: string;
  state: 'open' | 'closed'; open: number; closed: number;
}
interface MsIssue { number: number; title: string; state: 'open' | 'closed'; url: string; updated: string; labels: string[]; milestone: number | null }
interface RepoRoadmap { milestones: Array<Milestone & { issues: MsIssue[] }>; unassigned: MsIssue[] }

let overview: Promise<{ repos: Record<string, Milestone[]> }> | null = null;

/** Open milestones of every project, loaded once per page and shared by the cards. */
export function useMilestoneOverview(reload = 0) {
  const [repos, setRepos] = useState<Record<string, Milestone[]> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (reload || !overview) overview = api('milestones');
    let live = true;
    overview.then(r => { if (live) { setRepos(r.repos); setError(''); } }).catch(e => { overview = null; if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [reload]);
  return { repos, error };
}

const pct = (m: Milestone) => (m.open + m.closed ? Math.round((100 * m.closed) / (m.open + m.closed)) : 0);
const dueText = (due: string | null) =>
  due ? new Date(due).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';

export function Progress({ m, className }: { m: Milestone; className?: string }) {
  return (
    <span className={cn('block h-1 bg-zinc-800 overflow-hidden', className)} role="progressbar" aria-valuenow={pct(m)} aria-valuemin={0} aria-valuemax={100}
      aria-label={`${m.title}: ${m.closed} of ${m.open + m.closed} done`}>
      <span className={cn('block h-full', m.state === 'closed' ? 'bg-zinc-500' : 'bg-brand-orange')} style={{ width: `${pct(m)}%` }} />
    </span>
  );
}

/** One line on a project card: the next milestone and how far along it is. */
export function NextMilestone({ m, more }: { m: Milestone; more: number }) {
  const overdue = m.due && Date.parse(m.due) < Date.now();
  return (
    <span className="block space-y-1">
      <span className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-400">
        <Flag className="w-3 h-3 text-brand-orange shrink-0" aria-hidden />
        <span className="text-zinc-200 truncate">{m.title}</span>
        <span>{m.closed}/{m.open + m.closed}</span>
        {m.due && <span className={cn(overdue && 'text-amber-400')}>· {overdue ? 'was due' : 'due'} {dueText(m.due)}</span>}
        {more > 0 && <span className="ml-auto text-zinc-600">+{more}</span>}
      </span>
      <Progress m={m} />
    </span>
  );
}

function IssueLine({ i, milestones, onMove }: { i: MsIssue; milestones?: Milestone[]; onMove?: (to: number | null) => void; key?: number }) {
  const sizes = i.labels.filter(l => l.startsWith('size:') || l === 'now');
  return (
    <li className="flex items-baseline gap-2 text-sm">
      {i.state === 'open'
        ? <CircleDot className="w-4 h-4 text-emerald-400 shrink-0 translate-y-0.5" aria-label="open" />
        : <CircleCheck className="w-4 h-4 text-zinc-500 shrink-0 translate-y-0.5" aria-label="closed" />}
      <ExtLink href={i.url} className={cn('truncate', i.state === 'open' ? 'text-zinc-200' : 'text-zinc-500 line-through')}>#{i.number} {i.title}</ExtLink>
      {sizes.map(l => <span key={l} className={cn('font-mono text-[10px] shrink-0', l === 'now' ? 'text-red-400' : 'text-zinc-500')}>{l.replace('size:', '')}</span>)}
      {milestones && onMove ? (
        <select aria-label={`Milestone for #${i.number}`} value={i.milestone ?? ''} onChange={e => onMove(e.target.value ? Number(e.target.value) : null)}
          className="ml-auto shrink-0 bg-black/40 border border-zinc-800 text-zinc-400 font-mono text-[10px] px-1 py-0.5">
          <option value="">No milestone</option>
          {milestones.map(m => <option key={m.number} value={m.number}>{m.title}</option>)}
        </select>
      ) : <span className="ml-auto text-xs text-zinc-500 shrink-0">{ago(i.updated)}</span>}
    </li>
  );
}

/** The project page's roadmap: open milestones with their issues, issues without one, and a form for a new one. `refresh` going up reloads it quietly. */
export function RoadmapPanel({ repo, repoUrl, refresh = 0, onChanged }: { repo: string; repoUrl: string; refresh?: number; onChanged?: () => void }) {
  const [data, setData] = useState<RepoRoadmap | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [showClosed, setShowClosed] = useState(false);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { setData(null); setError(''); }, [repo]);
  useEffect(() => {
    let live = true;
    api<RepoRoadmap>(`milestones?repo=${encodeURIComponent(repo)}`).then(r => { if (live) { setData(r); setError(''); } }).catch(e => live && setError(errorText(e)));
    return () => { live = false; };
  }, [repo, reload, refresh]);

  const changed = () => { setReload(n => n + 1); onChanged?.(); };
  const move = (issue: number, to: number | null) =>
    postJson('milestone-assign', { repo, issues: [issue], milestone: to }).then(changed).catch(e => setError(errorText(e)));
  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    postJson('milestone-save', { repo, title: title.trim(), due: due || null })
      .then(() => { setTitle(''); setDue(''); changed(); })
      .catch(err => setError(errorText(err)))
      .finally(() => setBusy(false));
  };

  const open = data?.milestones.filter(m => m.state === 'open') ?? [];
  const closed = data?.milestones.filter(m => m.state === 'closed') ?? [];

  return (
    <Panel title="Roadmap" action={<ExtLink href={`${repoUrl}/milestones`} className="font-mono text-[11px] text-zinc-400">On GitHub</ExtLink>}>
      {error && <Problem text={error} />}
      {!data ? (!error && <Empty text="Loading…" />) : (
        <div className="space-y-6">
          {!open.length && <Empty text="No open milestone. Add one below, or ask Claude to set up the roadmap." />}
          {open.map((m, n) => (
            <section key={m.number} className="space-y-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <Flag className={cn('w-4 h-4 shrink-0 translate-y-0.5', n === 0 ? 'text-brand-orange' : 'text-zinc-500')} aria-hidden />
                <ExtLink href={m.url} className="font-display font-bold text-lg text-white">{m.title}</ExtLink>
                {n === 0 && <span className="font-mono text-[10px] uppercase tracking-widest text-brand-orange border border-brand-orange/40 px-1">next</span>}
                <span className="font-mono text-[11px] text-zinc-400">{m.closed} of {m.open + m.closed} done · {pct(m)}%</span>
                {m.due && <span className={cn('font-mono text-[11px]', Date.parse(m.due) < Date.now() ? 'text-amber-400' : 'text-zinc-500')}>due {dueText(m.due)}</span>}
              </div>
              {m.description && <p className="text-xs text-zinc-400 leading-relaxed">{m.description}</p>}
              <Progress m={m} className="h-1.5" />
              {m.issues.length
                ? <ul className="space-y-1.5 pt-1">{m.issues.map(i => <IssueLine key={i.number} i={i} milestones={open} onMove={to => move(i.number, to)} />)}</ul>
                : <Empty text="No issues in this milestone yet." />}
            </section>
          ))}

          {data.unassigned.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">No milestone · {data.unassigned.length}</h3>
              <ul className="space-y-1.5">{data.unassigned.map(i => <IssueLine key={i.number} i={i} milestones={open} onMove={to => move(i.number, to)} />)}</ul>
            </section>
          )}

          <form onSubmit={create} className="flex flex-wrap items-center gap-2">
            <input className={cn(input, 'max-w-[12rem] py-1.5')} placeholder="New milestone, e.g. 0.7.0" aria-label="New milestone title" value={title} onChange={e => setTitle(e.target.value)} maxLength={100} />
            <input type="date" className={cn(input, 'max-w-[10rem] py-1.5')} aria-label="Due date (optional)" value={due} onChange={e => setDue(e.target.value)} />
            <button type="submit" disabled={busy || !title.trim()} className={cn(ghostButton, 'py-1.5 inline-flex items-center gap-1.5')}>
              <Plus className="w-3.5 h-3.5" aria-hidden /> Add
            </button>
          </form>

          {closed.length > 0 && (
            <div className="space-y-2">
              <button type="button" onClick={() => setShowClosed(v => !v)} aria-expanded={showClosed}
                className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">
                {showClosed ? 'Hide' : 'Show'} {closed.length} closed
              </button>
              {showClosed && (
                <ul className="space-y-2">
                  {closed.map(m => (
                    <li key={m.number} className="space-y-1">
                      <span className="flex items-baseline gap-2 text-sm">
                        <ExtLink href={m.url} className="text-zinc-400">{m.title}</ExtLink>
                        <span className="font-mono text-[11px] text-zinc-600">{m.closed} of {m.open + m.closed} done</span>
                      </span>
                      <Progress m={m} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
