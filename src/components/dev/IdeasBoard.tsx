import { useState, type DragEvent } from 'react';
import { Paperclip } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Idea } from './LaunchpadTab';

/**
 * Launchpad → Board: the ideas on screen grouped by project, one column each, with "Unsorted" first for ideas that
 * have no project. Drag a card to another column (or use its project picker on a phone) to move it; click its
 * text to open it in the list.
 */

const UNSORTED = '';
const DAY = 86_400_000;

const short = (t: number) => {
  const d = Math.floor((Date.now() - t) / DAY);
  return d < 1 ? 'today' : d < 14 ? `${d}d` : d < 60 ? `${Math.floor(d / 7)}w` : `${Math.floor(d / 30)}mo`;
};

function BoardCard({ idea, projects, onMove, onOpen }: {
  idea: Idea; projects: string[]; onMove: (project: string | null) => void; onOpen: () => void; key?: string;
}) {
  const old = idea.status === 'inbox' && Date.now() - idea.created > 14 * DAY;
  const first = idea.text.split('\n').find(l => l.trim()) ?? '';
  const label = first || idea.files[0]?.name || 'Idea with files';
  return (
    <li draggable onDragStart={e => { e.dataTransfer.setData('text/x-idea', idea.id); e.dataTransfer.effectAllowed = 'move'; }}
      className={cn('border bg-zinc-950/60 p-3 space-y-2 cursor-grab active:cursor-grabbing', old ? 'border-amber-900/60' : 'border-zinc-800')}>
      <button type="button" onClick={onOpen} className="block text-left text-sm text-zinc-200 hover:text-brand-orange line-clamp-3 break-words w-full">
        {label}
      </button>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] text-zinc-500">
        <span className={cn(old && 'text-amber-400')} title={new Date(idea.created).toLocaleString()}>{short(idea.created)}</span>
        {idea.files.length > 0 && <span className="inline-flex items-center gap-0.5"><Paperclip className="w-3 h-3" aria-hidden />{idea.files.length}</span>}
        {idea.source === 'phone' && <span>phone</span>}
        {idea.source === 'mcp' && <span>Claude</span>}
        {idea.tags.slice(0, 3).map(t => <span key={t} className="text-zinc-400">#{t}</span>)}
        <select aria-label="Move to project" value={idea.project ?? UNSORTED} onChange={e => onMove(e.target.value || null)}
          className="ml-auto bg-black/40 border border-zinc-800 text-zinc-500 font-mono text-[10px] px-1 py-0.5 max-w-[8rem]">
          <option value={UNSORTED}>Unsorted</option>
          {projects.map(p => <option key={p} value={p}>{p}</option>)}
          {idea.project && !projects.includes(idea.project) && <option value={idea.project}>{idea.project}</option>}
        </select>
      </div>
    </li>
  );
}

export function IdeasBoard({ ideas, projects, onMove, onOpen }: {
  ideas: Idea[]; projects: string[]; onMove: (id: string, project: string | null) => Promise<unknown>; onOpen: (id: string) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const [moving, setMoving] = useState<Record<string, string | null>>({});

  // Shown right away while the move is saved.
  const placed = ideas.map(i => (i.id in moving ? { ...i, project: moving[i.id] } : i));
  const byProject = new Map<string, Idea[]>();
  for (const i of placed) byProject.set(i.project ?? UNSORTED, [...(byProject.get(i.project ?? UNSORTED) ?? []), i]);
  const columns = [
    UNSORTED,
    ...[...byProject.keys()].filter(k => k !== UNSORTED).sort((a, b) => byProject.get(b)!.length - byProject.get(a)!.length || a.localeCompare(b)),
  ];

  const move = (id: string, project: string | null) => {
    const idea = ideas.find(i => i.id === id);
    if (!idea || (idea.project ?? null) === project) return;
    setMoving(m => ({ ...m, [id]: project }));
    onMove(id, project).finally(() => setMoving(m => { const { [id]: _, ...rest } = m; return rest; }));
  };
  const drop = (column: string) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/x-idea');
    if (id) move(id, column || null);
  };

  return (
    <div className="flex gap-3 overflow-x-auto pb-3 -mx-1 px-1 snap-x">
      {columns.map(c => {
        const list = byProject.get(c) ?? [];
        return (
          <section key={c || 'unsorted'} aria-label={c || 'Unsorted'}
            onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(c); }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(o => (o === c ? null : o)); }}
            onDrop={drop(c)}
            className={cn('w-64 shrink-0 snap-start border p-2 transition-colors', over === c ? 'border-brand-orange bg-brand-orange/5' : 'border-zinc-900 bg-zinc-900/30')}>
            <h3 className="flex items-baseline gap-2 px-1 pb-2 font-mono text-[11px] uppercase tracking-widest">
              <span className={cn('truncate', c ? 'text-zinc-300 normal-case tracking-normal text-xs' : 'text-zinc-500')}>{c || 'Unsorted'}</span>
              <span className="text-zinc-600">{list.length}</span>
            </h3>
            {list.length
              ? <ul className="space-y-2">{list.map(i => <BoardCard key={i.id} idea={i} projects={projects} onMove={p => move(i.id, p)} onOpen={() => onOpen(i.id)} />)}</ul>
              : <p className="px-1 py-6 text-center font-mono text-[11px] text-zinc-600 border border-dashed border-zinc-800">{c ? 'Drop here' : 'Everything has a project'}</p>}
          </section>
        );
      })}
      {columns.length === 1 && (
        <p className="self-center px-4 font-mono text-[11px] text-zinc-600 max-w-xs">
          Give an idea a project (its picker, or ask Claude to triage the inbox) and it gets its own column.
        </p>
      )}
    </div>
  );
}
