import { CONTACT_COOLDOWN_MS, CONTACT_DAMAGE, KNOCKBACK_BY_WEIGHT, SCRAPER, WELDER, type Weight } from '../config/balance';
import type { Vec } from './types';
import { vdist, vnorm, vsub } from './types';
export type Shot = { dir: Vec; speed: number; damage: number };

export type EnemyKind = 'welder' | 'scraper';
let uidCounter = 1;

export type Enemy = {
  /** Stały identyfikator (pocisk przebijający / pierścień trafia wroga tylko raz). */
  uid: number;
  kind: EnemyKind;
  weight: Weight;
  hp: number;
  maxHp: number;
  /** Liczba uderzeń w drona (Skrobak wybucha przy 3.). */
  contacts: number;
  /** Zamrożenie / spowolnienie (efekty broni). */
  frozenUntil: number;
  slowUntil: number;
  /** Płynny odrzut: prędkość i czas trwania. */
  knock: { vx: number; vy: number; until: number } | null;
  pos: Vec;
  radius: number;
  aggro: boolean;
  fireCd: number;
  contactReadyAt: number;
};

export function spawnEnemy(kind: EnemyKind, pos: Vec): Enemy {
  const base = kind === 'welder' ? WELDER : SCRAPER;
  return {
    uid: uidCounter++,
    kind,
    weight: base.weight,
    hp: base.hp,
    maxHp: base.hp,
    contacts: 0,
    frozenUntil: 0,
    slowUntil: 0,
    knock: null,
    pos: { ...pos },
    radius: base.radius,
    // Spawacz atakuje od razu; Skrobak jest pasywny, dopóki go nie trafisz.
    aggro: kind === 'welder',
    fireCd: kind === 'welder' ? WELDER.fireEveryMs * (0.5 + Math.random() * 0.5) : 0,
    contactReadyAt: 0,
  };
}

/** Jeden krok SI (wariant I). Zwraca nowy stan i ewentualny strzał. */
export function stepEnemy(e: Enemy, player: Vec, dtMs: number, nowMs = 0): { e: Enemy; shot?: Shot } {
  const next = { ...e, pos: { ...e.pos } };
  // W trakcie odrzutu wróg leci płynnie, bez własnego ruchu.
  if (e.knock && nowMs < e.knock.until) {
    next.pos.x += (e.knock.vx * dtMs) / 1000;
    next.pos.y += (e.knock.vy * dtMs) / 1000;
    return { e: next };
  }
  if (e.knock) next.knock = null;
  if (nowMs < e.frozenUntil) return { e: next };
  const dist = vdist(e.pos, player);
  const dir = vnorm(vsub(player, e.pos));
  const dt = (dtMs / 1000) * (nowMs < e.slowUntil ? 0.5 : 1);

  if (e.kind === 'welder') {
    // Strzelający wróg nie podchodzi bliżej niż na połowę zasięgu strzału.
    const keep = WELDER.range / 2;
    if (dist > keep) {
      const stepLen = Math.min(WELDER.speed * dt, dist - keep);
      next.pos.x += dir.x * stepLen;
      next.pos.y += dir.y * stepLen;
    }
    next.fireCd -= dtMs;
    if (next.fireCd <= 0 && dist <= WELDER.range) {
      next.fireCd = WELDER.fireEveryMs;
      return { e: next, shot: { dir, speed: WELDER.shotSpeed, damage: WELDER.shotDamage } };
    }
    if (next.fireCd < 0) next.fireCd = 0;
    return { e: next };
  }

  if (e.aggro) {
    next.pos.x += dir.x * SCRAPER.speed * dt;
    next.pos.y += dir.y * SCRAPER.speed * dt;
  }
  return { e: next };
}

export function hitEnemy(e: Enemy, dmg: number): Enemy {
  return { ...e, hp: e.hp - dmg, aggro: true };
}

export const KNOCK_MS = 200;

/** Odrzut wroga od punktu `from` o `dist` pól — płynnie, w ciągu KNOCK_MS. */
export function pushAway(e: Enemy, from: Vec, dist: number, nowMs = 0): Enemy {
  const away = vnorm(vsub(e.pos, from));
  const dir = away.x === 0 && away.y === 0 ? { x: 1, y: 0 } : away;
  const v = (dist * 1000) / KNOCK_MS;
  return { ...e, knock: { vx: dir.x * v, vy: dir.y * v, until: nowMs + KNOCK_MS } };
}

/**
 * Kontakt z dronem: obrażenia nie częściej niż co 0,5 s, odrzut zależny od wagi
 * (lekki 2 pola, średni 1, ciężki 0,5). Skrobak przy 3. uderzeniu wybucha.
 */
export function onContact(e: Enemy, player: Vec, nowMs: number): { e: Enemy; damage: number; exploded: boolean } {
  if (nowMs < e.contactReadyAt) return { e, damage: 0, exploded: false };
  const contacts = e.contacts + 1;
  if (e.kind === 'scraper' && contacts >= SCRAPER.explodeOnContact) {
    return { e: { ...e, contacts, hp: 0 }, damage: SCRAPER.explosionDamage, exploded: true };
  }
  const pushed = pushAway(e, player, KNOCKBACK_BY_WEIGHT[e.weight], nowMs);
  return {
    e: { ...pushed, contacts, aggro: true, contactReadyAt: nowMs + CONTACT_COOLDOWN_MS },
    damage: CONTACT_DAMAGE,
    exploded: false,
  };
}
