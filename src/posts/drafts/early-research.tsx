import type { PostMeta } from '../types';

export const meta: PostMeta = {
  title: "Early Research: Four Repos From June 2026",
  slug: "early-research",
  date: "2026-11-30",
  type: "project",
  tags: ["DSP", "SPECTRAL", "RESONANCE", "ANALYSIS", "PITCH SHIFTING"],
  index: 29,
  accentColor: "#7375f2",
  description: "What four archived research repos on pitch shifting, resonance, persistence and modal extraction measured, and where they led.",
};

export default function Post() {
  return (
    <div className="space-y-5 text-zinc-300 font-sans font-light leading-relaxed">
      <p>
        In June 2026 four small Python repositories asked versions of the same question: when you analyse a sound, how much of the result belongs to the sound and how much to the method? They are archived now and read-only. This post sums up what each one measured, including the parts that didn't work.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Pitch shifters as observers</h3>

      <p>
        <a href="https://github.com/SpacekidLabs/pitch-shift-blind-spots-lab" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">pitch-shift-blind-spots-lab</a> put test signals (tones, bells, noise, clicks, vibrato) through four kinds of pitch shifter: a phase vocoder, WSOLA, PSOLA and a hybrid in the style of Rubber Band. In the Python experiments these were simplified versions written for the lab, the Rubber Band one included, so the results say nothing about the commercial algorithms. The score was the variance between the four outputs' error measures, and the point was to find the signals where they disagree most.
      </p>

      <p>
        A search over generated signals found that two or three slightly detuned oscillators separate the algorithms most; the top result was two oscillators at 217 Hz, 12 cents apart. In finer sweeps around 440 Hz the disagreement peaked at a separation of 2 Hz and at a vibrato depth of 1 semitone, then fell again. It didn't grow steadily with ambiguity, which was the hypothesis.
      </p>

      <p>
        The second half tried to predict failures from the source alone and route around them. The first predictor caught 95% of the failing cases but only 43% of its warnings were right, and it missed shallow vibrato. Adding a detector for small pitch modulation fixed that on the test grid: recall 1.0, precision 0.58.
      </p>

      <p>
        One listening test on a real drum loop corrected the whole picture. The lab's stress score had no relation to the ratings (correlation −0.01), and all three WSOLA and all three Rubber Band style renders were flagged as silent by the listener: they had normal peaks, but about 33 dB less RMS than the original. A check of RMS and active frames after rendering caught all six with no false alarms. It was one loop and a handful of ratings, and in the second test identical renders got scores up to 2 points apart, so small differences there mean nothing.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">What is a resonance?</h3>

      <p>
        <a href="https://github.com/SpacekidLabs/Resonance-Intelligence" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">Resonance-Intelligence</a> took four impact sounds (glass, mug, metal bowl, wood) and asked seven methods for the resonances: STFT, a filterbank, LPC, Prony, matrix pencil, autocorrelation and a wavelet transform. The highest agreement anywhere was six of seven, on one mode of the wood sound near 660 Hz. The best glass modes reached four of seven, and a long tail of candidates was seen by one method only.
      </p>

      <p>
        Resynthesis as a sum of decaying sines depended on phase. With all phases at zero, the metal bowl had an RMS error of 115% of the original. Matching the onset brought it to 75%, and fitting amplitudes and phases over the first 90 ms brought it to 18%. The same step left the glass at 98% and the mug at 95%, so it wasn't a general fix. Adding coupling between modes changed nothing for glass, mug and bowl, and made wood 2% worse.
      </p>

      <p>
        The last finding is that a strike is not a neutral input. Simple features of the excitation alone identified which object was hit 97% of the time, against 86% for features of the resonator and 25% by chance. Those are overlapping views of only four recordings, so the numbers are optimistic, but they explain why swapping exciters between objects hadn't worked.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Is persistence one thing?</h3>

      <p>
        <a href="https://github.com/SpacekidLabs/Persistence-Intelligence" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">Persistence-Intelligence</a> measured how sounds last: survival time, stability, decay, recovery, competition and memory, on 26 structures from plain sines to feedback delays. Feedback structures separated from decaying ones, so "persistence" is more than one axis.
      </p>

      <p>
        Then the same measurements were repeated on four representations: waveform, spectrogram, wavelet and a modal filterbank. The feedback gain where the behaviour jumps moved from 0.53 to 0.76 depending on which one was used, and the grouping from the modal filterbank agreed only 51% with the one from the spectrogram. Chirps and glissandi drew the most disagreement: three representations called a chirp recurrence, and the modal one called it resonance. Exponential decays were the most stable. The repo's own conclusion was that its categories were partly made by the way of looking.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Extracting modes directly</h3>

      <p>
        Modal-Extraction (a private repo) is a tool. It fits x(t) = Σ A·exp(−t/τ)·cos(2πft + φ) to a recording with ESPRIT, a subspace method that isn't limited by FFT bin width, and gives back an editable list of modes to resynthesize from. On a synthetic six-partial bell it finds frequencies within 0.01 Hz when clean and 0.12 Hz at 15 dB SNR. Decay times degrade much faster, up to 80% off at 15 dB, and a mallet click biases them by 15–65% unless the first 10 ms are skipped. Frequency drift above about 10 cents breaks it. It was only checked on synthetic signals, never on a real bell.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Where it went</h3>

      <p>
        All four ran into the same thing: pick another analysis and the answer changes, and the places where it changes most tell you something. That became the subject of <a href="https://github.com/SpacekidLabs/representation-fragility-lab" target="_blank" rel="noreferrer" className="text-brand-orange hover:underline">representation-fragility-lab</a>, which started the same week and is where this work continues. It runs several lenses on the same frame on purpose and uses their disagreement as a warning. The pitch shifters that disagree, the vote between seven methods and the category boundaries that move are early forms of it.
      </p>

      <p>
        The other thread is modal synthesis. BIRD, the waveguide synth, has modal bodies: banks of twelve decaying modes, the same sum of decaying sines as above. Its mode ratios are designed spectra and not measurements of particular objects, so nothing extracted in these repos is inside it. What they share is the model.
      </p>
    </div>
  );
}

