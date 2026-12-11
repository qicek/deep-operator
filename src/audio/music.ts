// Muzyka generowana w kodzie: krokowy sekwencer (szesnastki) z płynnym przejściem między utworami.
import { audio, midi, noise, tone } from './engine';

export type TrackName = 'menu' | 'calm' | 'combat' | 'boss';
export const TRACK_LABELS: Record<TrackName, string> = {
  menu: 'Menu główne',
  calm: 'Spokój',
  combat: 'Walka',
  boss: 'Boss',
};

type Ctx = { ctx: AudioContext; out: AudioNode };
type Track = { bpm: number; bars: number; step: (c: Ctx, step: number, t: number, sixteenth: number) => void };

// ---------- instrumenty ----------
const kick = ({ ctx, out }: Ctx, t: number, vol = 0.5) => tone(ctx, out, { type: 'sine', f0: 150, f1: 42, dur: 0.28, vol, at: t });
const snare = ({ ctx, out }: Ctx, t: number, vol = 0.25) => {
  noise(ctx, out, { dur: 0.16, vol, type: 'bandpass', freq: 1900, q: 0.8, at: t });
  tone(ctx, out, { type: 'triangle', f0: 220, f1: 160, dur: 0.08, vol: vol * 0.5, at: t });
};
const hat = ({ ctx, out }: Ctx, t: number, open = false, vol = 0.06) =>
  noise(ctx, out, { dur: open ? 0.18 : 0.035, vol, type: 'highpass', freq: 7500, at: t });
const bass = ({ ctx, out }: Ctx, t: number, note: number, dur: number, vol = 0.16, cutoff = 700) => {
  tone(ctx, out, { type: 'sawtooth', f0: midi(note), dur, vol, filter: cutoff, at: t });
  tone(ctx, out, { type: 'sine', f0: midi(note - 12), dur, vol: vol * 0.8, at: t });
};
const pad = ({ ctx, out }: Ctx, t: number, notes: number[], dur: number, vol = 0.035, cutoff = 1100) => {
  for (const n of notes) {
    tone(ctx, out, { type: 'sawtooth', f0: midi(n), dur, vol, attack: dur * 0.35, filter: cutoff, detune: -7, at: t });
    tone(ctx, out, { type: 'sawtooth', f0: midi(n), dur, vol, attack: dur * 0.35, filter: cutoff, detune: 7, at: t });
  }
};
const bell = ({ ctx, out }: Ctx, t: number, note: number, vol = 0.06) => {
  tone(ctx, out, { type: 'sine', f0: midi(note), dur: 1.2, vol, at: t });
  tone(ctx, out, { type: 'sine', f0: midi(note + 19), dur: 0.5, vol: vol * 0.3, at: t });
};
const lead = ({ ctx, out }: Ctx, t: number, note: number, dur: number, vol = 0.05, cutoff = 2400) =>
  tone(ctx, out, { type: 'square', f0: midi(note), dur, vol, filter: cutoff, at: t });

// ---------- utwory ----------
// Akordy jako nuty MIDI; a-moll — chłodny, podwodny nastrój.
const MENU_CHORDS = [
  [57, 60, 64],
  [53, 57, 60],
  [48, 52, 55],
  [52, 56, 59],
];
const CALM_CHORDS = [
  [57, 60, 64, 67],
  [53, 57, 60, 64],
  [48, 52, 55, 59],
  [55, 59, 62, 65],
];
const COMBAT_ROOTS = [45, 45, 41, 43];
const BOSS_ROOTS = [38, 34, 31, 33];
const PENTA = [69, 72, 74, 76, 79, 81];

