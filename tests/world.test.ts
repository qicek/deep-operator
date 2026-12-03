import { describe, expect, it } from 'vitest';
import { generateFloor, INSTALL_SPOT, neighborOf } from '../src/logic/mapgen';
import { breakBox, carrySpeed, codeFor, drop, emptyWorld, gateOn, grab, objectsIn, touch } from '../src/logic/world';

const m1 = generateFloor('world-1', { subchapter: 1 });
const m2 = generateFloor('world-2', { subchapter: 2 });
const roomWith = (m: typeof m1, kind: string) => m.rooms.find((r) => r.objects.some((o) => o.kind === kind))!;

describe('świat: chwytak, maszyny, zagadki', () => {
  it('dotknięcie chwytaka odblokowuje go i znika z pokoju', () => {
    const r = roomWith(m1, 'grabber');
    const o = objectsIn(m1, emptyWorld(), r.id).find((x) => x.obj.kind === 'grabber')!;
    const { w, ev } = touch(m1, emptyWorld(), r.id, o);
    expect(ev).toEqual({ kind: 'grabber' });
    expect(w.story.grabber).toBe(true);
    expect(objectsIn(m1, w, r.id).some((x) => x.obj.kind === 'grabber')).toBe(false);
  });

  it('karta-klucz otwiera bramę', () => {
    const gateRoom = m1.rooms.find((r) => r.gate?.kind === 'card')!;
    const next = neighborOf(m1, gateRoom, gateRoom.gate!.side)!;
    let w = emptyWorld();
    expect(gateOn(m1, w, gateRoom.id, gateRoom.gate!.side, next.id)).toBe('card');
    // Z drugiej strony te same drzwi też są zamknięte.
    const back = (Object.keys(next.doors) as ('n' | 'e' | 's' | 'w')[]).find((s) => neighborOf(m1, next, s)?.id === gateRoom.id)!;
    expect(gateOn(m1, w, next.id, back, gateRoom.id)).toBe('card');
    const host = m1.rooms.find((r) => r.objects.some((o) => o.kind === 'card'))!;
    const card = objectsIn(m1, w, host.id).find((x) => x.obj.kind === 'card')!;
    w = touch(m1, w, host.id, card).w;
    expect(gateOn(m1, w, gateRoom.id, gateRoom.gate!.side, next.id)).toBeNull();
  });

  it('przełączniki: zła kolejność zeruje, dobra rozwiązuje', () => {
    const room = m1.rooms.find((r) => r.gate?.kind === 'switches')!;
    const order = codeFor(m1, room.id)!.order!;
    const sw = (sym: number) => objectsIn(m1, w, room.id).find((x) => x.obj.kind === 'switch' && x.obj.symbol === sym)!;
    let w = emptyWorld();
    let r = touch(m1, w, room.id, sw(order[1]));
    expect(r.ev).toEqual({ kind: 'switch-wrong', spawn: 0 });
    w = r.w;
    for (const sym of order) {
      r = touch(m1, w, room.id, sw(sym));
      w = r.w;
    }
    expect(r.ev).toEqual({ kind: 'solved', gateRoom: room.id });
    expect(w.solved).toContain(room.id);
  });

  it('teleporter niesiony do startu instaluje się; maszyny spowalniają drona', () => {
    const r = roomWith(m2, 'teleporter');
    let w = { ...emptyWorld(), story: { grabber: true, teleporter: false, repair: false } };
    const t = objectsIn(m2, w, r.id).find((x) => x.obj.kind === 'teleporter')!;
    w = grab(w, t);
    expect(w.carried).toBe(t.key);
    expect(carrySpeed(m2, w)).toBeLessThan(1);
    expect(objectsIn(m2, w, r.id).some((x) => x.key === t.key)).toBe(false);
    const spot = INSTALL_SPOT.teleporter;
    const d = drop(m2, w, m2.startId, spot.x + 1, spot.y);
    expect(d.ev).toEqual({ kind: 'installed', machine: 'teleporter' });
    expect(d.w.story.teleporter).toBe(true);
    expect(objectsIn(m2, d.w, m2.startId).some((x) => x.key === t.key)).toBe(false);
  });

  it('skrzynia na płycie i ogniwo w gnieździe rozwiązują bramy', () => {
    const plateRoom = m2.rooms.find((r) => r.gate?.kind === 'plate')!;
    let w = emptyWorld();
    const crate = objectsIn(m2, w, plateRoom.id).find((x) => x.obj.kind === 'crate')!;
    const plate = plateRoom.objects.find((o) => o.kind === 'plate')!;
    w = grab(w, crate);
    let d = drop(m2, w, plateRoom.id, plate.x + 0.3, plate.y);
    expect(d.ev).toEqual({ kind: 'solved', gateRoom: plateRoom.id });

    const cellGate = m2.rooms.find((r) => r.gate?.kind === 'cell');
    if (cellGate) {
      const host = m2.rooms.find((r) => r.objects.some((o) => o.kind === 'cell'))!;
      w = grab(d.w, objectsIn(m2, d.w, host.id).find((x) => x.obj.kind === 'cell')!);
      const socket = cellGate.objects.find((o) => o.kind === 'socket')!;
      d = drop(m2, w, cellGate.id, socket.x, socket.y);
      expect(d.ev).toEqual({ kind: 'solved', gateRoom: cellGate.id });
    }
  });
});

describe('skrzynie', () => {
  it('rozbita skrzynia znika z pokoju', () => {
    const r = m2.rooms.find((x) => x.objects.some((o) => o.kind === 'box'))!;
    const box = objectsIn(m2, emptyWorld(), r.id).find((x) => x.obj.kind === 'box')!;
    const w = breakBox(emptyWorld(), box.key);
    expect(objectsIn(m2, w, r.id).some((x) => x.key === box.key)).toBe(false);
  });

  it('zła kolejność przy 4 przełącznikach wypuszcza wroga', () => {
    const room = m2.rooms.find((r) => r.gate?.kind === 'switches')!;
    const order = codeFor(m2, room.id)!.order!;
    const wrong = objectsIn(m2, emptyWorld(), room.id).find((x) => x.obj.kind === 'switch' && x.obj.symbol === order[1])!;
    expect(touch(m2, emptyWorld(), room.id, wrong).ev).toEqual({ kind: 'switch-wrong', spawn: 1 });
  });
});
