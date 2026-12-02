import { describe, expect, it } from 'vitest';
import { BasicWeapon } from '../src/logic/weapon';

describe('BasicWeapon', () => {
  it('bez celowania nie strzela', () => {
    expect(new BasicWeapon().tryFire(0, null)).toBeNull();
  });

  it('4 strzały na sekundę przy trzymanym celowaniu', () => {
    const w = new BasicWeapon();
    let shots = 0;
    for (let t = 0; t < 1000; t += 16) if (w.tryFire(t, { x: 1, y: 0 })) shots++;
    expect(shots).toBe(4);
  });

  it('obrażenia 5 x mnożnik', () => {
    const s = new BasicWeapon(5, 4, 12, 1).tryFire(0, { x: 0, y: -0.5 })!;
    expect(s.damage).toBe(5);
    expect(s.dir).toEqual({ x: 0, y: -1 });
  });
});
