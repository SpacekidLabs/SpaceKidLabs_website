import { memo, useEffect, useMemo, useState } from 'react';
import { ART_SIZE, sketchArt, type ArtSource } from '../../lib/sketchArt';
import { cn } from '../../lib/utils';

interface Props {
  sketch: ArtSource;
  className?: string;
  /** Draw it in the browser only, so it adds nothing to the pre-rendered page (its box is already there). */
  late?: boolean;
  /** Fill the box and cut off what doesn't fit, instead of showing the whole square. */
  fill?: boolean;
}

/** A sketch's (or archive post's) square artwork, drawn from its waveform (see lib/sketchArt.ts). Decoration: hidden from screen readers. */
export const SketchArt = memo(function SketchArt({ sketch, className, late = false, fill = false }: Props) {
  const [draw, setDraw] = useState(!late);
  useEffect(() => setDraw(true), []);
  const paths = useMemo(() => (draw ? sketchArt(sketch) : []), [sketch, draw]);
  return (
    <svg viewBox={`0 0 ${ART_SIZE} ${ART_SIZE}`} preserveAspectRatio={fill ? 'xMidYMid slice' : undefined} className={cn('block w-full aspect-square bg-[#050505]', className)} aria-hidden="true" focusable="false">
      {paths.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill ?? 'none'} stroke={p.stroke} strokeWidth={p.width} opacity={p.opacity} strokeLinejoin="round" />
      ))}
    </svg>
  );
});
