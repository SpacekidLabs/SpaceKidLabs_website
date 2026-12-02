import { useState, type FormEvent } from 'react';
import { Pencil, Plus, ScrollText, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { postJson } from '../../lib/devApi';
import { useLive } from './useLive';
import { errorText, ghostButton, input } from './ui';
import { Empty, Panel, Problem } from './RepoPanels';

/**
 * The decisions log (worker/decisions.ts) in the Projects tab: rules for one project, and rules for every project ("*").
 * Claude reads the same list through the connector (list_decisions). Changing a rule adds a new one and keeps the old
 * one in the history; retiring drops it from the list.
 */

export interface Decision {
  id: string; repo: string; text: string; why: string; created: number; source: string; supersededBy: string | null; retired: number | null;
}

const EVERY = '*';
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function DecisionLine({ x, onChanged, onError }: { x: Decision; onChanged: () => void; onError: (e: string) => void; key?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(x.text);
  const [why, setWhy] = useState(x.why);
  const [busy, setBusy] = useState(false);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    postJson('decision-replace', { id: x.id, text: text.trim(), why: why.trim() })
      .then(() => { setEditing(false); onChanged(); })
      .catch(err => onError(errorText(err)))
      .finally(() => setBusy(false));
  };
  const retire = () => {
    if (!confirm(`Retire this decision?\n\n${x.text}\n\nIt leaves the list (Claude stops following it) and stays in the history.`)) return;
    postJson('decision-retire', { id: x.id }).then(onChanged).catch(err => onError(errorText(err)));
  };

  if (editing) {
    return (
      <li>
        <form onSubmit={save} className="space-y-2">
          <textarea className={cn(input, 'min-h-[4rem]')} aria-label="Decision" value={text} onChange={e => setText(e.target.value)} maxLength={2000} />
          <input className={input} aria-label="Why" placeholder="Why (optional)" value={why} onChange={e => setWhy(e.target.value)} maxLength={2000} />
          <span className="flex gap-2">
            <button type="submit" disabled={busy || !text.trim()} className={cn(ghostButton, 'py-1.5')}>Save as new wording</button>
            <button type="button" onClick={() => { setEditing(false); setText(x.text); setWhy(x.why); }} className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">Cancel</button>
          </span>
        </form>
      </li>
    );
  }
  return (
    <li className="group flex items-start gap-2 text-sm">
      <span className="text-brand-orange shrink-0" aria-hidden>·</span>
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="block text-zinc-200 leading-relaxed whitespace-pre-line">{x.text}</span>
        <span className="block text-xs text-zinc-500 leading-relaxed">
          {x.why && <>{x.why} · </>}{day(x.created)}
        </span>
      </span>
      <span className="flex gap-1 shrink-0 opacity-60 group-hover:opacity-100">
        <button type="button" onClick={() => setEditing(true)} aria-label="Change this decision" title="Change" className="p-1 text-zinc-500 hover:text-white"><Pencil className="w-3.5 h-3.5" aria-hidden /></button>
        <button type="button" onClick={retire} aria-label="Retire this decision" title="Retire" className="p-1 text-zinc-500 hover:text-white"><X className="w-3.5 h-3.5" aria-hidden /></button>
      </span>
    </li>
  );
}

function AddDecision({ repo, onChanged, onError }: { repo: string; onChanged: () => void; onError: (e: string) => void }) {
  const [text, setText] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    postJson('decision-save', { repo, text: text.trim(), why: why.trim() })
      .then(() => { setText(''); setWhy(''); onChanged(); })
      .catch(err => onError(errorText(err)))
      .finally(() => setBusy(false));
  };
  return (
    <form onSubmit={add} className="flex flex-wrap items-center gap-2">
      <input className={cn(input, 'flex-[2] min-w-[14rem] py-1.5')} placeholder={repo === EVERY ? 'New rule for every project' : 'New decision'} aria-label="New decision"
        value={text} onChange={e => setText(e.target.value)} maxLength={2000} />
      <input className={cn(input, 'flex-1 min-w-[10rem] py-1.5')} placeholder="Why (optional)" aria-label="Why" value={why} onChange={e => setWhy(e.target.value)} maxLength={2000} />
      <button type="submit" disabled={busy || !text.trim()} className={cn(ghostButton, 'py-1.5 inline-flex items-center gap-1.5')}>
        <Plus className="w-3.5 h-3.5" aria-hidden /> Add
      </button>
    </form>
  );
}

