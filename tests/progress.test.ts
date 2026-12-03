import { describe, expect, it } from 'vitest';
import { generateFloor } from '../src/logic/mapgen';
import { canTeleport, enterRoom, newRun, onDeath, onRoomCleared, xpToNext } from '../src/logic/progress';
import { clearRun, loadRun, saveRun } from '../src/logic/save';

const map = generateFloor('test-map');

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe('postęp', () => {
  it('krzywa EXP: 100, potem +15%', () => {
    expect(xpToNext(1)).toBe(100);
    expect(xpToNext(2)).toBe(115);
    expect(xpToNext(3)).toBe(132);
  });

  it('wyczyszczenie pokoju daje EXP (+5 za pokój), gotówkę i awans', () => {
    let s = newRun(map);
    const r = onRoomCleared(s, map, 1, { xp: 100, cash: 30 });
    expect(r.xp).toBe(105);
    expect(r.state.cash).toBe(30);
    expect(r.state.level).toBe(2);
    expect(r.state.xp).toBe(5);
    s = r.state;
    expect(s.cleared).toContain(1);
  });

  it('pad aktywuje się po wyczyszczeniu jego pokoju', () => {
    const pad = map.rooms.find((r) => r.pad)!;
    const r = onRoomCleared(newRun(map), map, pad.id, { xp: 0, cash: 0 });
    expect(r.state.activePads).toEqual([pad.id]);
    expect(canTeleport(r.state, map, pad.id)).toBe(true);
    expect(canTeleport(r.state, map, map.goalId)).toBe(false);
  });

  it('śmierć: −10% gotówki, −1/10 EXP poziomu (nie poniżej 0), 2 pokoje odbite, odrodzenie na najbliższym punkcie', () => {
    let s = newRun(map);
    s = { ...s, cash: 205, xp: 7 };
    const ids = map.rooms.filter((r) => !r.pad && r.id !== 0).slice(0, 3).map((r) => r.id);
    for (const id of ids) s = onRoomCleared(s, map, id, { xp: 0, cash: 0 }).state;
    s = enterRoom(s, ids[2]);
    const d = onDeath(s, map);
    expect(d.cashLost).toBe(20);
    expect(d.state.cash).toBe(185);
    expect(d.xpLost).toBe(Math.min(s.xp, 10));
    expect(d.state.xp).toBeGreaterThanOrEqual(0);
    expect(d.retakenIds).toEqual(ids.slice(1));
    expect(d.state.cleared).not.toContain(ids[2]);
    expect(d.respawnId).toBe(map.startId);
  });

  it('upadek: odbity tylko 1 pokój', () => {
    let s = newRun(map);
    const ids = map.rooms.filter((r) => !r.pad && r.id !== 0).slice(0, 3).map((r) => r.id);
    for (const id of ids) s = onRoomCleared(s, map, id, { xp: 0, cash: 0 }).state;
    expect(onDeath(s, map, 1).retakenIds).toEqual([ids[2]]);
  });

  it('anty-farmienie: odbity pokój po ponownym wyczyszczeniu nie daje nagród', () => {
    let s = newRun(map);
    const id = map.rooms.find((r) => !r.pad && r.id !== 0)!.id;
    s = onRoomCleared(s, map, id, { xp: 20, cash: 20 }).state;
    s = onDeath(s, map).state;
    expect(s.retaken).toContain(id);
    const again = onRoomCleared(s, map, id, { xp: 20, cash: 20 });
    expect(again.xp).toBe(0);
    expect(again.cash).toBe(0);
    expect(again.state.retaken).not.toContain(id);
  });

  it('pady nie są odbijane; odrodzenie na najbliższym aktywnym padzie', () => {
    let s = newRun(map);
    const pad = map.rooms.find((r) => r.pad)!;
    s = onRoomCleared(s, map, pad.id, { xp: 0, cash: 0 }).state;
    s = enterRoom(s, pad.id);
    const d = onDeath(s, map);
    expect(d.retakenIds).not.toContain(pad.id);
    expect(d.respawnId).toBe(pad.id);
  });

  it('zapis i odczyt', () => {
    const store = memStore();
    const s = { ...newRun(map), cash: 42 };
    saveRun(store, s);
    expect(loadRun(store)).toEqual(s);
    clearRun(store);
    expect(loadRun(store)).toBeNull();
    store.setItem('deep-operator/run/v4', '{zepsute');
    expect(loadRun(store)).toBeNull();
  });
});

describe('kolejna mapa i poziom', () => {
  it('ekwipunek, poziom i gotówka przechodzą na kolejną mapę', async () => {
    const { nextRun, damageMult, pickupRadius } = await import('../src/logic/progress');
    const s = { ...newRun(map), cash: 99, level: 4, subchapter: 1 };
    const n = nextRun(generateFloor('next'), s);
    expect(n.subchapter).toBe(2);
    expect(n.cash).toBe(99);
    expect(n.gear).toBe(s.gear);
    expect(damageMult(1)).toBe(1);
    expect(damageMult(11)).toBeCloseTo(1.3);
    expect(pickupRadius(1)).toBe(1);
    expect(pickupRadius(30)).toBe(2);
  });
});
