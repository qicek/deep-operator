import { ROOM_COLS, ROOM_ROWS } from '../config/balance';
import type { EnemyKind } from './enemies';
import type { Neighbors, Side } from './room';
import { makeRng, pick, randInt, type Rng } from './rng';
import { distToSegment } from './types';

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
  /** Zagadka blokująca drzwi „do przodu” (w stronę celu). */
  gate: { side: Side; kind: GateKind } | null;
  objects: RoomObject[];
  /** Podrozdział 1: tu wypada pewny med-kit. */
  medkit: boolean;
  /** Pokój celu: strona grodzi końcowej (wyjście z podrozdziału). */
  exit: Side | null;
};

export type GateKind = 'card' | 'switches' | 'plate' | 'cell';
export type ObjectKind =
  | 'grabber' // chwytak do odzyskania (podrozdział 1)
  | 'teleporter' // maszyna do przeniesienia (podrozdział 2)
  | 'repair' // C.Z.O.K.O. do przeniesienia (podrozdział 2)
  | 'card' // karta-klucz
  | 'switch' // przełącznik z symbolem (kolejność)
  | 'code' // tablica z kolejnością symboli na ścianie
  | 'crate' // skrzynia do położenia na płycie
  | 'plate' // płyta naciskowa
  | 'cell' // ogniwo zasilania
  | 'socket' // gniazdo na ogniwo
  | 'box' // skrzynia do rozbicia (gotówka / przedmiot / pułapka) albo przeniesienia
  | 'laser'; // kurtyna laserowa (odcinek między emiterami, cykliczna)
export type RoomObject = {
  kind: ObjectKind;
  x: number;
  y: number;
  /** Przełącznik: symbol 0–2. Tablica: kolejność symboli. Karta / ogniwo: pokój z bramą. */
  symbol?: number;
  order?: number[];
  forRoom?: number;
  /** Laser: drugi koniec odcinka (emitery na obu końcach), okres i przesunięcie fazy (ms). */
  x2?: number;
  y2?: number;
  period?: number;
  phase?: number;
};

/** Obiekty, które da się złapać chwytakiem. */
export const GRABBABLE: ObjectKind[] = ['crate', 'cell', 'teleporter', 'repair', 'box'];
/** Stałe miejsca maszyn w pokoju startowym. */
export const INSTALL_SPOT: Record<'teleporter' | 'repair', { x: number; y: number }> = {
  teleporter: { x: 4, y: 2.5 },
  repair: { x: 15, y: 2.5 },
};

export type FloorMap = { seed: string; rooms: MapRoom[]; startId: number; goalId: number };

export const STEP: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const SIDES: Side[] = ['n', 'e', 's', 'w'];
const OPP: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };
export const OPP_SIDE = OPP;

export type GenOptions = { rooms?: number; pads?: number; loops?: number; spineShare?: number; subchapter?: number };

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
      gate: null,
      objects: [],
      medkit: false,
      exit: null,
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
  // Grodź końcowa: strona bez drzwi, najlepiej bez sąsiedniego pokoju na siatce.
  const exitOptions = SIDES.filter((s) => !goal.doors[s]);
  const clearSides = exitOptions.filter((s) => !byPos.has(key(goal.gx + STEP[s][0], goal.gy + STEP[s][1])));
  goal.exit = pick(rng, clearSides.length ? clearSides : exitOptions);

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

  // Pokój startowy ma zawsze aktywny pad na środku (odrodzenie i teleport).
  rooms[0].padPos = { x: ROOM_COLS / 2, y: ROOM_ROWS / 2 };

  // 5. Fabuła i zagadki zależne od podrozdziału.
  placeStoryAndPuzzles(rng, rooms, spineLen, opts.subchapter ?? 1);

  // Wrogowie: więcej w dalszych pokojach.
  const maxDepth = Math.max(...depth);
  for (const r of rooms) {
    if (r.id === 0) continue;
    r.spawn = spawnFor(rng, r, maxDepth);
  }

  return { seed, rooms, startId: 0, goalId: goal.id };
}

