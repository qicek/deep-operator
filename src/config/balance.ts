// Wartości startowe z założeń v0.9, §10. Do strojenia w testach.
// Jednostki: odległość w polach, czas w ms, prędkość w polach/s.

export const ROOM_COLS = 19;
export const ROOM_ROWS = 10;
export const WALL = 0.75; // grubość ściany w polach
export const DOOR_WIDTH = 2;

/** Statystyka 1–5 -> wartość. Indeks 0 nieużywany. */
export const ARMOR_BY_STAT = [0, 80, 100, 150, 200, 250];
export const SHIELD_BY_STAT = [0, 60, 80, 100, 120, 150];
export const SPEED_BY_STAT = [0, 2, 2.75, 3.5, 4.25, 5];

export type DroneStats = { P: number; T: number; Pr: number; O: number; Z: number };
export const DRONES: Record<'scout' | 'colossus' | 'tinker', DroneStats> = {
  scout: { P: 2, T: 3, Pr: 5, O: 2, Z: 3 },
  colossus: { P: 5, T: 3, Pr: 1, O: 5, Z: 3 },
  tinker: { P: 2, T: 4, Pr: 3, O: 2, Z: 5 },
};

export const DRONE_RADIUS = 0.4;

export const BASIC_WEAPON = { damage: 5, rate: 4, speed: 12 };

/** Waga wroga: decyduje o odrzucie, zamrożeniu i spowolnieniu. */
export type Weight = 'L' | 'S' | 'C';
/** Odrzut po kontakcie z dronem (w polach) zależny od wagi. */
export const KNOCKBACK_BY_WEIGHT: Record<Weight, number> = { L: 2, S: 1, C: 0.5 };

// Pierwsze roboty AI są mniejsze od drona (promień drona 0,4 pola).
export const WELDER = {
  weight: 'S' as Weight,
  hp: 20,
  speed: 2,
  range: 7,
  fireEveryMs: 1800,
  shotDamage: 6,
  shotSpeed: 5,
  radius: 0.3,
};

export const SCRAPER = {
  weight: 'L' as Weight,
  hp: 15,
  speed: 4,
  radius: 0.22,
  /** Przy którym uderzeniu w drona Skrobak wybucha. */
  explodeOnContact: 3,
  explosionDamage: 14,
};

/** Gotówka wypadająca z wroga (zbierana automatycznie po wyczyszczeniu pokoju). */
export const CASH_DROP = { welder: 10, scraper: 6 };

export const CONTACT_DAMAGE = 8;
export const CONTACT_COOLDOWN_MS = 500;
