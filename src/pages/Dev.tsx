import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, ExternalLink, Lightbulb, LogOut, Mic, Pencil, Play, Square, Trash2 } from 'lucide-react';
import { useSamplePlayer } from '../components/samples/useSamplePlayer';
import { Waveform } from '../components/samples/Waveform';
import { Layout } from '../components/Layout';
import { usePageTitle } from '../lib/usePageTitle';
import { cn } from '../lib/utils';
import { analyse, encodeMp3, sketchWaveform } from '../lib/devAudio';
import { PACKS, SAMPLES } from '../data/samples';
import { POSTS } from '../posts';
import type { Sketch } from '../data/sketches';
import { api, clearLast, postJson } from '../lib/devApi';
import { useRetry } from '../components/dev/useLive';
import { OverviewTab } from '../components/dev/OverviewTab';
import { IssuesTab } from '../components/dev/IssuesTab';
import { ProjectsTab } from '../components/dev/ProjectsTab';
import { ShipTab } from '../components/dev/ShipTab';
import { YouTubeTab } from '../components/dev/YouTubeTab';
import { InstagramTab } from '../components/dev/InstagramTab';
import { TikTokTab } from '../components/dev/TikTokTab';
import { MessagesTab } from '../components/dev/MessagesTab';
import { OutreachTab } from '../components/dev/OutreachTab';
import { VideosTab } from '../components/dev/VideosTab';
import { DriveConnection, DriveFolder, publishSamples, QueuedReleases, uploadOriginal, useDrive, type FolderStatus } from '../components/dev/DriveSamples';
import { LaunchpadTab, POST_HANDOFF, type PostHandoff } from '../components/dev/LaunchpadTab';
import { PostPreview } from '../components/dev/PostPreview';
import { button, errorText, Field, ghostButton, input, label } from '../components/dev/ui';
import { ACCENTS } from '../lib/accents';
import { DEFAULT_POST_TYPE, POST_TYPES } from '../lib/postTypes';
import { CardTitle, Eyebrow, PageTitle } from '../components/ui/Heading';

/**
 * /dev: the owner's dashboard, from any browser: the Launchpad (quick capture and the private idea inbox), all GitHub
 * projects and their issues, plus the website's traffic and adding sketches, samples and archive posts.
 * Saving goes to the Worker (worker/dev.ts), which commits to GitHub; the push redeploys the site.
 * The password and GitHub token live only in Cloudflare; this page never sees them.
 */

const REPO_URL = 'https://github.com/SpacekidLabs/SpaceKidLabs_website';
/** Keep each upload under the Worker's 100 MB request limit (base64 inside adds a third). */
const BATCH_BYTES = 40_000_000;

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

type Status = { kind: 'idle' } | { kind: 'busy'; text: string } | { kind: 'ok'; text: string; sha?: string; href?: string } | { kind: 'error'; text: string };

function StatusLine({ status }: { status: Status }) {
  if (status.kind === 'idle') return null;
  return (
    <p
      role="status"
      className={cn(
        'mt-4 font-mono text-xs leading-relaxed',
        status.kind === 'error' ? 'text-red-400' : status.kind === 'ok' ? 'text-emerald-400' : 'text-zinc-400',
      )}
    >
      {status.text}
      {status.kind === 'ok' && status.sha && (
        <>
          {' '}
          <a href={`${REPO_URL}/commit/${status.sha}`} target="_blank" rel="noreferrer" className="underline hover:text-white">
            commit {status.sha.slice(0, 7)}
          </a>
          . Live on the site in about 2 minutes
          {status.href && <> at <Link to={status.href} className="underline hover:text-white">{status.href}</Link></>}.
        </>
      )}
    </p>
  );
}

// ---------- Sketches ----------

