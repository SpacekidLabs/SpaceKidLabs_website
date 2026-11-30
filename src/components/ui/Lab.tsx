import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { Info, Play, Square, Volume2, VolumeX } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * The controls the interactive labs share (issue #57), so moving between labs feels like the same site.
 *
 *   Lab           the outer box, with two accent corners
 *   LabHeader     eyebrow + title on the left, the main action on the right
 *   Panel         a titled group of controls or a display
 *   PlayButton    Play / Stop for a sound that keeps going
 *   ActionButton  a one-off action (pluck, tap, export)
 *   Slider        label, value and range input, with an optional hint below
 *   Segmented     pick one of a few options
 *   OptionButton  one on/off button, the same look as a Segmented option
 *   Readout       a "label: value" line
 *   Hint          small grey explanation
 *   Note          a longer explanation, with a title
 *   Progress      a labelled progress bar
 *
 * Everything follows the post's accent through the `post-accent` colour token (brand orange outside a post).
 */

export function Lab({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('relative border border-zinc-800 bg-black/60 rounded-sm p-4 sm:p-6 flex flex-col gap-6', className)} {...rest}>
      <div aria-hidden="true" className="absolute -top-px -left-px w-4 h-4 border-t border-l border-post-accent pointer-events-none" />
      <div aria-hidden="true" className="absolute -bottom-px -right-px w-4 h-4 border-b border-r border-post-accent pointer-events-none" />
      {children}
    </div>
  );
}

export function LabHeader({ eyebrow, title, children, className }: { eyebrow?: ReactNode; title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col md:flex-row md:items-center justify-between border-b border-zinc-900 pb-5 gap-4', className)}>
      <div>
        {eyebrow && <span className="block font-mono text-[10px] text-post-accent font-bold tracking-widest uppercase mb-1">{eyebrow}</span>}
        <h3 className="text-white font-display font-bold tracking-wide text-lg">{title}</h3>
      </div>
      {children && <div className="flex flex-wrap items-center gap-3 shrink-0">{children}</div>}
    </div>
  );
}

export function Panel({ title, right, className, children, ...rest }: { title?: ReactNode; right?: ReactNode } & Omit<HTMLAttributes<HTMLDivElement>, 'title'>) {
  return (
    <div className={cn('p-4 bg-zinc-950/60 border border-zinc-900 rounded-sm space-y-4', className)} {...rest}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-900 pb-1.5 font-mono text-[11px] text-zinc-500">
          <span className="uppercase tracking-wide">{title}</span>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

const button =
  'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-sm border font-mono text-xs font-bold uppercase ' +
  'tracking-wider transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const accentButton = 'bg-post-accent/10 border-post-accent/40 text-post-accent hover:bg-post-accent/20 hover:border-post-accent';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function PlayButton({ playing, label = 'Play', stopLabel = 'Stop', className, ...rest }: { playing: boolean; label?: string; stopLabel?: string } & ButtonProps) {
  const Icon = playing ? Square : Play;
  return (
    <button
      type="button"
      aria-pressed={playing}
      className={cn(button, playing ? 'bg-red-500/15 border-red-500/50 text-red-400 hover:bg-red-500/25' : accentButton, className)}
      {...rest}
    >
      <Icon aria-hidden="true" className="w-3.5 h-3.5 fill-current" />
      {playing ? stopLabel : label}
    </button>
  );
}

export function ActionButton({ className, ...rest }: ButtonProps) {
  return <button type="button" className={cn(button, accentButton, className)} {...rest} />;
}

export function Hint({ className, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-[11px] text-zinc-500 leading-snug font-sans', className)} {...rest} />;
}

/** The track and thumb of a range input. */
export const rangeClass = 'w-full h-1 rounded-sm bg-zinc-800 scheme-dark accent-post-accent cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

type SliderProps = {
  label: string;
  /** The current value as text, e.g. "3 / 8 bands". */
  display?: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  onValue: (value: number) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'type'>;

export function Slider({ label, display, hint, icon, onValue, className, ...rest }: SliderProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex justify-between gap-3 text-[11px] font-mono">
        <span className="text-zinc-400 uppercase">{label}</span>
        {display !== undefined && <span className="text-post-accent font-bold text-right">{display}</span>}
      </div>
      <div className="flex items-center gap-2">
        {icon}
        <input
          type="range"
          aria-label={label}
          className={rangeClass}
          onChange={e => onValue(Number(e.target.value))}
          {...rest}
        />
      </div>
      {hint && <Hint>{hint}</Hint>}
    </div>
  );
}

export const optionClass = (active: boolean, className?: string) =>
  cn(
    'flex items-center justify-center gap-2 py-2 px-3 rounded-sm border font-mono text-[11px] transition-colors cursor-pointer',
    'disabled:opacity-40 disabled:cursor-not-allowed',
    active
      ? 'bg-post-accent/10 border-post-accent text-post-accent'
      : 'bg-transparent border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-white',
    className,
  );

/** Leave `active` out for a one-off action. */
export function OptionButton({ active, className, ...rest }: { active?: boolean } & ButtonProps) {
  return <button type="button" aria-pressed={active} className={optionClass(!!active, className)} {...rest} />;
}

export type Option<T> = { value: T; label: ReactNode; icon?: ReactNode; title?: string };

export function Segmented<T extends string | number>({ label, value, options, onChange, className, optionClassName }: {

  label?: string;
  value: T | null;
  options: Option<T>[];
  onChange: (value: T) => void;
  /** Grid columns, e.g. "grid-cols-3". */
  className?: string;
  optionClassName?: string;
}) {
  return (
    <div className="space-y-1.5">
      {label && <span className="block text-zinc-400 font-mono text-[11px] uppercase">{label}</span>}
      <div role="group" aria-label={label} className={cn('grid grid-cols-2 gap-2', className)}>
        {options.map(o => (
          <OptionButton key={String(o.value)} active={o.value === value} title={o.title} className={optionClassName} onClick={() => onChange(o.value)}>
            {o.icon}
            {o.label}
          </OptionButton>
        ))}
      </div>
    </div>
  );
}

export function Readout({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex justify-between gap-3 px-3 py-2 rounded-sm border border-zinc-900 bg-zinc-950 font-mono text-[11px]', className)}>
      <span className="text-zinc-500 uppercase">{label}</span>
      <span className="text-white truncate">{children}</span>
    </div>
  );
}

/** An explanation at the end of a lab. */
export function Note({ title, children, className }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start gap-2.5 p-4 bg-zinc-950/60 border border-zinc-900 rounded-sm', className)}>
      <Info aria-hidden="true" className="w-4 h-4 text-post-accent shrink-0 mt-0.5" />
      <div className="space-y-1.5 text-xs font-sans font-light text-zinc-400 leading-relaxed">
        <span className="block font-mono text-[11px] font-bold text-zinc-300 uppercase tracking-widest">{title}</span>
        {children}
      </div>
    </div>
  );
}

/** A progress bar with a label, for loading and rendering. `value` is 0 to 100. */
export function Progress({ label, value }: { label: ReactNode; value: number }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px] font-mono text-zinc-400">
        <span>{label}</span>
        <span>{Math.round(value)}%</span>
      </div>
      <div className="w-full h-1 bg-zinc-900 rounded-full overflow-hidden">
        <div className="h-full bg-post-accent transition-all duration-300" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

/** The speaker icon in front of an output level slider. */
export function LevelIcon({ muted }: { muted: boolean }) {
  const Icon = muted ? VolumeX : Volume2;
  return <Icon aria-hidden="true" className="w-4 h-4 text-zinc-400 shrink-0" />;
}
