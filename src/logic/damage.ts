import { ARMOR_BY_STAT, SHIELD_BY_STAT, type DroneStats } from '../config/balance';

/** Płyty osłonowe działają po kolei (pierwsza w tablicy przyjmuje obrażenia). */
export type Vitals = { plates: number[]; shield: number; armor: number; maxShield: number; maxArmor: number };

export function vitalsFor(stats: DroneStats): Vitals {
  const maxArmor = ARMOR_BY_STAT[stats.P];
  const maxShield = SHIELD_BY_STAT[stats.T];
  return { plates: [], shield: maxShield, armor: maxArmor, maxShield, maxArmor };
}

/** Kolejność: płyta osłonowa → tarcza → pancerz. Nie mutuje wejścia. */
export function applyDamage(v: Vitals, dmg: number): Vitals {
  let rest = dmg;
  const plates = [...v.plates];
  while (rest > 0 && plates.length > 0) {
    const take = Math.min(plates[0], rest);
    plates[0] -= take;
    rest -= take;
    if (plates[0] <= 0) plates.shift();
  }
  const shieldTake = Math.min(v.shield, rest);
  rest -= shieldTake;
  const armor = Math.max(0, v.armor - rest);
  return { ...v, plates, shield: v.shield - shieldTake, armor };
}

export const isDestroyed = (v: Vitals) => v.armor <= 0;
