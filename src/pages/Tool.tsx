import { useEffect, useState, type CSSProperties } from 'react';
import { useParams } from 'react-router-dom';
import { Download, ExternalLink } from 'lucide-react';
import { Layout } from '../components/Layout';
import { BackToTools, ToolPosts } from '../components/ToolPosts';
import { ToolPreview } from '../components/ToolPreview';
import { YoutubeFacade } from '../components/YoutubeFacade';
import { accentVar, ButtonLink } from '../components/ui/Button';
import { WindowsComingSoon } from '../components/WindowsComingSoon';
import { CardTitle, Eyebrow, PageTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';
import { ReleaseNotes } from '../components/ReleaseNotes';
import { TOOLS, withRelease, type Tool } from '../data/tools';
import { TOOL_REPOS, type ToolReleases } from '../data/toolReleases';
import { formatDay } from '../lib/formatDay';
import { usePageTitle } from '../lib/usePageTitle';
import { NotFoundPage } from './NotFound';

/** /tools/<slug> for tools that run on their own site. DATABEND and the Waveset Quantizer have their own pages. */
export function ToolPage() {
  const { slug } = useParams<{ slug: string }>();
  const tool = TOOLS.find(t => t.slug === slug);
  return tool ? <ToolDetails key={tool.slug} tool={tool} /> : <NotFoundPage />;
}

/** The latest releases from /api/releases (worker/releases.ts), asked for once per visit; null when it can't answer. */
let liveReleases: Promise<ToolReleases | null> | null = null;
function fetchLiveReleases() {
  // no-cache: Cloudflare stretches the browser's copy to hours; the Worker keeps its own 5-minute copy.
  liveReleases ??= fetch('/api/releases', { cache: 'no-cache' })
    .then(res => (res.ok ? (res.json() as Promise<ToolReleases>) : null))
    .catch(() => null);
  return liveReleases;
}

/** The tool as built, then with its latest GitHub release once the page has asked: a release since the build shows up. */
function useLiveTool(built: Tool): Tool {
  const [tool, setTool] = useState(built);
  useEffect(() => {
    setTool(built);
    if (!(built.slug in TOOL_REPOS)) return;
    let current = true;
    fetchLiveReleases().then(releases => {
      const release = releases?.[built.slug];
      if (current && release && release.version !== built.release?.version) setTool(withRelease(built, release));
    });
    return () => { current = false; };
  }, [built]);
  return tool;
}

function ToolDetails({ tool: built }: { key?: string; tool: Tool }) {
  const tool = useLiveTool(built);
  usePageTitle(tool.title);
  const { release } = tool;
  return (
    <Layout>
      <Page style={{ '--post-accent': accentVar(tool.accent) } as CSSProperties}>
        <BackToTools />
        <header className="mb-10">
          <Eyebrow className="mb-4">// {tool.subtitle}</Eyebrow>
          <PageTitle className="mb-4 text-post-accent">{tool.title}</PageTitle>
          <p className="text-xl text-zinc-100 font-light">{tool.hook}</p>
          {release && (
            <p className="mt-4 font-mono text-xs text-zinc-500">
              v{release.version}{release.date && ` · released ${formatDay(release.date)}`}
            </p>
          )}
        </header>

        <ToolPreview slug={tool.slug} />

        <p className="mt-10 text-lg text-zinc-400 font-light leading-relaxed max-w-3xl">{tool.description}</p>
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {tool.features.map(f => (
            <li key={f} className="flex items-start gap-2">
              <span aria-hidden="true" className="font-mono text-sm leading-none mt-0.5 text-post-accent">+</span>
              <span className="font-mono text-xs text-zinc-400 uppercase tracking-wide">{f}</span>
            </li>
          ))}
        </ul>

        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-4">
          {tool.download && <ButtonLink href={tool.download.url}>{tool.download.label} <Download className="w-4 h-4" aria-hidden="true" /></ButtonLink>}
          {tool.download?.windows === 'coming-soon' && <WindowsComingSoon />}
          {tool.appUrl && <ButtonLink href={tool.appUrl}>Open {tool.title} <ExternalLink className="w-4 h-4" aria-hidden="true" /></ButtonLink>}
          {release && <ButtonLink href={release.url} variant="quiet">Release notes on GitHub</ButtonLink>}
          {tool.listedOn && <ButtonLink href={tool.listedOn.url} variant="quiet">{tool.listedOn.label} <ExternalLink className="w-4 h-4" aria-hidden="true" /></ButtonLink>}
        </div>

        {tool.video && (
          <div className="relative mt-12 aspect-video overflow-hidden border border-zinc-800 bg-zinc-950 rounded-sm">
            <YoutubeFacade videoId={tool.video.id} title={tool.video.title} />
          </div>
        )}

        {tool.download && (
          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
            <section className="border border-zinc-800 bg-zinc-950 p-6 rounded-sm">
              <CardTitle className="mb-4">Requirements</CardTitle>
              <ul className="space-y-3 text-sm text-zinc-300 leading-relaxed list-disc pl-5 marker:text-post-accent">
                {tool.download.requirements.map(r => <li key={r}>{r}</li>)}
              </ul>
              {tool.download.notes?.map(n => <p key={n} className="mt-4 text-sm text-zinc-500">{n}</p>)}
            </section>
            <section className="border border-zinc-800 bg-zinc-950 p-6 rounded-sm">
              <CardTitle className="mb-4">Install</CardTitle>
              <ol className="space-y-3 text-sm text-zinc-300 leading-relaxed list-decimal pl-5 marker:text-post-accent">
                {tool.download.install.map(s => <li key={s}>{s}</li>)}
              </ol>
            </section>
          </div>
        )}

        {release?.notes && (
          <section className="mt-12 border border-zinc-800 bg-zinc-950 p-6 rounded-sm">
            <CardTitle className="mb-4">What’s new in v{release.version}</CardTitle>
            <ReleaseNotes notes={release.notes} />
          </section>
        )}

        <ToolPosts slug={tool.slug} />
      </Page>
    </Layout>
  );
}