/** Wolne miejsce w pokoju: z dala od drzwi, padu i innych obiektów. */
function freeSpot(rng: Rng, r: MapRoom, minDoor = 3.5): { x: number; y: number } {
  const doors = (Object.keys(r.doors) as Side[]).filter((s) => r.doors[s]).map(doorPoint);
  for (let i = 0; i < 300; i++) {
    const x = randInt(rng, 20, 170) / 10;
    const y = randInt(rng, 15, 85) / 10;
    if (doors.some((d) => Math.hypot(d.x - x, d.y - y) < minDoor)) continue;
    if (r.padPos && Math.hypot(r.padPos.x - x, r.padPos.y - y) < 2.5) continue;
    if (r.objects.some((o) => o.kind !== 'laser' && Math.hypot(o.x - x, o.y - y) < 2.2)) continue;
    if (r.objects.some((o) => o.kind === 'laser' && distToSegment({ x, y }, o, { x: o.x2!, y: o.y2! }) < 1.5)) continue;
    return { x, y };
  }
  return { x: 9.5, y: 5 };
}

/** Strona drzwi z pokoju `a` do sąsiada `b`. */
function sideBetween(a: MapRoom, b: MapRoom): Side {
  return SIDES.find((s) => a.gx + STEP[s][0] === b.gx && a.gy + STEP[s][1] === b.gy)!;
}

/** Pokoje osiągalne ze startu, gdy drzwi bramy `gateRoom` → do przodu są zamknięte. */
export function reachableBefore(rooms: MapRoom[], gateRoom: MapRoom): MapRoom[] {
  const pos = new Map(rooms.map((r) => [`${r.gx},${r.gy}`, r]));
  const seen = new Set([0]);
  const q = [rooms[0]];
  while (q.length) {
    const r = q.shift()!;
    for (const s of SIDES) {
      if (!r.doors[s]) continue;
      if (r === gateRoom && gateRoom.gate?.side === s) continue;
      const n = pos.get(`${r.gx + STEP[s][0]},${r.gy + STEP[s][1]}`)!;
      if (n === gateRoom && gateRoom.gate && OPP[s] === gateRoom.gate.side) continue;
      if (!seen.has(n.id)) {
        seen.add(n.id);
        q.push(n);
      }
    }
  }
  return rooms.filter((r) => seen.has(r.id));
}

/**
 * Fabuła i zagadki (założenia §3, §7):
 * podrozdział 1 — chwytak + pewny med-kit; podrozdział 2 — teleporter i C.Z.O.K.O. do przeniesienia.
 * Bramy na głównej ścieżce: przełączniki, karta-klucz, a od podrozdziału 2 (z chwytakiem) płyta i ogniwo.
 */