const TRACKS: Record<TrackName, Track> = {
  menu: {
    bpm: 90,
    bars: 4,
    step: (c, s, t, six) => {
      const bar = Math.floor(s / 16) % 4;
      const chord = MENU_CHORDS[bar];
      if (s % 16 === 0) pad(c, t, chord, six * 16, 0.03);
      if (s % 16 === 0 || s % 16 === 8) kick(c, t, 0.25);
      if (s % 4 === 2) hat(c, t, false, 0.03);
      // Arpeggio po dźwiękach akordu, oktawę wyżej.
      const arp = [0, 1, 2, 1];
      if (s % 2 === 0) lead(c, t, chord[arp[(s / 2) % 4]] + 12, six * 1.6, 0.03, 1800);
    },
  },
  calm: {
    bpm: 70,
    bars: 4,
    step: (c, s, t, six) => {
      const bar = Math.floor(s / 16) % 4;
      if (s % 16 === 0) {
        pad(c, t, CALM_CHORDS[bar], six * 16, 0.028, 800);
        bass(c, t, CALM_CHORDS[bar][0] - 12, six * 14, 0.06, 300);
        // Szum „wody” w tle.
        noise(c.ctx, c.out, { dur: six * 16, vol: 0.02, freq: 400, at: t });
      }
      // Rzadkie dzwonki z pentatoniki (losowo, ale spokojnie).
      if (s % 4 === 0 && Math.random() < 0.3) bell(c, t, PENTA[Math.floor(Math.random() * PENTA.length)], 0.045);
    },
  },
  combat: {
    bpm: 124,
    bars: 4,
    step: (c, s, t, six) => {
      const bar = Math.floor(s / 16) % 4;
      const p = s % 16;
      const root = COMBAT_ROOTS[bar];
      if (p % 4 === 0) kick(c, t, 0.45);
      if (p === 4 || p === 12) snare(c, t, 0.22);
      if (p % 2 === 1) hat(c, t, false, 0.05);
      if (p === 14) hat(c, t, true, 0.05);
      // Pulsujący bas szesnastkowy z oktawą.
      bass(c, t, root + (p % 4 === 2 ? 12 : 0), six * 0.9, 0.12, 900);
      if (p === 0) pad(c, t, [root + 24, root + 27, root + 31], six * 16, 0.02, 1400);
      // Motyw co drugi takt.
      const motif = [0, -1, 3, -1, 7, -1, 5, 3, -1, -1, 0, -1, 3, -1, -1, -1];
      if (bar % 2 === 1 && motif[p] >= 0) lead(c, t, root + 24 + motif[p], six * 0.9, 0.035);
    },
  },
  boss: {
    bpm: 140,
    bars: 4,
    step: (c, s, t, six) => {
      const bar = Math.floor(s / 16) % 4;
      const p = s % 16;
      const root = BOSS_ROOTS[bar];
      if ([0, 3, 8, 10].includes(p)) kick(c, t, 0.55);
      if (p === 4 || p === 12) snare(c, t, 0.28);
      if (bar === 3 && p >= 12) snare(c, t, 0.18);
      hat(c, t, p % 4 === 2, 0.045);
      bass(c, t, root + (p % 8 === 6 ? 7 : 0), six * 0.8, 0.15, 1200);
      bass(c, t, root + 12, six * 0.5, 0.05, 2000);
      // Ostre akordy na słabych częściach taktu.
      if (p === 2 || p === 10) pad(c, t, [root + 24, root + 27, root + 30], six * 1.5, 0.05, 2600);
      const motif = [12, -1, 11, 12, -1, 15, -1, 13, 12, -1, 10, -1, 8, -1, 7, -1];
      if (bar >= 2 && motif[p] >= 0) lead(c, t, root + 24 + motif[p], six * 0.8, 0.04, 3000);
    },
  },
};

type Live = { name: TrackName; gain: GainNode; step: number; next: number; fadingUntil: number };

class Music {
  private live: Live[] = [];
  private timer: number | null = null;
  current: TrackName | null = null;

  /** Przełącza utwór z płynnym przejściem (ok. 1,5 s). */
  play(name: TrackName | null) {
    if (name === this.current) return;
    this.current = name;
    audio.onReady(() => this.switchTo(name));
  }

  private switchTo(name: TrackName | null) {
    const ctx = audio.ctx!;
    const now = ctx.currentTime;
    for (const l of this.live) {
      if (l.fadingUntil) continue;
      l.gain.gain.setTargetAtTime(0, now, 0.4);
      l.fadingUntil = now + 2;
    }
    if (name && this.current === name) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.setTargetAtTime(1, now, 0.5);
      gain.connect(audio.musicBus!);
      this.live.push({ name, gain, step: 0, next: now + 0.05, fadingUntil: 0 });
    }
    if (!this.timer) this.timer = window.setInterval(() => this.tick(), 25);
  }

  private tick() {
    const ctx = audio.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const ahead = ctx.currentTime + 0.12;
    this.live = this.live.filter((l) => {
      if (l.fadingUntil && ctx.currentTime > l.fadingUntil) {
        l.gain.disconnect();
        return false;
      }
      return true;
    });
    for (const l of this.live) {
      const tr = TRACKS[l.name];
      const six = 60 / tr.bpm / 4;
      // Po dłuższej przerwie (aplikacja w tle) nie nadrabiamy zaległych nut.
      if (l.next < ctx.currentTime - 0.5) l.next = ctx.currentTime + 0.05;
      while (l.next < ahead) {
        tr.step({ ctx, out: l.gain }, l.step, l.next, six);
        l.next += six;
        l.step = (l.step + 1) % (tr.bars * 16);
      }
    }
  }
}

export const music = new Music();
