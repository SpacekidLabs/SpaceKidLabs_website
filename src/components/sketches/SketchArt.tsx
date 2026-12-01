import { memo, useEffect, useMemo, useState } from 'react';
import type { Sketch } from '../../data/sketches';
import { ART_SIZE, sketchArt } from '../../lib/sketchArt';
import { cn } from '../../lib/utils';

interface Props {
  sketch: Sketch;
  className?: string;
  /** Draw it in the browser only, so it adds nothing to the pre-rendered page (its box is already there). */
  late?: boolean;
}

/** A sketch's square artwork, drawn from its waveform (see lib/sketchArt.ts). Decoration: hidden from screen readers. */
export const SketchArt = memo(function SketchArt({ sketch, className, late = false }: Props) {
  const [draw, setDraw] = useState(!late);
  useEffect(() => setDraw(true), []);
  const paths = useMemo(() => (draw ? sketchArt(sketch) : []), [sketch, draw]);
  return (
    <svg viewBox={`0 0 ${ART_SIZE} ${ART_SIZE}`} className={cn('block w-full aspect-square bg-[#050505]', className)} aria-hidden="true" focusable="false">
      {paths.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill ?? 'none'} stroke={p.stroke} strokeWidth={p.width} opacity={p.opacity} strokeLinejoin="round" />
      ))}
    </svg>
  );
});
