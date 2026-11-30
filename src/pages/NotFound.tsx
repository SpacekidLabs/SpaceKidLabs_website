import { Layout } from '../components/Layout';
import { usePageTitle } from '../lib/usePageTitle';
import { Eyebrow, PageTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';
import { ButtonLink } from '../components/ui/Button';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <Layout>
      <Page width="prose" className="text-center">
        <div className="max-w-md mx-auto">
          <Eyebrow className="mb-4">// ERROR 404: SIGNAL LOST</Eyebrow>
          <PageTitle className="mb-6">Nothing here</PageTitle>
          <p className="text-zinc-400 mb-10">
            This page doesn't exist, or it moved. Try one of these.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <ButtonLink to="/">Home</ButtonLink>
            <ButtonLink to="/archive" variant="secondary">Archive</ButtonLink>
            <ButtonLink to="/tools" variant="secondary">Tools</ButtonLink>
            <ButtonLink to="/sketches" variant="secondary">Sketches</ButtonLink>
            <ButtonLink to="/samples" variant="secondary">Samples</ButtonLink>
          </div>
        </div>
      </Page>
    </Layout>
  );
}
