import { Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { lazyNamed } from '../lib/lazyNamed';
import { cn } from '../lib/utils';

// Animated pictures of each tool, downloaded only when one is about to be seen.
const PREVIEWS: Record<string, ComponentType> = {
  databend: lazyNamed(() => import('./DatabendPreview'), 'DatabendPreview'),
  'spectral-rotator': lazyNamed(() => import('./SpectralRotatorPreview'), 'SpectralRotatorPreview'),
  'noise-forge': lazyNamed(() => import('./NoiseForgePreview'), 'NoiseForgePreview'),
  'waveset-quantizer': lazyNamed(() => import('./WavesetPreview'), 'WavesetPreview'),
  'granular-drums': lazyNamed(() => import('./GranularDrumsPreview'), 'GranularDrumsPreview'),
  squigs: lazyNamed(() => import('./SquigsPreview'), 'SquigsPreview'),
  datapaint: lazyNamed(() => import('./DataPaintPreview'), 'DataPaintPreview'),
  gendy: lazyNamed(() => import('./GendyPreview'), 'GendyPreview'),
  lasy: lazyNamed(() => import('./LasySynthPreview'), 'LasySynthPreview'),
  people: lazyNamed(() => import('./PeopleVstPreview'), 'PeopleVstPreview'),
  datamos: lazyNamed(() => import('./DataMosPreview'), 'DataMosPreview'),
};

/**
 * Renders its children only once they're within a screen or so of the viewport, so the code and
 * animation library behind them aren't downloaded with the page.
 */
function WhenNear({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setNear(true);
    }, { rootMargin: '600px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  return near ? <>{children}</> : <div ref={ref} className="w-full h-full" />;
}

/** Decoration: a tool's picture, cut to 16:9 on cards (`crop`). Nothing for a tool without one. */
export function ToolPreview({ slug, crop = false }: { slug: string; crop?: boolean }) {
  const Preview = PREVIEWS[slug];
  if (!Preview) return null;
  return (
    <div aria-hidden="true" inert className={cn('w-full relative bg-brand-dark overflow-hidden border border-zinc-900 rounded-sm', crop ? 'aspect-video' : 'min-h-60')}>
      <WhenNear><Suspense fallback={null}><Preview /></Suspense></WhenNear>
    </div>
  );
}
