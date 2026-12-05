import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { usePageTitle } from '../lib/usePageTitle';
import { CardTitle, Eyebrow, PageTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';

/**
 * /privacy: what the site collects and what it doesn't. Keep it true to the code: if the site starts storing,
 * counting or loading something new, update this page and LAST_UPDATED. Event counts (#19) are worker/events.ts;
 * the stored copy of contact messages is worker/messages.ts (KEEP_DAYS).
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

export function PrivacyPage() {
  usePageTitle('Privacy');
  return (
    <Layout>
      <Page width="prose">
        <Eyebrow className="mb-4">// Last updated {LAST_UPDATED}</Eyebrow>
        <PageTitle className="mb-6">Privacy</PageTitle>
        <p className="font-sans font-light text-zinc-300 text-lg leading-relaxed mb-12">
          The short version: no cookies, no ads, no trackers, and nothing is sold or shared. Here's exactly what happens.
        </p>

        <div className="space-y-12">
          <Section title="Traffic numbers">
            <p>
              The site is hosted on Cloudflare. Cloudflare counts requests as they reach its servers, and I see totals
              only: how many visitors and page views per day, which pages, which countries and which browsers. There's no
              tracking script and no cookie, and I can't see or follow individual visitors.
            </p>
            <p>
              Cloudflare handles the connection itself under its own{' '}
              <a className={ext} href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">privacy policy</a>.
            </p>
          </Section>

          <Section title="Plays and downloads">
            <p>
              The site counts a few actions: playing or downloading a sample, downloading a pack or DATABEND, starting a
              lab, and sending the contact form. Each one adds one to a counter, together with which sample, pack, lab
              or file it was. Nothing else is stored with it: no cookie, no IP address, no browser details and no id, so
              a count can't be traced back to you or linked to your other visits.
            </p>
            <p>
              The counters live in Cloudflare (Workers Analytics Engine) and are kept for three months. I see totals,
              like "this sample was played 40 times this week".
            </p>
          </Section>

          <Section title="The contact form">
            <p>
              When you send a message, what you typed (name, email, what it's about, message and any links) and the page
              you sent it from are emailed to me. A copy is also kept in the site's private database (Cloudflare D1), so a
              message can't get lost in my inbox; only I can see it, in the owner dashboard. That copy is deleted after 12
              months at the latest. I use your message only to reply, and I'll delete it and our emails if you ask.
            </p>
          </Section>

          <Section title="In your browser">
            <p>
              The site stores nothing in your browser: no cookies, no local storage. Audio you load into a lab or tool is
              processed on your own device and never uploaded.
            </p>
          </Section>

          <Section title="Other services you might reach">
            <ul className="list-disc pl-6 space-y-2 marker:text-brand-orange/60">
              <li>
                <strong className="font-medium text-zinc-200">YouTube and Spotify:</strong> on pages with music or videos, the video
                preview images load from YouTube. The players themselves load only when you press play; YouTube videos use
                its privacy-enhanced (no-cookie) mode.
              </li>
              <li>
                <strong className="font-medium text-zinc-200">Downloads:</strong> sample downloads come from Google Drive,
                and DATABEND downloads come from GitHub.
              </li>
              <li>
                <strong className="font-medium text-zinc-200">Links:</strong> links to other sites open those sites, with
                their own rules.
              </li>
            </ul>
            <p>Those services follow their own privacy policies.</p>
          </Section>

          <Section title="Owner tools">
            <p>
              The /dev page is a dashboard for the site's owner. Logging in to it sets one cookie, used only to keep the
              owner logged in. Visitors never get it.
            </p>
            <p>
              The dashboard connects to my own SPACEKID LABS accounts on YouTube, Instagram and TikTok, and to nobody else's.
              It reads those accounts' numbers and comments (comments are written by the people who left them, and are
              only read, answered or saved as a private note), and sends my own videos to them: to TikTok only as drafts,
              which are finished and posted in the TikTok app. The sign-in tokens for these accounts are kept encrypted in
              the site's private database and are used for nothing else. TikTok gives the dashboard only the account's
              name and picture and the right to upload videos to it.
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
