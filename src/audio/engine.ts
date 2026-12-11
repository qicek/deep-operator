// Wspólny silnik dźwięku (Web Audio): osobne szyny głośności dla efektów i muzyki.
// Wszystko generowane w kodzie — bez plików, bez licencji.

const KEY = 'deep-operator/audio';

type Settings = { sfx: number; music: number };

class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  sfxBus: GainNode | null = null;
  musicBus: GainNode | null = null;
  settings: Settings = { sfx: 0.8, music: 0.6 };
  private listeners: (() => void)[] = [];

  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.settings = { ...this.settings, ...JSON.parse(raw) };
    } catch {
      /* brak dostępu do pamięci */
    }
  }

  /** Przeglądarka i WebView pozwalają na dźwięk dopiero po dotknięciu ekranu. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      // Łagodny limiter, żeby nakładające się dźwięki nie przesterowały.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 6;
      this.master.connect(comp).connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus.connect(this.master);
      this.apply();
      this.listeners.forEach((f) => f());
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  onReady(f: () => void) {
    if (this.ctx) f();
    else this.listeners.push(f);
  }

  set(kind: keyof Settings, value: number) {
    this.settings[kind] = Math.max(0, Math.min(1, value));
    this.apply();
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      /* nic */
    }
  }

  private apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Krzywa kwadratowa: suwak brzmi naturalniej.
    this.sfxBus!.gain.setTargetAtTime(this.settings.sfx ** 2 * 0.5, t, 0.05);
    this.musicBus!.gain.setTargetAtTime(this.settings.music ** 2 * 0.45, t, 0.05);
  }
}

export const audio = new AudioEngine();

// ---------- klocki brzmieniowe (wspólne dla efektów i muzyki) ----------

let noiseBuf: AudioBuffer | null = null;
export function noiseBuffer(ctx: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

export type ToneOpts = {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  dur: number;
  vol: number;
  at?: number;
  attack?: number;
  filter?: number;
  detune?: number;
};

/** Ton z obwiednią i opcjonalnym przesunięciem wysokości i filtrem. */
export function tone(ctx: AudioContext, out: AudioNode, o: ToneOpts) {
  const t = o.at ?? ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f0, t);
  if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
  if (o.detune) osc.detune.value = o.detune;
  const a = o.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, o.dur));
  let node: AudioNode = osc;
  if (o.filter) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.filter;
    node.connect(f);
    node = f;
  }
  node.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

/** Szum filtrowany (wybuchy, perkusja, syk). */
export function noise(
  ctx: AudioContext,
  out: AudioNode,
  o: { dur: number; vol: number; at?: number; type?: BiquadFilterType; freq: number; freq1?: number; q?: number },
) {
  const t = o.at ?? ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = o.type ?? 'lowpass';
  f.frequency.setValueAtTime(o.freq, t);
  if (o.freq1) f.frequency.exponentialRampToValueAtTime(o.freq1, t + o.dur);
  f.Q.value = o.q ?? 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(o.vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + o.dur + 0.05);
}

/** Nuta MIDI → częstotliwość. */
export const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
