import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Lightbulb, Pause, Play } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Waveform } from '../components/samples/Waveform';
import { SketchArt } from '../components/sketches/SketchArt';
import { CardTitle, Eyebrow, PageTitle } from '../components/ui/Heading';
import { Page } from '../components/ui/Page';
import { usePageTitle } from '../lib/usePageTitle';
import { cn } from '../lib/utils';
import { formatDay } from '../lib/formatDay';
import { SKETCHES, type Sketch, type SketchKind } from '../data/sketches';

type Filter = 'all' | SketchKind;
type Demo = Sketch & { file: string };

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'demo', label: 'Demos' },
  { id: 'idea', label: 'Ideas' },
];

const isDemo = (s: Sketch): s is Demo => s.kind === 'demo' && !!s.file;

/** 75 -> "1:15", 3725 -> "1:02:05" */
function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, '0');
  return h ? `${h}:${m.toString().padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Three small bars that bounce while a demo plays (still under reduced motion, see index.css). */
function NowPlaying() {
  return (
    <span className="flex items-end gap-[2px] h-3 w-3" aria-hidden>
      {[0, 0.3, 0.15].map(delay => (
        <span key={delay} className="eq-bar w-[3px] h-full bg-brand-orange" style={{ animationDelay: `${delay}s` }} />
      ))}
    </span>
  );
}

/**
 * One demo: its artwork (press it to play, like the button), title line and waveform. Only one demo plays at a time (`playing` comes from the
 * page). The waveform is drawn by <Waveform>; on top of it sits a transparent range input, so clicking,
 * dragging, arrow keys and screen readers all seek the same way.
 */
function DemoCard({ sketch, number, playing, onPlay, onStop, onEnded }: {
  key?: string;
  sketch: Demo;
  number: number;
  playing: boolean;
  onPlay: () => void;
  onStop: () => void;
  onEnded: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(sketch.duration ?? 0);
  const [started, setStarted] = useState(false);
  const paragraphs = sketch.text?.split(/\n\s*\n/) ?? [];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!playing) {
      audio.pause();
      return;
    }
    setStarted(true);
    audio.play().catch(onStop);
    // Move the orange part of the waveform every frame while playing, without re-rendering.
    let frame = 0;
    const tick = () => {
      if (progressRef.current && audio.duration) {
        progressRef.current.style.width = `${(audio.currentTime / audio.duration) * 100}%`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, onStop]);

  const seek = (seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    setTime(seconds);
    if (progressRef.current && duration) progressRef.current.style.width = `${(seconds / duration) * 100}%`;
    if (!playing) onPlay();
  };

  return (
    <article
      id={sketch.id}
      className={cn(
        'group scroll-mt-32 grid grid-cols-[7rem_minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)] border transition-[border-color,background-color,box-shadow] duration-300',
        playing
          ? 'border-brand-orange/50 bg-brand-orange/[0.04] shadow-[0_0_48px_-16px_rgba(255,170,0,0.45)]'
          : 'border-zinc-800 bg-zinc-900/30 hover:border-zinc-600',
      )}
    >
      {/* A second, mouse-only way to play: the button beside it is the one for keyboards and screen readers. */}
      <div
        onClick={playing ? onStop : onPlay}
        className="relative flex items-center overflow-hidden cursor-pointer bg-[#050505] border-r border-zinc-800"
      >
        <SketchArt
          sketch={sketch}
          className={cn('transition-[opacity,scale] duration-500 group-hover:scale-[1.04] group-hover:opacity-100', playing ? 'scale-[1.04]' : 'opacity-80')}
        />
      </div>

      <div className="min-w-0 p-4 md:p-6 flex flex-col justify-center">
        <div className="flex items-center gap-3 md:gap-4">
          <button
            type="button"
            onClick={playing ? onStop : onPlay}
            aria-label={playing ? `Pause ${sketch.title}` : `Play ${sketch.title}`}
            className={cn(
              'w-10 h-10 md:w-12 md:h-12 shrink-0 flex items-center justify-center border transition-colors',
              playing
                ? 'bg-brand-orange border-brand-orange text-black hover:bg-brand-gold hover:border-brand-gold'
                : 'border-brand-orange/60 text-brand-orange hover:bg-brand-orange hover:text-black',
            )}
          >
            {playing ? <Pause className="w-5 h-5" aria-hidden /> : <Play className="w-5 h-5 translate-x-px" aria-hidden />}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <span className="max-sm:hidden w-5 shrink-0 font-mono text-xs text-zinc-500 tabular-nums">
                {playing ? <NowPlaying /> : number.toString().padStart(2, '0')}
              </span>
              <CardTitle className={cn('truncate', playing && 'text-brand-orange')}>{sketch.title}</CardTitle>
            </div>
            <div className="mt-1 sm:ml-8 flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-normal sm:tracking-widest text-zinc-500">
              <time dateTime={sketch.date}>{formatDay(sketch.date)}</time>
              <span className="sm:hidden text-zinc-400 tabular-nums">{started && `${formatTime(time)} / `}{formatTime(duration)}</span>
              {sketch.tags?.map(t => (
                <span key={t} className="px-1.5 py-px border border-zinc-800 text-zinc-400 text-[10px]">{t}</span>
              ))}
            </div>
          </div>

          <span className="max-sm:hidden shrink-0 font-mono text-xs text-zinc-400 tabular-nums text-right">
            {started && <span className="text-zinc-300">{formatTime(time)} <span className="text-zinc-600">/</span> </span>}
            {formatTime(duration)}
          </span>
        </div>

        {/* Waveform, with an invisible slider on top for seeking. */}
        <div className="relative mt-4 md:mt-5 h-10 md:h-14 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-brand-orange">
          {sketch.peaks ? (
            <Waveform
              peaks={sketch.peaks}
              progressRef={el => { progressRef.current = el; }}
              onSeek={f => seek(f * duration)}
              className="!h-full"
            />
          ) : (
            // No waveform yet (see `npm run sketch-peaks`): a plain bar with the same played part.
            <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-zinc-800">
              <div ref={el => { progressRef.current = el; }} className="h-full bg-brand-orange" style={{ width: '0%' }} />
            </div>
          )}
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={1}
            value={Math.min(time, duration || 0)}
            onChange={e => seek(Number(e.target.value))}
            aria-label={`Seek ${sketch.title}`}
            aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        {paragraphs.map((p, i) => (
          <p key={i} className="mt-4 font-sans font-light text-zinc-300 leading-relaxed">{p}</p>
        ))}
      </div>

      <audio
        ref={audioRef}
        src={sketch.file}
        // The length is already known from sketches.json, so nothing downloads until play is pressed.
        preload={sketch.duration ? 'none' : 'metadata'}
        onLoadedMetadata={e => setDuration(e.currentTarget.duration)}
        onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
        onEnded={e => {
          e.currentTarget.currentTime = 0;
          setTime(0);
          if (progressRef.current) progressRef.current.style.width = '0%';
          onEnded();
        }}
      />
    </article>
  );
}

/** A written idea, or a demo whose audio isn't up yet: quieter than the demos, without a frame. */
function NoteCard({ sketch }: { key?: string; sketch: Sketch }) {
  const paragraphs = sketch.text?.split(/\n\s*\n/) ?? [];
  const idea = sketch.kind === 'idea';
  return (
    <article id={sketch.id} className="scroll-mt-32 grid grid-cols-[7rem_minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)]">
      <SketchArt sketch={sketch} className="self-start opacity-60" />
      <div className="min-w-0 pl-4 md:pl-6 py-1">
        <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-widest text-zinc-500 mb-2">
          <Lightbulb className="w-3.5 h-3.5 text-brand-gold" aria-hidden />
          <span>{idea ? 'Idea' : 'Demo'}</span>
          <span aria-hidden>//</span>
          <time dateTime={sketch.date}>{formatDay(sketch.date)}</time>
        </div>
        <CardTitle>{sketch.title}</CardTitle>
        {paragraphs.map((p, i) => (
          <p key={i} className="mt-3 font-sans font-light text-zinc-300 leading-relaxed">{p}</p>
        ))}
        {sketch.tags?.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {sketch.tags.map(t => (
              <li key={t} className="px-1.5 py-px border border-zinc-800 font-mono text-[10px] uppercase tracking-widest text-zinc-400">{t}</li>
            ))}
          </ul>
        ) : null}
        {!idea && <p className="mt-3 font-mono text-xs uppercase tracking-widest text-zinc-500">// Audio coming soon</p>}
      </div>
    </article>
  );
}

export function SketchesPage() {
  usePageTitle('Sketches');
  const [filter, setFilter] = useState<Filter>('all');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const stop = useCallback(() => setPlayingId(null), []);
  const { hash } = useLocation();

  // Links from other pages (the home feed): the browser only jumps to #<id> by itself on a full page load.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
  }, [hash]);

  const shown = SKETCHES.filter(s => filter === 'all' || s.kind === filter);
  const demos = shown.filter(isDemo);
  const totalSeconds = demos.reduce((sum, d) => sum + (d.duration ?? 0), 0);
  const hasBothKinds = SKETCHES.some(s => s.kind === 'idea') && SKETCHES.some(s => s.kind === 'demo');

  /** When a demo ends, the next one on the page starts; after the last one, nothing plays. */
  const playNext = (id: string) => {
    const i = demos.findIndex(d => d.id === id);
    setPlayingId(demos[i + 1]?.id ?? null);
  };

  return (
    <Layout>
      <Page>
        <Eyebrow className="mb-4">// Unfinished on purpose</Eyebrow>
        <PageTitle className="mb-6">Sketches</PageTitle>
        <p className="font-sans font-light text-zinc-300 text-lg leading-relaxed max-w-2xl">
          Rough demos and loose ideas. Things that might become tracks or tools, or might not.
        </p>

        <div className="mt-8 mb-8 flex flex-wrap items-center justify-between gap-4 border-y border-zinc-800 py-4">
          <p className="font-mono text-xs uppercase tracking-widest text-zinc-400">
            {demos.length} {demos.length === 1 ? 'demo' : 'demos'}
            {totalSeconds > 0 && <> <span className="text-zinc-600">·</span> {formatTime(totalSeconds)} total</>}
          </p>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs uppercase tracking-widest">
            {hasBothKinds && (
              <div role="group" aria-label="Filter sketches" className="flex gap-2">
                {FILTERS.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    aria-pressed={filter === f.id}
                    className={cn(
                      'px-3 py-2 border transition-colors',
                      filter === f.id
                        ? 'border-brand-orange text-brand-orange bg-brand-orange/10'
                        : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-white',
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            {demos.length > 0 && (
              <button
                type="button"
                onClick={() => (playingId ? stop() : setPlayingId(demos[0].id))}
                className="flex items-center gap-2 px-4 py-2 bg-brand-orange text-black font-bold hover:bg-brand-gold transition-colors"
              >
                {playingId ? <Pause className="w-3.5 h-3.5" aria-hidden /> : <Play className="w-3.5 h-3.5" aria-hidden />}
                {playingId ? 'Pause' : 'Play all'}
              </button>
            )}
          </div>
        </div>

        {shown.length ? (
          <div className="flex flex-col gap-4">
            {shown.map(s =>
              isDemo(s) ? (
                <DemoCard
                  key={s.id}
                  sketch={s}
                  number={demos.indexOf(s) + 1}
                  playing={playingId === s.id}
                  onPlay={() => setPlayingId(s.id)}
                  onStop={stop}
                  onEnded={() => playNext(s.id)}
                />
              ) : (
                <NoteCard key={s.id} sketch={s} />
              ),
            )}
          </div>
        ) : (
          <p className="font-mono text-sm text-zinc-500">Nothing here yet.</p>
        )}
      </Page>
    </Layout>
  );
}
