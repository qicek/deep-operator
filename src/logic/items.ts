// Przedmioty: broń i ulepszenia (założenia v0.9, §9–§10).
import type { Rng } from './rng';

export type Tier = 1 | 2 | 3;
export type Rarity = 'common' | 'rare' | 'unique';
export type WeaponType = 'basic' | 'spread' | 'pierce' | 'nova' | 'homing';
export type UpgradeType = 'medkit' | 'plate' | 'charge' | 'cashSensor' | 'radar' | 'entryShield' | 'raritySensor';
export type Special =
  | 'freeze'
  | 'doubleShot'
  | 'knockback'
  | 'ricochet'
  | 'noFalloff'
  | 'slow'
  | 'destroyShots'
  | 'targetWeakest'
  | 'targetStrongest'
  | 'doubleSalvo';

export type WeaponItem = {
  id: string;
  cat: 'weapon';
  type: WeaponType;
  tier: Tier;
  rarity: Rarity;
  specials: Special[];
  /** Jakość 0–100 (50 = standard): obrażenia ±15% i cena. */
  quality?: number;
};

/** Mnożnik obrażeń z jakości: 0 → 0,85, 50 → 1,00, 100 → 1,15. */
export const qualityDamage = (q = 50) => 0.85 + 0.003 * q;
/** Mnożnik ceny z jakości: 0 → 0,7, 50 → 1,0, 100 → 1,3. */
export const qualityPrice = (q = 50) => 0.7 + 0.006 * q;
export type UpgradeItem = {
  id: string;
  cat: 'upgrade';
  type: UpgradeType;
  tier: Tier;
  rarity: Rarity;
  /** Płyta osłonowa: pozostała wytrzymałość 0–1. */
  durability?: number;
};
export type Item = WeaponItem | UpgradeItem;

// ---------- broń ----------

export const WEAPON_BASE: Record<WeaponType, { damage: number; rate: number }> = {
  basic: { damage: 5, rate: 4 },
  spread: { damage: 2, rate: 1.5 },
  pierce: { damage: 8, rate: 2 },
  nova: { damage: 6, rate: 0.8 },
  homing: { damage: 6, rate: 2 },
};
export const TIER_DAMAGE = [0, 1, 1.35, 1.8];
export const TIER_RATE = [0, 1, 1.1, 1.2];
export const SPREAD = { pellets: 5, cone: 40, range: 6, speed: 11 };
export const PIERCE_FALLOFF = 0.7;
export const PIERCES_BY_TIER = [0, 1, 2, 3];
export const NOVA_RANGE_BY_TIER = [0, 2, 3, 4];
export const NOVA_SHOT_WEAKEN = 0.5;
export const HOMING = { speed: 7, turn: 5 };

/** Umiejętności specjalne możliwe dla danego typu broni. */
export const SPECIALS_BY_WEAPON: Record<WeaponType, Special[]> = {
  basic: ['freeze', 'doubleShot'],
  spread: ['knockback', 'ricochet'],
  pierce: ['noFalloff', 'slow'],
  nova: ['knockback', 'destroyShots'],
  homing: ['targetWeakest', 'targetStrongest', 'doubleSalvo'],
};

export type WeaponStats = {
  type: WeaponType;
  damage: number;
  rate: number;
  pierces: number;
  range: number;
  specials: Special[];
  /** Szansa zamrożenia (podstawowa ze zdolnością „zamrożenie”). */
  freezeChance: number;
};

export function weaponStats(w: WeaponItem, damageMult = 1): WeaponStats {
  const base = WEAPON_BASE[w.type];
  return {
    type: w.type,
    damage: round1(base.damage * TIER_DAMAGE[w.tier] * qualityDamage(w.quality) * damageMult),
    rate: round1(base.rate * TIER_RATE[w.tier]),
    pierces: w.type === 'pierce' ? PIERCES_BY_TIER[w.tier] : 0,
    range: w.type === 'nova' ? NOVA_RANGE_BY_TIER[w.tier] : w.type === 'spread' ? SPREAD.range : 30,
    specials: w.specials,
    freezeChance: w.specials.includes('freeze') ? [0, 0.05, 0.1, 0.15][w.tier] : 0,
  };
}

// ---------- ulepszenia ----------

export const UPGRADE_VALUES: Record<UpgradeType, [number, number, number]> = {
  medkit: [0.1, 0.15, 0.2], // % tarczy po wyczyszczeniu pokoju
  plate: [40, 80, 120], // pula obrażeń
  charge: [1, 2, 3], // liczba ładunków
  cashSensor: [0.15, 0.25, 0.4],
  radar: [1, 2, 3], // zasięg w pokojach
  entryShield: [500, 1000, 1500], // ms
  raritySensor: [0.05, 0.1, 0.15],
};
export const CHARGE_POWER = [0, 30, 50, 80];
export const CHARGE_RADIUS = 3;
export const CHARGE_TRIGGER = 0.05; // ułamek pancerza

