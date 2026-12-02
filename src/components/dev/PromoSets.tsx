import { useEffect, useState } from 'react';
import { ArrowUpRight, CalendarClock, Layers, Youtube } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, postJson } from '../../lib/devApi';
import { button, errorText, ghostButton, input } from './ui';

/**
 * Promo sets (worker/promosets.ts): a release's Story, Reel and carousel, made by Claude from the project's promo recipe
 * and published together with one button. Recipes (how each showcase video is cut) are edited on the Ship tab.
 */

interface SetDraft {
  id: string; kind: string; caption: string; label: string | null; ready: boolean;
  state: 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed'; publishAt: number | null; permalink: string | null; error: string | null;
  files: Array<{ name: string; size: number; received: number; uploaded: boolean }>;
}
export interface PromoSet {
  id: string; repo: string; ref: string; label: string; created: number; youtube: string[]; ready: boolean;
  state: 'draft' | 'scheduled' | 'publishing' | 'published' | 'mixed' | 'failed';
  parts: Array<{ part: 'story' | 'reel' | 'carousel'; draft: SetDraft | null }>;
}

const small = cn(ghostButton, 'py-1.5 px-3 text-[11px] inline-flex items-center gap-1.5');
const tone: Record<string, string> = {
  draft: 'border-amber-700/70 text-amber-300', scheduled: 'border-sky-800 text-sky-300', publishing: 'border-sky-800 text-sky-300',
  published: 'border-emerald-800 text-emerald-400', failed: 'border-red-800 text-red-400', mixed: 'border-zinc-700 text-zinc-300',
};

function withZone(local: string): string {
  const off = -new Date(local).getTimezoneOffset();
  const p = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${local}:00${off < 0 ? '-' : '+'}${p(off / 60)}:${p(off % 60)}`;
}

function SetCard({ set, onChange }: { key?: string; set: PromoSet; onChange: () => void }) {
  const [at, setAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const live = set.parts.filter(p => p.draft);
  const waiting = live.filter(p => p.draft!.state === 'draft' || p.draft!.state === 'failed');

  async function run(path: string, data: object, ok: string) {
    setBusy(true); setMessage(null);
    try { await postJson(path, data); setMessage({ ok: true, text: ok }); onChange(); } catch (err) { setMessage({ ok: false, text: errorText(err) }); } finally { setBusy(false); }
  }

  return (
    <li className="border border-zinc-800 p-4 space-y-3">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-zinc-500">
        <Layers className="w-3.5 h-3.5 text-brand-orange" aria-hidden />
        <span className="text-zinc-200 text-sm font-sans">{set.label}</span>
        <span className={cn('px-1.5 py-0.5 border uppercase tracking-widest text-[9px]', tone[set.state])}>{set.state}</span>
        {set.youtube.length > 0
          ? <span className="inline-flex items-center gap-1 text-zinc-400"><Youtube className="w-3 h-3" aria-hidden /> video linked</span>
          : <span className="inline-flex items-center gap-1 text-amber-400"><Youtube className="w-3 h-3" aria-hidden /> no YouTube video linked yet</span>}
      </p>
      <ul className="space-y-2">
        {set.parts.map(p => (
          <li key={p.part} className="grid sm:grid-cols-[6rem_1fr_auto] gap-x-3 gap-y-1 items-start text-sm">
            <span className="font-mono text-[11px] uppercase tracking-widest text-zinc-400 pt-0.5">{p.part}</span>
            {p.draft ? (
              <span className="min-w-0 space-y-0.5">
                <span className="block text-zinc-300 whitespace-pre-wrap break-words line-clamp-3">{p.draft.caption || <span className="text-zinc-500">No caption (Stories have none)</span>}</span>
                <span className="block font-mono text-[10px] text-zinc-500">
                  {p.draft.files.map(f => (f.uploaded ? f.name : `${f.name} ${Math.round((f.received / f.size) * 100)}%`)).join(', ')}
                  {p.draft.state === 'scheduled' && p.draft.publishAt && ` · ${new Date(p.draft.publishAt).toLocaleString()}`}
                </span>
                {p.draft.error && <span className="block font-mono text-[10px] text-red-400">{p.draft.error}</span>}
              </span>
            ) : <span className="text-zinc-500">dropped</span>}
            <span className="flex items-center gap-3">
              {p.draft && <span className={cn('px-1.5 py-0.5 border uppercase tracking-widest text-[9px] font-mono', tone[p.draft.state])}>{p.draft.state}</span>}
              {p.draft?.permalink && <a href={p.draft.permalink} target="_blank" rel="noreferrer" className="text-zinc-300 hover:text-white" aria-label={`${p.part} on Instagram`}><ArrowUpRight className="w-3.5 h-3.5" aria-hidden /></a>}
              {p.draft && (p.draft.state === 'draft' || p.draft.state === 'failed') && (
                <button type="button" disabled={busy} className="font-mono text-[11px] text-zinc-500 hover:text-red-400"
                  onClick={() => confirm(`Drop the ${p.part} from ${set.label}?`) && run('instagram-set-drop', { id: set.id, part: p.part }, 'Dropped.')}>drop</button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {waiting.length > 0 && (
        <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
          {set.ready ? (
            <>
              <button type="button" className={cn(button, 'py-1.5')}
                onClick={() => confirm(`Publish ${waiting.map(p => p.part).join(', ')} for ${set.label} on @spacekidlabs now? They are public at once.`) && run('instagram-set-publish', { id: set.id }, 'Publishing. Reels take a few minutes.')}>
                Publish set now
              </button>
              <input type="datetime-local" className={cn(input, 'w-auto')} value={at} onChange={e => setAt(e.target.value)} aria-label={`Schedule (${zone})`} />
              <button type="button" className={small} disabled={!at}
                onClick={() => confirm(`Publish ${set.label}'s set on ${new Date(at).toLocaleString()} (${zone})?`) && run('instagram-set-publish', { id: set.id, at: withZone(at) }, 'Scheduled.')}>
                <CalendarClock className="w-3.5 h-3.5" aria-hidden /> Schedule set
              </button>
            </>
          ) : <span className="font-mono text-[11px] text-amber-400">Waiting for files to reach Drive.</span>}
        </fieldset>
      )}
      {message && <p role="status" className={cn('font-mono text-xs', message.ok ? 'text-emerald-400' : 'text-red-400')}>{message.text}</p>}
    </li>
  );
}

