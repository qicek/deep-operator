// Efekty dźwiękowe gry i menu (generowane w kodzie).
import type { WeaponType } from '../logic/items';
import { audio, midi, noise, tone } from './engine';

export type SfxName =
  | 'shot_basic'
  | 'shot_spread'
  | 'shot_pierce'
  | 'shot_nova'
  | 'shot_homing'
  | 'enemyShot'
  | 'hit'
  | 'explode'
  | 'hurt'
  | 'door'
  | 'coin'
  | 'pickup'
  | 'shield'
  | 'teleport'
  | 'wrong'
  | 'solved'
  | 'secret'
  | 'ui_click'
  | 'ui_open'
  | 'ui_back'
  | 'czoko'
  | 'repair'
  | 'shop'
  | 'levelup'
  | 'box';

export const SFX_LABELS: Record<SfxName, string> = {
  shot_basic: 'Strzał: podstawowa',
  shot_spread: 'Strzał: rozprysk',
  shot_pierce: 'Strzał: przebijająca',
  shot_nova: 'Strzał: odśrodkowa',
  shot_homing: 'Strzał: naprowadzana',
  enemyShot: 'Strzał wroga',
  hit: 'Trafienie',
  explode: 'Wybuch robota',
  hurt: 'Dron trafiony',
  door: 'Drzwi',
  coin: 'Gotówka',
  pickup: 'Podniesienie łupu',
  shield: 'Med-kit: tarcza',
  teleport: 'Teleport',
  wrong: 'Zła kolejność',
  solved: 'Zagadka rozwiązana',
  secret: 'Odkrycie sekretu',
  ui_click: 'Menu: przycisk',
  ui_open: 'Menu: otwarcie okna',
  ui_back: 'Menu: zamknięcie',
  czoko: 'C.Z.O.K.O. mówi',
  repair: 'Naprawa C.Z.O.K.O.',
  shop: 'Teleporter Stachury',
  levelup: 'Awans',
  box: 'Rozbita skrzynia',
};

const last: Partial<Record<SfxName, number>> = {};
// Minimalny odstęp między powtórzeniami (4 bronie strzelające naraz itp.).
const GAP: Partial<Record<SfxName, number>> = { shot_basic: 0.07, shot_spread: 0.1, hit: 0.04, coin: 0.05, enemyShot: 0.05, explode: 0.05 };

