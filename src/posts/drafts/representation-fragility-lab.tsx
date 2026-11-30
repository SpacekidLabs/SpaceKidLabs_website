import { lazyLab } from '../../lib/lazyNamed';
import type { PostMeta } from '../types';
import { TextLink } from '../../components/ui/Button';
import predictionPlot from '../../assets/representation-fragility-lab/disagreement-prediction.webp';
import patternsPlot from '../../assets/representation-fragility-lab/disagreement-patterns.webp';

const LensDisagreementLab = lazyLab(() => import('../../components/LensDisagreementLab'), 'LensDisagreementLab');

export const meta: PostMeta = {
  title: "Lenses and Blind Spots",
  slug: "representation-fragility-lab",
  date: "2026-11-30",
  type: "lab",
  tags: ["DSP", "SPECTRAL", "ANALYSIS", "PITCH", "MACHINE LEARNING"],
  index: 30,
  accentColor: "#ab5cf7",
  description: "Run several analysis methods on the same signal and use their disagreement as a warning, with a lab that does it for pitch.",
};

function Plot({ src, width, height, alt, children }: { src: string; width: number; height: number; alt: string; children: string }) {
  return (
    <figure className="not-prose space-y-2">
      <a href={src} target="_blank" rel="noreferrer" className="block border border-zinc-900 rounded-sm overflow-hidden bg-white">
        <img src={src} width={width} height={height} loading="lazy" alt={alt} className="block w-full h-auto" />
      </a>
      <figcaption className="text-xs text-zinc-500">{children}</figcaption>
    </figure>
  );
}