function History({ repo, refresh }: { repo: string; refresh: number }) {
  const { data, error } = useLive<{ decisions: Decision[] }>(`decisions?repo=${encodeURIComponent(repo)}&history=1`, refresh);
  const old = data?.decisions.filter(x => x.repo === repo && (x.supersededBy || x.retired)) ?? [];
  if (error) return <Problem text={error} />;
  if (!data) return <Empty text="Loading…" />;
  if (!old.length) return <Empty text="Nothing replaced or retired yet." />;
  return (
    <ul className="space-y-1.5">
      {old.map(x => (
        <li key={x.id} className="text-xs text-zinc-500 leading-relaxed">
          <span className="line-through">{x.text}</span> · {x.retired ? `retired ${day(x.retired)}` : 'replaced'} · decided {day(x.created)}
        </li>
      ))}
    </ul>
  );
}

/** One list with its add form. `repo` "*" is the every-project list. */
function DecisionList({ repo, list, onChanged }: { repo: string; list: Decision[]; onChanged: () => void }) {
  const [error, setError] = useState('');
  const [history, setHistory] = useState(false);
  const [n, setN] = useState(0);
  const changed = () => { setError(''); setN(v => v + 1); onChanged(); };
  return (
    <div className="space-y-4">
      {error && <Problem text={error} />}
      {list.length
        ? <ul className="space-y-3">{list.map(x => <DecisionLine key={x.id} x={x} onChanged={changed} onError={setError} />)}</ul>
        : <Empty text={repo === EVERY ? 'No rules for every project yet.' : 'No decisions for this project yet. Add one below, or tell Claude to save one.'} />}
      <AddDecision repo={repo} onChanged={changed} onError={setError} />
      <button type="button" onClick={() => setHistory(v => !v)} aria-expanded={history}
        className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-white">
        {history ? 'Hide' : 'Show'} history
      </button>
      {history && <History repo={repo} refresh={n} />}
    </div>
  );
}

/** The project page: this project's decisions, then the rules for every project (which apply here too). */
export function DecisionsPanel({ repo }: { repo: string }) {
  const [reload, setReload] = useState(0);
  const { data, error } = useLive<{ decisions: Decision[] }>(`decisions?repo=${encodeURIComponent(repo)}`, reload);
  const own = data?.decisions.filter(x => x.repo === repo) ?? [];
  const every = data?.decisions.filter(x => x.repo === EVERY) ?? [];
  return (
    <Panel title="Decisions" action={<ScrollText className="w-4 h-4 text-zinc-500" aria-hidden />}>
      {error && !data && <Problem text={error} />}
      {!data ? (!error && <Empty text="Loading…" />) : (
        <div className="space-y-6">
          <DecisionList repo={repo} list={own} onChanged={() => setReload(v => v + 1)} />
          {every.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">Also: rules for every project · {every.length}</h3>
              <ul className="space-y-1.5">
                {every.map(x => <li key={x.id} className="text-xs text-zinc-400 leading-relaxed">· {x.text}</li>)}
              </ul>
            </section>
          )}
        </div>
      )}
    </Panel>
  );
}

/** The Projects overview: the every-project rules, folded away until opened. */
export function EveryProjectRules() {
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const { data, error } = useLive<{ repos: Record<string, Decision[]> }>('decisions', reload);
  const every = data?.repos[EVERY] ?? [];
  const projects = data ? Object.keys(data.repos).filter(r => r !== EVERY).length : 0;
  return (
    <Panel title={`Rules for every project${data ? ` · ${every.length}` : ''}`}
      action={<button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} className="font-mono text-[11px] uppercase tracking-widest text-zinc-400 hover:text-white">{open ? 'Hide' : 'Show'}</button>}>
      {error && !data && <Problem text={error} />}
      {!open
        ? <p className="text-xs text-zinc-500">{data ? `${every.length} rules here, and decisions in ${projects} project${projects === 1 ? '' : 's'}. Claude reads them before releasing or publishing.` : 'Loading…'}</p>
        : data && <DecisionList repo={EVERY} list={every} onChanged={() => setReload(v => v + 1)} />}
    </Panel>
  );
}
