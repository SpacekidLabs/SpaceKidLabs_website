import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { usePageTitle } from '../lib/usePageTitle';
import { Eyebrow, PageTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <Layout>
      <Page width="prose" className="text-center">
        <div className="max-w-md mx-auto">
          <Eyebrow className="mb-4">// ERROR 404: SIGNAL LOST</Eyebrow>
          <PageTitle className="mb-6">Nothing here</PageTitle>
          <p className="text-zinc-400 mb-10">
            This page doesn't exist, or it moved. Try the archive or head back home.
          </p>
          <div className="flex items-center justify-center gap-4 font-mono text-xs uppercase tracking-wider">
            <Link to="/" className="px-5 py-3 bg-brand-orange text-black font-bold hover:bg-brand-gold transition-colors">
              Home
            </Link>
            <Link to="/archive" className="px-5 py-3 border border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white transition-colors">
              Archive
            </Link>
          </div>
        </div>
      </Page>
    </Layout>
  );
}
