import { createElement, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

/**
 * The site's heading styles, so every page uses the same type scale (see issue #52):
 *
 *   PageTitle     the one h1 per page                     "SKETCHES"
 *   SectionTitle  a section of a page                     "EXPERIMENTAL SOFTWARE"
 *   PostTitle     an archive post's title (mixed case)    "Pinging Delays, Flangers and Reverbs"
 *   CardTitle     a card, panel or sub-section            "macOS app"
 *   Eyebrow       the small mono label above a title      "// UNFINISHED ON PURPOSE"
 *
 * `className` adds layout (margins, alignment, truncate) or, rarely, a colour; tailwind-merge lets it win.
 * The landing page's large glitch title is the one heading that doesn't use these.
 */

export const pageTitle = 'font-display font-black uppercase tracking-widest text-white text-4xl md:text-5xl';
export const sectionTitle = 'font-display font-black uppercase tracking-widest text-white text-2xl md:text-3xl';
export const postTitle = 'font-display font-black text-zinc-100 text-3xl md:text-4xl leading-tight';
export const cardTitle = 'font-display font-bold tracking-wide text-white text-xl';
export const eyebrow = 'font-mono text-xs uppercase tracking-widest text-zinc-500';

type Tag = 'h1' | 'h2' | 'h3' | 'h4' | 'p' | 'div' | 'span';
type Props = HTMLAttributes<HTMLElement> & { as?: Tag; children?: ReactNode };

const heading = (base: string, defaultTag: Tag) =>
  function Heading({ as = defaultTag, className, ...rest }: Props) {
    return createElement(as, { className: cn(base, className), ...rest });
  };

export const PageTitle = heading(pageTitle, 'h1');
export const SectionTitle = heading(sectionTitle, 'h2');
export const PostTitle = heading(postTitle, 'h2');
export const CardTitle = heading(cardTitle, 'h2');
export const Eyebrow = heading(eyebrow, 'p');
