import { BASIC_WEAPON } from '../config/balance';
import type { Vec } from './types';
import { vnorm } from './types';

export type Shot = { dir: Vec; speed: number; damage: number };

/** Broń podstawowa: pociski cykliczne w linii prostej, strzela, dopóki gracz celuje. */
export class BasicWeapon {
  private nextAt = 0;

  constructor(
    private damage = BASIC_WEAPON.damage,
    private rate = BASIC_WEAPON.rate,
    private speed = BASIC_WEAPON.speed,
    private multiplier = 1,
  ) {}

  tryFire(nowMs: number, aim: Vec | null): Shot | null {
    if (!aim || (aim.x === 0 && aim.y === 0)) return null;
    if (nowMs < this.nextAt) return null;
    const interval = 1000 / this.rate;
    // Po przerwie w strzelaniu nie nadrabiamy zaległych strzałów.
    if (nowMs - this.nextAt > interval) this.nextAt = nowMs;
    this.nextAt += interval;
    return { dir: vnorm(aim), speed: this.speed, damage: this.damage * this.multiplier };
  }
}