/** Ulepszenia, których można założyć najwyżej jedno. */
export const SINGLE_UPGRADES: UpgradeType[] = ['charge', 'cashSensor', 'radar', 'entryShield', 'raritySensor'];

export const upgradeValue = (u: UpgradeItem) => UPGRADE_VALUES[u.type][u.tier - 1];

// ---------- nazwy i opisy ----------

export const WEAPON_NAMES: Record<WeaponType, string> = {
  basic: 'Broń podstawowa',
  spread: 'Broń rozpryskowa',
  pierce: 'Broń przebijająca',
  nova: 'Broń odśrodkowa',
  homing: 'Broń samonaprowadzająca',
};
export const UPGRADE_NAMES: Record<UpgradeType, string> = {
  medkit: 'Med-kit',
  plate: 'Płyta osłonowa',
  charge: 'Ładunek awaryjny',
  cashSensor: 'Sensor gotówki',
  radar: 'Radar',
  entryShield: 'Osłona wejścia',
  raritySensor: 'Czujnik rzadkości',
};
export const SHORT: Record<WeaponType | UpgradeType, string> = {
  basic: 'POD',
  spread: 'ROZ',
  pierce: 'PRZ',
  nova: 'ODŚ',
  homing: 'NAP',
  medkit: 'MED',
  plate: 'PŁY',
  charge: 'ŁAD',
  cashSensor: '$+',
  radar: 'RAD',
  entryShield: 'OSŁ',
  raritySensor: 'RZA',
};
export const SPECIAL_NAMES: Record<Special, string> = {
  freeze: 'zamrożenie',
  doubleShot: 'podwójny strzał (co 5.)',
  knockback: 'odrzut',
  ricochet: 'rykoszet od ścian',
  noFalloff: 'bez spadku mocy',
  slow: 'spowolnienie',
  destroyShots: 'niszczy pociski',
  targetWeakest: 'cel: najsłabszy',
  targetStrongest: 'cel: najsilniejszy',
  doubleSalvo: 'podwójna salwa',
};
export const RARITY_NAMES: Record<Rarity, string> = { common: 'zwykły', rare: 'rzadki', unique: 'unikat' };

export const itemName = (i: Item) =>
  `${i.cat === 'weapon' ? WEAPON_NAMES[i.type] : UPGRADE_NAMES[i.type]} P${i.tier}`;

/** Wartość w gotówce (do teleportera zaopatrzenia w M4). */
export function itemValue(i: Item): number {
  const base = [0, 450, 1500, 4000][i.tier];
  const r = { common: 1, rare: 1.5, unique: 2.5 }[i.rarity];
  const dur = i.cat === 'upgrade' && i.type === 'plate' ? (i.durability ?? 1) : 1;
  const q = i.cat === 'weapon' ? qualityPrice(i.quality) : 1;
  // Każda umiejętność specjalna podnosi cenę ponad samą rzadkość.
  const sp = i.cat === 'weapon' ? 1 + 0.1 * i.specials.length : 1;
  return Math.round((base * r * dur * q * sp) / 10) * 10;
}

/** Linie opisu przedmiotu: [etykieta, wartość]. */
export function describe(i: Item, damageMult = 1): [string, string][] {
  const lines: [string, string][] = [['Rzadkość', RARITY_NAMES[i.rarity]]];
  if (i.cat === 'weapon') {
    const s = weaponStats(i, damageMult);
    lines.push(['Jakość', `${i.quality ?? 50} / 100`]);
    lines.push(['Obrażenia', i.type === 'spread' ? `${SPREAD.pellets} × ${s.damage}` : `${s.damage}`]);
    lines.push(['Strzałów/s', `${s.rate}`]);
    if (i.type === 'pierce') lines.push(['Przebicia', `${s.pierces}`]);
    if (i.type === 'nova') lines.push(['Zasięg', `${s.range} pola`]);
    if (i.type === 'spread') lines.push(['Zasięg', `${SPREAD.range} pól`]);
    for (const sp of i.specials) lines.push(['★', SPECIAL_NAMES[sp]]);
  } else {
    const v = upgradeValue(i);
    const text: Record<UpgradeType, string> = {
      medkit: `+${Math.round(v * 100)}% tarczy po pokoju`,
      plate: `${Math.round(v * (i.durability ?? 1))} / ${v} pkt (${Math.round((i.durability ?? 1) * 100)}%)`,
      charge: `${v} ład., moc ${CHARGE_POWER[i.tier]}`,
      cashSensor: `+${Math.round(v * 100)}% gotówki`,
      radar: `zasięg ${v} ${v === 1 ? 'pokój' : 'pokoje'}${i.rarity === 'unique' ? ', liczba wrogów' : ''}`,
      entryShield: `${v / 1000} s ochrony po wejściu`,
      raritySensor: `+${Math.round(v * 100)}% rzadkich łupów`,
    };
    lines.push(['Działanie', text[i.type]]);
  }
  lines.push(['Wartość', `${itemValue(i)} $`]);
  return lines;
}

