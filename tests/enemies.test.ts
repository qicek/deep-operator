import { describe, expect, it } from 'vitest';
import { hitEnemy, onContact, spawnEnemy, stepEnemy } from '../src/logic/enemies';
import { vdist } from '../src/logic/types';

const player = { x: 0, y: 0 };

describe('Spawacz', () => {
  it('podchodzi, ale nie bliżej niż 3,5 pola', () => {
    let e = spawnEnemy('welder', { x: 10, y: 0 });
    for (let i = 0; i < 400; i++) e = stepEnemy(e, player, 16).e;
    expect(vdist(e.pos, player)).toBeCloseTo(3.5, 1);
  });

  it('strzela co 1,8 s w stronę gracza (6 obr., 5 pól/s)', () => {
    let e = { ...spawnEnemy('welder', { x: 5, y: 0 }), fireCd: 0 };
    const shots = [];
    for (let t = 0; t < 3000; t += 10) {
      const r = stepEnemy(e, player, 10);
      e = r.e;
      if (r.shot) shots.push(r.shot);
    }
    expect(shots).toHaveLength(2);
    expect(shots[0]).toEqual({ dir: { x: -1, y: 0 }, speed: 5, damage: 6 });
  });
});

describe('Skrobak', () => {
  it('stoi, dopóki go nie trafisz, potem biegnie 4 pola/s', () => {
    let e = spawnEnemy('scraper', { x: 10, y: 0 });
    e = stepEnemy(e, player, 1000).e;
    expect(e.pos.x).toBe(10);
    e = hitEnemy(e, 5);
    expect(e.hp).toBe(10);
    e = stepEnemy(e, player, 1000).e;
    expect(e.pos.x).toBeCloseTo(6);
  });
});

describe('kontakt', () => {
  it('8 obrażeń, najwyżej co 0,5 s; Spawacz (średni) odrzucony o 1 pole', () => {
    const e = spawnEnemy('welder', { x: 0.5, y: 0 });
    const a = onContact(e, player, 1000);
    expect(a.damage).toBe(8);
    // Odrzut jest płynny: po 200 ms wróg jest 1 pole dalej.
    let k = a.e;
    for (let t = 1000; t < 1200; t += 10) k = stepEnemy(k, player, 10, t).e;
    expect(k.pos.x).toBeCloseTo(1.5);
    expect(onContact(a.e, player, 1200).damage).toBe(0);
    expect(onContact(a.e, player, 1500).damage).toBe(8);
  });

  it('Skrobak (lekki) odrzucony o 2 pola i wybucha przy 3. uderzeniu', () => {
    let e = spawnEnemy('scraper', { x: 0.5, y: 0 });
    const a = onContact(e, player, 1000);
    let k = a.e;
    for (let t = 1000; t < 1200; t += 10) k = stepEnemy(k, player, 10, t).e;
    expect(k.pos.x).toBeCloseTo(2.5);
    e = onContact(a.e, player, 2000).e;
    const c = onContact(e, player, 3000);
    expect(c.exploded).toBe(true);
    expect(c.damage).toBe(14);
    expect(c.e.hp).toBe(0);
  });

  it('pierwsze roboty są mniejsze od drona', () => {
    expect(spawnEnemy('welder', player).radius).toBeLessThan(0.4);
    expect(spawnEnemy('scraper', player).radius).toBeLessThan(spawnEnemy('welder', player).radius);
  });
});
