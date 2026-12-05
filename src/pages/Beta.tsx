import { useEffect, useId, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, Loader2, Send, Sparkles } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button, ButtonLink, TextLink } from '../components/ui/Button';
import { fieldClass, labelClass } from '../components/ui/Field';
import { CardTitle, Eyebrow, PageTitle, SectionTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';
import { CONTACT_FORM_ACTION, contactEmail } from '../data/contact';
import { BETA_SHARED, BETA_TOOLS, type BetaBuilds, type BetaCheck } from '../data/beta';
import type { ToolReleases } from '../data/toolReleases';
import { usePageTitle } from '../lib/usePageTitle';

/**
 * /beta: the page for Windows testers. Linked from each tool's Windows button (WindowsBeta), not in the sitemap, served with noindex
 * (worker/index.ts). A tester signs up once (the form goes through /api/contact, so it lands in the email inbox and
 * /dev Messages); the browser remembers it and shows the downloads and the checklist from then on. Ticks are kept
 * in the browser too, and the report form sends them with the tester's notes. No email asked: zero friction.
 */

const TESTER_KEY = 'skl-beta-tester-v1';
const TICKS_KEY = 'skl-beta-ticks-v1';
/** Tool slug → the build time (from /api/beta) of the zip this browser last downloaded from the page. */
const GOT_KEY = 'skl-beta-downloaded-v1';

interface Tester {
  name: string;
  windows: string;
  cpu: string;
  daws: string;
}

const read = <T,>(key: string): T | null => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private window: the page still works for this visit */
  }
};

async function send(fields: Record<string, string>) {
  const body = new URLSearchParams({ ...fields, page: '/beta' }).toString();
  const res = await fetch(CONTACT_FORM_ACTION, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

const systemLines = (t: Tester) => [
  `Windows: ${t.windows || '-'}`,
  `Processor: ${t.cpu || '-'}`,
  `DAWs: ${t.daws || '-'}`,
];

export function BetaPage() {
  usePageTitle('Windows beta');
  const [tester, setTester] = useState<Tester | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Keep it out of search results even if a link to it gets out (the worker also sends X-Robots-Tag).
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    setTester(read<Tester>(TESTER_KEY));
    setReady(true);
    return () => meta.remove();
  }, []);

  return (
    <Layout>
      <Page width="prose">
        <Eyebrow className="mb-4">// Windows beta · testers only</Eyebrow>
        <PageTitle className="mb-6">Windows beta</PageTitle>
        <p className="font-sans font-light text-zinc-300 text-lg leading-relaxed">
          Thanks for helping. These are the first Windows (64-bit) builds of five free SpaceKidLabs tools. They already work on
          Mac, so the goal is to find what's different on Windows: installing, the window, sound, saving and files.
        </p>
        {ready && (tester ? <Tested tester={tester} onForget={() => { try { localStorage.removeItem(TESTER_KEY); } catch { /* ignore */ } setTester(null); }} /> : <SignUp onDone={t => { write(TESTER_KEY, t); setTester(t); }} />)}
      </Page>
    </Layout>
  );
}

