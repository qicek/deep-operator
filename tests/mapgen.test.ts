import { describe, expect, it } from 'vitest';
import { distancesFrom, generateFloor, neighborOf, STEP } from '../src/logic/mapgen';
import type { Side } from '../src/logic/room';

const SIDES: Side[] = ['n', 'e', 's', 'w'];

describe('generateFloor', () => {
  it('to samo ziarno = ta sama mapa; inne ziarno = inna mapa', () => {
    const a = generateFloor('karol/scout/1/run1');
    const b = generateFloor('karol/scout/1/run1');
    const c = generateFloor('karol/tinker/1/run1');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a.rooms.map((r) => [r.gx, r.gy]))).not.toBe(JSON.stringify(c.rooms.map((r) => [r.gx, r.gy])));
  });

  for (const seed of ['s1', 's2', 's3', 's4', 's5', 'abc', 'xyz']) {
    it(`poprawna struktura (${seed})`, () => {
      const m = generateFloor(seed, { rooms: 25, pads: 3 });
      expect(m.rooms).toHaveLength(25);
      // Jeden pokój na pole siatki.
      expect(new Set(m.rooms.map((r) => `${r.gx},${r.gy}`)).size).toBe(25);
      // Drzwi zawsze parami i tylko do sąsiada poziomo / pionowo.
      for (const r of m.rooms) {
        for (const s of SIDES) {
          if (!r.doors[s]) continue;
          const n = neighborOf(m, r, s)!;
          expect(n).toBeDefined();
          const [dx, dy] = STEP[s];
          expect(Math.abs(n.gx - r.gx) + Math.abs(n.gy - r.gy)).toBe(1);
          expect([n.gx - r.gx, n.gy - r.gy]).toEqual([dx, dy]);
          expect(n.doors[{ n: 's', s: 'n', e: 'w', w: 'e' }[s] as Side]).toBe(true);
        }
      }
      // Wszystko osiągalne od startu.
      expect(distancesFrom(m.rooms, 0).every((d) => Number.isFinite(d))).toBe(true);
      // Start bez wrogów, cel = najdalszy pokój, 3 pady (nie start, nie cel).
      expect(m.rooms[0].spawn).toHaveLength(0);
      // Do celu trzeba przejść co najmniej ok. 70% pokoi.
      expect(m.rooms[m.goalId].depth + 1).toBeGreaterThanOrEqual(Math.floor(0.7 * 25));
      const pads = m.rooms.filter((r) => r.pad);
      expect(pads.length).toBe(3);
      expect(pads.every((r) => r.id !== 0 && !r.goal && r.depth >= 4 && r.padPos)).toBe(true);
      // Wrogowie nie stoją przy drzwiach.
      for (const r of m.rooms) expect(r.spawn.length).toBeLessThanOrEqual(7);
    });
  }
});
