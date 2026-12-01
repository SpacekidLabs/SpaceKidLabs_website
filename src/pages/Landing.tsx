import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ContactForm } from '../components/ContactForm';
import { Layout } from '../components/Layout';
import { YoutubeFacade } from '../components/YoutubeFacade';
import { ScreenshotImage } from '../components/ToolPreview';
import { SketchArt } from '../components/sketches/SketchArt';
import { HeroGraphic } from '../components/HeroGraphic';
import { ScrollReveal } from '../components/ScrollReveal';
import { Eyebrow, SectionTitle } from '../components/ui/Heading';
import { container } from '../components/ui/Page';
import { ButtonLink, TextLink } from '../components/ui/Button';
import { NEWEST, type Work } from '../data/newest';
import { formatDay } from '../lib/formatDay';
import { usePageTitle } from '../lib/usePageTitle';
import { cn } from '../lib/utils';

const FEED_LENGTH = 12;

/** Sections that used to be on this page. */
const MOVED: Record<string, string> = { '#code': '/tools', '#samples': '/samples' };

function FeedItem({ work }: { key?: string; work: Work }) {
  return (
    <li className="flex">
      <Link to={work.to} className="group flex flex-col w-full min-w-0 overflow-hidden border border-zinc-800 bg-zinc-950/60 rounded-sm hover:border-brand-orange/50 transition-colors">
        <div className="overflow-hidden border-b border-zinc-800">
          <div className="opacity-80 transition-[opacity,scale] duration-500 group-hover:scale-[1.03] group-hover:opacity-100">
            {work.screenshot
              ? <ScreenshotImage shot={work.screenshot} crop className="border-0 rounded-none" />
              : <SketchArt late fill sketch={work.art} className="aspect-video" />}
          </div>
        </div>
        <span className="flex flex-col flex-1 p-5">
          <span className="flex items-center justify-between gap-3 font-mono text-[11px] uppercase tracking-widest mb-3">
            <span className="text-brand-orange">{work.kind}</span>
            <time dateTime={work.date} className="text-zinc-500">{formatDay(work.date)}</time>
          </span>
          <h3 className="font-display font-bold text-lg leading-snug text-zinc-100 group-hover:text-white break-words">{work.title}</h3>
          {work.text && <span className="block mt-2 text-sm font-light leading-relaxed text-zinc-400 line-clamp-3">{work.text}</span>}
          <span className="block mt-auto pt-4 font-mono text-[10px] uppercase tracking-wider text-zinc-500">{work.section}</span>
        </span>
      </Link>
    </li>
  );
}

export function Landing() {
  usePageTitle(undefined);
  const { hash } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { if (MOVED[hash]) navigate(MOVED[hash], { replace: true }); }, [hash]);

  return (
    <Layout>
      <section className="relative overflow-hidden border-b border-zinc-900">
        {/* Background Grid */}
        <div className="absolute inset-0 z-0 opacity-10 pointer-events-none">
          <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
             <defs>
              <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#fff" strokeWidth="0.5" strokeDasharray="2 2" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)" />
          </svg>
        </div>

        <div className={cn(container('wide'), 'relative z-10 grid grid-cols-1 md:grid-cols-[3fr_2fr] gap-8 items-center py-16 md:py-10')}>
          <div className="enter-left">
            <h1 className="text-5xl sm:text-6xl lg:text-7xl font-display font-black tracking-tighter text-white mb-6 uppercase glitch-wrapper leading-none">
              <span className="glitch-text text-glow" data-text="SPACEKID LABS">
                SPACEKID LABS
              </span>
            </h1>
            <p className="text-lg md:text-xl text-zinc-300 max-w-xl font-light leading-relaxed">
              The home and archive of SPACEKID's work: audio tools, sample packs, sketches and notes on sound.
            </p>
          </div>
          <div className="enter-zoom hidden md:block w-full max-w-72 justify-self-center">
            <HeroGraphic />
          </div>
        </div>
      </section>

      <section id="newest" className="py-16 relative bg-brand-dark">
        <div className={container('wide')}>
          <SectionTitle className="mb-8">Newest work</SectionTitle>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {NEWEST.slice(0, FEED_LENGTH).map(w => <FeedItem key={w.key} work={w} />)}
          </ul>
          <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
            <ButtonLink to="/archive" variant="quiet">All posts →</ButtonLink>
            <ButtonLink to="/tools" variant="quiet">All tools →</ButtonLink>
            <ButtonLink to="/sketches" variant="quiet">All sketches →</ButtonLink>
            <ButtonLink to="/samples" variant="quiet">Sample packs →</ButtonLink>
          </div>
        </div>
      </section>

      {/* Until there's a /music section (#29). */}
      <section id="featured" className="py-16 relative border-t border-zinc-900 bg-zinc-950 overflow-hidden scroll-mt-16">
        <ScrollReveal className={cn(container('wide'), 'relative z-10 grid grid-cols-1 gap-8 lg:grid-cols-2 items-center')}>
          <div className="space-y-4">
            <Eyebrow>// Music</Eyebrow>
            <SectionTitle>Trypophobia</SectionTitle>
            <p className="text-zinc-400 leading-relaxed text-lg font-light">
              A collection of tracks crafted entirely using physical modeling synthesis. The goal was to achieve a pseudo-acoustic sound, designing out-of-this-world virtual instruments that feel tangible and organic yet entirely alien.
            </p>
            <p className="text-sm text-zinc-500">
              In the archive: <TextLink to="/archive/impossible-instruments">Physical Modeling With Ordinary Effects</TextLink>
            </p>
          </div>
          <div className="aspect-video w-full border border-zinc-800 bg-black relative rounded-sm overflow-hidden">
            <YoutubeFacade videoId="Wydxtr1Upe4" listId="PLj7GP8M-eMsJo44dYLLCB3_z6uIetDWQE" title="Trypophobia EP" />
          </div>
        </ScrollReveal>
      </section>

      {/* Contact Section */}
      <section id="contact" className="py-24 relative border-t border-zinc-900 bg-black overflow-hidden scroll-mt-16">
        <ScrollReveal className={cn(container('wide'), 'relative z-10 text-center')}>
          <div className="inline-block mb-4 px-3 py-1 border border-brand-orange/30 bg-brand-orange/10 font-mono text-xs text-brand-orange tracking-[0.2em] rounded-sm">
            TERMINAL // CONTACT
          </div>
          <SectionTitle className="mb-8">Initiate Connection</SectionTitle>
          <p className="text-zinc-400 font-sans font-light max-w-2xl mx-auto mb-12 text-lg">
            Whether you need a crushing mix, custom sound design, or have a strange software project in mind—my comms are open. Tell me about it below.
          </p>
          <div className="max-w-2xl mx-auto">
            <ContactForm />
          </div>
        </ScrollReveal>
      </section>

    </Layout>
  );
}
