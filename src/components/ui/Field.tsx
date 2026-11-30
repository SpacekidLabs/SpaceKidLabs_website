import type { LabelHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

/**
 * Form field styles shared by the contact form and /dev (issue #53).
 *
 *   fieldClass(size)  inputs, selects and textareas: dark box, orange border on focus
 *   labelClass(size)  the small mono label above a field
 *   Label             a <label> with labelClass
 *
 * `md` is the public size (contact form), `sm` the denser /dev size.
 */

type Size = 'sm' | 'md';

const fieldSizes: Record<Size, string> = {
  sm: 'px-3 py-2 text-sm',
  md: 'px-4 py-3',
};

export const fieldClass = (size: Size = 'md', className?: string) =>
  cn(
    'w-full rounded-sm bg-black/50 border border-zinc-800 font-sans text-zinc-100 placeholder:text-zinc-600',
    'focus:border-brand-orange focus:outline-none transition-colors',
    fieldSizes[size],
    className,
  );

export const labelClass = (size: Size = 'md', className?: string) =>
  cn(
    'block font-mono uppercase tracking-widest',
    size === 'md' ? 'text-xs text-zinc-400 mb-2' : 'text-[11px] text-zinc-500 mb-1.5',
    className,
  );

export function Label({ size, className, ...rest }: { size?: Size } & LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={labelClass(size, className)} {...rest} />;
}
