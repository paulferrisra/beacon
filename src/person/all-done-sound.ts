/**
 * Fork: short synthesised sounds for the all-done celebration. No audio files,
 * so nothing to download on the frame. Silent when audio can't start.
 */
export type AllDoneSound = 'fanfare' | 'sparkle' | 'whoosh' | 'fart' | 'boing' | 'bubbles';

type AudioCtor = typeof AudioContext;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext
    || (window as Window & { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    return new Ctx();
  } catch {
    return null;
  }
}

function note(ctx: AudioContext, out: AudioNode, type: OscillatorType, freq: number, at: number, length: number, peak: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain);
  gain.connect(out);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

function noise(ctx: AudioContext, seconds: number): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  return source;
}

export function playAllDone(sound: AllDoneSound): void {
  const ctx = context();
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  const out = ctx.createGain();
  out.gain.value = 0.9;
  out.connect(ctx.destination);
  let length = 1.2;

  if (sound === 'fanfare') {
    // C E G, then a held high C.
    [523, 659, 784].forEach((f, i) => note(ctx, out, 'triangle', f, t + i * 0.12, 0.18, 0.18));
    note(ctx, out, 'triangle', 1047, t + 0.36, 0.7, 0.2);
    note(ctx, out, 'sine', 784, t + 0.36, 0.7, 0.08);
  } else if (sound === 'sparkle') {
    [1319, 1568, 1760, 2093, 2637, 2093, 2637].forEach((f, i) => note(ctx, out, 'sine', f, t + i * 0.08, 0.3, 0.09));
  } else if (sound === 'whoosh') {
    const src = noise(ctx, 1);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 3;
    band.frequency.setValueAtTime(300, t);
    band.frequency.exponentialRampToValueAtTime(3000, t + 0.8);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    src.connect(band);
    band.connect(gain);
    gain.connect(out);
    src.start(t);
    note(ctx, out, 'sine', 1568, t + 0.75, 0.4, 0.08);
  } else if (sound === 'boing') {
    // Two springy cartoon boings.
    [0, 0.35].forEach((at) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, t + at);
      osc.frequency.exponentialRampToValueAtTime(720, t + at + 0.08);
      osc.frequency.exponentialRampToValueAtTime(260, t + at + 0.3);
      gain.gain.setValueAtTime(0.0001, t + at);
      gain.gain.exponentialRampToValueAtTime(0.35, t + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.32);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + at);
      osc.stop(t + at + 0.35);
    });
  } else if (sound === 'bubbles') {
    // Little rising bloops.
    for (let i = 0; i < 9; i += 1) {
      const at = t + i * 0.09 + (i % 3) * 0.02;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = 380 + ((i * 137) % 420);
      osc.frequency.setValueAtTime(base, at);
      osc.frequency.exponentialRampToValueAtTime(base * 2.2, at + 0.07);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.08);
      osc.connect(gain);
      gain.connect(out);
      osc.start(at);
      osc.stop(at + 0.1);
    }
  } else {
    // A low, wobbling buzz that sags in pitch, then a little "pfft".
    length = 1.3;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.75);
    const wobble = ctx.createOscillator();
    wobble.frequency.setValueAtTime(22, t);
    wobble.frequency.linearRampToValueAtTime(12, t + 0.75);
    const depth = ctx.createGain();
    depth.gain.value = 18;
    wobble.connect(depth);
    depth.connect(osc.frequency);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 420;
    low.Q.value = 4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.7, t + 0.03);
    gain.gain.setValueAtTime(0.7, t + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    osc.connect(low);
    low.connect(gain);
    gain.connect(out);
    osc.start(t);
    wobble.start(t);
    osc.stop(t + 0.85);
    wobble.stop(t + 0.85);

    const puff = noise(ctx, 0.25);
    const puffFilter = ctx.createBiquadFilter();
    puffFilter.type = 'lowpass';
    puffFilter.frequency.value = 900;
    const puffGain = ctx.createGain();
    puffGain.gain.setValueAtTime(0.0001, t + 0.85);
    puffGain.gain.exponentialRampToValueAtTime(0.35, t + 0.88);
    puffGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
    puff.connect(puffFilter);
    puffFilter.connect(puffGain);
    puffGain.connect(out);
    puff.start(t + 0.85);
  }

  window.setTimeout(() => { void ctx.close(); }, (length + 0.5) * 1000);
}
