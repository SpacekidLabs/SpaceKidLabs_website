import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { AudioComparison } from '../components/AudioComparison';
import { Layout } from '../components/Layout';
import { ToolPreview } from '../components/ToolPreview';
import { accentVar } from '../components/ui/Button';
import { CardTitle, Eyebrow, PageTitle, SectionTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';
import { IN_DEVELOPMENT, TOOLS, toolPath } from '../data/tools';
import { usePageTitle } from '../lib/usePageTitle';

const meta = 'font-mono text-[11px] uppercase tracking-widest text-zinc-500';

export function ToolsPage() {
  usePageTitle('Tools');
  return (
    <Layout>
      <Page width="wide">
        <header className="mb-12">
          <Eyebrow className="mb-4">// Plugins and apps</Eyebrow>
          <PageTitle className="mb-6">Tools</PageTitle>
          <p className="text-lg text-zinc-400 font-light leading-relaxed max-w-2xl">
            Every plugin and app I've released, and what's still being built.
          </p>
        </header>

        <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {TOOLS.map(t => (
            <li key={t.slug} className="flex" style={{ '--post-accent': accentVar(t.accent) } as CSSProperties}>
              <Link to={toolPath(t.slug)} className="group flex flex-col w-full min-w-0 border border-zinc-800 bg-zinc-950/40 p-5 sm:p-6 rounded-sm hover:border-post-accent/50 transition-colors">
                <ToolPreview slug={t.slug} crop />
                <CardTitle className="mt-5 text-2xl text-post-accent">{t.title}</CardTitle>
                <p className="mt-2 text-zinc-300 font-light">{t.hook}</p>
                <p className={`${meta} mt-auto pt-4`}>{[t.release && `v${t.release.version}`, ...t.tags].filter(Boolean).join(' · ')}</p>
              </Link>
            </li>
          ))}
        </ul>

        <SectionTitle className="mt-20 mb-6">In development</SectionTitle>
        <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {IN_DEVELOPMENT.map(t => (
            <li key={t.slug} className="flex flex-col min-w-0 border border-dashed border-zinc-800 p-5 sm:p-6 rounded-sm" style={{ '--post-accent': accentVar(t.accent) } as CSSProperties}>
              <div className="grayscale opacity-50"><ToolPreview slug={t.slug} crop /></div>
              <CardTitle as="h3" className="mt-5">{t.title}</CardTitle>
              <p className={`${meta} mt-1`}>{t.subtitle}</p>
              <p className="mt-3 text-sm text-zinc-400 font-light leading-relaxed">{t.description}</p>
              {t.slug === 'gendy' && <div className="mt-5"><AudioComparison type="GENDY" color="var(--post-accent)" /></div>}
              <p className={`${meta} mt-auto pt-4`}>{t.tags.join(' · ')}</p>
            </li>
          ))}
        </ul>
      </Page>
    </Layout>
  );
}
