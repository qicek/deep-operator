import { HOMING, PIERCE_FALLOFF, SPREAD, weaponStats, type Special, type WeaponItem } from './items';
import type { Vec } from './types';
import { vnorm } from './types';

export type ProjKind = 'bolt' | 'pellet' | 'ring' | 'missile';

export type ProjSpec = {
  kind: ProjKind;
  dir: Vec;
  speed: number;
  damage: number;
  /** Ile celów jeszcze przebije (0 = zatrzymuje się na pierwszym). */
  pierces: number;
  /** Mnożnik obrażeń po każdym przebiciu. */
  falloff: number;
  /** Maksymalny zasięg w polach (pierścień: promień końcowy). */
  range: number;
  specials: Special[];
  freezeChance: number;
  /** Przesunięcie boczne (podwójny strzał / salwa). */
  lateral: number;
};

const rot = (v: Vec, a: number): Vec => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });

/** Jedno gniazdo broni: pilnuje szybkostrzelności i tworzy pociski danego typu. */
export class Gun {
  private nextAt = 0;
  private count = 0;

  constructor(readonly item: WeaponItem) {}

  fire(nowMs: number, aim: Vec | null, damageMult = 1): ProjSpec[] {
    if (!aim || (aim.x === 0 && aim.y === 0)) return [];
    if (nowMs < this.nextAt) return [];
    const s = weaponStats(this.item, damageMult);
    const interval = 1000 / s.rate;
    if (nowMs - this.nextAt > interval) this.nextAt = nowMs;
    this.nextAt += interval;
    this.count++;

    const dir = vnorm(aim);
    const base: ProjSpec = {
      kind: 'bolt',
      dir,
      speed: 12,
      damage: s.damage,
      pierces: 0,
      falloff: 1,
      range: s.range,
      specials: s.specials,
      freezeChance: s.freezeChance,
      lateral: 0,
    };

    switch (this.item.type) {
      case 'basic':
        if (s.specials.includes('doubleShot') && this.count % 5 === 0) {
          return [
            { ...base, lateral: -0.12 },
            { ...base, lateral: 0.12 },
          ];
        }
        return [base];
      case 'spread': {
        const out: ProjSpec[] = [];
        const half = ((SPREAD.cone / 2) * Math.PI) / 180;
        for (let i = 0; i < SPREAD.pellets; i++) {
          const a = -half + (2 * half * i) / (SPREAD.pellets - 1);
          out.push({ ...base, kind: 'pellet', dir: rot(dir, a), speed: SPREAD.speed });
        }
        return out;
      }
      case 'pierce':
        return [{ ...base, pierces: s.pierces, falloff: s.specials.includes('noFalloff') ? 1 : PIERCE_FALLOFF, speed: 14 }];
      case 'nova':
        return [{ ...base, kind: 'ring', speed: 6 }];
      case 'homing': {
        const m = { ...base, kind: 'missile' as const, speed: HOMING.speed };
        if (s.specials.includes('doubleSalvo')) return [{ ...m, dir: rot(dir, -0.45) }, { ...m, dir: rot(dir, 0.45) }];
        return [m];
      }
    }
  }
}
