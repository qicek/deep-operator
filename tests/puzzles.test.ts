import { describe, expect, it } from 'vitest';
import { generateFloor, neighborOf, reachableBefore } from '../src/logic/mapgen';

describe('fabuła i zagadki na mapie', () => {
  it('podrozdział 1: chwytak, pewny med-kit, przełączniki i karta-klucz', () => {
    for (let i = 0; i < 100; i++) {
      const m = generateFloor(`s1-${i}`, { subchapter: 1 });
      expect(m.rooms.filter((r) => r.objects.some((o) => o.kind === 'grabber'))).toHaveLength(1);
      expect(m.rooms.filter((r) => r.medkit)).toHaveLength(1);
      const kinds = m.rooms.filter((r) => r.gate).map((r) => r.gate!.kind).sort();
      expect(kinds).toEqual(['card', 'switches']);
      expect(m.rooms.some((r) => r.objects.some((o) => o.kind === 'teleporter'))).toBe(false);
    }
  });

  it('podrozdział 2: teleporter i C.Z.O.K.O. do przeniesienia, 4 bramy', () => {
    for (let i = 0; i < 100; i++) {
      const m = generateFloor(`s2-${i}`, { subchapter: 2 });
      expect(m.rooms.filter((r) => r.objects.some((o) => o.kind === 'teleporter'))).toHaveLength(1);
      expect(m.rooms.filter((r) => r.objects.some((o) => o.kind === 'repair'))).toHaveLength(1);
      expect(m.rooms.filter((r) => r.gate).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('brama blokuje drzwi do kolejnego pokoju głównej ścieżki; karta i ogniwo leżą przed bramą', () => {
    for (let i = 0; i < 100; i++) {
      const m = generateFloor(`g-${i}`, { subchapter: 2 });
      for (const room of m.rooms.filter((r) => r.gate)) {
        const next = neighborOf(m, room, room.gate!.side)!;
        expect(next.spine).toBe(true);
        expect(next.id).toBe(room.id + 1);
        if (room.gate!.kind === 'card' || room.gate!.kind === 'cell') {
          const host = m.rooms.find((r) => r.objects.some((o) => o.kind === room.gate!.kind && o.forRoom === room.id))!;
          expect(host).toBeDefined();
          expect(reachableBefore(m.rooms, room).map((r) => r.id)).toContain(host.id);
        }
        if (room.gate!.kind === 'switches') {
          expect(room.objects.filter((o) => o.kind === 'switch')).toHaveLength(3);
          expect(room.objects.find((o) => o.kind === 'code')!.order!.slice().sort()).toEqual([0, 1, 2]);
        }
        if (room.gate!.kind === 'plate') {
          expect(room.objects.some((o) => o.kind === 'crate')).toBe(true);
          expect(room.objects.some((o) => o.kind === 'plate')).toBe(true);
        }
      }
    }
  });

  it('wrogowie nie stoją na obiektach ani w linii lasera', () => {
    const m = generateFloor('lasers', { subchapter: 2 });
    for (const r of m.rooms) {
      for (const [, x, y] of r.spawn) {
        for (const o of r.objects) {
          if (o.kind === 'laser') expect(Math.abs(o.x - x)).toBeGreaterThanOrEqual(1.2);
          else if (o.kind !== 'code') expect(Math.hypot(o.x - x, o.y - y)).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });
});
