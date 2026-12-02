import {
  CHARGE_POWER,
  SINGLE_UPGRADES,
  UPGRADE_VALUES,
  makeWeapon,
  upgradeValue,
  type Item,
  type UpgradeItem,
  type WeaponItem,
} from './items';

export const WEAPON_SLOTS = 4;
export const UPGRADE_SLOTS = 4; // Technik: 5 (M6)
export const BACKPACK_SIZE = 21;

export type Area = 'weapons' | 'upgrades' | 'backpack';
export type SlotRef = { area: Area; index: number };

export type Gear = {
  weapons: (WeaponItem | null)[];
  upgrades: (UpgradeItem | null)[];
  backpack: (Item | null)[];
};

/** Start: jedna broń podstawowa P1, bez med-kita (założenia §7). */
export function starterGear(upgradeSlots = UPGRADE_SLOTS): Gear {
  return {
    weapons: [makeWeapon('basic'), null, null, null],
    upgrades: Array(upgradeSlots).fill(null),
    backpack: Array(BACKPACK_SIZE).fill(null),
  };
}

const clone = (g: Gear): Gear => ({ weapons: [...g.weapons], upgrades: [...g.upgrades], backpack: [...g.backpack] });
const get = (g: Gear, r: SlotRef): Item | null => g[r.area][r.index] ?? null;
const set = (g: Gear, r: SlotRef, item: Item | null) => {
  (g[r.area] as (Item | null)[])[r.index] = item;
};

/** Dodaje przedmiot do pierwszego wolnego miejsca w plecaku; null, gdy plecak pełny. */
export function addToBackpack(g: Gear, item: Item): Gear | null {
  const i = g.backpack.indexOf(null);
  if (i < 0) return null;
  const n = clone(g);
  n.backpack[i] = item;
  return n;
}

/** Czy przedmiot może leżeć w danym miejscu (bez sprawdzania, co tam już jest). */
export function fits(g: Gear, item: Item, to: SlotRef, ignore?: SlotRef): string | null {
  if (to.area === 'backpack') return null;
  if (to.area === 'weapons' && item.cat !== 'weapon') return 'To gniazdo jest tylko na broń';
  if (to.area === 'upgrades' && item.cat !== 'upgrade') return 'To gniazdo jest tylko na ulepszenia';
  if (item.cat === 'upgrade' && SINGLE_UPGRADES.includes(item.type)) {
    const dup = g.upgrades.some(
      (u, i) => u && u.type === item.type && u.id !== item.id && !(ignore?.area === 'upgrades' && ignore.index === i) && i !== to.index,
    );
    if (dup) return 'Można założyć tylko jedno takie ulepszenie';
  }
  return null;
}

/** Przenosi przedmiot (zamiana miejscami, jeśli cel zajęty). */
export function moveItem(g: Gear, from: SlotRef, to: SlotRef): { gear: Gear; error?: string } {
  const a = get(g, from);
  const b = get(g, to);
  if (!a) return { gear: g, error: 'Puste miejsce' };
  if (from.area === to.area && from.index === to.index) return { gear: g };
  const errA = fits(g, a, to, from);
  if (errA) return { gear: g, error: errA };
  if (b) {
    const errB = fits(g, b, from, to);
    if (errB) return { gear: g, error: errB };
  }
  const n = clone(g);
  set(n, to, a);
  set(n, from, b);
  if (!n.weapons.some(Boolean)) return { gear: g, error: 'Dron musi mieć założoną co najmniej jedną broń' };
  return { gear: n };
}

/** Zakłada przedmiot z plecaka: do wolnego gniazda albo w miejsce pierwszego tego samego typu. */
export function autoEquip(g: Gear, from: SlotRef): { gear: Gear; error?: string } {
  const item = get(g, from);
  if (!item) return { gear: g, error: 'Puste miejsce' };
  const area: Area = item.cat === 'weapon' ? 'weapons' : 'upgrades';
  const slots = g[area] as (Item | null)[];
  let index = -1;
  if (item.cat === 'upgrade' && SINGLE_UPGRADES.includes(item.type)) {
    index = slots.findIndex((s) => s && s.cat === 'upgrade' && s.type === item.type);
  }
  if (index < 0) index = slots.indexOf(null);
  if (index < 0) index = slots.findIndex((s) => s && s.type === item.type);
  if (index < 0) index = 0;
  return moveItem(g, from, { area, index });
}

/** Zdejmuje przedmiot do pierwszego wolnego miejsca w plecaku. */
export function unequip(g: Gear, from: SlotRef): { gear: Gear; error?: string } {
  const free = g.backpack.indexOf(null);
  if (free < 0) return { gear: g, error: 'Plecak pełny' };
  return moveItem(g, from, { area: 'backpack', index: free });
}

export function discard(g: Gear, from: SlotRef): { gear: Gear; error?: string } {
  if (from.area === 'weapons' && g.weapons.filter(Boolean).length <= 1 && get(g, from)) {
    return { gear: g, error: 'Dron musi mieć założoną co najmniej jedną broń' };
  }
  const n = clone(g);
  set(n, from, null);
  return { gear: n };
}

/** Łączne działanie założonych ulepszeń. */
export function bonuses(g: Gear) {
  const ups = g.upgrades.filter((u): u is UpgradeItem => !!u);
  const one = (t: UpgradeItem['type']) => ups.find((u) => u.type === t);
  const charge = one('charge');
  const radar = one('radar');
  return {
    medkit: ups.filter((u) => u.type === 'medkit').reduce((a, u) => a + upgradeValue(u), 0),
    charges: charge ? upgradeValue(charge) : 0,
    chargePower: charge ? CHARGE_POWER[charge.tier] : 0,
    cash: one('cashSensor') ? upgradeValue(one('cashSensor')!) : 0,
    radar: radar ? upgradeValue(radar) : 0,
    radarEnemies: radar?.rarity === 'unique',
    entryShieldMs: one('entryShield') ? upgradeValue(one('entryShield')!) : 0,
    rarity: one('raritySensor') ? upgradeValue(one('raritySensor')!) : 0,
  };
}

/** Płyty osłonowe w kolejności gniazd: [indeks gniazda, pozostałe punkty]. */
export function platePoints(g: Gear): [number, number][] {
  const out: [number, number][] = [];
  g.upgrades.forEach((u, i) => {
    if (u?.type === 'plate' && (u.durability ?? 1) > 0) out.push([i, UPGRADE_VALUES.plate[u.tier - 1] * (u.durability ?? 1)]);
  });
  return out;
}

/** Zapisuje zużycie płyt po otrzymaniu obrażeń. */
export function setPlatePoints(g: Gear, points: [number, number][]): Gear {
  const n = clone(g);
  for (const [i, p] of points) {
    const u = n.upgrades[i];
    if (u?.type === 'plate') n.upgrades[i] = { ...u, durability: Math.max(0, p / UPGRADE_VALUES.plate[u.tier - 1]) };
  }
  return n;
}
