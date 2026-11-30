import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Link, useLocation, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { usePageTitle } from '../lib/usePageTitle';
import { Rss, Search, X } from 'lucide-react';
import { ArchivePost } from '../components/ArchivePost';
import { POSTS, type Post } from '../posts';
import { getConsolidatedTags, topicSlug } from '../lib/archiveTags';
import { DEFAULT_POST_TYPE, POST_TYPES } from '../lib/postTypes';
import { Eyebrow, PageTitle } from '../components/ui/Heading';
import { container } from '../components/ui/Page';
import { cn } from '../lib/utils';
import { Button, ButtonLink } from '../components/ui/Button';

const DEFAULT_ACCENT = '#ffaa00';
const typeOf = (p: Post) => p.meta.type ?? DEFAULT_POST_TYPE;

const ENTRIES = POSTS.map(post => {
  const topics = getConsolidatedTags(post.meta.tags);
  return {
    post,
    type: typeOf(post),
    topics,
    text: [post.meta.title, post.meta.description ?? '', typeOf(post), ...post.meta.tags, ...topics].join(' ').toLowerCase(),
  };
});
type Entry = (typeof ENTRIES)[number];

const TYPES = POST_TYPES.filter(t => ENTRIES.some(e => e.type === t));
const TOPICS = [...new Set(ENTRIES.flatMap(e => e.topics))].sort((a, b) => a.localeCompare(b));
const TYPE_PLURAL: Record<string, string> = { lab: 'Labs', tool: 'Tools', writing: 'Writing', release: 'Releases', project: 'Projects' };

const noSubscribe = () => () => {};

/** The URL's query, empty while hydrating: the pre-rendered page has no query. */
function useFilters() {
  const [params, setParams] = useSearchParams();
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const get = (k: string) => (hydrated ? params.get(k) ?? '' : '');
  const type = TYPES.find(t => t === get('type')) ?? '';
  const topic = TOPICS.find(t => topicSlug(t) === get('tag')) ?? '';
  // The search box keeps its own text: the router updates the URL in a transition, which drops fast keystrokes.
  // It follows the URL only when you come here by a link or the back button.
  const [query, setQuery] = useState(get('q'));
  const { key } = useLocation();
  const navigation = useNavigationType();
  useEffect(() => { if (navigation !== 'REPLACE') setQuery(params.get('q') ?? ''); }, [key]);

  const set = (key: 'type' | 'tag' | 'q', value: string) => setParams(prev => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true, preventScrollReset: true });
  return {
    type, topic, query, set,
    search: (text: string) => { setQuery(text); set('q', text); },
    clear: () => { setQuery(''); setParams({}, { replace: true, preventScrollReset: true }); },
  };
}

/** A filter button with how many posts it would leave. */
function Chip({ label, count, on, onClick }: { key?: string; label: string; count: number; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      disabled={!on && count === 0}
      className={cn(
        'px-3 py-2 font-mono text-[11px] uppercase tracking-wider rounded-sm border transition-colors disabled:opacity-40',
        on ? 'bg-brand-orange/10 text-brand-orange border-brand-orange/40' : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600',
      )}
    >
      {label} <span className={on ? undefined : 'text-zinc-500'}>{count}</span>
    </button>
  );
}

function PostCard({ entry: { post: { meta }, type, topics } }: { key?: string; entry: Entry }) {
  return (
    <li className="flex">
      <Link
        to={`/archive/${meta.slug}`}
        className={cn('group relative flex flex-col w-full min-w-0 border p-5 pl-6 rounded-sm transition-colors overflow-hidden',
          meta.isSpecial ? 'border-brand-orange/30 bg-brand-orange/5 hover:bg-brand-orange/10' : 'border-zinc-800 bg-brand-dark hover:bg-zinc-900/60 hover:border-zinc-700')}
        style={{ '--post-accent': meta.accentColor ?? DEFAULT_ACCENT } as CSSProperties}
      >
        <span className="absolute top-0 left-0 w-1 h-full bg-[var(--post-accent)] opacity-40 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
        <span className="flex items-center justify-between gap-3 font-mono text-[11px] uppercase tracking-widest mb-3">
          <span style={{ color: 'var(--post-accent)' }}>{type}</span>
          <time dateTime={meta.date} className="text-zinc-500">{meta.date}</time>
        </span>
        <h2 className="font-display font-bold text-lg leading-snug text-zinc-100 group-hover:text-white break-words">{meta.title}</h2>
        {meta.description && <span className="block mt-2 text-sm font-light leading-relaxed text-zinc-400">{meta.description}</span>}
        <span className="block mt-auto pt-4 font-mono text-[10px] uppercase tracking-wider text-zinc-500">{topics.join(' · ')}</span>
      </Link>
    </li>
  );
}

