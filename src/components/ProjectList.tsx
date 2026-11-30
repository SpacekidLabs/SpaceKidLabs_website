import { ArrowRight, ExternalLink, Cpu, Sliders } from 'lucide-react';
import { AudioComparison } from './AudioComparison';
import { SpectralRotatorPreview } from './SpectralRotatorPreview';
import { NoiseForgePreview } from './NoiseForgePreview';
import { Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { lazyNamed } from '../lib/lazyNamed';
import { LasySynthPreview } from './LasySynthPreview';
import { PeopleVstPreview } from './PeopleVstPreview';
import { DataMosPreview } from './DataMosPreview';
import { GendyPreview } from './GendyPreview';
import { accentVar, ButtonLink, type Accent } from './ui/Button';
import { SectionTitle } from './ui/Heading';

interface Project {
  id: string;
  title: string;
  subterm: string;
  accent: Accent;
  type: string;
  previewId: string;
  tags: string[];
  status: string;
  hook: string;
  description: string;
  features: string[];
  primaryLink?: string;
  primaryLinkText?: string;
  secondaryLink?: string;
  secondaryLinkText?: string;
  isConcept?: boolean;
  statusText?: string;
}

// These two animate with Motion; loaded on demand so the home page doesn't need Motion up front.
const WavesetPreview = lazyNamed(() => import('./WavesetPreview'), 'WavesetPreview');
const DataPaintPreview = lazyNamed(() => import('./DataPaintPreview'), 'DataPaintPreview');

const PROJECTS_DATA: Project[] = [
  {
    id: 'gendy',
    title: 'GENDY',
    subterm: 'DYNAMIC STOCHASTIC SYNTHESIS INSTRUMENT',
    accent: 'sky',
    type: 'GENDY',
    previewId: 'gendy',
    tags: ['VST3', 'CLAP', 'STOCHASTIC'],
    status: 'ACTIVE BUILD v0.5.1',
    hook: 'A waveform you can watch becoming something else.',
    description: 'A VST3 / CLAP synthesizer after Iannis Xenakis\'s dynamic stochastic synthesis. The waveform is a chain of breakpoints on a random walk: drag the mutation field to let amplitude and time drift, freeze a shape you like, or couple two oscillators through FM, PM and phase distortion.',
    features: ['Random-walk breakpoint oscillator', 'Dual oscillators with FM / PM / PD', 'MTS-ESP microtuning, mono & glide', 'Optional acoustic body layer'],
    primaryLink: 'https://github.com/SpacekidLabs/gendy',
    primaryLinkText: 'VIEW SOURCE ON GITHUB'
  },
  {
    id: 'spectral',
    title: 'SPECTRAL ROTATOR FX',
    subterm: 'TIME-FREQUENCY COORDINATE SWAP',
    accent: 'teal',
    type: 'SPECTRAL',
    previewId: 'spectral',
    tags: ['WEB APP', 'DSP', 'MATH'],
    status: 'ACTIVE BUILD v1.2',
    hook: 'Turn sound sideways.',
    description: 'A spectral processor that swaps time and frequency axes before reshaping the result, producing impossible timbres conventional DSP chains can\'t reach.',
    features: ['Lossless coordinate-axis rotation', 'Rotated state DSP wave-shaping', 'Bypasses standard phase limitations'],
    primaryLink: 'https://spectralrotator.spacekidlabs.com',
    primaryLinkText: 'TRANSMIT TO WEB SYSTEM',
    secondaryLink: '/archive',
    secondaryLinkText: 'READ THEORY MANUAL'
  },
  {
    id: 'noiseforge',
    title: 'NOISE FORGE',
    subterm: 'DIGITAL DEGRADATION LABORATORY',
    accent: 'rose',
    type: 'NOISEFORGE',
    previewId: 'noiseforge',
    tags: ['WEB APP', 'BITCRUSH', 'LO-FI'],
    status: 'ACTIVE BUILD v1.0',
    hook: 'Fracture the digital stream.',
    description: 'An extreme browser-based sandbox dedicated entirely to digital signal disintegration. Crush any audio file through unconventional degradation state machines, custom buffer truncation, and bit-leak algorithms.',
    features: ['Real-time buffer decimation', 'Multi-stage digital signal clipping', 'Organic lo-fi texture forging'],
    primaryLink: 'https://noiseforge.spacekidlabs.com',
    primaryLinkText: 'INITIALIZE DEGRADATION RUN'
  },
  {
    id: 'waveset',
    title: 'WAVESET K-MEANS QUANTIZER',
    subterm: 'ZERO-CROSSING CLUSTERING SYNTH',
    accent: 'mint',
    type: 'WAVESET',
    previewId: 'waveset',
    tags: ['WEB APP', 'ML DSP', 'EXPERIMENTAL'],
    status: 'ACTIVE BUILD v1.0',
    hook: 'Teach waveforms new categories.',
    description: 'Audio cycles are clustered using K-Means and rebuilt from their centroids, creating metallic hybrid timbres that blur synthesis and machine learning.',
    features: ['Dilation & erosion of audio cycles', 'Adaptive K-Means clustering algorithm', 'Complex, metallic resynthesis timbres'],
    primaryLink: '/waveset-quantizer',
    primaryLinkText: 'LAUNCH INTRA-SYSTEM PROCESSING'
  },
  {
    id: 'datapaint',
    title: 'DATAPAINT',
    subterm: 'CANVAS FREQUENCY RECONSTRUCTOR',
    accent: 'pink',
    type: 'DATAPAINT',
    previewId: 'datapaint',
    tags: ['WEB APP', 'INTERACTIVE', 'FM SYNTH'],
    status: 'ACTIVE BUILD v1.1',
    hook: 'Draw sounds into existence.',
    description: 'Vector strokes become FM synthesis structures, transforming sketches into unstable instruments.',
    features: ['Dynamic canvas-to-audio engine', 'Visual trace path parameters', 'FM synthesis collision grids'],
    primaryLink: 'https://datapaint.spacekidlabs.com',
    primaryLinkText: 'LAUNCH CANVAS INTERFACE'
  },
  {
    id: 'lasy',
    title: 'LASy-X //',
    subterm: 'CELLULAR AUTOMATA SYNTHESIS',
    accent: 'orange',
    type: 'LASY',
    previewId: 'lasy',
    tags: ['WEB SYNTH', 'CELLULAR AUTOMATA'],
    status: 'IN DEVELOPMENT [CADS]',
    hook: 'Breed patterns on a grid.',
    description: 'Linear Automata Synthesizer using discrete rule grids (Conway/Wolfram variants) to generate evolving wavetable vectors. Watch waveforms mutate on every generation tick, outputting hyper-structured complex micro-rhythms.',
    features: ['1D Cellular Automata waveform core', 'Interactive mutation rule-sets', 'Hardware-style sequencer matrix'],
    isConcept: true,
    statusText: 'IN ASSEMBLY'
  },
  {
    id: 'people',
    title: 'PEOPLE VST',
    subterm: 'CORRUPTIVE WAVESET DISTORTION VST',
    accent: 'brand-gold',
    type: 'PEOPLE',
    previewId: 'people',
    tags: ['VST3', 'AU', 'DISTORTION'],
    status: 'COMING SOON [R&D]',
    hook: 'Surgically weaponize wave transients.',
    description: 'A heavyweight digital/analog cabinet and waveset clamping custom plugin built for extreme transient compression and high-gain tube cabinet model saturation.',
    features: ['Multi-algorithm waveset erosion', 'Analog hardware simulation filters', 'Dynamic wave-scope tracking'],
    isConcept: true,
    statusText: 'BETA ASSEMBLY IN ARCHIVE'
  },
  {
    id: 'datamos',
    title: 'DATAMOS',
    subterm: 'CONCATENATIVE MOSAIC ENGINE',
    accent: 'cyan',
    type: 'DATAMOS',
    previewId: 'datamos',
    tags: ['VST3', 'WEB APP', 'CONCATENATIVE'],
    status: 'COMING SOON [CONCEPT]',
    hook: 'Shapeshift with micro-mosaics.',
    description: 'An experimental concatenative engine that reconstructs acoustic signals solely through micro-segments of a loaded background target file.',
    features: ['Surgical concatenative synthesis', 'Spectral matching distance algorithm', 'Unpredictable artifact layering'],
    isConcept: true,
    statusText: 'THEORETICAL MODELING'
  }
];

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

/** A project's button: in-app links keep the page, other sites open in a new tab. */
function ProjectLink({ to, accent, quiet, children }: { to: string; accent?: Accent; quiet?: boolean; children: ReactNode }) {
  const external = to.startsWith('http');
  const Icon = external ? ExternalLink : ArrowRight;
  const style = { variant: quiet ? 'quiet' : 'secondary', accent } as const;
  const content = <>{children} {!quiet && <Icon aria-hidden="true" className="w-4 h-4" />}</>;
  return external ? <ButtonLink href={to} {...style}>{content}</ButtonLink> : <ButtonLink to={to} {...style}>{content}</ButtonLink>;
}

export function ProjectList() {
  const renderPreview = (id: string) => {
    switch (id) {
      case 'gendy': return <GendyPreview />;
      case 'spectral': return <SpectralRotatorPreview />;
      case 'noiseforge': return <NoiseForgePreview />;
      case 'waveset': return <WhenNear><Suspense fallback={null}><WavesetPreview /></Suspense></WhenNear>;
      case 'datapaint': return <WhenNear><Suspense fallback={null}><DataPaintPreview /></Suspense></WhenNear>;
      case 'lasy': return <LasySynthPreview />;
      case 'people': return <PeopleVstPreview />;
      case 'datamos': return <DataMosPreview />;
      default: return null;
    }
  };

  return (
    <div className="space-y-36 relative z-10">
      {PROJECTS_DATA.map((proj, idx) => {
        const isAlternate = idx % 2 === 1;
        return (
          <div key={proj.id} className="relative group" style={{ '--post-accent': accentVar(proj.accent) } as CSSProperties}>
            {/* Ambient Background Glow matching the active project's color */}
            <div 
              className="absolute -inset-10 opacity-[0.02] group-hover:opacity-[0.06] transition-opacity duration-1000 blur-3xl rounded-full pointer-events-none bg-post-accent"
            />

            <div className={`flex flex-col xl:flex-row gap-12 xl:gap-16 items-center ${isAlternate ? 'xl:flex-row-reverse' : ''}`}>
              {/* Text specifications / details column */}
              <div className="flex-1 space-y-6 w-full">
                {/* Status Bezel */}
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-block px-3 py-1 rounded-sm font-mono text-[10px] uppercase tracking-widest border border-post-accent/20 bg-post-accent/5 text-post-accent">
                    {proj.status}
                  </span>
                  <div className="h-[1px] flex-1 bg-zinc-900" />
                  <span className="font-mono text-[10px] text-zinc-600">NODE_{(idx + 1).toString().padStart(2, '0')} // {proj.id.toUpperCase()}</span>
                </div>

                {/* Subtitle & Title */}
                <div>
                  <SectionTitle as="h3" className="text-post-accent mb-1">{proj.title}</SectionTitle>
                  <p className="font-mono text-zinc-500 text-xs tracking-widest uppercase">
                    {proj.subterm}
                  </p>
                </div>

                {/* Core Hook & Description */}
                <div className="space-y-3">
                  {proj.hook && (
                    <p className="text-xl text-zinc-100 font-sans font-light italic tracking-tight leading-normal">
                      &ldquo;{proj.hook}&rdquo;
                    </p>
                  )}
                  <p className="text-zinc-400 font-sans font-light text-sm md:text-base leading-relaxed">
                    {proj.description}
                  </p>
                </div>

                {/* Technical Tags / Features Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {proj.features.map((feature, fIdx) => (
                    <div key={fIdx} className="flex items-start gap-2">
                      <span className="font-mono text-sm leading-none mt-0.5 text-post-accent">+</span>
                      <span className="font-mono text-xs text-zinc-500 uppercase tracking-wide">{feature}</span>
                    </div>
                  ))}
                </div>

                {/* Audio Comparison (Simulation probe) */}
                <div className={`pt-4 border-t border-zinc-900 ${proj.isConcept ? 'opacity-30 pointer-events-none select-none grayscale' : ''}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-3.5 h-3.5 text-zinc-600" />
                      <span className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Live Acoustic Signal Audition</span>
                    </div>
                    {proj.isConcept && (
                      <span className="font-mono text-[8px] text-amber-500/80 font-bold uppercase tracking-wider bg-amber-500/5 px-2 py-0.5 border border-amber-500/15 rounded-sm">
                        OFFLINE
                      </span>
                    )}
                  </div>
                  <AudioComparison type={proj.type} color="var(--post-accent)" />
                </div>

                {/* Actions Bezel */}
                <div className="flex flex-wrap gap-4 pt-2">
                  {proj.isConcept ? (
                    <div className="w-full border border-zinc-900 bg-black/60 p-5 flex items-center justify-between rounded-sm">
                      <div className="flex items-center gap-3">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                        <div>
                          <p className="text-xs font-mono text-zinc-400 uppercase tracking-widest">CONCEPT LABS RESTRICTED</p>
                          <p className="text-[10px] font-mono text-zinc-600 uppercase mt-0.5">Stage: {proj.statusText}</p>
                        </div>
                      </div>
                      <ButtonLink to="/archive" variant="quiet" size="sm">
                        Read Research Logs <ArrowRight className="w-3 h-3" />
                      </ButtonLink>
                    </div>
                  ) : (
                    <>
                      <ProjectLink to={proj.primaryLink!} accent={proj.accent}>{proj.primaryLinkText}</ProjectLink>
                      {proj.secondaryLink && <ProjectLink to={proj.secondaryLink} quiet>{proj.secondaryLinkText}</ProjectLink>}
                    </>
                  )}
                </div>
              </div>

              {/* Graphics Visualizer / Canvas block column */}
              <div className="w-full xl:w-[500px] shrink-0 relative">
                {/* Floating telemetry lines inside the preview framework to level up its visual craft */}
                <div className="absolute bottom-full left-0 mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-zinc-600 select-none">
                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-500" />
                  FEED // {proj.id.toUpperCase()}_SPECTROGRAM
                </div>

                <div 
                  className={`w-full relative bg-brand-dark shadow-2xl rounded-sm overflow-hidden border border-zinc-900 transition-all duration-500 group-hover:border-zinc-800 ${proj.isConcept ? 'grayscale opacity-35 brightness-75 contrast-75 pointer-events-none' : ''}`}
                  aria-hidden="true"
                >
                  {renderPreview(proj.id)}
                </div>

                {proj.isConcept && (
                  <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-zinc-950/80 backdrop-blur-[2px] border border-dashed border-zinc-800 rounded-sm pointer-events-none p-6 text-center select-none">
                    <div className="mb-3 p-2 bg-zinc-900/90 border border-zinc-800 rounded-full">
                      <Cpu className="w-5 h-5 text-zinc-500 animate-pulse" />
                    </div>
                    <span className="font-mono text-[10px] tracking-[0.3em] text-brand-gold uppercase font-bold animate-pulse">
                      COMING SOON
                    </span>
                    <span className="font-mono text-[8px] tracking-widest text-zinc-500 uppercase mt-1">
                      {proj.statusText || 'DEVELOPMENT IN PROGRESS'}
                    </span>
                    <p className="font-sans text-[11px] text-zinc-400 font-light mt-2 max-w-[240px] leading-relaxed">
                      Interactive simulator offline. Active desktop app development in progress.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Subtly separating line */}
            {idx < PROJECTS_DATA.length - 1 && (
              <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-zinc-900 to-transparent my-24" />
            )}
          </div>
        );
      })}
    </div>
  );
}
