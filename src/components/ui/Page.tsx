import { createElement, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

/**
 * The site's page container, so content width and the gap under the navbar are the same on every page (issue #54).
 *
 *   width   prose    max-w-3xl   reading pages (Privacy, Sketches)
 *           default  max-w-5xl   most pages (Download, Services, Archive)
 *           wide     max-w-7xl   grids and lists (Landing, Samples)
 *
 *   Page       the outer container of a page: width + `pageTop` + bottom padding
 *   Container  the same width and side padding, without the vertical spacing (for full-bleed sections)
 *   pageTop    the space between the navbar and the page title, for pages whose top is a full-bleed section
 *
 * <main> in Layout already clears the fixed navbar (pt-16); `pageTop` is the gap below it.
 * The landing hero is the one page top that doesn't use these. Dev keeps its own layout.
 */

export type PageWidth = 'prose' | 'default' | 'wide';

export const pageWidths: Record<PageWidth, string> = {
  prose: 'max-w-3xl',
  default: 'max-w-5xl',
  wide: 'max-w-7xl',
};

export const pageTop = 'pt-24';
export const pageBottom = 'pb-24';

type Tag = 'div' | 'section' | 'article' | 'header' | 'nav' | 'ul';
type Props = HTMLAttributes<HTMLElement> & { as?: Tag; width?: PageWidth; children?: ReactNode };

export const container = (width: PageWidth = 'default') => cn('w-full mx-auto px-6', pageWidths[width]);

export function Container({ as = 'div', width = 'default', className, ...rest }: Props) {
  return createElement(as, { className: cn(container(width), className), ...rest });
}

export function Page({ as = 'div', width = 'default', className, ...rest }: Props) {
  return createElement(as, { className: cn(container(width), pageTop, pageBottom, className), ...rest });
}
