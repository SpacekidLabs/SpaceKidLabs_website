import { Activity, Power, Volume2, Settings2, Sliders } from 'lucide-react';

export function NoiseForgePreview() {
  return (
    <div className="w-full flex flex-col bg-zinc-950 rounded-sm overflow-hidden border border-zinc-800 shadow-[0_0_30px] shadow-white/5 select-none font-mono text-zinc-400">
      {/* Top Header */}
      <div className="h-12 border-b border-zinc-800 flex items-center justify-between px-4 bg-zinc-900">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-post-accent" />
          <span className="font-display font-black text-white text-sm tracking-widest relative top-px">NOISE FORGE</span>
        </div>
        <div className="flex gap-2">
          <div className="flex items-center gap-1 bg-brand-dark border border-zinc-800 rounded-sm px-2 py-1 text-[10px]">
             CPU: <span className="text-post-accent animate-pulse">42%</span>
          </div>
          <div className="h-6 w-6 rounded-sm bg-zinc-800 flex items-center justify-center hover:bg-zinc-700">
             <Power className="w-3 h-3 text-white" />
          </div>
        </div>
      </div>

      {/* Main Grid View */}
      <div className="p-6 grid grid-cols-2 md:grid-cols-4 gap-4 bg-zinc-950">
        {/* Module 1: BITCRUSH */}
        <div className="border border-zinc-800 bg-zinc-900 rounded-sm p-4 hover:border-post-accent/50 transition-colors group">
          <div className="text-[10px] uppercase tracking-widest mb-4 flex justify-between items-center text-white/50 group-hover:text-post-accent transition-colors">
            <span>Bitcrush</span>
            <div className="w-2 h-2 rounded-full bg-post-accent" />
          </div>
          
          <div className="flex justify-center mb-4">
            {/* Fake Knob */}
            <div className="w-16 h-16 rounded-full border-2 border-zinc-800 bg-brand-dark relative">
              <div className="w-1 h-3 bg-post-accent absolute top-1 left-1/2 -translate-x-1/2 rounded-full transform -rotate-45 origin-[50%_28px]"></div>
            </div>
          </div>
          <div className="text-center text-xs">8-BIT</div>
        </div>

        {/* Module 2: DOWNSAMPLE */}
        <div className="border border-zinc-800 bg-zinc-900 rounded-sm p-4 hover:border-post-accent/50 transition-colors group">
          <div className="text-[10px] uppercase tracking-widest mb-4 flex justify-between items-center text-white/50 group-hover:text-post-accent transition-colors">
            <span>Resample</span>
            <div className="w-2 h-2 rounded-full bg-post-accent" />
          </div>
          
          <div className="flex justify-center mb-4">
            {/* Fake Knob */}
            <div className="w-16 h-16 rounded-full border-2 border-zinc-800 bg-brand-dark relative">
              <div className="w-1 h-3 bg-white/50 absolute top-1 left-1/2 -translate-x-1/2 rounded-full transform rotate-[65deg] origin-[50%_28px]"></div>
            </div>
          </div>
          <div className="text-center text-xs">8050 Hz</div>
        </div>

        {/* Module 3: VINYL NOISE */}
        <div className="border border-zinc-800 bg-zinc-900 rounded-sm p-4 hover:border-post-accent/50 transition-colors group col-span-2 md:col-span-1">
          <div className="text-[10px] uppercase tracking-widest mb-4 flex justify-between items-center text-white/50 group-hover:text-post-accent transition-colors">
            <span>Artifacts</span>
            <div className="w-2 h-2 rounded-full border border-zinc-800 text-transparent text-[8px] flex items-center justify-center">?</div>
          </div>
          
          <div className="space-y-4">
            <div className="flex flex-col gap-1">
               <div className="flex justify-between text-[10px]">
                 <span>Crackle</span>
                 <span>70%</span>
               </div>
               <div className="w-full h-1 bg-brand-dark rounded-sm"><div className="w-[70%] h-full bg-post-accent rounded-sm"></div></div>
            </div>
            <div className="flex flex-col gap-1">
               <div className="flex justify-between text-[10px]">
                 <span>Wow/Flutter</span>
                 <span>45%</span>
               </div>
               <div className="w-full h-1 bg-brand-dark rounded-sm"><div className="w-[45%] h-full bg-white/50 rounded-sm"></div></div>
            </div>
          </div>
        </div>

        {/* Module 4: OUTPUT SCOPE */}
        <div className="border border-zinc-800 bg-zinc-900 rounded-sm p-4 group col-span-2 md:col-span-1 relative overflow-hidden flex flex-col justify-between hidden md:flex">
          <div className="text-[10px] uppercase tracking-widest mb-2 z-10 relative">Scope Viewer</div>
          <div className="h-full w-full absolute inset-0 opacity-20 pointer-events-none" style={{ backgroundImage: 'linear-gradient(45deg, #2a2a30 25%, transparent 25%, transparent 50%, #2a2a30 50%, #2a2a30 75%, transparent 75%, transparent)', backgroundSize: '4px 4px'}}></div>
          {/* Fake square wave line */}
          <svg className="w-full h-16 z-10 relative mt-2" viewBox="0 0 100 40" preserveAspectRatio="none">
             <path d="M 0 20 L 10 20 L 10 5 L 30 5 L 30 35 L 50 35 L 50 20 L 70 20 L 70 10 L 90 10 L 90 20 L 100 20" fill="none" className="stroke-post-accent" strokeWidth="1" strokeOpacity="0.8" />
          </svg>
        </div>
      </div>
      
      {/* Bottom Bar */}
      <div className="h-10 border-t border-zinc-800 bg-zinc-900 flex items-center justify-between px-4 text-[10px] uppercase">
        <div className="flex gap-4">
           <div className="hover:text-white transition-colors flex items-center gap-1"><Settings2 className="w-3 h-3" /> Routing</div>
           <div className="hover:text-white transition-colors flex items-center gap-1"><Sliders className="w-3 h-3" /> Presets</div>
        </div>
        <div className="flex items-center gap-2">
           Output:
           <div className="flex items-center gap-1 text-post-accent">
              -1.2 dB <Volume2 className="w-3 h-3" />
           </div>
        </div>
      </div>
    </div>
  );
}
