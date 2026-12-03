// Stan obiektów w pokojach: chwytak, przenoszenie, maszyny, zagadki (M4).
import { GRABBABLE, INSTALL_SPOT, OPP_SIDE, type FloorMap, type RoomObject } from './mapgen';
import type { RunState } from './progress';
import type { Side } from './room';

export type Story = { grabber: boolean; teleporter: boolean; repair: boolean };
export type Placed = { room: number; x: number; y: number };
export type WorldState = {
  story: Story;
  /** Rozwiązane bramy (id pokoju z bramą). */
  solved: number[];
  /** Obiekty przeniesione chwytakiem; room = -1: zużyty / zainstalowany. */
  moved: Record<string, Placed>;
  carried: string | null;
  /** Postęp przełączników w pokoju (ile trafionych w dobrej kolejności). */
  switches: Record<number, number>;
  /** Rozbite skrzynie. */
  broken: string[];
  /** Pokazane jednorazowe podpowiedzi (np. grodź końcowa). */
  hints: string[];
};

export const emptyWorld = (): WorldState => ({
  story: { grabber: false, teleporter: false, repair: false },
  solved: [],
  moved: {},
  carried: null,
  switches: {},
  broken: [],
  hints: [],
});

export const objKey = (roomId: number, index: number) => `${roomId}:${index}`;

export type LiveObject = { key: string; obj: RoomObject; x: number; y: number };

/** Obiekty widoczne teraz w pokoju (z uwzględnieniem przeniesionych, zebranych i zainstalowanych). */
export function objectsIn(map: FloorMap, w: WorldState, roomId: number): LiveObject[] {
  const out: LiveObject[] = [];
  map.rooms.forEach((r) =>
    r.objects.forEach((obj, i) => {
      const key = objKey(r.id, i);
      if (key === w.carried) return;
      if (w.broken.includes(key)) return;
      const m = w.moved[key];
      const room = m ? m.room : r.id;
      if (room !== roomId) return;
      if (obj.kind === 'grabber' && w.story.grabber) return;
      if (obj.kind === 'card' && w.solved.includes(obj.forRoom!)) return;
      out.push({ key, obj, x: m ? m.x : obj.x, y: m ? m.y : obj.y });
    }),
  );
  return out;
}

export function findObject(map: FloorMap, key: string): RoomObject {
  const [room, idx] = key.split(':').map(Number);
  return map.rooms[room].objects[idx];
}

/** Czy drzwi po stronie `side` są zablokowane przez nierozwiązaną zagadkę (zwraca jej rodzaj). */
export function gateOn(map: FloorMap, w: WorldState, roomId: number, side: Side, neighborId: number | undefined) {
  const r = map.rooms[roomId];
  if (r.gate && r.gate.side === side && !w.solved.includes(r.id)) return r.gate.kind;
  if (neighborId !== undefined) {
    const n = map.rooms[neighborId];
    if (n.gate && n.gate.side === OPP_SIDE[side] && !w.solved.includes(n.id)) return n.gate.kind;
  }
  return null;
}

const solve = (w: WorldState, roomId: number): WorldState =>
  w.solved.includes(roomId) ? w : { ...w, solved: [...w.solved, roomId] };

export type TouchEvent =
  | { kind: 'grabber' }
  | { kind: 'card'; gateRoom: number }
  | { kind: 'switch-ok'; progress: number }
  | { kind: 'switch-wrong'; spawn: number }
  | { kind: 'solved'; gateRoom: number };

/** Dron dotyka obiektu (przejeżdża po nim). */
export function touch(map: FloorMap, w: WorldState, roomId: number, o: LiveObject): { w: WorldState; ev: TouchEvent | null } {
  if (o.obj.kind === 'grabber') return { w: { ...w, story: { ...w.story, grabber: true } }, ev: { kind: 'grabber' } };
  if (o.obj.kind === 'card') return { w: solve(w, o.obj.forRoom!), ev: { kind: 'card', gateRoom: o.obj.forRoom! } };
  if (o.obj.kind === 'switch') {
    if (w.solved.includes(roomId)) return { w, ev: null };
    const order = codeFor(map, roomId)!.order!;
    const progress = w.switches[roomId] ?? 0;
    if (order[progress] !== o.obj.symbol) {
      // Przełącznik już wciśnięty w tej serii — bez kary.
      if (order.slice(0, progress).includes(o.obj.symbol!)) return { w, ev: null };
      // Od podrozdziału 2 zła kolejność wypuszcza wrogów (więcej przy 5 przełącznikach).
      const spawn = order.length <= 3 ? 0 : order.length === 4 ? 1 : 2;
      return { w: { ...w, switches: { ...w.switches, [roomId]: 0 } }, ev: { kind: 'switch-wrong', spawn } };
    }
    const next = progress + 1;
    const nw = { ...w, switches: { ...w.switches, [roomId]: next } };
    if (next >= order.length) return { w: solve(nw, roomId), ev: { kind: 'solved', gateRoom: roomId } };
    return { w: nw, ev: { kind: 'switch-ok', progress: next } };
  }
  return { w, ev: null };
}

