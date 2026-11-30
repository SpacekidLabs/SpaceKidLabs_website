import React, { useState, useEffect, useRef } from 'react';
import { Play, Square } from 'lucide-react';

interface AudioComparisonProps {
  type: string;
  color: string;
}

/** Plays public/audio/<type>_original and <type>_processed (mp3, wav or ogg). */
export function AudioComparison({ type, color }: AudioComparisonProps) {
  const [playing, setPlaying] = useState<'original' | 'processed' | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const currentPlayingRef = useRef<'original' | 'processed' | null>(null);

  const stop = () => {
    currentPlayingRef.current = null;
    if (sourceRef.current) {
        sourceRef.current.stop();
        sourceRef.current.disconnect();
        sourceRef.current = null;
    }
    setPlaying(null);
  };

  const play = async (mode: 'original' | 'processed') => {
    stop();
    if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') await ctx.resume();

    currentPlayingRef.current = mode;
    setPlaying(mode);

    let buffer: AudioBuffer | null = null;
    for (const format of ['mp3', 'wav', 'ogg']) {
        try {
            const response = await fetch(`/audio/${type.toLowerCase()}_${mode}.${format}`);
            if (response.ok) {
                buffer = await ctx.decodeAudioData(await response.arrayBuffer());
                break;
            }
        } catch {
            // Try the next format
        }
    }

    // Stopped or switched while the file was loading
    if (currentPlayingRef.current !== mode) return;
    if (!buffer) { stop(); return; }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    
    source.loop = true;
    
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    
    source.connect(gain);
    gain.connect(ctx.destination);
    
    source.start();
    sourceRef.current = source;
  };

  useEffect(() => {
    return () => {
        if (sourceRef.current) sourceRef.current.stop();
        if (audioCtxRef.current) audioCtxRef.current.close();
    }
  }, []);

  return (
    <div className="flex flex-wrap gap-3 mt-6 mb-8">
      <button 
        onClick={() => playing === 'original' ? stop() : play('original')}
        className={`flex items-center gap-2 px-4 py-2 rounded-sm font-mono text-xs tracking-widest uppercase border transition-colors ${playing === 'original' ? 'bg-white text-black border-white' : 'bg-transparent text-zinc-400 border-zinc-800 hover:border-zinc-600'}`}
      >
        {playing === 'original' ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
        Original
      </button>
      <button 
        onClick={() => playing === 'processed' ? stop() : play('processed')}
        style={{
          borderColor: playing === 'processed' ? color : `color-mix(in srgb, ${color} 30%, transparent)`,
          backgroundColor: playing === 'processed' ? color : 'transparent',
          color: playing === 'processed' ? '#000' : color,
        }}
        className="flex items-center gap-2 px-4 py-2 rounded-sm font-mono text-xs tracking-widest uppercase border transition-colors hover:brightness-125"
      >
        {playing === 'processed' ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
        Processed
      </button>
    </div>
  );
}
