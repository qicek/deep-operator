import { describe, expect, it } from 'vitest';
import { generateFloor } from '../src/logic/mapgen';

describe('generateFloor — 200 ziaren', () => {
  it('zawsze 3 pady (nie wcześniej niż 4. pokój) i cel po co najmniej 70% pokoi', () => {
    let junctionPads = 0;
    for (let i = 0; i < 200; i++) {
      const m = generateFloor(`seed-${i}`);
      const pads = m.rooms.filter((r) => r.pad);
      expect(pads).toHaveLength(3);
      expect(pads.every((r) => r.depth >= 4)).toBe(true);
      expect(m.rooms.filter((r) => r.goal)).toHaveLength(1);
      expect(m.rooms[m.goalId].depth + 1).toBeGreaterThanOrEqual(18);
      junctionPads += pads.filter((r) => Object.values(r.doors).filter(Boolean).length >= 3).length;
    }
    // Większość padów stoi na skrzyżowaniach.
    expect(junctionPads).toBeGreaterThan(300);
  });
});

describe('rozstawienie padów', () => {
  it('w większości map pady są co najmniej 3 pola od siebie', () => {
    let ok = 0;
    for (let i = 0; i < 200; i++) {
      const pads = generateFloor(`seed-${i}`).rooms.filter((r) => r.pad);
      const spread = pads.every((a) => pads.every((b) => a === b || Math.abs(a.gx - b.gx) + Math.abs(a.gy - b.gy) >= 3));
      if (spread) ok++;
    }
    expect(ok).toBeGreaterThan(150);
  });
});
