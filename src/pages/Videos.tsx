import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Youtube } from 'lucide-react';
import { Layout } from '../components/Layout';
import { YoutubeFacade } from '../components/YoutubeFacade';
import { Eyebrow, PageTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';
import { usePageTitle } from '../lib/usePageTitle';
import { cn } from '../lib/utils';
import { formatDay } from '../lib/formatDay';
import { BUILT_VIDEOS, CHANNEL_URL, shownVideos, type PublicVideo, type ShownVideo, type VideoKind } from '../data/videos';

/** The list from /api/videos (worker/videos.ts), asked for once per visit; null when it can't answer. */
let liveVideos: Promise<PublicVideo[] | null> | null = null;
function fetchLiveVideos() {
  // no-cache: Cloudflare stretches the browser's copy to hours; the Worker keeps its own 5-minute copy.
  liveVideos ??= fetch('/api/videos', { cache: 'no-cache' })
    .then(res => (res.ok ? (res.json() as Promise<PublicVideo[]>) : null))
    .then(list => (Array.isArray(list) && list.length ? list : null))
    .catch(() => null);
  return liveVideos;
}

/** The videos as built, then the live list once the page has asked: a video made public since the build shows up. */
function useVideos(): ShownVideo[] {
  const [list, setList] = useState(() => shownVideos(BUILT_VIDEOS));
  useEffect(() => {
    let current = true;
    fetchLiveVideos().then(live => {
      if (current && live) setList(shownVideos(live));
    });
    return () => {
      current = false;
    };
  }, []);
  return list;
}

const KINDS: Array<{ id: 'all' | VideoKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'showcase', label: 'Showcases' },
  { id: 'short', label: 'Shorts' },
];

function FilterButton({ active, onClick, children }: { key?: string; active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'px-3 py-2 border transition-colors',
        active ? 'border-brand-orange text-brand-orange bg-brand-orange/10' : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-white',
      )}
    >
      {children}
    </button>
  );
}

function VideoCard({ video }: { key?: string; video: ShownVideo }) {
  const short = video.kind === 'short';
  return (
    <article className="flex flex-col border border-zinc-800 bg-zinc-950/60 hover:border-zinc-700 transition-colors">
      <div className={cn('relative w-full bg-black overflow-hidden', short ? 'aspect-[9/16]' : 'aspect-video')}>
        <YoutubeFacade videoId={video.id} title={video.name} />
      </div>
      <div className="flex flex-col gap-2 p-4 flex-1">
        <p className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">
          {short ? 'Short' : 'Showcase'} <span className="text-zinc-700">·</span> {video.duration}{' '}
          <span className="text-zinc-700">·</span> {formatDay(video.published.slice(0, 10))}
        </p>
        <h2 className="font-display font-bold tracking-wide text-white text-base leading-snug">{video.name}</h2>
        <div className="mt-auto pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs uppercase tracking-widest">
          {video.about && (
            <Link to={video.about.path} className="text-brand-orange hover:text-brand-gold transition-colors">
              {video.about.label} →
            </Link>
          )}
          <a
            href={`https://www.youtube.com/watch?v=${video.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-zinc-500 hover:text-white transition-colors"
          >
            YouTube <ArrowUpRight className="w-3 h-3" aria-hidden />
          </a>
        </div>
      </div>
    </article>
  );
}

export function VideosPage() {
  usePageTitle('Videos');
  const videos = useVideos();
  const [kind, setKind] = useState<'all' | VideoKind>('all');
  const [about, setAbout] = useState<string>('all');

  // Tools in the order their newest video came out.
  const topics = [...new Map(videos.filter(v => v.about).map(v => [v.about!.slug, v.about!.label])).entries()];
  const shown = videos.filter(v => (kind === 'all' || v.kind === kind) && (about === 'all' || v.about?.slug === about));
  const showcases = shown.filter(v => v.kind === 'showcase');
  const shorts = shown.filter(v => v.kind === 'short');

  return (
    <Layout>
      <Page width="wide">
        <Eyebrow className="mb-4">// Watch the tools work</Eyebrow>
        <PageTitle className="mb-6">Videos</PageTitle>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <p className="font-sans font-light text-zinc-300 text-lg leading-relaxed max-w-2xl">
            Every video from the SpaceKidLabs YouTube channel: full showcases of each tool, and short clips.
          </p>
          <a
            href={CHANNEL_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 bg-brand-orange text-black font-mono text-xs uppercase tracking-widest font-bold hover:bg-brand-gold transition-colors"
          >
            <Youtube className="w-4 h-4" aria-hidden /> Subscribe on YouTube
          </a>
        </div>

        <div className="mt-8 mb-10 flex flex-wrap items-center justify-between gap-4 border-y border-zinc-800 py-4 font-mono text-xs uppercase tracking-widest">
          <p className="text-zinc-400">
            {shown.length} {shown.length === 1 ? 'video' : 'videos'}
          </p>
          <div className="flex flex-wrap gap-4">
            <div role="group" aria-label="Filter by kind" className="flex flex-wrap gap-2">
              {KINDS.map(k => (
                <FilterButton key={k.id} active={kind === k.id} onClick={() => setKind(k.id)}>
                  {k.label}
                </FilterButton>
              ))}
            </div>
            {topics.length > 1 && (
              <div role="group" aria-label="Filter by tool" className="flex flex-wrap gap-2">
                <FilterButton active={about === 'all'} onClick={() => setAbout('all')}>
                  Every tool
                </FilterButton>
                {topics.map(([slug, label]) => (
                  <FilterButton key={slug} active={about === slug} onClick={() => setAbout(slug)}>
                    {label}
                  </FilterButton>
                ))}
              </div>
            )}
          </div>
        </div>

        {shown.length === 0 && <p className="font-mono text-sm text-zinc-500">Nothing here yet.</p>}

        {showcases.length > 0 && (
          <section aria-labelledby="showcases" className="mb-16">
            <h2 id="showcases" className="font-mono text-xs uppercase tracking-widest text-zinc-500 mb-4">
              Showcases
            </h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {showcases.map(v => (
                <VideoCard key={v.id} video={v} />
              ))}
            </div>
          </section>
        )}

        {shorts.length > 0 && (
          <section aria-labelledby="shorts">
            <h2 id="shorts" className="font-mono text-xs uppercase tracking-widest text-zinc-500 mb-4">
              Shorts
            </h2>
            <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {shorts.map(v => (
                <VideoCard key={v.id} video={v} />
              ))}
            </div>
          </section>
        )}
      </Page>
    </Layout>
  );
}
