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
  /** Miejsce padu w pokoju (w polach), gdy `pad`. */
  padPos: { x: number; y: number } | null;
  goal: boolean;
  /** Pokój na głównej ścieżce start → cel. */
  spine: boolean;
  spawn: [EnemyKind, number, number][];
};

export type FloorMap = { seed: string; rooms: MapRoom[]; startId: number; goalId: number };

export const STEP: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const SIDES: Side[] = ['n', 'e', 's', 'w'];
const OPP: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };

export type GenOptions = { rooms?: number; pads?: number; loops?: number; spineShare?: number };

/** Najmniejsza odległość (w pokojach) pierwszego padu od startu. */
export const MIN_PAD_DEPTH = 4;

/**
 * Losuje mapę podrozdziału: pokoje na siatce, połączone tylko poziomo/pionowo.
 * Ta sama wartość `seed` zawsze daje tę samą mapę.
 */
export function generateFloor(seed: string, opts: GenOptions = {}): FloorMap {
  const count = opts.rooms ?? 25;
  const padCount = opts.pads ?? 3;
  const loopChance = opts.loops ?? 0.12;
  // Główna ścieżka obejmuje ok. 75% pokoi — żeby dojść do celu, trzeba je przejść.
  const spineLen = Math.max(2, Math.round(count * (opts.spineShare ?? 0.75)));
  const rng = makeRng(seed);

  const key = (x: number, y: number) => `${x},${y}`;
  let byPos = new Map<string, MapRoom>();
  let rooms: MapRoom[] = [];
  const add = (gx: number, gy: number, spine: boolean): MapRoom => {
    const r: MapRoom = {
      id: rooms.length,
      gx,
      gy,
      doors: { n: false, e: false, s: false, w: false },
      depth: 0,
      pad: false,
      padPos: null,
      goal: false,
      spine,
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

  // 1. Główna ścieżka: błądzenie bez powrotów, które nie dotyka wcześniejszych pokoi ścieżki
  //    (żadnych skrótów). Przy ślepym zaułku zaczynamy od nowa.
  for (let attempt = 0; ; attempt++) {
    rooms = [];
    byPos = new Map();
    let cur = add(0, 0, true);
    let stuck = false;
    while (rooms.length < spineLen) {
      const options = SIDES.filter((s) => {
        const nx = cur.gx + STEP[s][0];
        const ny = cur.gy + STEP[s][1];
        if (byPos.has(key(nx, ny))) return false;
        // Nowy pokój nie może sąsiadować z innym pokojem ścieżki niż bieżący.
        return SIDES.every((t) => {
          const o = byPos.get(key(nx + STEP[t][0], ny + STEP[t][1]));
          return !o || o === cur || attempt > 50;
        });
      });
      if (!options.length) {
        stuck = true;
        break;
      }
      const side = pick(rng, options);
      const next = add(cur.gx + STEP[side][0], cur.gy + STEP[side][1], true);
      link(cur, side, next);
      cur = next;
    }
    if (!stuck) break;
  }
  const goal = rooms[rooms.length - 1];
  goal.goal = true;

  // 2. Odnogi (sekrety, łup) doczepione do ścieżki i do siebie — nie do celu.
  let guard = 0;
  while (rooms.length < count && guard++ < 10000) {
    const bases = rooms.filter((r) => !r.goal && SIDES.filter((s) => r.doors[s]).length < 3);
    const base = pick(rng, bases);
    const side = pick(rng, SIDES);
    const nx = base.gx + STEP[side][0];
    const ny = base.gy + STEP[side][1];
    if (byPos.has(key(nx, ny))) continue;
    link(base, side, add(nx, ny, false));
  }

  // 3. Kilka pętli, ale tylko takich, które nie skracają drogi do celu.
  const goalDepth = () => distancesFrom(rooms, 0)[goal.id];
  const fullDepth = goalDepth();
  for (const r of rooms) {
    for (const side of ['e', 's'] as Side[]) {
      const other = byPos.get(key(r.gx + STEP[side][0], r.gy + STEP[side][1]));
      if (!other || r.doors[side] || r.goal || other.goal || rng() >= loopChance) continue;
      link(r, side, other);
      if (goalDepth() < fullDepth) {
        r.doors[side] = false;
        other.doors[OPP[side]] = false;
      }
    }
  }

  const depth = distancesFrom(rooms, 0);
  rooms.forEach((r) => (r.depth = depth[r.id]));

  // 4. Pady na głównej ścieżce (ok. 1/4, 2/4, 3/4), najchętniej na skrzyżowaniach,
  //    nie wcześniej niż MIN_PAD_DEPTH pokoi od startu i z dala od siebie.
  const spine = rooms.filter((r) => r.spine && !r.goal);
  for (let i = 1; i <= padCount; i++) {
    const target = Math.max(MIN_PAD_DEPTH, Math.round((spineLen * i) / (padCount + 1)));
    const placed = rooms.filter((r) => r.pad);
    const ok = (r: MapRoom) =>
      !r.pad && r.depth >= MIN_PAD_DEPTH && placed.every((p) => Math.abs(p.gx - r.gx) + Math.abs(p.gy - r.gy) >= 3);
    const near = spine.filter((r) => ok(r) && Math.abs(r.depth - target) <= 2);
    const junctions = near.filter((r) => SIDES.filter((s) => r.doors[s]).length >= 3);
    const pool = junctions.length ? junctions : near.length ? near : spine.filter(ok);
    if (!pool.length) continue;
    const chosen = pool.reduce((a, b) => (Math.abs(b.depth - target) < Math.abs(a.depth - target) ? b : a));
    chosen.pad = true;
    chosen.padPos = padSpot(rng, chosen);
  }

  // Wrogowie: więcej w dalszych pokojach.
  const maxDepth = Math.max(...depth);
  for (const r of rooms) {
    if (r.id === 0) continue;
    r.spawn = spawnFor(rng, r, maxDepth);
  }

  return { seed, rooms, startId: 0, goalId: goal.id };
}

/** Miejsce padu: z dala od drzwi i nie zawsze na środku pokoju. */
function padSpot(rng: Rng, r: MapRoom) {
  const spots = [
    { x: 4, y: 2.5 },
    { x: 15, y: 2.5 },
    { x: 4, y: 7.5 },
    { x: 15, y: 7.5 },
    { x: 9.5, y: 2.5 },
    { x: 9.5, y: 7.5 },
  ];
  const doors = (Object.keys(r.doors) as Side[]).filter((s) => r.doors[s]).map(doorPoint);
  const free = spots.filter((p) => doors.every((d) => Math.hypot(d.x - p.x, d.y - p.y) >= 3.5));
  return pick(rng, free.length ? free : spots);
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
    if (r.padPos && Math.hypot(r.padPos.x - x, r.padPos.y - y) < 2.5) continue;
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
