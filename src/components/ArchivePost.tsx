import React from 'react';
import { ReducedMotion } from './ReducedMotion';
import { Calendar, Shapes, Tag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ScrollReveal } from './ScrollReveal';
import { PostTitle } from './ui/Heading';
import { DEFAULT_POST_TYPE } from '../lib/postTypes';
import { topicSlug } from '../lib/archiveTags';

interface ArchivePostProps {
  key?: string;
  date: string;
  type?: string;
  tags: string[];
  title: string;
  children: React.ReactNode;
  index: number;
  accentColor?: string;
  isSpecial?: boolean;
}

/** One post in full, as on /archive/<slug>. The list on /archive uses PostCard (src/pages/Archive.tsx). */
export function ArchivePost({ date, type = DEFAULT_POST_TYPE, tags, title, children, index, accentColor = '#ffaa00', isSpecial = false }: ArchivePostProps) {
  const renderVisual = () => {
    switch (index % 4) {
      case 0:
        return (
          <svg width="120" height="120" viewBox="0 0 100 100" fill="none">
            <circle cx="50" cy="50" r="40" stroke="currentColor" strokeWidth="2" strokeDasharray="4 8" />
            <circle cx="50" cy="50" r="20" stroke="currentColor" strokeWidth="1" />
          </svg>
        );
      case 1:
        return (
          <svg width="120" height="120" viewBox="0 0 100 100" fill="none">
            <rect x="25" y="25" width="50" height="50" stroke="currentColor" strokeWidth="2" transform="rotate(45 50 50)" />
            <rect x="40" y="40" width="20" height="20" stroke="none" fill="currentColor" opacity="0.5" transform="rotate(45 50 50)" />
          </svg>
        );
      case 2:
        return (
          <svg width="120" height="120" viewBox="0 0 100 100" fill="none">
             <path d="M10,50 L35,20 L65,80 L90,50" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter" />
             <circle cx="35" cy="20" r="4" fill="currentColor" />
             <circle cx="65" cy="80" r="4" fill="currentColor" />
          </svg>
        );
      case 3:
        return (
           <svg width="120" height="120" viewBox="0 0 100 100" fill="none">
             <line x1="20" y1="20" x2="80" y2="80" stroke="currentColor" strokeWidth="2" strokeDasharray="6 6" />
             <line x1="80" y1="20" x2="20" y2="80" stroke="currentColor" strokeWidth="2" />
           </svg>
        );
    }
  };

  return (
    <ReducedMotion>
    <ScrollReveal>
      <article 
        id={`post-${index}`}
        className="border border-zinc-900 bg-black/60 shadow-2xl p-5 sm:p-8 md:p-12 relative overflow-hidden group transition-all duration-700"
        style={{
          '--post-accent': accentColor,
          borderColor: `${accentColor}25`,
          boxShadow: `0 0 60px ${accentColor}08`,
        } as React.CSSProperties}
      >
        {isSpecial ? (
          <>
            <div className="absolute inset-0 opacity-[0.03] group-hover:opacity-[0.08] transition-opacity duration-1000 pointer-events-none" style={{ backgroundImage: `radial-gradient(circle at 70% 50%, ${accentColor} 0%, transparent 60%)` }} />
            <div aria-hidden="true" className="absolute -top-8 -left-2 md:-left-8 text-[12rem] font-display font-black text-white/[0.02] pointer-events-none select-none z-0 group-hover:text-white/[0.04] transition-colors duration-700">
               ★
            </div>
            <div 
              aria-hidden="true"
              className="absolute right-0 top-0 bottom-0 w-1/3 overflow-hidden pointer-events-none flex items-center justify-end pr-8 opacity-[0.08] group-hover:opacity-20 transition-all duration-1000 z-0 scale-110 group-hover:scale-125 group-hover:-rotate-12"
              style={{ color: accentColor }}
            >
              <svg width="150" height="150" viewBox="0 0 100 100" fill="none">
                 <path d="M50,0 L60,40 L100,50 L60,60 L50,100 L40,60 L0,50 L40,40 Z" fill="currentColor" />
                 <circle cx="50" cy="50" r="10" fill="#120c04" />
              </svg>
            </div>
          </>
        ) : (
          <>
            {/* Generative background number */}
            <div aria-hidden="true" className="absolute -top-8 -left-2 md:-left-8 text-[12rem] font-display font-black text-white/[0.02] pointer-events-none select-none z-0 group-hover:text-white/[0.04] transition-colors duration-700">
              {String(index).padStart(2, '0')}
            </div>
            
            {/* Generative geometric shape */}
            <div 
              aria-hidden="true"
              className="absolute right-0 top-0 bottom-0 w-1/3 overflow-hidden pointer-events-none flex items-center justify-end pr-8 opacity-[0.03] group-hover:opacity-10 transition-opacity duration-700 z-0"
              style={{ color: accentColor }}
            >
              {renderVisual()}
            </div>
          </>
        )}

        {/* Dynamic corner borders */}
        <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-zinc-800 transition-colors group-hover:border-[var(--post-accent)] z-20" />
        <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-zinc-800 transition-colors group-hover:border-[var(--post-accent)] z-20" />
        <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-zinc-800 transition-colors group-hover:border-[var(--post-accent)] z-20" />
        <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-zinc-800 transition-colors group-hover:border-[var(--post-accent)] z-20" />
        
        <header className="relative z-10">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[10px] md:text-xs font-mono text-zinc-500 mb-6 uppercase tracking-widest">
            <span className="flex items-center gap-2"><Calendar className="w-3 h-3" aria-hidden="true" /> {date}</span>
            <Link to={`/archive?type=${type}`} className="flex items-center gap-1 hover:text-white transition-colors" style={{ color: accentColor }}>
              <Shapes className="w-3 h-3" aria-hidden="true" /> {type}
            </Link>
            {tags.map(tag => (
              <Link key={tag} to={`/archive?tag=${topicSlug(tag)}`} className="flex items-center gap-1 hover:text-white transition-colors" style={{ color: accentColor }}>
                <Tag className="w-3 h-3" aria-hidden="true" /> {tag}
              </Link>
            ))}
          </div>
          <PostTitle className="group-hover:text-white transition-colors">{title}</PostTitle>
        </header>

        <div className="relative z-10 overflow-hidden pt-10 mt-10" style={{ borderTop: `1px solid ${accentColor}30` }}>
          <div className="prose prose-invert prose-zinc max-w-none font-sans font-light text-zinc-400">
            {children}
          </div>
        </div>
      </article>
    </ScrollReveal>
    </ReducedMotion>
  );
}
