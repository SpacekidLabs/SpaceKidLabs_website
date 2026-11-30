import type { PostMeta } from '../types';

export const meta: PostMeta = {
  title: "Microtonal Gearmulator Builds",
  slug: "microtonal-gearmulator",
  date: "2026-11-30",
  tags: ["MICROTONAL", "TUNING", "MTS-ESP", "SYNTHESIS"],
  index: 28,
  accentColor: "#14b8a6",
  description: "Test builds of NodalRed2x, JE8086 and OsTIrus that follow a global MTS-ESP tuning.",
};

export default function Post() {
  return (
    <div className="space-y-5 text-zinc-300 font-sans font-light leading-relaxed">
      <p>
        These are experimental versions of three plugins from <a href="https://github.com/dsp56300/gearmulator" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">Gearmulator</a>, the project by The Usual Suspects that emulates the hardware of digital synths, with MTS-ESP tuning added: NodalRed2x (Nord Lead 2X), JE8086 (Roland JP-8000) and OsTIrus (Access Virus TI). They are based on Gearmulator 2.2.28 and run the original firmware as before. What changes is that each note's pitch comes from a tuning table instead of 12 EDO.
      </p>

      <p>
        MTS-ESP is ODDSound's system for tuning a whole session from one place. A master plugin holds one table of 128 frequencies, one per MIDI note, and every client plugin in the DAW reads it. With these builds you load an MTS-ESP master, pick a scale there, and the three synths connect by themselves and follow it. There is nothing to load in each instrument. Chords are tuned note by note, and held notes move when the table changes, so you can change scale under a sustained chord. The <a href="/archive/microtonal-software" className="text-brand-orange hover:underline">microtonal software</a> post explains MTS-ESP next to the other ways to retune a synth.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">What each one does with the table</h3>

      <ul className="list-disc pl-6 space-y-1.5 text-zinc-400 marker:text-[#14b8a6]/60">
        <li><span className="text-zinc-200">NodalRed2x</span> takes the tuning of each note from the table. Modulation, detune and pitch bend work on top, as in all three.</li>
        <li><span className="text-zinc-200">JE8086</span> has a pitch resolution of one cent, so a tuning is rounded to the nearest cent.</li>
        <li><span className="text-zinc-200">OsTIrus</span> adds the tuning after the synth's own glide, and limits the pitch it asks for to MIDI 0–127.</li>
      </ul>

      <h3 className="text-white font-display font-medium text-lg pt-2">Limits</h3>

      <p>
        There is one global table, so no per-channel tuning, no unmapped keys that stay silent, and no MTS SysEx. Tuning doesn't work over Gearmulator's DSPBridge. The firmware and the rendered output were checked automatically during development, but full musical testing, and testing in every DAW, isn't finished. Treat these as test builds.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">What you need</h3>

      <ul className="list-disc pl-6 space-y-1.5 text-zinc-400 marker:text-[#14b8a6]/60">
        <li>An Apple Silicon Mac with macOS 11 or later, and a DAW running natively. Intel and Rosetta hosts aren't supported. The plugins come as AU and VST3.</li>
        <li>An MTS-ESP master, for example the free <a href="https://oddsound.com/mtsespmini.php" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">MTS-ESP Mini</a>.</li>
        <li><span className="text-zinc-200">Your own firmware.</span> No ROMs and no presets are included. NodalRed2x needs the Nord Lead 2X firmware and JE8086 the JP-8000 v1.05 firmware (the JP-8080 rack version won't do). OsTIrus was checked with the Virus TI2 firmware. INSTALL.txt lists the folders and the SHA-256 of each file.</li>
      </ul>

      <p>
        The plugins are ad-hoc signed and not notarized, so macOS may ask you to allow them in System Settings → Privacy &amp; Security. They have their own names and plugin IDs, so they install next to the normal Gearmulator plugins.
      </p>

      <p>
        The test release is <a href="https://github.com/SpacekidLabs/gearmulator-mts-esp/releases/tag/v0.1.0-mts-test" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">v0.1.0-mts-test on GitHub</a>. It carries the source; the built plugins are zips in the repository's <a href="https://github.com/SpacekidLabs/gearmulator-mts-esp/tree/main/Downloads" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">Downloads folder</a>. Gearmulator is by The Usual Suspects and MTS-ESP by ODDSound, and the licenses are in the repository.
      </p>
    </div>
  );
}

/* Written in the /dev dashboard. Edit the text there; this line is what it reads:
@dev-source "These are experimental versions of three plugins from [Gearmulator](https://github.com/dsp56300/gearmulator), the project by The Usual Suspects that emulates the hardware of digital synths, with MTS-ESP tuning added: NodalRed2x (Nord Lead 2X), JE8086 (Roland JP-8000) and OsTIrus (Access Virus TI). They are based on Gearmulator 2.2.28 and run the original firmware as before. What changes is that each note's pitch comes from a tuning table instead of 12 EDO.\n\nMTS-ESP is ODDSound's system for tuning a whole session from one place. A master plugin holds one table of 128 frequencies, one per MIDI note, and every client plugin in the DAW reads it. With these builds you load an MTS-ESP master, pick a scale there, and the three synths connect by themselves and follow it. There is nothing to load in each instrument. Chords are tuned note by note, and held notes move when the table changes, so you can change scale under a sustained chord. The [microtonal software](/archive/microtonal-software) post explains MTS-ESP next to the other ways to retune a synth.\n\n## What each one does with the table\n\n- **NodalRed2x** takes the tuning of each note from the table. Modulation, detune and pitch bend work on top, as in all three.\n- **JE8086** has a pitch resolution of one cent, so a tuning is rounded to the nearest cent.\n- **OsTIrus** adds the tuning after the synth's own glide, and limits the pitch it asks for to MIDI 0–127.\n\n## Limits\n\nThere is one global table, so no per-channel tuning, no unmapped keys that stay silent, and no MTS SysEx. Tuning doesn't work over Gearmulator's DSPBridge. The firmware and the rendered output were checked automatically during development, but full musical testing, and testing in every DAW, isn't finished. Treat these as test builds.\n\n## What you need\n\n- An Apple Silicon Mac with macOS 11 or later, and a DAW running natively. Intel and Rosetta hosts aren't supported. The plugins come as AU and VST3.\n- An MTS-ESP master, for example the free [MTS-ESP Mini](https://oddsound.com/mtsespmini.php).\n- **Your own firmware.** No ROMs and no presets are included. NodalRed2x needs the Nord Lead 2X firmware and JE8086 the JP-8000 v1.05 firmware (the JP-8080 rack version won't do). OsTIrus was checked with the Virus TI2 firmware. INSTALL.txt lists the folders and the SHA-256 of each file.\n\nThe plugins are ad-hoc signed and not notarized, so macOS may ask you to allow them in System Settings → Privacy & Security. They have their own names and plugin IDs, so they install next to the normal Gearmulator plugins.\n\nThe test release is [v0.1.0-mts-test on GitHub](https://github.com/SpacekidLabs/gearmulator-mts-esp/releases/tag/v0.1.0-mts-test). It carries the source; the built plugins are zips in the repository's [Downloads folder](https://github.com/SpacekidLabs/gearmulator-mts-esp/tree/main/Downloads). Gearmulator is by The Usual Suspects and MTS-ESP by ODDSound, and the licenses are in the repository."
*/
