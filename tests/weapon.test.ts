import { describe, expect, it } from 'vitest';
import { Gun } from '../src/logic/guns';
import { makeWeapon } from '../src/logic/items';

const shotsIn1s = (g: Gun) => {
  let n = 0;
  for (let t = 0; t < 1000; t += 10) if (g.fire(t, { x: 1, y: 0 }).length) n++;
  return n;
};

describe('Gun', () => {
  it('bez celowania nie strzela', () => {
    expect(new Gun(makeWeapon('basic')).fire(0, null)).toEqual([]);
  });

  it('szybkostrzelność P1: podstawowa 4/s, przebijająca 2/s, rozpryskowa 1,5/s', () => {
    expect(shotsIn1s(new Gun(makeWeapon('basic')))).toBe(4);
    expect(shotsIn1s(new Gun(makeWeapon('pierce')))).toBe(2);
    expect(shotsIn1s(new Gun(makeWeapon('spread')))).toBe(2); // strzały w 0 ms i 667 ms
  });

  it('rozpryskowa: 5 odłamków w stożku 40°, zasięg 6', () => {
    const p = new Gun(makeWeapon('spread')).fire(0, { x: 1, y: 0 });
    expect(p).toHaveLength(5);
    const angles = p.map((s) => (Math.atan2(s.dir.y, s.dir.x) * 180) / Math.PI);
    expect(Math.min(...angles)).toBeCloseTo(-20);
    expect(Math.max(...angles)).toBeCloseTo(20);
    expect(p[0].range).toBe(6);
  });

  it('przebijająca: przebicia wg P, spadek 70% albo bez spadku', () => {
    expect(new Gun(makeWeapon('pierce', 2)).fire(0, { x: 1, y: 0 })[0]).toMatchObject({ pierces: 2, falloff: 0.7 });
    expect(new Gun(makeWeapon('pierce', 1, 'rare', ['noFalloff'])).fire(0, { x: 1, y: 0 })[0].falloff).toBe(1);
  });

  it('podwójny strzał co 5. pocisk', () => {
    const g = new Gun(makeWeapon('basic', 1, 'rare', ['doubleShot']));
    const counts = [0, 250, 500, 750, 1000].map((t) => g.fire(t, { x: 1, y: 0 }).length);
    expect(counts).toEqual([1, 1, 1, 1, 2]);
  });

  it('odśrodkowa: pierścień o zasięgu wg P; samonaprowadzająca: pocisk lub salwa', () => {
    expect(new Gun(makeWeapon('nova', 3)).fire(0, { x: 0, y: 1 })[0]).toMatchObject({ kind: 'ring', range: 4 });
    expect(new Gun(makeWeapon('homing')).fire(0, { x: 0, y: 1 })).toHaveLength(1);
    expect(new Gun(makeWeapon('homing', 1, 'rare', ['doubleSalvo'])).fire(0, { x: 0, y: 1 })).toHaveLength(2);
  });
});
