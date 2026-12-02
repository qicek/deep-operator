import { describe, expect, it } from 'vitest';
import { generateFloor } from '../src/logic/mapgen';

describe('generateFloor — 200 ziaren', () => {
  it('zawsze 3 pady i cel', () => {
    for (let i = 0; i < 200; i++) {
      const m = generateFloor(`seed-${i}`);
      expect(m.rooms.filter((r) => r.pad)).toHaveLength(3);
      expect(m.rooms.filter((r) => r.goal)).toHaveLength(1);
    }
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
