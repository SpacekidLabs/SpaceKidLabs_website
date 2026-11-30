import { Link } from 'react-router-dom';
import { ARCHIVE_LIST } from 'virtual:archive-list';
import { ButtonLink } from './ui/Button';
import { CardTitle } from './ui/Heading';
import { TOOLS } from '../data/tools';

/** Top of a tool's page. */
export function BackToTools() {
  return <div className="mb-8"><ButtonLink to="/tools" variant="quiet" size="sm">← All tools</ButtonLink></div>;
}

/** Archive posts about a tool. Posts that aren't published are left out. */
export function ToolPosts({ slug }: { slug: string }) {
  const posts = (TOOLS.find(t => t.slug === slug)?.posts ?? []).flatMap(s => ARCHIVE_LIST.filter(p => p.slug === s));
  if (!posts.length) return null;
  return (
    <section className="mt-16">
      <CardTitle className="mb-4">In the archive</CardTitle>
      <ul className="border-t border-zinc-900">
        {posts.map(p => (
          <li key={p.slug} className="border-b border-zinc-900">
            <Link to={`/archive/${p.slug}`} className="block py-4 group">
              <span className="block text-zinc-200 group-hover:text-brand-orange transition-colors">{p.title}</span>
              {p.description && <span className="block mt-1 text-sm text-zinc-500">{p.description}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