/** Tablica z kolejnością przełączników dla pokoju z bramą (może wisieć w innym pokoju). */
export function codeFor(map: FloorMap, gateRoom: number): RoomObject | undefined {
  for (const r of map.rooms) {
    const c = r.objects.find((o) => o.kind === 'code' && o.forRoom === gateRoom);
    if (c) return c;
  }
  return undefined;
}

export const breakBox = (w: WorldState, key: string): WorldState => (w.broken.includes(key) ? w : { ...w, broken: [...w.broken, key] });

/** Złapanie obiektu chwytakiem. */
export function grab(w: WorldState, o: LiveObject): WorldState {
  if (!GRABBABLE.includes(o.obj.kind) || w.carried) return w;
  return { ...w, carried: o.key };
}

export type DropEvent = { kind: 'installed'; machine: 'teleporter' | 'repair' } | { kind: 'solved'; gateRoom: number } | null;

/** Upuszczenie niesionego obiektu w pokoju `roomId` w punkcie (x, y). */
export function drop(map: FloorMap, w: WorldState, roomId: number, x: number, y: number): { w: WorldState; ev: DropEvent } {
  if (!w.carried) return { w, ev: null };
  const key = w.carried;
  const obj = findObject(map, key);
  let nw: WorldState = { ...w, carried: null, moved: { ...w.moved, [key]: { room: roomId, x, y } } };

  // Maszyny w pokoju startowym: instalacja na stałym miejscu.
  if ((obj.kind === 'teleporter' || obj.kind === 'repair') && roomId === map.startId) {
    const spot = INSTALL_SPOT[obj.kind];
    if (Math.hypot(spot.x - x, spot.y - y) < 3) {
      nw = { ...nw, moved: { ...nw.moved, [key]: { room: -1, x: 0, y: 0 } }, story: { ...nw.story, [obj.kind]: true } };
      return { w: nw, ev: { kind: 'installed', machine: obj.kind } };
    }
  }
  // Ogniwo w gnieździe: brama rozwiązana, ogniwo zostaje w gnieździe.
  if (obj.kind === 'cell') {
    const socket = map.rooms[roomId].objects.find((o) => o.kind === 'socket' && o.forRoom === obj.forRoom);
    if (socket && Math.hypot(socket.x - x, socket.y - y) < 1.5) {
      nw = { ...nw, moved: { ...nw.moved, [key]: { room: roomId, x: socket.x, y: socket.y } } };
      return { w: solve(nw, obj.forRoom!), ev: { kind: 'solved', gateRoom: obj.forRoom! } };
    }
  }
  // Skrzynia na płycie naciskowej.
  if (obj.kind === 'crate') {
    const plate = map.rooms[roomId].objects.find((o) => o.kind === 'plate');
    if (plate && map.rooms[roomId].gate?.kind === 'plate' && Math.hypot(plate.x - x, plate.y - y) < 1) {
      nw = { ...nw, moved: { ...nw.moved, [key]: { room: roomId, x: plate.x, y: plate.y } } };
      return { w: solve(nw, roomId), ev: { kind: 'solved', gateRoom: roomId } };
    }
  }
  return { w: nw, ev: null };
}

/** Po śmierci niesiony obiekt wraca na swoje pierwotne miejsce. */
export function dropOnDeath(w: WorldState): WorldState {
  if (!w.carried) return w;
  const moved = { ...w.moved };
  delete moved[w.carried];
  return { ...w, carried: null, moved };
}

/** Prędkość drona z ładunkiem: maszyny są ciężkie. */
export function carrySpeed(map: FloorMap, w: WorldState): number {
  if (!w.carried) return 1;
  const k = findObject(map, w.carried).kind;
  return k === 'teleporter' || k === 'repair' ? 0.65 : 0.85;
}

/** Wygodny dostęp do świata zapisanego w RunState. */
export const worldOf = (r: RunState): WorldState => r.world;
