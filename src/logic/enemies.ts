import { CONTACT_COOLDOWN_MS, CONTACT_DAMAGE, KNOCKBACK, SCRAPER, WELDER } from '../config/balance';
import type { Vec } from './types';
import { vdist, vnorm, vsub } from './types';
import type { Shot } from './weapon';

export type EnemyKind = 'welder' | 'scraper';
export type Enemy = {
  kind: EnemyKind;
  hp: number;
  pos: Vec;
  radius: number;
  aggro: boolean;
  fireCd: number;
  contactReadyAt: number;
};

export function spawnEnemy(kind: EnemyKind, pos: Vec): Enemy {
  const base = kind === 'welder' ? WELDER : SCRAPER;
  return {
    kind,
    hp: base.hp,
    pos: { ...pos },
    radius: base.radius,
    // Spawacz atakuje od razu; Skrobak jest pasywny, dopóki go nie trafisz.
    aggro: kind === 'welder',
    fireCd: kind === 'welder' ? WELDER.fireEveryMs * (0.5 + Math.random() * 0.5) : 0,
    contactReadyAt: 0,
  };
}

/** Jeden krok SI (wariant I). Zwraca nowy stan i ewentualny strzał. */
export function stepEnemy(e: Enemy, player: Vec, dtMs: number): { e: Enemy; shot?: Shot } {
  const next = { ...e, pos: { ...e.pos } };
  const dist = vdist(e.pos, player);
  const dir = vnorm(vsub(player, e.pos));
  const dt = dtMs / 1000;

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

/**
 * Kontakt z dronem: obrażenia nie częściej niż co 0,5 s,
 * wróg odepchnięty o 1 pole od drona.
 */
export function onContact(e: Enemy, player: Vec, nowMs: number): { e: Enemy; damage: number } {
  if (nowMs < e.contactReadyAt) return { e, damage: 0 };
  const away = vnorm(vsub(e.pos, player));
  const dir = away.x === 0 && away.y === 0 ? { x: 1, y: 0 } : away;
  return {
    e: {
      ...e,
      aggro: true,
      contactReadyAt: nowMs + CONTACT_COOLDOWN_MS,
      pos: { x: e.pos.x + dir.x * KNOCKBACK, y: e.pos.y + dir.y * KNOCKBACK },
    },
    damage: CONTACT_DAMAGE,
  };
}