function ArchiveIndex() {
  const { type, topic, query, set, search, clear } = useFilters();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const inType = (e: Entry) => !type || e.type === type;
  const inTopic = (e: Entry) => !topic || e.topics.includes(topic);
  const inSearch = (e: Entry) => words.every(w => e.text.includes(w));
  const shown = ENTRIES.filter(e => inType(e) && inTopic(e) && inSearch(e));
  const filtered = Boolean(type || topic || words.length);
  // Each row's counts follow the other filters, so a count is what you get when you press it.
  const forType = ENTRIES.filter(e => inTopic(e) && inSearch(e));
  const forTopic = ENTRIES.filter(e => inType(e) && inSearch(e));

  return (
    <div className="space-y-8">
      <div className="border border-zinc-800 bg-zinc-950/40 p-4 sm:p-5 rounded-sm space-y-4">
        <label className="relative block">
          <span className="sr-only">Search the archive</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={e => search(e.target.value)}
            placeholder="Search titles, summaries and tags"
            className="w-full bg-black border border-zinc-800 focus:border-brand-orange/60 rounded-sm pl-10 pr-3 py-3 text-base sm:text-sm text-white placeholder:text-zinc-500"
          />
        </label>
        <div role="group" aria-label="Type" className="flex flex-wrap gap-2">
          <Chip label="All" count={forType.length} on={!type} onClick={() => set('type', '')} />
          {TYPES.map(t => (
            <Chip key={t} label={TYPE_PLURAL[t]} count={forType.filter(e => e.type === t).length} on={type === t} onClick={() => set('type', type === t ? '' : t)} />
          ))}
        </div>
        <div role="group" aria-label="Topic" className="flex flex-wrap gap-2">
          <Chip label="All topics" count={forTopic.length} on={!topic} onClick={() => set('tag', '')} />
          {TOPICS.map(t => (
            <Chip key={t} label={t} count={forTopic.filter(e => e.topics.includes(t)).length} on={topic === t} onClick={() => set('tag', topic === t ? '' : topicSlug(t))} />
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 min-h-8">
        <p role="status" className="font-mono text-xs text-zinc-400">
          {filtered ? `${shown.length} of ${ENTRIES.length} posts` : `${ENTRIES.length} posts, newest first`}
        </p>
        {filtered && <Button variant="quiet" size="sm" onClick={clear}><X className="w-3.5 h-3.5" aria-hidden="true" /> Clear</Button>}
      </div>

      {shown.length > 0 ? (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map(e => <PostCard key={e.post.meta.slug} entry={e} />)}
        </ul>
      ) : (
        <div className="py-16 text-center border border-dashed border-zinc-800 rounded-sm">
          <p className="text-sm text-zinc-400">No posts match this.</p>
        </div>
      )}
    </div>
  );
}

function PostPage({ slug }: { key?: string; slug: string }) {
  const post = POSTS.find(p => p.meta.slug === slug);
  usePageTitle(post?.meta.title ?? 'Post not found');
  if (!post) {
    return (
      <div className="py-20 text-center border border-dashed border-zinc-900 rounded-sm">
        <p className="font-mono text-xs text-zinc-500 mb-4">// No post called {slug}</p>
        <ButtonLink to="/archive" variant="quiet" accent="brand-orange">← Back to the archive</ButtonLink>
      </div>
    );
  }
  const { meta, Body } = post;
  const related = POSTS.filter(p => p !== post).slice(0, 2);
  return (
    <div className="space-y-16">
      <div className="flex items-center justify-between border-b border-zinc-900 pb-6">
        <ButtonLink to="/archive" variant="quiet">← Back to Archive Index</ButtonLink>
      </div>

      <div className="min-h-[50vh]">
        <ArchivePost {...meta} tags={getConsolidatedTags(meta.tags)}>
          <Body />
        </ArchivePost>
      </div>

      <div className="mt-28 border-t border-zinc-900 pt-16">
        <h3 className="font-display font-black text-xl text-zinc-400 uppercase tracking-widest mb-8">More from the archive</h3>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {related.map(p => <PostCard key={p.meta.slug} entry={ENTRIES.find(e => e.post === p)!} />)}
        </ul>
      </div>
    </div>
  );
}

export function Archive() {
  const { slug } = useParams<{ slug: string }>();
  usePageTitle(slug ? null : 'Archive');
  return (
    <Layout>
      <section className="pt-24 pb-24 relative border-b border-zinc-900 bg-brand-dark overflow-hidden min-h-[50vh]">
        <div className="absolute inset-0 z-0 opacity-10 pointer-events-none">
          <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
             <defs>
              <pattern id="grid-archive" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#fff" strokeWidth="0.5" strokeDasharray="2 2" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid-archive)" />
          </svg>
        </div>

        <div className={cn(container(), 'relative z-10 text-center')}>
          <div className="enter-up">
            <Eyebrow className="mb-4">// System.archive // logs</Eyebrow>
            
            <PageTitle className="mb-6">The Archive</PageTitle>

            <p className="text-lg text-zinc-400 font-sans font-light leading-relaxed max-w-2xl mx-auto">
              A log of thoughts, esoteric tools, recommended reading, and unorganized debris from the production process.
            </p>

            {/* Plain <a>: the feed is a file, not a page in the app */}
            <a
              href="/rss.xml"
              className="inline-flex items-center gap-2 mt-6 font-mono text-[10px] uppercase tracking-widest text-zinc-500 hover:text-brand-orange transition-colors"
            >
              <Rss className="w-3 h-3" aria-hidden="true" />
              Subscribe via RSS
            </a>
          </div>
        </div>
      </section>

      {/* Posts System */}
      <section className={cn(slug ? 'py-24' : 'py-12 md:py-16', 'relative bg-zinc-950')}>
        <div className={cn(container(), 'space-y-24')}>
          <svg className="hidden">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" className="fill-brand-orange" />
              </marker>
              <marker id="arrow-start" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 10 0 L 0 5 L 10 10 z" className="fill-brand-orange" />
              </marker>
            </defs>
          </svg>

          {slug ? <PostPage key={slug} slug={slug} /> : <ArchiveIndex />}

        </div>
      </section>
    </Layout>
  );
}
