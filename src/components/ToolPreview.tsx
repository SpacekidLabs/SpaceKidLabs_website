import { cn } from '../lib/utils';

/** Screenshots of the real apps and plugins, in public/tools/<slug>.webp: width and height. */
const SCREENSHOTS: Record<string, [number, number]> = {
  databend: [1200, 750],
  'spectral-rotator': [1200, 1318],
  'noise-forge': [1200, 942],
  'waveset-quantizer': [1200, 675],
  datapaint: [1200, 729],
  gendy: [1200, 828],
  lasy: [1200, 655],
  people: [1200, 600],
  datamos: [1200, 886],
  'granular-drums': [1100, 770],
  squigs: [1200, 806],
  bird: [1200, 733],
};

export const hasScreenshot = (slug: string) => slug in SCREENSHOTS;

/** Decoration: a tool's screenshot, cut to 16:9 on cards (`crop`). Nothing for a tool without one. */
export function ToolPreview({ slug, crop = false, className }: { slug: string; crop?: boolean; className?: string }) {
  const size = SCREENSHOTS[slug];
  if (!size) return null;
  return (
    <div aria-hidden="true" className={cn('w-full bg-brand-dark overflow-hidden border border-zinc-900 rounded-sm', crop && 'aspect-video', className)}>
      <img
        src={`/tools/${slug}.webp`}
        alt=""
        width={size[0]}
        height={size[1]}
        loading="lazy"
        decoding="async"
        // Wider than 16:9: shown whole, so its sides aren't cut off.
        className={crop ? cn('block h-full w-full', size[0] / size[1] > 16 / 9 ? 'object-contain object-center' : 'object-cover object-top') : 'block h-auto w-full'}
      />
    </div>
  );
}