export default function Post() {
  return (
    <div className="space-y-5 text-zinc-300 font-sans font-light leading-relaxed">
      <p>
        Every way of analysing a signal is a lens: it makes assumptions, and where they break it is blind, usually
        without telling you. An autocorrelation assumes the waveform repeats. A cepstrum assumes many evenly spaced
        harmonics. The{' '}
        <TextLink href="https://github.com/SpacekidLabs/representation-fragility-lab">representation-fragility-lab</TextLink>{' '}
        repository runs several lenses on the same piece of signal and treats the disagreement between them as
        information: when they agree that is evidence, and when they don't, the pattern points at the one that is wrong.
      </p>

      <p>
        It came out of the same week as four smaller repositories, summed up in{' '}
        <TextLink to="/archive/early-research">Early Research</TextLink>. The lab at the end of this post plays a tone
        or a file of yours and shows three pitch lenses reading it, how far apart they are, and whether they can agree
        on an answer while you add noise.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">How it works</h3>

      <p>For each frame of signal:</p>

      <ol className="list-decimal pl-6 space-y-1.5 text-zinc-400 marker:text-accent-purple/60">
        <li>Every lens gives an estimate and a confidence from 0 to 1. Under 0.5 it counts as blind and has no vote.</li>
        <li>Each pair is compared: the distance between the estimates (for pitch, in cents) and between the confidences.</li>
        <li>The lens that differs most from the others, by a clear margin, is the outlier.</li>
        <li>
          The consensus is the largest group of trusted lenses that agree within 50 cents. It needs at least two of
          them. Otherwise it abstains.
        </li>
      </ol>

      <p>
        The same code runs on three media; only the lenses and the distance change. For audio it measures pitch, with
        STFT, autocorrelation (ACF) and cepstrum as the main lenses. For images it measures the dominant orientation,
        with a structure tensor, HOG, FFT, Gabor filters and a Radon transform. For periodic sensor signals it measures
        the rate, such as heart rate in an ECG, with FFT, ACF, a wavelet transform and a peak counter.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Disagreement predicts errors</h3>

      <p>
        The first test used 3,240 synthetic frames with a known pitch: stacks of harmonics, vibrato, glides and pulse
        trains, clean and with noise, filtering, clipping, a missing fundamental, pitch shifting and time stretching. A
        gross error is a pitch more than 50 cents off. A model that sees only the disagreement predicts each lens's
        gross errors with an AUC of 0.95 to 0.99, where 0.5 is chance and 1 is perfect. For the ACF, the hardest of the
        three, that is 0.95 against 0.81 from its own confidence.
      </p>

      <Plot src={predictionPlot} width={2340} height={715}
        alt="Three charts: AUC of several warning signals per lens, pitch error against disagreement, and gross error rate of each lens and the consensus.">
        Experiment 042. Left: how well each signal warns that a lens is wrong. Middle: disagreement against actual error. Right: gross error rates. Click for full size.
      </Plot>

      <p>
        On real data the warning holds. The weakest lens still gets an AUC of 0.86 on recorded singing and resynthesised
        performances (vocadito, MDB-stem-synth) and 0.87 on photos (BSDS500); on ECG recordings (MIT-BIH) the lenses get
        0.90 to 0.93.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Consensus, at the price of abstaining</h3>

      <p>
        On the synthetic frames the consensus is wrong 0.6% of the time when it answers. The best single lens, the STFT,
        is wrong 4.3% of the time. The price is that the consensus doesn't answer on 11.2% of frames. If abstaining
        counts as an error it is wrong on 11.7% of frames, and the STFT alone is better.
      </p>

      <p>
        The rule that two lenses must agree came from real recordings. Breaths and consonants fool one lens at a time,
        and the older rule, where one confident lens was enough, gave a pitch on 36% of the unvoiced frames in vocadito
        and 99% in MDB-stem-synth. With two it is 6.6% and 0%.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">Lenses fail in families</h3>

      <p>
        ACF and cepstrum both measure periodicity, and on the synthetic frames they fail together 2.1 times as often as
        chance. STFT and cepstrum fail together 0.08 times as often, so they cover each other. Sorting frames by their
        pattern of disagreement explains which lenses actually failed better than a map of the signal's own properties does (normalised mutual
        information 0.546 against 0.223).
      </p>

      <Plot src={patternsPlot} width={2040} height={1440}
        alt="Clusters of disagreement patterns, with the median reading and true error rate of each lens per pattern, and which test conditions produce which pattern.">
        Experiment 043. Bottom right: a missing fundamental makes the STFT read an octave high while the others agree; noise makes the cepstrum drop out first. Click for full size.
      </Plot>

      <h3 className="text-white font-display font-medium text-lg pt-2">Where it breaks</h3>

      <ul className="list-disc pl-6 space-y-1.5 text-zinc-400 marker:text-accent-purple/60">
        <li>
          Lenses that share a blind spot outvote the right one. On synthetic images the consensus is wrong 15.1% of the
          time, counting abstentions, and the best single lens (Radon) 4.8%. On ECG three lenses outvote the peak counter: 32% gross
          errors for the vote, 13% for the counter alone.
        </li>
        <li>
          On real audio the consensus beats the best lens on MDB-stem-synth (7.3% against 9.9%, abstentions counted as
          wrong, with the older one-lens rule) and ties with it on vocadito.
        </li>
        <li>
          The families hold only partly on real recordings. ACF and cepstrum still share their blind spot (3.0 times
          chance on vocadito), but STFT and cepstrum no longer cover each other. The re-run didn't check that last part.
        </li>
        <li>
          An adaptive pitch tracker built on the framework lost to plain YIN on real singing (24.2% gross errors against
          7.6%), and that claim was dropped. A tracker that uses the two-lens quorum with YIN as a fallback does better
          than YIN on clean vocadito and on MDB-stem-synth with noise.
        </li>
      </ul>

      <p>
        One cheap trick helps on the frames where the lenses disagree: low-pass the signal at 1.5 times each candidate
        pitch and read it again. If the candidate is right its fundamental survives. That takes gross errors on those
        frames from 14.5% to 3.9% on vocadito and from 17.6% to 5.6% on MDB-stem-synth.
      </p>

      <p>
        The numbers in this post come from a re-run of every experiment on the current code in November 2026. For the real
        datasets the re-run checks the analysis from cached features, not the feature extraction. The{' '}
        <TextLink href="https://github.com/SpacekidLabs/representation-fragility-lab/blob/main/docs/EXPERIMENTS.md">experiment log</TextLink>{' '}
        has each one with its caveats.
      </p>

      <h3 className="text-white font-display font-medium text-lg pt-2">The lab</h3>

      <p>
        The lab runs the repository's three pitch lenses and the same rules in your browser. The controls set the sound,
        its pitch and the noise. Things to try: switch to the sine, where the cepstrum has nothing to hold on to but the
        other two still agree; switch to no fundamental and watch for the STFT reading an octave high; then raise the
        noise slowly and watch the cepstrum go first, until fewer than two lenses are left and it abstains.
      </p>

      <div className="mt-8 border-t border-zinc-900 pt-8">
        <LensDisagreementLab />
      </div>
    </div>
  );
}
