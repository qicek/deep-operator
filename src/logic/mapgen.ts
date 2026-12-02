import { ROOM_COLS, ROOM_ROWS } from '../config/balance';
import type { EnemyKind } from './enemies';
import type { Neighbors, Side } from './room';
import { makeRng, pick, randInt, type Rng } from './rng';

export type MapRoom = {
  id: number;
  gx: number;
  gy: number;
  /** Drzwi do sąsiednich pokoi (połączenia), tylko poziomo i pionowo. */
  doors: Neighbors;
  /** Odległość od startu (liczba przejść). */
  depth: number;
  pad: boolean;
  goal: boolean;
  spawn: [EnemyKind, number, number][];
};

export type FloorMap = { seed: string; rooms: MapRoom[]; startId: number; goalId: number };

export const STEP: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const SIDES: Side[] = ['n', 'e', 's', 'w'];
const OPP: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };

export type GenOptions = { rooms?: number; pads?: number; loops?: number };

/**
 * Losuje mapę podrozdziału: pokoje na siatce, połączone tylko poziomo/pionowo.
 * Ta sama wartość `seed` zawsze daje tę samą mapę.
 */
export function generateFloor(seed: string, opts: GenOptions = {}): FloorMap {
  const count = opts.rooms ?? 25;
  const padCount = opts.pads ?? 3;
  const loopChance = opts.loops ?? 0.12;
  const rng = makeRng(seed);

  const key = (x: number, y: number) => `${x},${y}`;
  const byPos = new Map<string, MapRoom>();
  const rooms: MapRoom[] = [];
  const add = (gx: number, gy: number): MapRoom => {
    const r: MapRoom = {
      id: rooms.length,
      gx,
      gy,
      doors: { n: false, e: false, s: false, w: false },
      depth: 0,
      pad: false,
      goal: false,
      spawn: [],
    };
    rooms.push(r);
    byPos.set(key(gx, gy), r);
    return r;
  };
  const link = (a: MapRoom, side: Side, b: MapRoom) => {
    a.doors[side] = true;
    b.doors[OPP[side]] = true;
  };

  // Drzewo rozrastające się od startu — mapa zawsze spójna.
  add(0, 0);
  while (rooms.length < count) {
    // Preferuj pokoje z małą liczbą drzwi: mapa rośnie w korytarze i odnogi, nie w zbitą kratę.
    const base = pick(rng, rooms.filter((r) => SIDES.filter((s) => r.doors[s]).length < 3));
    const side = pick(rng, SIDES);
    const [dx, dy] = STEP[side];
    const nx = base.gx + dx;
    const ny = base.gy + dy;
    if (byPos.has(key(nx, ny))) continue;
    const room = add(nx, ny);
    link(base, side, room);
  }

  // Kilka pętli: dodatkowe drzwi między sąsiadującymi pokojami.
  for (const r of rooms) {
    for (const side of ['e', 's'] as Side[]) {
      const [dx, dy] = STEP[side];
      const other = byPos.get(key(r.gx + dx, r.gy + dy));
      if (other && !r.doors[side] && rng() < loopChance) link(r, side, other);
    }
  }

  // Odległości od startu (BFS po drzwiach).
  const depth = distancesFrom(rooms, 0);
  rooms.forEach((r) => (r.depth = depth[r.id]));

  // Cel = najdalszy pokój; pady rozłożone po drodze (ok. 1/4, 2/4, 3/4 głębokości).
  const maxDepth = Math.max(...depth);
  const goal = rooms.reduce((a, b) => (b.depth > a.depth ? b : a));
  goal.goal = true;
  for (let i = 1; i <= padCount; i++) {
    const target = Math.round((maxDepth * i) / (padCount + 1));
    // Pady rozstawione: nie bliżej niż 3 pola mapy od innego padu (jeśli się da).
    const pads = rooms.filter((r) => r.pad);
    const spread = (r: MapRoom) => pads.every((p) => Math.abs(p.gx - r.gx) + Math.abs(p.gy - r.gy) >= 3);
    const free = rooms.filter((r) => !r.pad && !r.goal && r.id !== 0);
    const nearAll = free.filter((r) => Math.abs(r.depth - target) <= 1);
    const near = nearAll.filter(spread).length ? nearAll.filter(spread) : nearAll;
    const chosen = near.length
      ? pick(rng, near)
      : free.reduce((a, b) => (Math.abs(b.depth - target) < Math.abs(a.depth - target) ? b : a), free[0]);
    if (chosen) chosen.pad = true;
  }

  // Wrogowie: więcej w dalszych pokojach.
  for (const r of rooms) {
    if (r.id === 0) continue;
    r.spawn = spawnFor(rng, r, maxDepth);
  }

  return { seed, rooms, startId: 0, goalId: goal.id };
}

function spawnFor(rng: Rng, r: MapRoom, maxDepth: number): [EnemyKind, number, number][] {
  const n = Math.min(6, 2 + Math.floor((r.depth / Math.max(1, maxDepth)) * 4) + (r.goal ? 1 : 0));
  const out: [EnemyKind, number, number][] = [];
  // Punkty wejścia (drzwi) — wrogowie nie stoją tuż przy nich.
  const entries = (Object.keys(r.doors) as Side[])
    .filter((s) => r.doors[s])
    .map((s) => doorPoint(s));
  let guard = 0;
  while (out.length < n && guard++ < 200) {
    const x = randInt(rng, 20, (ROOM_COLS - 2) * 10) / 10;
    const y = randInt(rng, 15, (ROOM_ROWS - 1.5) * 10) / 10;
    if (entries.some((p) => Math.hypot(p.x - x, p.y - y) < 4)) continue;
    if (out.some(([, ox, oy]) => Math.hypot(ox - x, oy - y) < 1.5)) continue;
    out.push([rng() < 0.6 ? 'welder' : 'scraper', x, y]);
  }
  return out;
}

export function doorPoint(s: Side) {
  return {
    n: { x: ROOM_COLS / 2, y: 0 },
    s: { x: ROOM_COLS / 2, y: ROOM_ROWS },
    w: { x: 0, y: ROOM_ROWS / 2 },
    e: { x: ROOM_COLS, y: ROOM_ROWS / 2 },
  }[s];
}

/** Sąsiad za drzwiami po danej stronie. */
export function neighborOf(map: FloorMap, room: MapRoom, side: Side): MapRoom | undefined {
  if (!room.doors[side]) return undefined;
  const [dx, dy] = STEP[side];
  return map.rooms.find((r) => r.gx === room.gx + dx && r.gy === room.gy + dy);
}

/** Odległości (liczba przejść) od pokoju `fromId` do wszystkich pokoi. */
export function distancesFrom(rooms: MapRoom[], fromId: number): number[] {
  const pos = new Map(rooms.map((r) => [`${r.gx},${r.gy}`, r]));
  const dist = rooms.map(() => Infinity);
  dist[fromId] = 0;
  const queue = [rooms[fromId]];
  while (queue.length) {
    const r = queue.shift()!;
    for (const s of SIDES) {
      if (!r.doors[s]) continue;
      const [dx, dy] = STEP[s];
      const n = pos.get(`${r.gx + dx},${r.gy + dy}`);
      if (n && dist[n.id] === Infinity) {
        dist[n.id] = dist[r.id] + 1;
        queue.push(n);
      }
    }
  }
  return dist;
}