function placeStoryAndPuzzles(rng: Rng, rooms: MapRoom[], spineLen: number, sub: number) {
  const spine = rooms.slice(0, spineLen); // pokoje ścieżki mają id 0..spineLen-1 w kolejności
  const at = (frac: number) => spine[Math.min(spineLen - 2, Math.max(1, Math.round(spineLen * frac)))];

  if (sub === 1) {
    at(0.5).medkit = true;
    const g = at(0.6);
    g.objects.push({ kind: 'grabber', ...freeSpot(rng, g) });
  }
  if (sub === 2) {
    const t = at(0.35);
    t.objects.push({ kind: 'teleporter', ...freeSpot(rng, t) });
    const before = rooms.filter((r) => !r.spine && r.depth > 2 && r.depth < spine[Math.round(spineLen * 0.75)].depth);
    const rr = before.length ? pick(rng, before) : at(0.6);
    rr.objects.push({ kind: 'repair', ...freeSpot(rng, rr) });
  }

  // Bramy: rodzaje i miejsca na ścieżce.
  const kinds: [GateKind, number][] =
    sub === 1
      ? [
          ['switches', 0.3],
          ['card', 0.75],
        ]
      : [
          ['switches', 0.25],
          ['plate', 0.45],
          ['card', 0.65],
          ['cell', 0.85],
        ];
  const used = new Set<number>();
  for (const [kind, frac] of kinds) {
    let room = at(frac);
    while (used.has(room.id) || room.goal) room = spine[room.id + 1] ?? room;
    if (used.has(room.id) || room.goal) continue;
    used.add(room.id);
    const forward = spine[room.id + 1];
    room.gate = { side: sideBetween(room, forward), kind };
    if (kind === 'switches') {
      // Coraz trudniej: 3 przełączniki w podrozdziale 1, 4 w 2., 5 dalej.
      const n = Math.min(5, 2 + sub);
      const order = Array.from({ length: n }, (_, i) => i).sort(() => rng() - 0.5);
      for (let i = 0; i < n; i++) room.objects.push({ kind: 'switch', symbol: i, ...freeSpot(rng, room, 2.5) });
      // Tablica z kolejnością na dolnej ścianie (po prawej; lewą stronę zajmuje opis HUD).
      // Od podrozdziału 2 wisi w innym pokoju (przed bramą).
      let codeHost = room;
      if (sub >= 2) {
        const reach = reachableBefore(rooms, room).filter((r) => r.id !== room.id && r.id !== 0);
        if (reach.length) codeHost = pick(rng, reach);
      }
      codeHost.objects.push({ kind: 'code', order, forRoom: room.id, x: 14.5, y: ROOM_ROWS + 0.37 });
    } else if (kind === 'plate') {
      const plate = freeSpot(rng, room);
      room.objects.push({ kind: 'plate', ...plate });
      let crate = freeSpot(rng, room);
      for (let i = 0; i < 20 && Math.hypot(crate.x - plate.x, crate.y - plate.y) < 5; i++) crate = freeSpot(rng, room);
      room.objects.push({ kind: 'crate', ...crate });
    } else {
      // Karta / ogniwo leżą w pokoju osiągalnym przed bramą (najchętniej w odnodze).
      const reach = reachableBefore(rooms, room).filter((r) => r.id !== 0 && r.id !== room.id);
      const branch = reach.filter((r) => !r.spine);
      const host = branch.length ? pick(rng, branch) : reach.length ? pick(rng, reach) : spine[1];
      host.objects.push({ kind, forRoom: room.id, ...freeSpot(rng, host) });
      if (kind === 'cell') {
        const d = doorPoint(room.gate.side);
        room.objects.push({
          kind: 'socket',
          forRoom: room.id,
          x: Math.min(ROOM_COLS - 1, Math.max(1, d.x + (d.x === 0 ? 1.5 : d.x === ROOM_COLS ? -1.5 : 2))),
          y: Math.min(ROOM_ROWS - 1, Math.max(1, d.y + (d.y === 0 ? 1.5 : d.y === ROOM_ROWS ? -1.5 : 0))),
        });
      }
    }
  }

  // Skrzynie do rozbicia lub przeniesienia: 0–2 w zwykłych pokojach.
  for (const r of rooms) {
    if (r.id === 0 || r.goal) continue;
    for (let k = 0; k < 2; k++) if (rng() < 0.4) r.objects.push({ kind: 'box', ...freeSpot(rng, r, 3) });
  }

  // Kurtyny laserowe w kilku pokojach bez zagadek i fabuły: odcinki między dwoma emiterami,
  // w dowolnym kierunku, z dala od drzwi i środka pokoju.
  const free = rooms.filter((r) => r.id !== 0 && !r.gate && !r.objects.some((o) => o.kind !== 'box') && !r.pad);
  for (let i = 0; i < Math.min(3, free.length); i++) {
    const r = free.splice(Math.floor(rng() * free.length), 1)[0];
    const n = rng() < 0.4 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const seg = laserSegment(rng, r);
      if (seg) r.objects.push({ kind: 'laser', ...seg, period: 3200, phase: Math.floor(rng() * 3200) });
    }
  }
}

function laserSegment(rng: Rng, r: MapRoom) {
  const doors = (Object.keys(r.doors) as Side[]).filter((s) => r.doors[s]).map(doorPoint);
  const center = { x: ROOM_COLS / 2, y: ROOM_ROWS / 2 };
  for (let i = 0; i < 200; i++) {
    const a = { x: randInt(rng, 15, 175) / 10, y: randInt(rng, 12, 88) / 10 };
    const angle = pick(rng, [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4, rng() * Math.PI]);
    const len = 3 + rng() * 4.5;
    const b = { x: a.x + Math.cos(angle) * len, y: a.y + Math.sin(angle) * len };
    if (b.x < 1 || b.x > ROOM_COLS - 1 || b.y < 0.8 || b.y > ROOM_ROWS - 0.8) continue;
    if (doors.some((d) => distToSegment(d, a, b) < 2.6)) continue;
    if (distToSegment(center, a, b) < 1.6) continue;
    if (r.objects.some((o) => o.kind === 'laser' && distToSegment(o, a, b) < 1.5)) continue;
    return { x: a.x, y: a.y, x2: Math.round(b.x * 10) / 10, y2: Math.round(b.y * 10) / 10 };
  }
  return null;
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
  const n = Math.min(7, 3 + Math.floor((r.depth / Math.max(1, maxDepth)) * 4) + (r.goal ? 1 : 0));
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
    if (r.objects.some((o) => o.kind !== 'laser' && o.kind !== 'code' && Math.hypot(o.x - x, o.y - y) < 2)) continue;
    if (r.objects.some((o) => o.kind === 'laser' && distToSegment({ x, y }, o, { x: o.x2!, y: o.y2! }) < 1.2)) continue;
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