export function play(name: SfxName) {
  const ctx = audio.ctx;
  const out = audio.sfxBus;
  if (!ctx || !out) return;
  const now = ctx.currentTime;
  if ((last[name] ?? -1) + (GAP[name] ?? 0.02) > now) return;
  last[name] = now;

  switch (name) {
    case 'shot_basic':
      tone(ctx, out, { type: 'square', f0: 1100, f1: 520, dur: 0.07, vol: 0.12, filter: 4000 });
      return;
    case 'shot_spread':
      noise(ctx, out, { dur: 0.14, vol: 0.35, freq: 3000, freq1: 500 });
      tone(ctx, out, { type: 'sawtooth', f0: 220, f1: 90, dur: 0.1, vol: 0.12 });
      return;
    case 'shot_pierce':
      tone(ctx, out, { type: 'sawtooth', f0: 1600, f1: 300, dur: 0.18, vol: 0.12, filter: 5000 });
      tone(ctx, out, { type: 'sine', f0: 800, f1: 150, dur: 0.2, vol: 0.12 });
      return;
    case 'shot_nova':
      noise(ctx, out, { dur: 0.35, vol: 0.18, type: 'bandpass', freq: 300, freq1: 2400, q: 2 });
      tone(ctx, out, { type: 'sine', f0: 120, f1: 60, dur: 0.3, vol: 0.2 });
      return;
    case 'shot_homing':
      tone(ctx, out, { type: 'triangle', f0: 400, f1: 1400, dur: 0.15, vol: 0.12 });
      noise(ctx, out, { dur: 0.3, vol: 0.08, type: 'highpass', freq: 3000 });
      return;
    case 'enemyShot':
      tone(ctx, out, { type: 'sawtooth', f0: 320, f1: 160, dur: 0.1, vol: 0.08, filter: 1800 });
      return;
    case 'hit':
      noise(ctx, out, { dur: 0.05, vol: 0.18, type: 'bandpass', freq: 2500, q: 1.5 });
      return;
    case 'explode':
      noise(ctx, out, { dur: 0.45, vol: 0.5, freq: 1200, freq1: 120 });
      tone(ctx, out, { type: 'sine', f0: 140, f1: 40, dur: 0.35, vol: 0.3 });
      return;
    case 'hurt':
      tone(ctx, out, { type: 'sawtooth', f0: 180, f1: 70, dur: 0.16, vol: 0.18, filter: 1200 });
      noise(ctx, out, { dur: 0.1, vol: 0.12, freq: 800 });
      return;
    case 'door':
      noise(ctx, out, { dur: 0.3, vol: 0.12, type: 'bandpass', freq: 600, freq1: 1400, q: 1 });
      tone(ctx, out, { type: 'sine', f0: 90, f1: 120, dur: 0.25, vol: 0.08 });
      return;
    case 'coin':
      tone(ctx, out, { type: 'triangle', f0: 1320, dur: 0.06, vol: 0.12 });
      tone(ctx, out, { type: 'triangle', f0: 1760, dur: 0.1, vol: 0.12, at: now + 0.05 });
      return;
    case 'pickup':
      [0, 4, 7].forEach((st, i) => tone(ctx, out, { type: 'triangle', f0: midi(72 + st), dur: 0.12, vol: 0.14, at: now + i * 0.06 }));
      return;
    case 'shield':
      tone(ctx, out, { type: 'sine', f0: 300, f1: 900, dur: 0.6, vol: 0.18, attack: 0.1 });
      tone(ctx, out, { type: 'triangle', f0: 600, f1: 1800, dur: 0.6, vol: 0.06, attack: 0.15 });
      return;
    case 'teleport':
      tone(ctx, out, { type: 'sine', f0: 200, f1: 1600, dur: 0.5, vol: 0.18, attack: 0.05 });
      noise(ctx, out, { dur: 0.5, vol: 0.1, type: 'bandpass', freq: 500, freq1: 5000, q: 3 });
      return;
    case 'wrong':
      tone(ctx, out, { type: 'square', f0: 220, dur: 0.15, vol: 0.12, filter: 1500 });
      tone(ctx, out, { type: 'square', f0: 165, dur: 0.25, vol: 0.12, filter: 1500, at: now + 0.15 });
      return;
    case 'solved':
      [0, 4, 7, 12].forEach((st, i) => tone(ctx, out, { type: 'triangle', f0: midi(67 + st), dur: 0.18, vol: 0.14, at: now + i * 0.09 }));
      return;
    case 'secret':
      // Odkrycie sekretu: błyszczące arpeggio w górę z pogłosem.
      [0, 7, 12, 16, 19, 24].forEach((st, i) => {
        tone(ctx, out, { type: 'sine', f0: midi(72 + st), dur: 0.5, vol: 0.12, at: now + i * 0.07 });
        tone(ctx, out, { type: 'triangle', f0: midi(84 + st), dur: 0.3, vol: 0.04, at: now + i * 0.07 + 0.02 });
      });
      return;
    case 'ui_click':
      tone(ctx, out, { type: 'square', f0: 900, dur: 0.035, vol: 0.08, filter: 3000 });
      return;
    case 'ui_open':
      tone(ctx, out, { type: 'triangle', f0: 500, f1: 900, dur: 0.12, vol: 0.12 });
      return;
    case 'ui_back':
      tone(ctx, out, { type: 'triangle', f0: 800, f1: 450, dur: 0.12, vol: 0.12 });
      return;
    case 'czoko': {
      // C.Z.O.K.O.: seria losowych robotycznych „bip-bup”.
      const n = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        const f = 500 + Math.random() * 900;
        tone(ctx, out, { type: Math.random() < 0.5 ? 'square' : 'triangle', f0: f, f1: f * (0.8 + Math.random() * 0.5), dur: 0.07, vol: 0.09, filter: 3500, at: now + i * 0.085 });
      }
      return;
    }
    case 'repair':
      for (let i = 0; i < 6; i++) noise(ctx, out, { dur: 0.05, vol: 0.18, type: 'bandpass', freq: 1800 + i * 150, q: 4, at: now + i * 0.09 });
      tone(ctx, out, { type: 'sine', f0: 400, f1: 800, dur: 0.6, vol: 0.06, at: now + 0.1 });
      return;
    case 'shop':
      tone(ctx, out, { type: 'sine', f0: midi(76), dur: 0.25, vol: 0.12 });
      tone(ctx, out, { type: 'sine', f0: midi(83), dur: 0.35, vol: 0.1, at: now + 0.12 });
      noise(ctx, out, { dur: 0.4, vol: 0.05, type: 'highpass', freq: 4000 });
      return;
    case 'levelup':
      [0, 4, 7, 12, 16].forEach((st, i) => tone(ctx, out, { type: 'square', f0: midi(64 + st), dur: 0.14, vol: 0.08, filter: 3000, at: now + i * 0.08 }));
      return;
    case 'box':
      noise(ctx, out, { dur: 0.25, vol: 0.3, type: 'bandpass', freq: 700, q: 0.8 });
      return;
  }
}

export const shotSound = (t: WeaponType): SfxName => `shot_${t}` as SfxName;
