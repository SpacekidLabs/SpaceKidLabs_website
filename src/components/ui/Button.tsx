import type { AnchorHTMLAttributes, ButtonHTMLAttributes, CSSProperties } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { ACCENTS } from '../../lib/accents';
import { cn } from '../../lib/utils';

/**
 * The site's buttons and links (issue #53), so a page never needs its own button class string.
 *
 *   Button      a <button>
 *   ButtonLink  a link that looks like a button: `to` for a page in the app, `href` for anything else
 *   TextLink    an inline link in running text (posts, forms, footers)
 *
 * Variants
 *   primary    solid brand orange, gold on hover: the one main action in a block
 *   secondary  outline in the accent colour (brand orange by default)
 *   quiet      text only, for small or repeated actions
 *
 * `accent` takes a name from src/lib/accents.ts ("cyan", "brand-gold", …) and recolours secondary, quiet and
 * TextLink. Inside an archive post, TextLink follows the post's accent (--post-accent) by default.
 * Keyboard focus uses the global orange :focus-visible ring in index.css, so nothing here sets focus styles.
 * Links to other sites (href starting with http) open in a new tab.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'quiet';
export type ButtonSize = 'sm' | 'md' | 'lg';
export type Accent = (typeof ACCENTS)[number]['name'];

type Style = { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; accent?: Accent };

const base =
  'inline-flex items-center justify-center gap-2 rounded-sm font-mono font-bold uppercase tracking-widest transition-colors ' +
  'disabled:opacity-40 disabled:cursor-not-allowed';

const variants: Record<ButtonVariant, string> = {
  primary: 'border border-transparent bg-brand-orange text-black hover:bg-brand-gold',
  secondary: 'border border-current/40 text-brand-orange hover:border-current hover:bg-current/10',
  quiet: 'text-zinc-400 hover:text-white',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-[11px]',
  md: 'px-5 py-2.5 text-xs',
  lg: 'px-8 py-4 text-sm',
};

/** The class string, for the rare element that can't be one of the components below. */
export const buttonClass = ({ variant = 'primary', size = 'md', block = false }: Style = {}, className?: string) =>
  cn(base, variants[variant], sizes[size], variant === 'quiet' && 'px-0', block && 'w-full', className);

export const accentVar = (accent: Accent) =>
  accent.startsWith('brand-') ? `var(--color-${accent})` : `var(--color-accent-${accent})`;

/** Colour for secondary/quiet/TextLink; primary keeps the brand orange so the main action always looks the same. */
const accentStyle = (accent: Accent | undefined, variant: ButtonVariant | 'text', style?: CSSProperties) =>
  accent && variant !== 'primary' ? { color: accentVar(accent), ...style } : style;

const isExternal = (href?: string) => !!href && /^https?:\/\//.test(href);
const externalProps = (href?: string) => (isExternal(href) ? { target: '_blank', rel: 'noreferrer' } : {});

export function Button({ variant, size, block, accent, className, style, type = 'button', ...rest }: Style & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, block }, className)}
      style={accentStyle(accent, variant ?? 'primary', style)}
      {...rest}
    />
  );
}

type RouterLinkProps = Omit<LinkProps, 'className'> & { href?: never; className?: string };
type AnchorProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; to?: never };

export function ButtonLink({ variant, size, block, accent, className, style, ...rest }: Style & (RouterLinkProps | AnchorProps)) {
  const cls = buttonClass({ variant, size, block }, className);
  const st = accentStyle(accent, variant ?? 'primary', style);
  if (rest.to !== undefined) return <Link className={cls} style={st} {...(rest as RouterLinkProps)} />;
  const a = rest as AnchorProps;
  return <a className={cls} style={st} {...externalProps(a.href)} {...a} />;
}

export const textLink = 'text-[var(--post-accent,var(--color-brand-orange))] underline-offset-2 hover:underline';

export function TextLink({ accent, className, style, ...rest }: { accent?: Accent } & (RouterLinkProps | AnchorProps)) {
  const cls = cn(textLink, className);
  const st = accentStyle(accent, 'text', style);
  if (rest.to !== undefined) return <Link className={cls} style={st} {...(rest as RouterLinkProps)} />;
  const a = rest as AnchorProps;
  return <a className={cls} style={st} {...externalProps(a.href)} {...a} />;
}