function SignUp({ onDone }: { onDone: (t: Tester) => void }) {
  const id = useId();
  const [status, setStatus] = useState<'idle' | 'sending'>('idle');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const get = (k: string) => String(data.get(k) ?? '').trim();
    if (get('bot-field')) return;
    const t: Tester = { name: get('name'), windows: get('windows'), cpu: get('cpu'), daws: get('daws') };
    setStatus('sending');
    // The downloads open even if the sign-up doesn't reach me: never block a tester on it.
    await send({ service: 'beta-signup', name: t.name, email: '', message: ['Signed up for the Windows beta.', '', ...systemLines(t)].join('\n') }).catch(() => {});
    onDone(t);
  }

  return (
    <section className="mt-12">
      <SectionTitle className="mb-3">Before you download</SectionTitle>
      <p className="font-sans font-light text-zinc-400 leading-relaxed mb-8">
        Your name and what you're testing on, so I can match reports to machines. No email, and this browser remembers you.
      </p>
      <form onSubmit={submit} className="grid gap-5">
        <p className="hidden" aria-hidden>
          <label>Leave this empty: <input name="bot-field" tabIndex={-1} autoComplete="off" /></label>
        </p>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-name`} className={labelClass()}>Name</label>
            <input id={`${id}-name`} name="name" required autoComplete="name" className={fieldClass()} />
          </div>
          <div>
            <label htmlFor={`${id}-daws`} className={labelClass()}>DAW <span className="normal-case tracking-normal text-zinc-600">(optional)</span></label>
            <input id={`${id}-daws`} name="daws" placeholder="Ableton Live, FL Studio…" className={fieldClass()} />
          </div>
          <div>
            <label htmlFor={`${id}-windows`} className={labelClass()}>Windows version</label>
            <select id={`${id}-windows`} name="windows" defaultValue="" className={fieldClass()}>
              <option value="">Not sure</option>
              <option>Windows 11</option>
              <option>Windows 10</option>
              <option>Something else</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-cpu`} className={labelClass()}>Processor</label>
            <select id={`${id}-cpu`} name="cpu" defaultValue="" className={fieldClass()}>
              <option value="">Not sure</option>
              <option>Intel or AMD</option>
              <option>ARM (Snapdragon)</option>
              <option>Windows in a virtual machine on a Mac</option>
            </select>
          </div>
        </div>
        <div>
          <Button type="submit" size="lg" disabled={status === 'sending'} className="disabled:cursor-wait">
            {status === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Download className="w-4 h-4" aria-hidden />}
            Open the downloads
          </Button>
        </div>
      </form>
    </section>
  );
}

function SendError() {
  return (
    <p role="alert" className="font-sans text-sm text-red-400">
      That didn't send. Try again, or email {contactEmail()}.
    </p>
  );
}

/**
 * When each zip was last rebuilt (/api/beta) and each tool's latest release (/api/releases), asked for once per visit.
 * Both follow GitHub within minutes, so a push or a release shows here without touching the site.
 */