function SketchesTab() {
  const [kind, setKind] = useState<'demo' | 'idea'>('demo');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [text, setText] = useState('');
  const [tags, setTags] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [list, setList] = useState<Sketch[] | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [editing, setEditing] = useState<Sketch | null>(null);
  const [audioMode, setAudioMode] = useState<'keep' | 'remove'>('keep');

  const reset = () => {
    setEditing(null); setKind('demo'); setTitle(''); setDate(today()); setText(''); setTags(''); setFile(null); setFileKey(k => k + 1); setAudioMode('keep');
  };
  function startEdit(s: Sketch) {
    setEditing(s); setKind(s.kind); setTitle(s.title); setDate(s.date); setText(s.text ?? ''); setTags((s.tags ?? []).join(', '));
    setFile(null); setFileKey(k => k + 1); setAudioMode('keep'); setStatus({ kind: 'idle' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const load = () => api<{ sketches: Sketch[] }>('content').then(r => setList(r.sketches)).catch(e => setStatus({ kind: 'error', text: errorText(e) }));
  useEffect(() => { load(); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const form = new FormData();
      // Waveform for /sketches, made from the MP3 that gets uploaded (none if the browser can't read it).
      let wave: { peaks: string; duration: number } | null = null;
      if (kind === 'demo' && file) {
        let mp3: Blob = file;
        if (!/\.mp3$/i.test(file.name)) {
          setStatus({ kind: 'busy', text: 'Reading audio…' });
          const { buffer } = await analyse(file);
          mp3 = await encodeMp3(buffer, { kbps: 192, onProgress: f => setStatus({ kind: 'busy', text: `Encoding MP3… ${Math.round(f * 100)}%` }) });
        }
        setStatus({ kind: 'busy', text: 'Drawing the waveform…' });
        wave = await sketchWaveform(mp3);
        form.set('audio', mp3, 'audio.mp3');
      }
      form.set('meta', JSON.stringify({ kind, title, date, text, tags: tags.split(','), ...wave, ...(editing && { id: editing.id, audio: audioMode }) }));
      setStatus({ kind: 'busy', text: 'Saving to GitHub…' });
      const r = await api<{ sha: string; id: string }>(editing ? 'sketch-update' : 'sketch', { method: 'POST', body: form });
      setStatus({ kind: 'ok', text: `${editing ? 'Updated' : 'Saved'} "${title}":`, sha: r.sha, href: `/sketches#${r.id}` });
      reset();
      load();
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }

  async function remove(s: Sketch) {
    if (!confirm(`Delete "${s.title}"${s.file ? ' and its audio' : ''}? It stays in the Git history.`)) return;
    try {
      setStatus({ kind: 'busy', text: `Deleting "${s.title}"…` });
      const r = await postJson<{ sha: string }>('sketch-delete', { id: s.id });
      if (editing?.id === s.id) reset();
      setStatus({ kind: 'ok', text: `Deleted "${s.title}":`, sha: r.sha });
      load();
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }

  return (
    <div className="grid md:grid-cols-[1fr_1fr] gap-10">
      <form onSubmit={submit} className="space-y-5">
        {editing && (
          <div className="flex items-center justify-between gap-3 border border-brand-orange/40 bg-brand-orange/5 px-4 py-2.5">
            <span className="font-mono text-xs text-brand-orange truncate">Editing "{editing.title}"</span>
            <button type="button" onClick={reset} className="font-mono text-[11px] uppercase tracking-widest text-zinc-400 hover:text-white shrink-0">Cancel</button>
          </div>
        )}
        <div role="group" aria-label="Kind" className="flex gap-2 font-mono text-xs uppercase tracking-widest">
          {(['demo', 'idea'] as const).map(k => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
              className={cn('px-4 py-2 border transition-colors', kind === k ? 'border-brand-orange text-brand-orange bg-brand-orange/10' : 'border-zinc-800 text-zinc-400 hover:text-white')}>
              {k === 'demo' ? 'Demo' : 'Idea'}
            </button>
          ))}
        </div>
        <Field name="Title"><input className={input} value={title} onChange={e => setTitle(e.target.value)} required maxLength={200} /></Field>
        <Field name="Date"><input type="date" className={input} value={date} onChange={e => setDate(e.target.value)} required /></Field>
        {kind === 'demo' && (
          <Field name={editing?.file ? 'Replace audio' : 'Audio'} hint={editing?.file
            ? 'Pick a file to replace the current audio, or leave empty to keep it.'
            : "WAV, MP3, AIFF or FLAC. Anything that isn't MP3 is converted in your browser. Leave empty for a placeholder."}>
            <input key={fileKey} type="file" accept="audio/*,.wav,.mp3,.aif,.aiff,.flac" onChange={e => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-zinc-400 file:mr-4 file:px-4 file:py-2 file:border-0 file:bg-zinc-800 file:text-zinc-200 file:font-mono file:text-xs file:uppercase" />
          </Field>
        )}
        {kind === 'demo' && editing?.file && !file && (
          <label className="flex items-center gap-2 text-sm text-zinc-400 cursor-pointer">
            <input type="checkbox" checked={audioMode === 'remove'} onChange={e => setAudioMode(e.target.checked ? 'remove' : 'keep')} className="accent-brand-orange" />
            Remove the current audio (it becomes a placeholder)
          </label>
        )}
        <Field name={kind === 'demo' ? 'Note' : 'The idea'} hint="Blank line = new paragraph.">
          <textarea className={cn(input, 'min-h-32')} value={text} onChange={e => setText(e.target.value)} />
        </Field>
        <Field name="Tags" hint="Comma separated, e.g. 120 BPM, F minor, WIP"><input className={input} value={tags} onChange={e => setTags(e.target.value)} /></Field>
        <button className={button} disabled={status.kind === 'busy' || !title}>{editing ? 'Save changes' : `Save ${kind}`}</button>
        <StatusLine status={status} />
      </form>

      <div>
        <Eyebrow as="h2" className="mb-1.5">Sketches ({list?.length ?? '…'}{list?.some(s => s.hidden) ? `, ${list.filter(s => s.hidden).length} draft` : ''})</Eyebrow>
        <ul className="divide-y divide-zinc-900 border-y border-zinc-900">
          {list?.map(s => (
            <li key={s.id} className="flex items-center gap-3 py-2.5">
              {s.kind === 'demo' ? <Mic className="w-4 h-4 text-brand-orange shrink-0" aria-hidden /> : <Lightbulb className="w-4 h-4 text-brand-gold shrink-0" aria-hidden />}
              <span className="flex-grow min-w-0">
                <span className="block truncate text-sm text-zinc-200">
                  {s.hidden && <span className="mr-2 px-1.5 py-0.5 border border-amber-700/70 font-mono text-[9px] uppercase tracking-widest text-amber-300 align-middle"
                    title="Not on the site yet. Publish it from the Launchpad (Drafts).">Draft</span>}
                  {s.title}
                </span>
                <span className="font-mono text-[10px] text-zinc-500">{s.date}{s.kind === 'demo' && !s.file && ' · no audio'}</span>
              </span>
              <button type="button" onClick={() => startEdit(s)} disabled={status.kind === 'busy'} aria-label={`Edit ${s.title}`}
                className={cn('p-2 transition-colors', editing?.id === s.id ? 'text-brand-orange' : 'text-zinc-500 hover:text-white')}><Pencil className="w-4 h-4" aria-hidden /></button>
              <button type="button" onClick={() => remove(s)} disabled={status.kind === 'busy'} aria-label={`Delete ${s.title}`}
                className="p-2 text-zinc-500 hover:text-red-400 transition-colors"><Trash2 className="w-4 h-4" aria-hidden /></button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------- Samples ----------

function SamplesTab({ sub }: { sub: string }) {
  const [pack, setPack] = useState(PACKS[0].id);
  const [category, setCategory] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [maxSeconds, setMaxSeconds] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [fileKey, setFileKey] = useState(0);
  const drive = useDrive();
  const [toDrive, setToDrive] = useState(true);
  const [keepHidden, setKeepHidden] = useState(false);
  const upload = toDrive && Boolean(drive.status?.connected);
  /** "drive:<message>" after coming back from Google's sign-in. */
  const driveNotice = sub.startsWith('drive:') ? sub.slice(6) : '';

  const categories = useMemo(() => [...new Set(SAMPLES.filter(s => s.pack === pack).map(s => s.category))], [pack]);
  const counts = useMemo(() => Object.fromEntries(PACKS.map(p => [p.id, SAMPLES.filter(s => s.pack === p.id).length])), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      // Files already in the pack's Drive folder (same name) are linked, not uploaded again.
      const existing = new Map<string, string>();
      if (upload) {
        setStatus({ kind: 'busy', text: 'Reading the pack\'s Drive folder…' });
        const st = await api<FolderStatus>(`drive-folder?pack=${encodeURIComponent(pack)}`);
        for (const f of st.driveFiles) existing.set(f.name.toLowerCase(), f.id);
      }
      const done: Parameters<typeof publishSamples>[2] = [];
      for (const [i, file] of files.entries()) {
        const n = `${i + 1} of ${files.length}: ${file.name}`;
        let driveId: string | undefined;
        if (upload) {
          driveId = existing.get(file.name.toLowerCase());
          if (!driveId) driveId = await uploadOriginal(pack, file, f => setStatus({ kind: 'busy', text: `Uploading to Drive ${n} (${Math.round(f * 100)}%)` }));
        }
        setStatus({ kind: 'busy', text: `Making preview ${n}` });
        const a = await analyse(file);
        const mp3 = await encodeMp3(a.buffer, { kbps: 192, maxSeconds });
        done.push({ meta: { name: file.name, duration: a.duration, format: a.format, sizeBytes: file.size, peaks: a.peaks, ...(driveId && { driveId }) }, mp3 });
      }
      const sha = await publishSamples(pack, category, done, text => setStatus({ kind: 'busy', text }), keepHidden);
      setStatus({
        kind: 'ok', sha, href: keepHidden ? undefined : `/samples?pack=${pack}`,
        text: `${keepHidden ? 'Saved' : 'Added'} ${files.length} sample${files.length > 1 ? 's' : ''} to ${PACKS.find(p => p.id === pack)?.title}${upload ? ', originals on Drive' : ''}${keepHidden ? ', hidden: show them in Edit samples below when ready' : ''}:`,
      });
      setFiles([]); setFileKey(k => k + 1);
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }

  return (
    <div className="space-y-16">
    <div className="space-y-6">
      <DriveConnection drive={drive} notice={driveNotice} />
      {drive.status?.connected && <QueuedReleases />}
    </div>
    <form onSubmit={submit} className="space-y-5 max-w-xl">
      <CardTitle>Add samples</CardTitle>
      <Field name="Pack">
        <select className={input} value={pack} onChange={e => { setPack(e.target.value); setCategory(''); }}>
          {PACKS.map(p => <option key={p.id} value={p.id}>{p.title} ({counts[p.id]})</option>)}
        </select>
      </Field>
      {drive.status?.connected && <DriveFolder pack={pack} />}
      <Field name="Category" hint={categories.length ? `In this pack: ${categories.join(', ')}` : 'A new category name'}>
        <input className={input} value={category} onChange={e => setCategory(e.target.value)} list="dev-categories" required maxLength={60} />
        <datalist id="dev-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
      </Field>
      <Field name="Files" hint={upload
        ? 'Pick several at once. Names are kept as they are (e.g. “VRAC Kick 7.wav”). The originals go to the pack\'s Drive folder, and MP3 previews to the site.'
        : 'Pick several at once. Names are kept as they are (e.g. “VRAC Kick 7.wav”). The originals stay on your computer; only MP3 previews are uploaded.'}>
        <input key={fileKey} type="file" multiple accept="audio/*,.wav,.mp3,.aif,.aiff,.flac" onChange={e => setFiles([...(e.target.files ?? [])])}
          className="block w-full text-sm text-zinc-400 file:mr-4 file:px-4 file:py-2 file:border-0 file:bg-zinc-800 file:text-zinc-200 file:font-mono file:text-xs file:uppercase" />
      </Field>
      {drive.status?.connected && (
        <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
          <input type="checkbox" checked={toDrive} onChange={e => setToDrive(e.target.checked)} className="accent-brand-orange" />
          Upload the originals to the pack's Drive folder and link them (download buttons work right away)
        </label>
      )}
      <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={keepHidden} onChange={e => setKeepHidden(e.target.checked)} className="accent-brand-orange" />
        <EyeOff className="w-4 h-4 text-zinc-500" aria-hidden /> Keep hidden: save them now, show them on the site later
      </label>
      <Field name="Preview length limit (seconds)" hint="0 = whole file. For long clips, e.g. 30 keeps the first 30 s with a fade-out.">
        <input type="number" min={0} max={600} className={cn(input, 'w-32')} value={maxSeconds} onChange={e => setMaxSeconds(Number(e.target.value) || 0)} />
      </Field>
      {!upload && (
        <p className="text-xs text-zinc-500">
          Downloads link to Google Drive. Without the Drive upload, new samples show without a download button until
          their Drive IDs are linked.
        </p>
      )}
      <button className={button} disabled={status.kind === 'busy' || !files.length || !category}>
        {keepHidden ? 'Save' : 'Add'} {files.length || ''} sample{files.length === 1 ? '' : 's'}{keepHidden ? ' hidden' : ''}
      </button>
      <StatusLine status={status} />
    </form>
    <SampleEditor />
    </div>
  );
}

interface SampleRow { id: number; pack: string; name: string; category: string; duration: string; format: string; sizeBytes: number; preview: string; driveId: string; peaks: string }
type SampleEdit = { name?: string; category?: string; driveId?: string; pack?: string };
const PAGE = 100;

/** Edit or delete samples already on the site, one pack at a time, read from GitHub (newer than this build). */
function SampleEditor() {
  const [pack, setPack] = useState(PACKS[0].id);
  const [rows, setRows] = useState<SampleRow[] | null>(null);
  const [hidden, setHidden] = useState<{ packs: string[]; samples: number[] }>({ packs: [], samples: [] });
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [edits, setEdits] = useState<Map<number, SampleEdit>>(new Map());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [moveTo, setMoveTo] = useState('');
  const [bulkCategory, setBulkCategory] = useState('');
  const busy = status.kind === 'busy';

  const load = (p = pack) => {
    setRows(null); setEdits(new Map()); setSelected(new Set()); setLimit(PAGE);
    api<{ samples: SampleRow[]; hidden: typeof hidden }>(`samples-list?pack=${encodeURIComponent(p)}`)
      .then(r => { setRows(r.samples); setHidden(r.hidden); })
      .catch(e => setStatus({ kind: 'error', text: errorText(e) }));
  };
  const packHidden = hidden.packs.includes(pack);
  const hiddenIds = useMemo(() => new Set(hidden.samples), [hidden]);
  const [onlyHidden, setOnlyHidden] = useState(false);

  /** Hides or shows right away (one commit). Updates the list in place so it doesn't flicker. */
  async function visibility(change: { packs?: string[]; samples?: number[] }, hide: boolean) {
    const n = change.packs?.length ? `the pack ${PACKS.find(p => p.id === change.packs![0])?.title}` : `${change.samples!.length} sample${change.samples!.length === 1 ? '' : 's'}`;
    try {
      setStatus({ kind: 'busy', text: `${hide ? 'Hiding' : 'Showing'} ${n}…` });
      const r = await postJson<{ sha: string }>('visibility', { ...change, hidden: hide });
      setHidden(h => {
        const apply = <T,>(list: T[], items: T[] = []) => hide ? [...new Set([...list, ...items])] : list.filter(x => !items.includes(x));
        return { packs: apply(h.packs, change.packs), samples: apply(h.samples, change.samples) };
      });
      setStatus({ kind: 'ok', text: `${hide ? 'Hidden' : 'Shown'}: ${n}. ${hide ? 'Off the site' : 'On the site'} in about 2 minutes:`, sha: r.sha, href: hide ? undefined : `/samples?pack=${pack}` });
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }
  useEffect(() => { load(pack); }, [pack]);

  const categories = useMemo(() => [...new Set((rows ?? []).map(r => r.category))], [rows]);
  const q = query.trim().toLowerCase();
  const shown = (rows ?? []).filter(r => (!category || r.category === category) && (!q || r.name.toLowerCase().includes(q)) && (!onlyHidden || hiddenIds.has(r.id)));
  // The same player as /samples (hidden samples' previews are on the site, just not listed). Plays here don't count in the stats.
  const player = useSamplePlayer(undefined, { analytics: false });
  const visibleRows = shown.slice(0, limit);
  useEffect(() => { player.prefetch(visibleRows.slice(0, 40)); }, [rows, query, category, onlyHidden, limit]);
  useEffect(() => { player.stop(); }, [pack]);
  const hiddenCount = (rows ?? []).filter(r => hiddenIds.has(r.id)).length;
  const value = (r: SampleRow, k: keyof SampleEdit) => edits.get(r.id)?.[k] ?? r[k];

  function edit(r: SampleRow, k: keyof SampleEdit, v: string) {
    setEdits(prev => {
      const next = new Map<number, SampleEdit>(prev);
      const e: SampleEdit = { ...(next.get(r.id) ?? {}), [k]: v };
      if (e[k] === r[k]) delete e[k];
      if (Object.keys(e).length) next.set(r.id, e); else next.delete(r.id);
      return next;
    });
  }
  function bulk(k: 'pack' | 'category', v: string) {
    if (!v) return;
    setEdits(prev => {
      const next = new Map<number, SampleEdit>(prev);
      for (const id of selected) {
        const r = rows!.find(x => x.id === id)!;
        const e: SampleEdit = { ...(next.get(id) ?? {}), [k]: v };
        if (e[k] === r[k]) delete e[k];
        if (Object.keys(e).length) next.set(id, e); else next.delete(id);
      }
      return next;
    });
  }
  const toggle = (id: number) => setSelected(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShown = shown.length > 0 && shown.every(r => selected.has(r.id));

  async function save() {
    try {
      setStatus({ kind: 'busy', text: `Saving ${edits.size} change${edits.size === 1 ? '' : 's'}…` });
      const r = await postJson<{ sha: string; changed: number }>('samples-update', { changes: [...edits].map(([id, e]) => ({ id, ...e })) });
      setStatus({ kind: 'ok', text: `Updated ${r.changed} sample${r.changed === 1 ? '' : 's'}:`, sha: r.sha, href: `/samples?pack=${pack}` });
      load();
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }
  async function remove() {
    const names = rows!.filter(r => selected.has(r.id)).map(r => r.name);
    if (!confirm(`Delete ${names.length} sample${names.length === 1 ? '' : 's'} and their previews from the site?\n\n${names.slice(0, 10).join('\n')}${names.length > 10 ? `\n…and ${names.length - 10} more` : ''}\n\nThe originals on Google Drive aren't touched.`)) return;
    try {
      setStatus({ kind: 'busy', text: `Deleting ${names.length}…` });
      const r = await postJson<{ sha: string; removed: string[] }>('samples-delete', { ids: [...selected] });
      setStatus({ kind: 'ok', text: `Deleted ${r.removed.length}:`, sha: r.sha, href: `/samples?pack=${pack}` });
      load();
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }

  const cell = 'bg-transparent border border-transparent hover:border-zinc-800 focus:border-brand-orange px-2 py-1 text-sm text-zinc-200 outline-none w-full';

  return (
    <section className="space-y-4">
      <CardTitle>Edit samples</CardTitle>
      <div className="flex flex-wrap gap-3">
        <select className={cn(input, 'w-auto')} value={pack} onChange={e => setPack(e.target.value)} aria-label="Pack" disabled={busy}>
          {PACKS.map(p => <option key={p.id} value={p.id}>{p.title}{hidden.packs.includes(p.id) ? ' (hidden)' : ''}</option>)}
        </select>
        <button type="button" disabled={busy || !rows} onClick={() => visibility({ packs: [pack] }, !packHidden)}
          className={cn(ghostButton, 'py-2 inline-flex items-center gap-2', packHidden && 'border-amber-700/70 text-amber-300')}>
          {packHidden ? <><Eye className="w-4 h-4" aria-hidden /> Show this pack</> : <><EyeOff className="w-4 h-4" aria-hidden /> Hide this pack</>}
        </button>
        <select className={cn(input, 'w-auto')} value={category} onChange={e => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <input className={cn(input, 'w-56')} placeholder="Search names…" aria-label="Search samples" value={query} onChange={e => setQuery(e.target.value)} />
      </div>

      {!rows ? <p className="text-sm text-zinc-500">Loading from GitHub…</p> : (
        <>
          {packHidden && (
            <p className="flex items-center gap-2 border border-amber-800/60 bg-amber-950/30 px-4 py-2.5 text-sm text-amber-200">
              <EyeOff className="w-4 h-4 shrink-0" aria-hidden /> This whole pack is hidden: none of its samples are on the site. They're saved here until you show it.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-zinc-400">
            <span>{shown.length} shown{selected.size ? ` · ${selected.size} selected` : ''}{edits.size ? ` · ${edits.size} edited` : ''}</span>
            {hiddenCount > 0 && (
              <label className="inline-flex items-center gap-1.5 text-amber-300 cursor-pointer">
                <input type="checkbox" checked={onlyHidden} onChange={e => setOnlyHidden(e.target.checked)} className="accent-brand-orange" />
                only the {hiddenCount} hidden
              </label>
            )}
            {selected.size > 0 && (
              <>
                <button type="button" disabled={busy} onClick={() => visibility({ samples: [...selected] }, true)}
                  className={cn(ghostButton, 'py-1 px-2 text-[11px] inline-flex items-center gap-1.5')}><EyeOff className="w-3.5 h-3.5" aria-hidden /> Hide selected</button>
                <button type="button" disabled={busy} onClick={() => visibility({ samples: [...selected] }, false)}
                  className={cn(ghostButton, 'py-1 px-2 text-[11px] inline-flex items-center gap-1.5')}><Eye className="w-3.5 h-3.5" aria-hidden /> Show selected</button>
                <select className={cn(input, 'w-auto py-1 text-xs')} value={moveTo} aria-label="Move selected to pack"
                  onChange={e => { bulk('pack', e.target.value); setMoveTo(''); }}>
                  <option value="">Move selected to…</option>
                  {PACKS.filter(p => p.id !== pack).map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
                <input className={cn(input, 'w-48 py-1 text-xs')} placeholder="Category for selected" list="dev-sample-categories" value={bulkCategory}
                  onChange={e => setBulkCategory(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); bulk('category', bulkCategory.trim()); setBulkCategory(''); } }} aria-label="Category for selected (press Enter)" />
              </>
            )}
          </div>
          <datalist id="dev-sample-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
          <div className="overflow-x-auto border border-zinc-900">
            <table className="w-full text-left">
              <thead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500 border-b border-zinc-900">
                <tr>
                  <th className="p-2 w-8"><input type="checkbox" aria-label="Select all shown" checked={allShown} className="accent-brand-orange"
                    onChange={() => setSelected(allShown ? new Set() : new Set(shown.map(r => r.id)))} /></th>
                  <th className="p-2 w-10"><span className="sr-only">On the site</span></th>
                  <th className="p-2 w-10"><span className="sr-only">Play</span></th>
                  <th className="p-2">Name</th><th className="p-2">Category</th><th className="p-2">Drive file ID</th><th className="p-2 w-44">Sound</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-900">
                {visibleRows.map(r => {
                  const moved = edits.get(r.id)?.pack;
                  const off = hiddenIds.has(r.id);
                  return (
                    <tr key={r.id} className={cn(edits.has(r.id) && 'bg-brand-orange/5', selected.has(r.id) && 'bg-zinc-900/60', (off || packHidden) && 'opacity-60')}>
                      <td className="p-2"><input type="checkbox" aria-label={`Select ${r.name}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="accent-brand-orange" /></td>
                      <td className="p-1">
                        <button type="button" disabled={busy} onClick={() => visibility({ samples: [r.id] }, !off)}
                          title={off ? 'Hidden from the site. Click to show it.' : 'On the site. Click to hide it.'}
                          aria-label={off ? `Show ${r.name} on the site` : `Hide ${r.name} from the site`}
                          className={cn('p-1.5 disabled:opacity-40', off ? 'text-amber-400 hover:text-white' : 'text-zinc-500 hover:text-white')}>
                          {off ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
                        </button>
                      </td>
                      <td className="p-1">
                        <button type="button" onClick={() => player.toggle(r)}
                          aria-label={player.playingId === r.id ? `Stop ${r.name}` : `Play ${r.name}`}
                          className={cn('w-8 h-8 rounded-full border flex items-center justify-center transition-colors',
                            player.playingId === r.id ? 'border-brand-orange text-brand-orange' : 'border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-600')}>
                          {player.playingId === r.id ? <Square className="w-3 h-3 fill-current" aria-hidden /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden />}
                        </button>
                      </td>
                      <td className="p-1 min-w-[14rem]">
                        <input className={cell} value={value(r, 'name')} onChange={e => edit(r, 'name', e.target.value)} aria-label={`Name of ${r.name}`} />
                        {off && <span className="px-2 font-mono text-[10px] uppercase tracking-widest text-amber-400">Hidden</span>}
                        {moved && <span className="px-2 font-mono text-[10px] text-brand-orange">→ {PACKS.find(p => p.id === moved)?.title}</span>}
                      </td>
                      <td className="p-1 min-w-[9rem]"><input className={cell} list="dev-sample-categories" value={value(r, 'category')} onChange={e => edit(r, 'category', e.target.value)} aria-label={`Category of ${r.name}`} /></td>
                      <td className="p-1 min-w-[12rem]"><input className={cn(cell, 'font-mono text-xs')} value={value(r, 'driveId')} placeholder="none" onChange={e => edit(r, 'driveId', e.target.value)} aria-label={`Drive ID of ${r.name}`} /></td>
                      <td className="p-2 min-w-[11rem]">
                        <Waveform peaks={r.peaks} progressRef={el => player.registerProgress(r.id, el)} onSeek={f => player.play(r, f)} className="h-6" />
                        <a href={r.preview} target="_blank" rel="noreferrer" className="font-mono text-[10px] text-zinc-500 hover:text-white">{r.duration}</a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {shown.length > limit && (
            <button type="button" className={ghostButton} onClick={() => setLimit(l => l + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</button>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy || !edits.size} onClick={save}>Save {edits.size || ''} change{edits.size === 1 ? '' : 's'}</button>
            {edits.size > 0 && <button type="button" className={ghostButton} disabled={busy} onClick={() => setEdits(new Map())}>Undo edits</button>}
            <span className="flex-grow" />
            <button type="button" disabled={busy || !selected.size} onClick={remove}
              className="px-4 py-2.5 border border-red-900/60 text-red-400 font-mono text-xs uppercase tracking-widest hover:bg-red-950/40 disabled:opacity-40 inline-flex items-center gap-2">
              <Trash2 className="w-4 h-4" aria-hidden /> Delete {selected.size || ''} selected
            </button>
          </div>
          <p className="text-xs text-zinc-500">The list comes from GitHub, so it includes changes that aren't live yet. Play any sample (hidden ones too) with ▶ or click its waveform. Previews added in the last couple of minutes play once the site has updated. The eye hides a sample from the site (or the whole pack with Hide this pack) without deleting it; click again to show it. Deleting removes the sample and its preview from the site; the original in Google Drive stays.</p>
        </>
      )}
      <StatusLine status={status} />
    </section>
  );
}

// ---------- Archive ----------

const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

interface PostSummary {
  slug: string;
  meta: { title?: string; date?: string; type?: string; tags?: string[]; index?: number; accentColor?: string; description?: string; isSpecial?: boolean };
  fixed: Record<string, string>;
  /** Saved in src/posts/drafts: not on the site. */
  draft: boolean;
  editableText: boolean;
  linkedFrom: string[];
}

function ArchiveTab() {
  const [posts, setPosts] = useState<PostSummary[] | null>(null);
  const [listError, setListError] = useState('');
  const [query, setQuery] = useState('');
  /** null = new post; a slug = editing that post. */
  const [editing, setEditing] = useState<PostSummary | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [loadingPost, setLoadingPost] = useState(false);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [date, setDate] = useState(today);
  const [type, setType] = useState<string>(DEFAULT_POST_TYPE);
  const [tags, setTags] = useState('');
  const [accent, setAccent] = useState('#ffaa00');
  const [description, setDescription] = useState('');
  const [order, setOrder] = useState(0);
  const [special, setSpecial] = useState(false);
  const [draft, setDraft] = useState(false);
  const [body, setBody] = useState('');
  /** The text box, or how the post will look on the site. */
  const [view, setView] = useState<'write' | 'preview'>('write');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  /** Narrow screens show the list or the form, not both. */
  const [formOpen, setFormOpen] = useState(false);

  /** An idea from the Launchpad being written up as a post; marked promoted once the post is published. */
  const [fromIdea, setFromIdea] = useState<PostHandoff | null>(null);

  const load = () => api<{ posts: PostSummary[] }>('posts').then(r => setPosts(r.posts)).catch(e => setListError(errorText(e)));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const raw = sessionStorage.getItem(POST_HANDOFF);
    if (!raw) return;
    sessionStorage.removeItem(POST_HANDOFF);
    const h = JSON.parse(raw) as PostHandoff;
    startNew();
    setFromIdea(h); setTitle(h.title); setBody(h.body);
  }, []);

  const nextIndex = Math.max(0, ...(posts ?? POSTS.map(p => ({ meta: p.meta }))).map(p => Number(p.meta.index ?? 0))) + 1;
  const finalSlug = editing ? editing.slug : slugEdited ? slug : slugify(title);
  const busy = status.kind === 'busy';

  function startNew() {
    setFromIdea(null); setEditing(null); setSource(null); setTitle(''); setSlug(''); setSlugEdited(false); setDate(today()); setType(DEFAULT_POST_TYPE); setTags('');
    setAccent('#ffaa00'); setDescription(''); setBody(''); setSpecial(false); setDraft(false); setView('write'); setStatus({ kind: 'idle' });
    setFormOpen(true);
    window.scrollTo({ top: 0 });
  }
  function closeForm() {
    setFormOpen(false); setEditing(null);
  }

  async function startEdit(p: PostSummary) {
    setEditing(p); setStatus({ kind: 'idle' }); setLoadingPost(true);
    const m = p.meta;
    setTitle(m.title ?? ''); setDate(m.date ?? today()); setType(m.type ?? DEFAULT_POST_TYPE); setTags((m.tags ?? []).join(', ')); setAccent(m.accentColor ?? '#ffaa00');
    setDescription(m.description ?? ''); setOrder(Number(m.index ?? 0)); setSpecial(Boolean(m.isSpecial)); setDraft(p.draft); setView(p.draft ? 'preview' : 'write'); setBody(''); setSource(null);
    setFormOpen(true);
    window.scrollTo({ top: 0 });
    try {
      const full = await api<{ source: string | null }>(`post-get?slug=${encodeURIComponent(p.slug)}`);
      setSource(full.source); setBody(full.source ?? '');
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    } finally {
      setLoadingPost(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      setStatus({ kind: 'busy', text: 'Saving to GitHub…' });
      if (editing) {
        const meta: Record<string, unknown> = { title, date, type, tags: tags.split(','), index: order, description: description || null, isSpecial: special };
        if (!('accentColor' in editing.fixed)) meta.accentColor = accent;
        const r = await postJson<{ sha: string; slug: string }>('post-update', { slug: editing.slug, meta, draft, ...(source !== null && { body }) });
        const what = draft === editing.draft ? (draft ? 'Saved draft' : 'Updated') : draft ? 'Unpublished (now a draft)' : 'Published';
        setStatus({ kind: 'ok', text: `${what} "${title}":`, sha: r.sha, href: draft ? undefined : `/archive/${r.slug}` });
        setEditing({ ...editing, draft });
      } else {
        const r = await postJson<{ sha: string; slug: string }>('post', {
          title, slug: finalSlug, date, type, tags: tags.split(','), index: nextIndex, accentColor: accent, description, body, draft,
        });
        if (fromIdea && !draft) {
          await postJson('idea-update', { id: fromIdea.id, status: 'promoted', promotedTo: { kind: 'post', label: title, url: `/archive/${r.slug}` } }).catch(() => {});
          setFromIdea(null);
        }
        const wasDraft = draft;
        startNew();
        setStatus(wasDraft
          ? { kind: 'ok', text: `Saved "${title}" as a draft (not on the site). Publish it from the list when ready:`, sha: r.sha }
          : { kind: 'ok', text: `Published "${title}":`, sha: r.sha, href: `/archive/${r.slug}` });
      }
      load();
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }

  /** Publish a draft or take a post off the site, straight from the list. */
  async function toggleDraft(p: PostSummary) {
    const toDraft = !p.draft;
    const name = p.meta.title ?? p.slug;
    if (toDraft && !confirm(`Take "${name}" off the site? It stays saved here as a draft.${p.linkedFrom.length ? `\n\nLinks to it from ${p.linkedFrom.join(', ')} will break until it's back.` : ''}`)) return;
    try {
      setStatus({ kind: 'busy', text: `${toDraft ? 'Unpublishing' : 'Publishing'} "${name}"…` });
      const r = await postJson<{ sha: string; slug: string }>('post-update', { slug: p.slug, meta: {}, draft: toDraft });
      setStatus({ kind: 'ok', text: toDraft ? `"${name}" is now a draft, off the site in about 2 minutes:` : `Published "${name}", live in about 2 minutes:`, sha: r.sha, href: toDraft ? undefined : `/archive/${p.slug}` });
      setPosts(list => list?.map(x => x.slug === p.slug ? { ...x, draft: toDraft } : x) ?? null);
      if (editing?.slug === p.slug) { setEditing({ ...editing, draft: toDraft }); setDraft(toDraft); }
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }

  async function remove() {
    if (!editing) return;
    const links = editing.linkedFrom.length ? `\n\nThese posts link to it, and those links will break: ${editing.linkedFrom.join(', ')}.` : '';
    if (!confirm(`Delete "${editing.meta.title}" (/archive/${editing.slug})? It stays in the Git history.${links}`)) return;
    try {
      setStatus({ kind: 'busy', text: 'Deleting…' });
      const r = await postJson<{ sha: string }>('post-delete', { slug: editing.slug });
      setStatus({ kind: 'ok', text: `Deleted "${editing.meta.title}":`, sha: r.sha });
      setEditing(null);
      load();
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }

  const q = query.trim().toLowerCase();
  const shown = (posts ?? []).filter(p => !q || [p.slug, p.meta.title ?? '', ...(p.meta.tags ?? [])].join(' ').toLowerCase().includes(q));

  return (
    <div className="grid lg:grid-cols-[2fr_3fr] gap-10 items-start">
      <div className={cn('space-y-3', formOpen && 'hidden lg:block')}>
        <div className="flex gap-2">
          <input className={input} placeholder="Search posts…" aria-label="Search posts" value={query} onChange={e => setQuery(e.target.value)} />
          <button type="button" className={cn(button, 'shrink-0 py-2')} onClick={startNew}>New post</button>
        </div>
        {listError ? <p className="font-mono text-xs text-red-400">{listError}</p> : !posts ? <p className="text-sm text-zinc-500">Loading…</p> : (
          <ul className="divide-y divide-zinc-900 border-y border-zinc-900 max-h-[70vh] overflow-y-auto">
            {shown.map(p => (
              <li key={p.slug} className="flex items-stretch">
                <button type="button" onClick={() => startEdit(p)} aria-current={editing?.slug === p.slug}
                  className={cn('flex-1 min-w-0 text-left flex items-start gap-3 px-2 py-2.5 transition-colors', editing?.slug === p.slug ? 'bg-brand-orange/10' : 'hover:bg-zinc-900/60', p.draft && 'opacity-70')}>
                  <span className="w-2 h-2 rounded-full mt-1.5 shrink-0" style={{ background: p.meta.accentColor ?? '#ffaa00' }} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm text-zinc-200 leading-snug">
                      {p.draft && <span className="mr-2 px-1.5 py-0.5 border border-amber-700/70 font-mono text-[9px] uppercase tracking-widest text-amber-300 align-middle">Draft</span>}
                      {p.meta.title ?? p.slug}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      #{p.meta.index} · {p.meta.date}{p.editableText ? ' · text editable' : ''}
                    </span>
                  </span>
                </button>
                <button type="button" disabled={busy} onClick={() => toggleDraft(p)}
                  title={p.draft ? 'Draft: not on the site. Click to publish.' : 'On the site. Click to unpublish (keep as a draft).'}
                  aria-label={p.draft ? `Publish ${p.meta.title ?? p.slug}` : `Unpublish ${p.meta.title ?? p.slug}`}
                  className={cn('px-3 shrink-0 disabled:opacity-40', p.draft ? 'text-amber-400 hover:text-white' : 'text-zinc-500 hover:text-white')}>
                  {p.draft ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={submit} className={cn('space-y-5', !formOpen && 'hidden lg:block')}>
        <button type="button" onClick={closeForm} className="lg:hidden inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-zinc-400 hover:text-white">
          ← All posts
        </button>
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="truncate">{editing ? `Edit: ${editing.meta.title}` : 'New post'}</CardTitle>
          {fromIdea && !editing && <span className="font-mono text-[11px] text-brand-gold shrink-0">From the idea inbox</span>}
          {editing?.draft && <span className="px-1.5 py-0.5 border border-amber-700/70 font-mono text-[10px] uppercase tracking-widest text-amber-300 shrink-0">Draft · not on the site</span>}
          {editing && !editing.draft && <Link to={`/archive/${editing.slug}`} target="_blank" className="font-mono text-[11px] text-zinc-400 hover:text-white shrink-0 inline-flex items-center gap-1">View <ExternalLink className="w-3 h-3" aria-hidden /></Link>}
        </div>
        <div className="grid md:grid-cols-2 gap-5">
          <Field name="Title"><input className={input} value={title} onChange={e => setTitle(e.target.value)} required maxLength={200} /></Field>
          <Field name="URL" hint={editing ? 'The address can\'t change: links to it would break.' : `/archive/${finalSlug || '…'}`}>
            <input className={cn(input, editing && 'opacity-60')} value={finalSlug} disabled={Boolean(editing)}
              onChange={e => { setSlug(slugify(e.target.value)); setSlugEdited(true); }} required />
          </Field>
          <Field name="Date"><input type="date" className={input} value={date} onChange={e => setDate(e.target.value)} required /></Field>
          <Field name="Type" hint="For the archive's filter">
            <select className={input} value={type} onChange={e => setType(e.target.value)}>
              {POST_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field name="Tags" hint="Comma separated, e.g. DSP, Granular"><input className={input} value={tags} onChange={e => setTags(e.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap items-end gap-6">
          <Field name="Accent color" hint={editing && 'accentColor' in editing.fixed ? 'Set in the post\'s code' : undefined}>
            <div className="flex flex-wrap items-center gap-1.5">
              {/* The site's accent palette (src/lib/accents.ts); the colour input is still there for anything else. */}
              {ACCENTS.map(a => (
                <button key={a.hex} type="button" title={a.name} aria-label={`Accent: ${a.name}`} aria-pressed={accent.toLowerCase() === a.hex}
                  onClick={() => setAccent(a.hex)} disabled={Boolean(editing && 'accentColor' in editing.fixed)}
                  className={cn('w-6 h-6 border-2 disabled:opacity-40', accent.toLowerCase() === a.hex ? 'border-white' : 'border-transparent hover:border-zinc-600')}
                  style={{ background: a.hex }} />
              ))}
              <input type="color" value={accent} onChange={e => setAccent(e.target.value)} disabled={Boolean(editing && 'accentColor' in editing.fixed)}
                aria-label="Other accent colour" className="ml-1 h-7 w-10 bg-transparent border border-zinc-800 cursor-pointer disabled:opacity-40" />
            </div>
          </Field>
          {editing && (
            <>
              <Field name="Order" hint="Within the same date, higher shows first">
                <input type="number" min={0} className={cn(input, 'w-24')} value={order} onChange={e => setOrder(Number(e.target.value) || 0)} />
              </Field>
              <label className="flex items-center gap-2 text-sm text-zinc-400 cursor-pointer pb-2">
                <input type="checkbox" checked={special} onChange={e => setSpecial(e.target.checked)} className="accent-brand-orange" /> Highlighted card
              </label>
            </>
          )}
        </div>
        <Field name="Summary" hint="One line for the archive card, link previews and search results. Optional: previews use the first paragraph otherwise.">
          <input className={input} value={description} onChange={e => setDescription(e.target.value)} maxLength={300} />
        </Field>
        {editing && loadingPost ? <p className="text-sm text-zinc-500">Loading the text…</p>
          : editing && source === null ? (
            <p className="text-sm text-zinc-400 border border-zinc-800 bg-zinc-900/40 px-4 py-3 leading-relaxed">
              This post is hand-written code (it has labs, components or custom layout), so its text can't be edited here
              without breaking it. Everything above can. To change the text, ask Claude to edit <code className="text-zinc-200">src/posts/{editing.slug}.tsx</code>.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className={label}>Text</span>
                <div role="tablist" aria-label="Text view" className="flex font-mono text-[11px] uppercase tracking-widest border border-zinc-800">
                  {(['write', 'preview'] as const).map(v => (
                    <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
                      className={cn('px-3 py-1.5 inline-flex items-center gap-1.5 transition-colors', view === v ? 'bg-brand-orange/15 text-brand-orange' : 'text-zinc-400 hover:text-white')}>
                      {v === 'write' ? <Pencil className="w-3 h-3" aria-hidden /> : <Eye className="w-3 h-3" aria-hidden />} {v}
                    </button>
                  ))}
                </div>
              </div>
              {view === 'write' ? (
                <>
                  <textarea className={cn(input, 'min-h-80 font-mono text-[13px] leading-relaxed')} value={body} onChange={e => setBody(e.target.value)} required aria-label="Text" />
                  <p className="text-xs text-zinc-500">Blank line = new paragraph. <code>## Heading</code>, <code>- list item</code>, <code>[link](https://…)</code>, <code>**bold**</code>. Labs and images still need code: write the text here and ask Claude to add them.</p>
                </>
              ) : (
                <div className="space-y-2">
                  <p className="font-mono text-[11px] text-zinc-500">As it will look at /archive/{finalSlug || '…'}{draft ? ' once published' : ''}. Nothing is saved until you press the button below.</p>
                  <PostPreview title={title} date={date} type={type} tags={tags.split(',').map(t => t.trim().toUpperCase()).filter(Boolean)}
                    index={editing ? order : nextIndex} accentColor={accent} isSpecial={special} body={body} />
                </div>
              )}
            </div>
          )}
        <label className={cn('flex items-center gap-2 text-sm cursor-pointer', draft ? 'text-amber-300' : 'text-zinc-400')}>
          <input type="checkbox" checked={draft} onChange={e => setDraft(e.target.checked)} className="accent-brand-orange" />
          <EyeOff className="w-4 h-4" aria-hidden /> Draft: save it here without putting it on the site
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={busy || !title || !finalSlug || (!editing && !body) || (editing !== null && loadingPost)}>
            {!editing ? (draft ? 'Save draft' : 'Publish post')
              : draft === editing.draft ? (draft ? 'Save draft' : 'Save changes')
              : draft ? 'Save and unpublish' : 'Save and publish'}
          </button>
          {editing && (
            <>
              <button type="button" className={ghostButton} disabled={busy} onClick={closeForm}>Cancel</button>
              <span className="flex-grow" />
              <button type="button" disabled={busy} onClick={remove}
                className="px-4 py-2.5 border border-red-900/60 text-red-400 font-mono text-xs uppercase tracking-widest hover:bg-red-950/40 disabled:opacity-40 inline-flex items-center gap-2">
                <Trash2 className="w-4 h-4" aria-hidden /> Delete post
              </button>
            </>
          )}
        </div>
        {editing && editing.linkedFrom.length > 0 && (
          <p className="text-xs text-zinc-500">Linked from: {editing.linkedFrom.join(', ')}</p>
        )}
        <StatusLine status={status} />
      </form>
    </div>
  );
}

// ---------- Page ----------

/** Tabs in two groups. The address holds the open one (#projects/xen, #issues/data-bend, #sketches…). */
const GROUPS = [
  { name: 'Lab', tabs: [{ id: 'launchpad', label: 'Launchpad' }, { id: 'ship', label: 'Ship' }, { id: 'youtube', label: 'YouTube' }, { id: 'instagram', label: 'Instagram' }, { id: 'tiktok', label: 'TikTok' }, { id: 'videos', label: 'Video drafts' }, { id: 'messages', label: 'Messages' }, { id: 'outreach', label: 'Outreach' }] },
  { name: 'All projects', tabs: [{ id: 'projects', label: 'Projects' }, { id: 'issues', label: 'Issues' }] },
  {
    name: 'Website',
    tabs: [{ id: 'overview', label: 'Overview' }, { id: 'sketches', label: 'Sketches' }, { id: 'samples', label: 'Samples' }, { id: 'archive', label: 'Archive' }],
  },
] as const;
type TabId = (typeof GROUPS)[number]['tabs'][number]['id'];
const TAB_IDS: string[] = GROUPS.flatMap(g => g.tabs.map(t => t.id));
/** Tabs that commit to the website repository. */
const SAVES = ['sketches', 'samples', 'archive'];

function readHash(): { tab: TabId; sub: string } {
  const [tab, ...rest] = decodeURIComponent(location.hash.slice(1)).split('/');
  return TAB_IDS.includes(tab) ? { tab: tab as TabId, sub: rest.join('/') } : { tab: 'launchpad', sub: '' };
}

function useHashRoute() {
  const [route, setRoute] = useState(readHash);
  useEffect(() => {
    const on = () => setRoute(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (tab: TabId, sub = '') => {
    location.hash = sub ? `${tab}/${encodeURIComponent(sub)}` : tab;
    window.scrollTo({ top: 0 });
  };
  return { ...route, go };
}

function ActiveTab({ tab, sub, go }: { tab: TabId; sub: string; go: (tab: TabId, sub?: string) => void }) {
  switch (tab) {
    case 'launchpad': return <LaunchpadTab onPost={h => { sessionStorage.setItem(POST_HANDOFF, JSON.stringify(h)); go('archive'); }} onIssues={() => go('issues')} onShip={() => go('ship')} onMessages={() => go('messages')} onSamples={() => go('samples')} onArchive={() => go('archive')} />;
    case 'ship': return <ShipTab />;
    case 'youtube': return <YouTubeTab notice={sub} />;
    case 'instagram': return <InstagramTab />;
    case 'tiktok': return <TikTokTab notice={sub} />;
    case 'videos': return <VideosTab sub={sub} onSub={s => go('videos', s)} />;
    case 'messages': return <MessagesTab />;
    case 'outreach': return <OutreachTab sub={sub} onSub={s => go('outreach', s)} />;
    case 'projects': return <ProjectsTab open={sub} onOpen={name => go('projects', name)} onIssues={repo => go('issues', repo)} />;
    case 'issues': return <IssuesTab repo={sub || '*'} onRepo={repo => go('issues', repo === '*' ? '' : repo)} />;
    case 'overview': return <OverviewTab onIssues={() => go('issues', REPO_URL.split('/').pop())} />;
    case 'sketches': return <SketchesTab />;
    case 'samples': return <SamplesTab sub={sub} />;
    case 'archive': return <ArchiveTab />;
  }
}

function LoginForm({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      setStatus({ kind: 'busy', text: 'Checking…' });
      await postJson('login', { password });
      onDone();
    } catch (err) {
      setStatus({ kind: 'error', text: errorText(err) });
    }
  }
  return (
    <form onSubmit={submit} className="max-w-sm space-y-5">
      <Field name="Password">
        <input type="password" autoComplete="current-password" className={input} value={password} onChange={e => setPassword(e.target.value)} required autoFocus />
      </Field>
      <button className={button} disabled={status.kind === 'busy'}>Log in</button>
      <StatusLine status={status} />
    </form>
  );
}

export function DevPage() {
  usePageTitle('Dev');
  const [session, setSession] = useState<{ loggedIn: boolean; configured: boolean } | null>(null);
  const [error, setError] = useState('');
  const { tab, sub, go } = useHashRoute();

  const check = useRetry(() =>
    api<{ loggedIn: boolean; configured: boolean }>('session')
      .then(s => { if (!s.loggedIn) clearLast(); setError(''); setSession(s); })
      .catch(e => { setError(errorText(e)); throw e; }));
  useEffect(() => { check(); }, []);

  // N on any tab (outside a text field) jumps to the capture box.
  useEffect(() => {
    if (!session?.loggedIn) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      e.preventDefault();
      if (tab !== 'launchpad') go('launchpad');
      setTimeout(() => document.getElementById('capture-box')?.focus(), 50);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session?.loggedIn, tab]);

  async function logout() {
    await postJson('logout', {}).catch(() => {});
    clearLast();
    setSession(s => s && { ...s, loggedIn: false });
  }

  return (
    <Layout>
      <div className="pt-24 pb-24 max-w-6xl mx-auto px-6 w-full">
        <div className="flex items-start justify-between gap-4 mb-10">
          <div>
            <Eyebrow className="mb-4">// Owner only</Eyebrow>
            <PageTitle>Dev</PageTitle>
          </div>
          {session?.loggedIn && (
            <button type="button" onClick={logout} className="mt-2 flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-zinc-400 hover:text-white">
              <LogOut className="w-4 h-4" aria-hidden /> Log out
            </button>
          )}
        </div>

        {error ? (
          <p className="font-mono text-sm text-red-400">{error}</p>
        ) : !session ? (
          <p className="font-mono text-sm text-zinc-500">Loading…</p>
        ) : !session.loggedIn ? (
          <LoginForm onDone={check} />
        ) : (
          <>
            {!session.configured && (
              <p className="mb-8 font-mono text-xs text-amber-400">The GitHub token isn't set up yet, so saving won't work. See docs/HOSTING.md.</p>
            )}
            <nav aria-label="Dashboard sections" className="flex flex-wrap gap-x-10 gap-y-4 border-b border-zinc-900 mb-10">
              {GROUPS.map(g => (
                <div key={g.name}>
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-600 mb-2">{g.name}</p>
                  <div role="tablist" aria-label={g.name} className="flex gap-6 font-mono text-xs uppercase tracking-widest">
                    {g.tabs.map(t => (
                      <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => go(t.id)}
                        className={cn('pb-3 -mb-px border-b-2 transition-colors', tab === t.id ? 'border-brand-orange text-brand-orange' : 'border-transparent text-zinc-400 hover:text-white')}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </nav>
            <ActiveTab tab={tab} sub={sub} go={go} />
            {SAVES.includes(tab) && (
              <p className="mt-16 font-mono text-[11px] text-zinc-600 flex items-center gap-1.5">
                Every save is a commit to the website's main branch and goes live in about 2 minutes.{' '}
                <a href={`${REPO_URL}/commits/main`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-zinc-300">
                  History <ExternalLink className="w-3 h-3" aria-hidden />
                </a>
              </p>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
