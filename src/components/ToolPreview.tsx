import { cn } from '../lib/utils';

/** Screenshots of the real apps and plugins, in public/tools/<slug>.webp: width and height. */
const SCREENSHOTS: Record<string, [number, number]> = {
  databend: [1200, 750],
  'spectral-rotator': [1200, 1318],
  'noise-forge': [1200, 942],
  'waveset-quantizer': [1200, 675],
  datapaint: [1200, 729],
  gendy: [1200, 840],
  lasy: [1200, 840],
  raster: [1200, 828],
  pendula: [1200, 840],
  people: [1200, 746],
  datamos: [1200, 747],
  'granular-drums': [1100, 770],
  squigs: [1200, 806],
  bird: [1200, 733],
  'pv-synth': [1200, 750],
  fakepiano: [1200, 677],
  fakeguitar: [1200, 677],
};

/** Screenshots of the labs in archive posts, in public/posts/<slug>.webp, for the home feed. All 16:9. */
const POST_SCREENSHOTS = ['representation-fragility-lab', 'utility-rack'];

export interface Screenshot { src: string; width: number; height: number }

export function toolScreenshot(slug: string): Screenshot | undefined {
  const size = SCREENSHOTS[slug];
  return size && { src: `/tools/${slug}.webp`, width: size[0], height: size[1] };
}

export function postScreenshot(slug: string): Screenshot | undefined {
  return POST_SCREENSHOTS.includes(slug) ? { src: `/posts/${slug}.webp`, width: 1200, height: 675 } : undefined;
}

/** Decoration: a screenshot, cut to 16:9 on cards (`crop`). */
export function ScreenshotImage({ shot, crop = false, className }: { shot: Screenshot; crop?: boolean; className?: string }) {
  return (
    <div aria-hidden="true" className={cn('w-full bg-brand-dark overflow-hidden border border-zinc-900 rounded-sm', crop && 'aspect-video', className)}>
      <img
        src={shot.src}
        alt=""
        width={shot.width}
        height={shot.height}
        loading="lazy"
        decoding="async"
        // Wider than 16:9: shown whole, so its sides aren't cut off.
        className={crop ? cn('block h-full w-full', shot.width / shot.height > 16 / 9 ? 'object-contain object-center' : 'object-cover object-top') : 'block h-auto w-full'}
      />
    </div>
  );
}

/** A tool's screenshot. Nothing for a tool without one. */
export function ToolPreview({ slug, crop = false }: { slug: string; crop?: boolean }) {
  const shot = toolScreenshot(slug);
  return shot ? <ScreenshotImage shot={shot} crop={crop} /> : null;
}