// ---------- losowanie ----------

let counter = 0;
export const newId = () => `i${Date.now().toString(36)}${(counter++).toString(36)}`;

export function makeWeapon(type: WeaponType, tier: Tier = 1, rarity: Rarity = 'common', specials: Special[] = [], quality = 50): WeaponItem {
  return { id: newId(), cat: 'weapon', type, tier, rarity, specials, quality };
}
export function makeUpgrade(type: UpgradeType, tier: Tier = 1, rarity: Rarity = 'common', durability?: number): UpgradeItem {
  return { id: newId(), cat: 'upgrade', type, tier, rarity, ...(type === 'plate' ? { durability: durability ?? 1 } : {}) };
}

const WEAPON_WEIGHTS: [WeaponType, number][] = [
  ['basic', 30],
  ['spread', 25],
  ['pierce', 22],
  ['nova', 15],
  ['homing', 8], // najrzadsza
];
const UPGRADE_WEIGHTS: [UpgradeType, number][] = [
  ['medkit', 25],
  ['plate', 20],
  ['charge', 12],
  ['cashSensor', 12],
  ['radar', 12],
  ['entryShield', 12],
  ['raritySensor', 7],
];

function weighted<T>(rng: Rng, items: [T, number][]): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let x = rng() * total;
  for (const [v, w] of items) {
    if ((x -= w) < 0) return v;
  }
  return items[items.length - 1][0];
}

export type RollContext = {
  /** Ograniczenie puli (podrozdział 1: tylko broń podstawowa i rozpryskowa, med-kit i płyta). */
  weapons?: WeaponType[];
  upgrades?: UpgradeType[];
  /** Numer podrozdziału / mapy (1 = pierwsza). P2 i P3 wypadają dopiero później. */
  subchapter: number;
  /** Postęp na mapie 0–1. */
  depthFrac: number;
  rarityBonus: number;
};

export function rollTier(rng: Rng, c: RollContext): Tier {
  const p3 = Math.max(0, 0.08 * (c.subchapter - 2));
  const p2 = Math.min(0.6, 0.15 * (c.subchapter - 1) + 0.06 * c.depthFrac);
  const x = rng();
  if (x < p3) return 3;
  if (x < p3 + p2) return 2;
  return 1;
}

export function rollRarity(rng: Rng, bonus: number): Rarity {
  const x = rng();
  if (x < 0.02 * (1 + bonus * 5)) return 'unique';
  if (x < 0.14 * (1 + bonus * 3)) return 'rare';
  return 'common';
}

export function rollItem(rng: Rng, c: RollContext): Item {
  const tier = rollTier(rng, c);
  const rarity = rollRarity(rng, c.rarityBonus);
  if (rng() < 0.6) {
    const type = weighted(rng, c.weapons ? WEAPON_WEIGHTS.filter(([t]) => c.weapons!.includes(t)) : WEAPON_WEIGHTS);
    const pool = [...SPECIALS_BY_WEAPON[type]];
    const n = rarity === 'unique' ? 2 : rarity === 'rare' ? 1 : 0;
    const specials: Special[] = [];
    for (let i = 0; i < n && pool.length; i++) specials.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    // Dwa przeciwne tryby celowania się wykluczają.
    if (specials.includes('targetWeakest') && specials.includes('targetStrongest')) specials.pop();
    // Jakość losowa 0–100 (równomiernie): znalezione bronie tego samego typu różnią się mocą.
    return makeWeapon(type, tier, rarity, specials, Math.round(rng() * 100));
  }
  const type = weighted(rng, c.upgrades ? UPGRADE_WEIGHTS.filter(([t]) => c.upgrades!.includes(t)) : UPGRADE_WEIGHTS);
  // Znaleziona płyta bywa uszkodzona.
  const durability = type === 'plate' && rng() < 0.35 ? round1(0.4 + rng() * 0.5) : 1;
  return makeUpgrade(type, tier, rarity, durability);
}

/** Pula łupu w podrozdziale 1 (założenia §7). */
export const SUB1_POOL = { weapons: ['basic', 'spread'] as WeaponType[], upgrades: ['medkit', 'plate'] as UpgradeType[] };

/** Szansa na przedmiot po wyczyszczeniu pokoju (cel = pewny łup). */
export const LOOT_CHANCE = 0.35;

const round1 = (v: number) => Math.round(v * 10) / 10;