function useBuilds() {
  const [builds, setBuilds] = useState<BetaBuilds>({});
  const [releases, setReleases] = useState<ToolReleases>({});
  useEffect(() => {
    let current = true;
    // no-cache: Cloudflare stretches the browser's copy to hours; the Worker keeps its own 5-minute copy.
    const get = <T,>(url: string) => fetch(url, { cache: 'no-cache' }).then(r => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);
    get<BetaBuilds>('/api/beta').then(b => { if (current && b) setBuilds(b); });
    get<ToolReleases>('/api/releases').then(r => { if (current && r) setReleases(r); });
    return () => { current = false; };
  }, []);
  return { builds, releases };
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Tested({ tester, onForget }: { tester: Tester; onForget: () => void }) {
  const [ticks, setTicks] = useState<Record<string, boolean>>(() => read<Record<string, boolean>>(TICKS_KEY) ?? {});
  const toggle = (checkId: string) =>
    setTicks(prev => {
      const next = { ...prev, [checkId]: !prev[checkId] };
      write(TICKS_KEY, next);
      return next;
    });
  const total = BETA_SHARED.reduce((n, g) => n + g.checks.length, 0) + BETA_TOOLS.reduce((n, t) => n + t.checks.length, 0);
  const done = Object.values(ticks).filter(Boolean).length;
  const { builds, releases } = useBuilds();
  const [got, setGot] = useState<Record<string, string>>(() => read<Record<string, string>>(GOT_KEY) ?? {});
  const downloaded = (slug: string) => {
    const built = builds[slug]?.built;
    if (!built) return;
    setGot(prev => {
      const next = { ...prev, [slug]: built };
      write(GOT_KEY, next);
      return next;
    });
  };
  const isNew = (slug: string) => !!got[slug] && !!builds[slug] && builds[slug].built > got[slug];
  const newCount = BETA_TOOLS.filter(t => isNew(t.slug)).length;

  return (
    <>
      <p className="mt-8 font-mono text-xs text-zinc-500">
        Testing as {tester.name}.{' '}
        <button type="button" onClick={onForget} className="underline underline-offset-2 hover:text-brand-orange">Not you?</button>
      </p>

      <section className="mt-12">
        <SectionTitle className="mb-3">Downloads</SectionTitle>
        <p className="font-sans font-light text-zinc-400 leading-relaxed mb-6">
          Pick the ones you'd actually use. Each zip has an INSTALL.txt. The builds aren't code-signed, so if Windows blocks a zip,
          right-click it, choose Properties, tick Unblock and press OK before unzipping. Builds update as I fix things: a
          tool you downloaded here gets a <span className="text-brand-orange">New build</span> mark when there's a newer one.
        </p>
        {newCount > 0 && (
          <p role="status" className="mb-6 border border-brand-orange/40 bg-brand-orange/5 px-4 py-3 rounded-sm font-sans text-sm text-zinc-200">
            {newCount === 1 ? 'A tool you downloaded has a new build.' : `${newCount} tools you downloaded have new builds.`} Download it again and
            replace the old plugin (or app) with the new one.
          </p>
        )}
        <ul className="grid gap-3 sm:grid-cols-2">
          {BETA_TOOLS.map(t => (
            <li key={t.slug} className="border border-zinc-800 bg-zinc-950 p-5 rounded-sm flex flex-col gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle as="h3">{t.title}</CardTitle>
                  {isNew(t.slug) && (
                    <span className="shrink-0 inline-flex items-center gap-1 border border-brand-orange/60 text-brand-orange px-2 py-0.5 rounded-sm font-mono text-[11px] uppercase tracking-widest">
                      <Sparkles className="w-3 h-3" aria-hidden /> New build
                    </span>
                  )}
                </div>
                <p className="font-mono text-xs text-zinc-500 mt-1">{t.kind}</p>
                {(builds[t.slug] || releases[t.slug]) && (
                  <p className="font-mono text-xs text-zinc-400 mt-2">
                    {builds[t.slug] && <>Built {day(builds[t.slug].built)}</>}
                    {builds[t.slug] && releases[t.slug] && ' · '}
                    {releases[t.slug] && (
                      <a href={releases[t.slug].pageUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-brand-orange">
                        {releases[t.slug].version}: what's new
                      </a>
                    )}
                  </p>
                )}
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2">
                <ButtonLink href={t.zip} size="sm" onClick={() => downloaded(t.slug)}>Download zip <Download className="w-4 h-4" aria-hidden /></ButtonLink>
                {t.page && <TextLink to={t.page} className="font-mono text-xs">What it is</TextLink>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-16">
        <SectionTitle className="mb-3">What to test</SectionTitle>
        <p className="font-sans font-light text-zinc-400 leading-relaxed">
          The shared checks first, then each tool's own. If your DAW has both VST3 and CLAP, try both: they're separate builds.
          Your ticks stay in this browser and go with your report.
        </p>
        <p className="mt-4 font-mono text-xs text-zinc-500" aria-live="polite">{done} of {total} checked</p>

        <div className="mt-8 space-y-8">
          <div className="border border-zinc-800 bg-zinc-950 p-6 rounded-sm">
            <CardTitle as="h3" className="mb-4">For every tool</CardTitle>
            <div className="space-y-6">
              {BETA_SHARED.map(g => (
                <div key={g.group}>
                  <p className="font-mono text-[11px] uppercase tracking-widest text-zinc-500 mb-2">{g.group}</p>
                  <Checks checks={g.checks} ticks={ticks} toggle={toggle} />
                </div>
              ))}
            </div>
          </div>
          {BETA_TOOLS.map(t => (
            <div key={t.slug} className="border border-zinc-800 bg-zinc-950 p-6 rounded-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <CardTitle as="h3">{t.title}</CardTitle>
                <span className="font-mono text-xs text-zinc-500">{t.kind}</span>
              </div>
              <Checks checks={t.checks} ticks={ticks} toggle={toggle} />
            </div>
          ))}
        </div>
      </section>

      <Report tester={tester} ticks={ticks} got={got} />
    </>
  );
}

function Checks({ checks, ticks, toggle }: { checks: BetaCheck[]; ticks: Record<string, boolean>; toggle: (id: string) => void }) {
  return (
    <ul className="space-y-2">
      {checks.map(c => (
        <li key={c.id}>
          <label className="grid grid-cols-[20px_1fr] gap-3 items-start cursor-pointer">
            <input type="checkbox" checked={!!ticks[c.id]} onChange={() => toggle(c.id)} className="mt-1 w-4 h-4 accent-brand-orange" />
            <span className={ticks[c.id] ? 'font-sans text-sm text-zinc-500 line-through decoration-zinc-700' : 'font-sans text-sm text-zinc-200'}>
              {c.text}
              {c.hint && <span className="block text-xs text-zinc-500 no-underline">{c.hint}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function tickedLines(ticks: Record<string, boolean>) {
  const lines: string[] = [];
  const block = (title: string, checks: BetaCheck[]) => {
    const ok = checks.filter(c => ticks[c.id]);
    if (!ok.length) return;
    lines.push(`${title}:`, ...ok.map(c => `  ✓ ${c.text}`), '');
  };
  block('For every tool', BETA_SHARED.flatMap(g => g.checks));
  BETA_TOOLS.forEach(t => block(t.title, t.checks));
  return lines;
}

function Report({ tester, ticks, got }: { tester: Tester; ticks: Record<string, boolean>; got: Record<string, string> }) {
  const id = useId();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const get = (k: string) => String(data.get(k) ?? '').trim();
    const message = [
      `Tool: ${get('tool')}`,
      `Format: ${get('format')}`,
      ...BETA_TOOLS.filter(t => t.title === get('tool') && got[t.slug]).map(t => `Build: downloaded from /beta, built ${got[t.slug]}`),
      ...systemLines(tester),
      '',
      get('notes'),
      '',
      ...tickedLines(ticks),
    ].join('\n');
    setStatus('sending');
    try {
      await send({ service: 'beta-report', name: tester.name, email: '', message, links: get('links') });
      form.reset();
      setStatus('sent');
    } catch {
      setStatus('error');
    }
  }

  return (
    <section className="mt-16 border border-brand-orange/40 bg-brand-orange/5 p-6 sm:p-8 rounded-sm">
      <SectionTitle className="mb-3">Send a report</SectionTitle>
      <p className="font-sans font-light text-zinc-400 leading-relaxed mb-6">
        For a problem, or when you've finished a tool. Your system details and ticks go with it. Send as many as you like.
      </p>
      {status === 'sent' ? (
        <div role="status" className="flex flex-wrap items-center gap-4">
          <CheckCircle2 className="w-6 h-6 text-brand-orange" aria-hidden />
          <p className="font-sans text-zinc-200">Report sent. Thank you.</p>
          <Button variant="secondary" size="sm" onClick={() => setStatus('idle')}>Send another</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="grid gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-tool`} className={labelClass()}>Tool</label>
              <select id={`${id}-tool`} name="tool" required defaultValue="" className={fieldClass()}>
                <option value="" disabled>Choose one…</option>
                {BETA_TOOLS.map(t => <option key={t.slug}>{t.title}</option>)}
                <option>Several</option>
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-format`} className={labelClass()}>Format</label>
              <select id={`${id}-format`} name="format" required defaultValue="" className={fieldClass()}>
                <option value="" disabled>Choose one…</option>
                <option>VST3</option>
                <option>CLAP</option>
                <option>Both</option>
                <option>The app</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor={`${id}-notes`} className={labelClass()}>What happened</label>
            <textarea
              id={`${id}-notes`}
              name="notes"
              required
              rows={6}
              placeholder="What you did, what you expected, and what happened instead. Or: everything worked."
              className={fieldClass('md', 'resize-y')}
            />
          </div>
          <div>
            <label htmlFor={`${id}-links`} className={labelClass()}>
              Screenshot or video link <span className="normal-case tracking-normal text-zinc-600">(optional: Google Drive, Dropbox…)</span>
            </label>
            <input id={`${id}-links`} name="links" placeholder="https://…" className={fieldClass()} />
          </div>
          {status === 'error' && <SendError />}
          <div>
            <Button type="submit" size="lg" disabled={status === 'sending'} className="disabled:cursor-wait">
              {status === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Send className="w-4 h-4" aria-hidden />}
              Send report
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