/** Sets on the Instagram tab. `onLoaded` hands the drafts in sets to the Drafts list, which leaves them out. */
export function PromoSets({ reload, onChange, onLoaded }: { reload: number; onChange: () => void; onLoaded: (draftIds: Set<string>) => void }) {
  const [sets, setSets] = useState<PromoSet[] | null>(null);
  const [error, setError] = useState('');
  const load = () => api<{ sets: PromoSet[] }>('instagram-sets').then(r => {
    setSets(r.sets); setError('');
    onLoaded(new Set(r.sets.flatMap(s => s.parts.map(p => p.draft?.id).filter((x): x is string => !!x))));
  }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, [reload]);
  useEffect(() => {
    if (!sets?.some(s => s.parts.some(p => p.draft?.state === 'publishing'))) return;
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [sets]);
  if (error) return <p className="font-mono text-xs text-red-400">Promo sets: {error}</p>;
  if (!sets?.length) return null;
  return (
    <div className="space-y-2">
      <h3 className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">Promo sets · {sets.length}</h3>
      <ul className="space-y-3">{sets.map(s => <SetCard key={s.id} set={s} onChange={() => { load(); onChange(); }} />)}</ul>
    </div>
  );
}

// ---------- Recipes (Ship tab) ----------

interface Recipe { repo: string; recipe: Record<string, unknown>; updated: number }

function RecipeRow({ r, onSaved }: { key?: string; r: Recipe; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(JSON.stringify(r.recipe, null, 2));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setText(JSON.stringify(r.recipe, null, 2)), [r.updated]);
  const save = async () => {
    setMessage(null);
    let recipe: unknown;
    try { recipe = JSON.parse(text); } catch { setMessage({ ok: false, text: 'That is not valid JSON.' }); return; }
    try { await postJson('instagram-recipe-save', { repo: r.repo, recipe }); setMessage({ ok: true, text: 'Saved.' }); onSaved(); } catch (err) { setMessage({ ok: false, text: errorText(err) }); }
  };
  const story = r.recipe.story as { start: number; end: number } | undefined;
  const reel = r.recipe.reel as { start: number; end: number } | undefined;
  const t = (c?: { start: number; end: number }) => (c ? `${c.start}–${c.end}s` : '?');
  return (
    <li className="border border-zinc-900 p-3 space-y-2">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} className="w-full flex flex-wrap items-baseline gap-x-4 gap-y-1 text-left">
        <span className="font-mono text-sm text-white">{r.repo}</span>
        <span className="font-mono text-[11px] text-zinc-500">story {t(story)} · reel {t(reel)} · {(r.recipe.frames as unknown[] | undefined)?.length ?? 0} frames</span>
        <span className="ml-auto font-mono text-[11px] text-zinc-500">{open ? 'close' : 'edit'}</span>
      </button>
      {open && (
        <div className="space-y-2">
          <textarea className={cn(input, 'min-h-[16rem] font-mono text-xs')} value={text} onChange={e => setText(e.target.value)} aria-label={`${r.repo} recipe`} spellCheck={false} />
          <button type="button" className={small} onClick={save}>Save recipe</button>
          {message && <p role="status" className={cn('font-mono text-xs', message.ok ? 'text-emerald-400' : 'text-red-400')}>{message.text}</p>}
        </div>
      )}
    </li>
  );
}

/** The Ship tab's list of promo recipes. New ones come from Claude (save_promo_recipe). */
export function PromoRecipes() {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [error, setError] = useState('');
  const load = () => api<{ recipes: Recipe[] }>('instagram-recipes').then(r => { setRecipes(r.recipes); setError(''); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  return (
    <section className="space-y-4">
      <h2 className="font-display font-bold text-xl text-white tracking-wide">Promo recipes</h2>
      <p className="text-sm text-zinc-400 max-w-2xl">How each project's showcase video is cut into a Story, a Reel and a carousel. Claude makes the set from these, and you publish it as one.</p>
      {error && <p className="font-mono text-xs text-red-400">{error}</p>}
      {recipes && (recipes.length
        ? <ul className="space-y-2">{recipes.map(r => <RecipeRow key={r.repo} r={r} onSaved={load} />)}</ul>
        : <p className="text-sm text-zinc-500">No recipes yet. Ask Claude to save one for a project.</p>)}
    </section>
  );
}
