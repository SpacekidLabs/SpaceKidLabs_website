import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { usePageTitle } from '../lib/usePageTitle';
import { CardTitle, Eyebrow, PageTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';

/**
 * /terms: the site's terms of use. TikTok's developer app ("SpaceKidLabs Dev", website#133) links here as its Terms of
 * Service, so keep this address. Keep it short and plain; update LAST_UPDATED when it changes.
 */

const LAST_UPDATED = '5 December 2026';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <CardTitle>{title}</CardTitle>
      <div className="space-y-3 font-sans font-light text-zinc-300 leading-relaxed">{children}</div>
    </section>
  );
}

const ext = 'text-brand-orange hover:underline';

export function TermsPage() {
  usePageTitle('Terms');
  return (
    <Layout>
      <Page width="prose">
        <Eyebrow className="mb-4">// Last updated {LAST_UPDATED}</Eyebrow>
        <PageTitle className="mb-6">Terms</PageTitle>
        <p className="font-sans font-light text-zinc-300 text-lg leading-relaxed mb-12">
          The short version: everything here is made by one person and given away. Use it, make music with it, and don't
          blame me if something breaks.
        </p>

        <div className="space-y-12">
          <Section title="Using the site">
            <p>
              spacekidlabs.com is free to use. Please don't attack it, overload it or try to get into parts that aren't
              meant for you, like the owner dashboard at /dev.
            </p>
          </Section>

          <Section title="Plugins, apps, tools and samples">
            <p>
              The plugins, apps, browser tools and sample packs are free. Each one comes with the terms on its page or in
              its download; where a licence file is included (for example MIT or GPL for the open-source ones), that
              licence applies.
            </p>
            <p>
              They are provided as they are, without any warranty. Some are experimental. Keep backups of your sessions,
              and use them at your own risk: I'm not liable for lost work, damaged files or anything else that comes from
              using them, as far as the law allows.
            </p>
          </Section>

          <Section title="Social accounts and posting tools">
            <p>
              SPACEKID LABS posts on YouTube, Instagram and TikTok. The site's owner dashboard connects to those accounts
              only to manage the SPACEKID LABS accounts themselves: reading their numbers and comments, and sending videos
              to them (to TikTok as drafts, which are finished and posted in the TikTok app). It is not offered to anyone
              else, and it never acts on a visitor's account. What it stores is described on the{' '}
              <Link className={ext} to="/privacy">privacy page</Link>.
            </p>
          </Section>

          <Section title="Changes">
            <p>
              These terms may change as the site does; the date at the top shows the last change.
            </p>
          </Section>

          <Section title="Questions">
            <p>
              Ask anything through the <a className={ext} href="/#contact">contact form</a>.
            </p>
          </Section>
        </div>
      </Page>
    </Layout>
  );
}
