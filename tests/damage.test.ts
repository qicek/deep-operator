import { describe, expect, it } from 'vitest';
import { DRONES } from '../src/config/balance';
import { applyDamage, isDestroyed, vitalsFor } from '../src/logic/damage';

describe('damage', () => {
  it('Zwiadowca startuje z pancerzem 100 i tarczą 100', () => {
    const v = vitalsFor(DRONES.scout);
    expect(v.armor).toBe(100);
    expect(v.shield).toBe(100);
  });

  it('płyta → tarcza → pancerz, z przenoszeniem nadwyżki', () => {
    const v = { ...vitalsFor(DRONES.scout), plates: [10, 20] };
    const a = applyDamage(v, 25);
    expect(a.plates).toEqual([5]);
    expect(a.shield).toBe(100);
    const b = applyDamage(a, 50);
    expect(b.plates).toEqual([]);
    expect(b.shield).toBe(55);
    const c = applyDamage(b, 80);
    expect(c.shield).toBe(0);
    expect(c.armor).toBe(75);
  });

  it('nie mutuje wejścia; zniszczenie przy pancerzu 0', () => {
    const v = vitalsFor(DRONES.scout);
    const d = applyDamage(v, 1000);
    expect(v.armor).toBe(100);
    expect(d.armor).toBe(0);
    expect(isDestroyed(d)).toBe(true);
  });
});
