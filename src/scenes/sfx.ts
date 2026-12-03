// Proste efekty dźwiękowe generowane w kodzie (Web Audio) — bez plików.
// Docelowe dźwięki i muzyka w etapie z oprawą.

export type SfxName =
  | 'shot'
  | 'enemyShot'
  | 'hit'
  | 'explode'
  | 'hurt'
  | 'door'
  | 'coin'
  | 'pickup'
  | 'shield'
  | 'teleport'
  | 'click'
  | 'wrong'
  | 'solved';

const KEY = 'deep-operator/sound';

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private last: Partial<Record<SfxName, number>> = {};
  enabled = true;

  constructor() {
    try {
      this.enabled = localStorage.getItem(KEY) !== 'off';
    } catch {
      /* brak dostępu do pamięci */
    }
  }

  /** Przeglądarka pozwala na dźwięk dopiero po dotknięciu ekranu. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggle() {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem(KEY, this.enabled ? 'on' : 'off');
    } catch {
      /* nic */
    }
    return this.enabled;
  }

  play(name: SfxName) {
    if (!this.enabled || !this.ctx || !this.master) return;
    // Ograniczenie częstotliwości (np. 4 bronie strzelające naraz).
    const now = this.ctx.currentTime;
    const gap = name === 'shot' ? 0.06 : name === 'hit' || name === 'coin' ? 0.04 : 0.02;
    if ((this.last[name] ?? -1) + gap > now) return;
    this.last[name] = now;

    switch (name) {
      case 'shot':
        return this.tone('square', 880, 440, 0.05, 0.12);
      case 'enemyShot':
        return this.tone('sawtooth', 300, 180, 0.08, 0.1);
      case 'hit':
        return this.noise(0.04, 0.12, 2000);
      case 'explode':
        return this.noise(0.35, 0.5, 600);
      case 'hurt':
        return this.tone('sawtooth', 160, 70, 0.15, 0.25);
      case 'door':
        return this.noise(0.25, 0.08, 900);
      case 'coin':
        return this.tone('triangle', 1300, 1700, 0.08, 0.15);
      case 'pickup':
        this.tone('triangle', 600, 900, 0.08, 0.2);
        return this.tone('triangle', 900, 1200, 0.1, 0.15, 0.08);
      case 'shield':
        return this.tone('sine', 300, 900, 0.5, 0.2);
      case 'teleport':
        return this.tone('sine', 200, 1400, 0.45, 0.2);
      case 'click':
        return this.tone('square', 700, 700, 0.03, 0.08);
      case 'wrong':
        return this.tone('square', 220, 150, 0.25, 0.15);
      case 'solved':
        this.tone('triangle', 520, 520, 0.1, 0.18);
        this.tone('triangle', 660, 660, 0.1, 0.18, 0.1);
        return this.tone('triangle', 880, 880, 0.18, 0.18, 0.2);
    }
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, cutoff: number) {
    const c = this.ctx!;
    const t = c.currentTime;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master!);
    src.start(t);
  }
}

export const sfx = new Sfx();
