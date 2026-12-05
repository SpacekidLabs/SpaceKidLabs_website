import { Link } from 'react-router-dom';
import { Github, Youtube, Cloud, Headphones, Instagram } from 'lucide-react';
import { Eyebrow } from './ui/Heading';
import { TextLink } from './ui/Button';

const link = 'text-zinc-300 hover:text-brand-orange transition-colors text-sm font-mono';
const LINKS = [
  { to: '/archive', label: 'Archive' },
  { to: '/tools', label: 'Tools' },
  { to: '/videos', label: 'Videos' },
  { to: '/sketches', label: 'Sketches' },
  { to: '/samples', label: 'Sample Packs' },
  { to: '/services', label: 'Services (Prod & Mix)' },
  { to: '/#contact', label: 'Contact' },
];

export function Footer() {
  return (
    <footer className="border-t border-zinc-800 bg-black pt-16 pb-8">
      <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-12 mb-16">
        <div className="col-span-1 md:col-span-2">
          <Link to="/" className="flex items-center gap-2 font-display font-bold text-2xl tracking-widest text-white mb-4">
            <Headphones className="w-6 h-6 text-brand-orange" aria-hidden="true" />
            SPACEKID
          </Link>
          <div className="flex flex-col gap-4 text-zinc-400 font-mono text-sm max-w-md mb-6">
            <p>
              Most software tries to preserve information. <br/>
              My projects explore what happens when information breaks down.
            </p>
            <p>
              Through degradation, corruption, mutation, and reconstruction, I build tools that treat failure as a creative medium.
            </p>
          </div>
          <p className="text-zinc-500 font-mono text-xs">
            {'>'} SYSTEM_MSG: <TextLink href="/#contact">send a message</TextLink>
          </p>
        </div>
        
        <div>
          <Eyebrow as="h2" className="mb-4">Navigation</Eyebrow>
          <ul className="space-y-2">
            {LINKS.map(l => (
              <li key={l.to}>
                {/* A plain link for /#contact, so the browser jumps to the form. */}
                {l.to.includes('#') ? <a href={l.to} className={link}>{l.label}</a> : <Link to={l.to} className={link}>{l.label}</Link>}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <Eyebrow as="h2" className="mb-4">Network</Eyebrow>
          <div className="flex gap-4">
             <a href="https://github.com/SpacekidLabs" target="_blank" rel="noreferrer" aria-label="GitHub" className="text-zinc-400 hover:text-brand-orange transition-colors">
              <Github className="w-5 h-5" aria-hidden="true" />
            </a>
            <a href="https://www.instagram.com/spacekid_music/" target="_blank" rel="noreferrer" aria-label="Instagram" className="text-zinc-400 hover:text-brand-orange transition-colors">
              <Instagram className="w-5 h-5" aria-hidden="true" />
            </a>
            <a href="https://www.youtube.com/@SpaceKidLabs" target="_blank" rel="noreferrer" aria-label="YouTube" className="text-zinc-400 hover:text-brand-orange transition-colors">
              <Youtube className="w-5 h-5" aria-hidden="true" />
            </a>
            <a href="https://soundcloud.com/cpolxnoscha" target="_blank" rel="noreferrer" aria-label="SoundCloud" className="text-zinc-400 hover:text-brand-orange transition-colors">
              <Cloud className="w-5 h-5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
      
      <div className="max-w-7xl mx-auto px-6 pt-8 border-t border-zinc-900 flex flex-col md:flex-row items-center justify-between gap-4">
        <span className="font-mono text-xs text-zinc-600">
          © {new Date().getFullYear()} SPACEKID. ALL FREQUENCIES RESERVED.
        </span>
        <div className="flex gap-4 font-mono text-xs text-zinc-600">
          {/* Plain <a>: the feed is a file, not a page in the app */}
          <a href="/rss.xml" className="hover:text-zinc-300 transition-colors">RSS</a>
          <Link to="/privacy" className="hover:text-zinc-300 transition-colors">PRIVACY</Link>
          <Link to="/terms" className="hover:text-zinc-300 transition-colors">TERMS</Link>
          <Link to="/dev" className="hover:text-zinc-300 transition-colors">DEV</Link>
        </div>
      </div>
    </footer>
  );
}