/* Written in the /dev dashboard. Edit the text there; this line is what it reads:
@dev-source "In June 2026 four small Python repositories asked versions of the same question: when you analyse a sound, how much of the result belongs to the sound and how much to the method? They are archived now and read-only. This post sums up what each one measured, including the parts that didn't work.\n\n## Pitch shifters as observers\n\n[pitch-shift-blind-spots-lab](https://github.com/SpacekidLabs/pitch-shift-blind-spots-lab) put test signals (tones, bells, noise, clicks, vibrato) through four kinds of pitch shifter: a phase vocoder, WSOLA, PSOLA and a hybrid in the style of Rubber Band. In the Python experiments these were simplified versions written for the lab, the Rubber Band one included, so the results say nothing about the commercial algorithms. The score was the variance between the four outputs' error measures, and the point was to find the signals where they disagree most.\n\nA search over generated signals found that two or three slightly detuned oscillators separate the algorithms most; the top result was two oscillators at 217 Hz, 12 cents apart. In finer sweeps around 440 Hz the disagreement peaked at a separation of 2 Hz and at a vibrato depth of 1 semitone, then fell again. It didn't grow steadily with ambiguity, which was the hypothesis.\n\nThe second half tried to predict failures from the source alone and route around them. The first predictor caught 95% of the failing cases but only 43% of its warnings were right, and it missed shallow vibrato. Adding a detector for small pitch modulation fixed that on the test grid: recall 1.0, precision 0.58.\n\nOne listening test on a real drum loop corrected the whole picture. The lab's stress score had no relation to the ratings (correlation −0.01), and all three WSOLA and all three Rubber Band style renders were flagged as silent by the listener: they had normal peaks, but about 33 dB less RMS than the original. A check of RMS and active frames after rendering caught all six with no false alarms. It was one loop and a handful of ratings, and in the second test identical renders got scores up to 2 points apart, so small differences there mean nothing.\n\n## What is a resonance?\n\n[Resonance-Intelligence](https://github.com/SpacekidLabs/Resonance-Intelligence) took four impact sounds (glass, mug, metal bowl, wood) and asked seven methods for the resonances: STFT, a filterbank, LPC, Prony, matrix pencil, autocorrelation and a wavelet transform. The highest agreement anywhere was six of seven, on one mode of the wood sound near 660 Hz. The best glass modes reached four of seven, and a long tail of candidates was seen by one method only.\n\nResynthesis as a sum of decaying sines depended on phase. With all phases at zero, the metal bowl had an RMS error of 115% of the original. Matching the onset brought it to 75%, and fitting amplitudes and phases over the first 90 ms brought it to 18%. The same step left the glass at 98% and the mug at 95%, so it wasn't a general fix. Adding coupling between modes changed nothing for glass, mug and bowl, and made wood 2% worse.\n\nThe last finding is that a strike is not a neutral input. Simple features of the excitation alone identified which object was hit 97% of the time, against 86% for features of the resonator and 25% by chance. Those are overlapping views of only four recordings, so the numbers are optimistic, but they explain why swapping exciters between objects hadn't worked.\n\n## Is persistence one thing?\n\n[Persistence-Intelligence](https://github.com/SpacekidLabs/Persistence-Intelligence) measured how sounds last: survival time, stability, decay, recovery, competition and memory, on 26 structures from plain sines to feedback delays. Feedback structures separated from decaying ones, so \"persistence\" is more than one axis.\n\nThen the same measurements were repeated on four representations: waveform, spectrogram, wavelet and a modal filterbank. The feedback gain where the behaviour jumps moved from 0.53 to 0.76 depending on which one was used, and the grouping from the modal filterbank agreed only 51% with the one from the spectrogram. Chirps and glissandi drew the most disagreement: three representations called a chirp recurrence, and the modal one called it resonance. Exponential decays were the most stable. The repo's own conclusion was that its categories were partly made by the way of looking.\n\n## Extracting modes directly\n\nModal-Extraction (a private repo) is a tool. It fits x(t) = Σ A·exp(−t/τ)·cos(2πft + φ) to a recording with ESPRIT, a subspace method that isn't limited by FFT bin width, and gives back an editable list of modes to resynthesize from. On a synthetic six-partial bell it finds frequencies within 0.01 Hz when clean and 0.12 Hz at 15 dB SNR. Decay times degrade much faster, up to 80% off at 15 dB, and a mallet click biases them by 15–65% unless the first 10 ms are skipped. Frequency drift above about 10 cents breaks it. It was only checked on synthetic signals, never on a real bell.\n\n## Where it went\n\nAll four ran into the same thing: pick another analysis and the answer changes, and the places where it changes most tell you something. That became the subject of [representation-fragility-lab](https://github.com/SpacekidLabs/representation-fragility-lab), which started the same week and is where this work continues. It runs several lenses on the same frame on purpose and uses their disagreement as a warning. The pitch shifters that disagree, the vote between seven methods and the category boundaries that move are early forms of it.\n\nThe other thread is modal synthesis. BIRD, the waveguide synth, has modal bodies: banks of twelve decaying modes, the same sum of decaying sines as above. Its mode ratios are designed spectra and not measurements of particular objects, so nothing extracted in these repos is inside it. What they share is the model."
*/
