import { describe, expect, it } from 'vitest';
import { buildRoom } from '../src/logic/room';
import type { Rect } from '../src/logic/types';

const none = { n: false, e: false, s: false, w: false };
const area = (rs: Rect[]) => rs.reduce((a, r) => a + r.w * r.h, 0);

describe('buildRoom', () => {
  it('bez sąsiadów: brak drzwi, pełny obwód ścian', () => {
    const r = buildRoom(none);
    expect(r.doors).toHaveLength(0);
    // 2 x (20.5 x 0.75) + 2 x (0.75 x 10)
    expect(area(r.walls)).toBeCloseTo(2 * 20.5 * 0.75 + 2 * 0.75 * 10);
  });

  it('drzwi na górze na środku boku', () => {
    const r = buildRoom({ ...none, n: true });
    expect(r.doors).toEqual([{ side: 'n', center: 9.5, width: 2 }]);
  });

  it('drzwi z prawej na środku boku', () => {
    const r = buildRoom({ ...none, e: true });
    expect(r.doors).toEqual([{ side: 'e', center: 5, width: 2 }]);
  });

  it('w ścianie jest przerwa dokładnie na drzwi (2 pola)', () => {
    const full = area(buildRoom(none).walls);
    const withDoors = area(buildRoom({ n: true, e: true, s: true, w: true }).walls);
    expect(full - withDoors).toBeCloseTo(4 * 2 * 0.75);
  });
});
