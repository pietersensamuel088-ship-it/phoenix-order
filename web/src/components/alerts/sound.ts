import { AlertModule } from './engine';
import { state } from './state';

// ─────────── Sound ───────────

let ctx: AudioContext | null = null;
/** Browsers only allow audio after a click, so every button that starts watching or tests calls this. */
export function primeAudio() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
}

const tones: Record<AlertModule, [number, number, number][]> = {
  // [frequency Hz, start s, duration s]
  scanner: [[1320, 0, 0.12], [1320, 0.18, 0.12], [1320, 0.36, 0.12], [1760, 0.54, 0.25]],
  territory: [[660, 0, 0.3], [880, 0.3, 0.3], [660, 0.6, 0.3], [880, 0.9, 0.3], [660, 1.2, 0.3], [880, 1.5, 0.4]],
  payouts: [[988, 0, 0.1], [1319, 0.1, 0.35]],
};

export function playAlert(module: AlertModule, speech?: string) {
  if (!ctx) return;
  const volume = state.settings.volume / 100;
  const now = ctx.currentTime;
  for (const [freq, start, dur] of tones[module]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = module === 'territory' ? 'sawtooth' : 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(0.25 * volume + 0.0001, now + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.05);
  }
  if (speech && state.settings.voice && 'speechSynthesis' in window && volume > 0) {
    const utterance = new SpeechSynthesisUtterance(speech);
    utterance.volume = volume;
    utterance.rate = 1.05;
    setTimeout(() => speechSynthesis.speak(utterance), tones[module].at(-1)![1] * 1000 + 300);
  }
}
