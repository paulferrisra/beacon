import type { TranslationKey } from '../i18n/translations/en';

export type SoundName = 'beep' | 'chime' | 'alarm' | 'kitchen' | 'gentle';

export const TIMER_SOUND_STORAGE_KEY = 'beacon-timer-sound';

export const SOUND_OPTIONS: { key: SoundName; labelKey: TranslationKey }[] = [
  { key: 'chime', labelKey: 'timer.soundChime' },
  { key: 'beep', labelKey: 'timer.soundBeep' },
  { key: 'alarm', labelKey: 'timer.soundAlarm' },
  { key: 'kitchen', labelKey: 'timer.soundKitchen' },
  { key: 'gentle', labelKey: 'timer.soundGentle' },
];

export const ALARM_REPEAT_MS = 2500;

export function getStoredSound(): SoundName {
  try {
    const v = localStorage.getItem(TIMER_SOUND_STORAGE_KEY);
    if (v && SOUND_OPTIONS.some((o) => o.key === v)) return v as SoundName;
  } catch { /* ignore */ }
  return 'chime';
}

export function storeSound(sound: SoundName): void {
  try {
    localStorage.setItem(TIMER_SOUND_STORAGE_KEY, sound);
  } catch { /* ignore */ }
}

/**
 * Fork: every sound goes through a compressor so it can be played near full
 * scale without clipping. Tablet speakers barely play below ~500 Hz, so the
 * tones sit between 650 Hz and 1.3 kHz, loud on small speakers and still
 * in the range people with high-frequency hearing loss hear best.
 */
const PEAK = 0.9;

function outputOf(ctx: AudioContext): AudioNode {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 6;
  comp.ratio.value = 8;
  comp.attack.value = 0.003;
  comp.release.value = 0.15;
  const master = ctx.createGain();
  master.gain.value = 1.4;
  comp.connect(master);
  master.connect(ctx.destination);
  return comp;
}

/** One tone: a quick attack (no click), held, then a ring-out. */
function tone(ctx: AudioContext, out: AudioNode, freq: number, start: number, length: number, type: OscillatorType = 'triangle', level = PEAK) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  osc.connect(g);
  g.connect(out);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(level, start + 0.01);
  g.gain.setValueAtTime(level, start + length * 0.4);
  g.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

/** Play a single instance of the chosen sound. Returns the AudioContext so it can be closed. */
export function playSoundOnce(sound: SoundName): AudioContext | null {
  try {
    const ctx = new AudioContext();
    const out = outputOf(ctx);
    const now = ctx.currentTime;

    if (sound === 'beep') {
      for (let i = 0; i < 3; i++) tone(ctx, out, 1000, now + i * 0.25, 0.16, 'square', 0.5);
    } else if (sound === 'chime') {
      // The old three-note chime, an octave up, with a longer ring.
      [1047, 784, 659].forEach((freq, i) => tone(ctx, out, freq, now + i * 0.3, 0.6));
    } else if (sound === 'alarm') {
      for (let i = 0; i < 6; i++) tone(ctx, out, i % 2 === 0 ? 700 : 1050, now + i * 0.15, 0.15, 'square', 0.5);
    } else if (sound === 'kitchen') {
      for (let i = 0; i < 5; i++) tone(ctx, out, 1300, now + i * 0.12, 0.07, 'triangle');
    } else if (sound === 'gentle') {
      tone(ctx, out, 660, now, 1.5, 'sine');
    }

    setTimeout(() => { try { void ctx.close(); } catch { /* */ } }, 2500);
    return ctx;
  } catch {
    return null;
  }
}
