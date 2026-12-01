import { memo, useMemo } from 'react';
import type { Sketch } from '../../data/sketches';
import { ART_SIZE, sketchArt } from '../../lib/sketchArt';
import { cn } from '../../lib/utils';

/** A sketch's square artwork, drawn from its waveform (see lib/sketchArt.ts). Decoration: hidden from screen readers. */
export const SketchArt = memo(function SketchArt({ sketch, className }: { sketch: Sketch; className?: string }) {
  const paths = useMemo(() => sketchArt(sketch), [sketch]);
  return (
    <svg viewBox={`0 0 ${ART_SIZE} ${ART_SIZE}`} className={cn('block w-full aspect-square bg-[#050505]', className)} aria-hidden="true" focusable="false">
      {paths.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill ?? 'none'} stroke={p.stroke} strokeWidth={p.width} opacity={p.opacity} strokeLinejoin="round" />
      ))}
    </svg>
  );
});
