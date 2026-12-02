import { describe, expect, it } from 'vitest';
import { computeLayout } from '../src/logic/layout';

describe('computeLayout', () => {
  it('telefon 20:9: boczne pasy, pokój na całą wysokość', () => {
    const l = computeLayout(2400, 1080);
    expect(l.mode).toBe('phone');
    expect(l.tile).toBeCloseTo(93.9, 0);
    expect(l.leftPanel!.w).toBeGreaterThanOrEqual(l.tile);
    expect(l.rightPanel!.w).toBeGreaterThanOrEqual(l.tile);
    expect(l.topBar).toBeNull();
    expect(l.room.h).toBeCloseTo(1080);
  });

  it('tablet 16:10: bez bocznych pasów, pas u góry', () => {
    const l = computeLayout(2560, 1600);
    expect(l.mode).toBe('tablet');
    expect(l.leftPanel).toBeNull();
    expect(l.rightPanel).toBeNull();
    expect(l.topBar!.h).toBeGreaterThanOrEqual(120);
    expect(l.room.w).toBeCloseTo(2560);
    expect(l.room.y + l.room.h).toBeCloseTo(1600);
  });

  it('pion: pokój nadal się mieści', () => {
    const l = computeLayout(1080, 2400);
    expect(l.room.w).toBeLessThanOrEqual(1080);
    expect(l.room.y + l.room.h).toBeLessThanOrEqual(2400);
  });

  it('wycięcie aparatu przesuwa lewy pas', () => {
    const l = computeLayout(2400, 1080, { left: 80, right: 0, top: 0, bottom: 0 });
    expect(l.leftPanel!.x).toBe(80);
  });

  it('podłoga ma 19 x 10 pól', () => {
    const l = computeLayout(2400, 1080);
    expect(l.floor.w / l.tile).toBeCloseTo(19);
    expect(l.floor.h / l.tile).toBeCloseTo(10);
  });
});

describe('computeLayout w pikselach CSS', () => {
  it('ten sam telefon w pikselach CSS daje ten sam tryb', () => {
    expect(computeLayout(923, 415).mode).toBe('phone');
  });
});

describe('telefon Karola i węższe ekrany', () => {
  it('2340 x 1080 z wycięciem 105 px: przyciski po bokach, pokój na pełną wysokość', () => {
    const l = computeLayout(2340, 1080, { left: 105, right: 0, top: 0, bottom: 0 });
    expect(l.mode).toBe('phone');
    expect(l.room.h).toBeCloseTo(1080);
    expect(l.leftPanel!.w).toBeGreaterThanOrEqual(l.tile);
  });

  it('18:9 (2160 x 1080): przyciski po bokach, pokój zmniejszony najwyżej o 15%', () => {
    const l = computeLayout(2160, 1080, { left: 80, right: 80, top: 0, bottom: 0 });
    expect(l.mode).toBe('phone');
    expect(l.tile).toBeGreaterThanOrEqual(0.85 * (1080 / 11.5));
  });
});
