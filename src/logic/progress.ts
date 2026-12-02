import { distancesFrom, type FloorMap } from './mapgen';

/** Stan przebiegu podrozdziału — w całości zapisywany po każdym pokoju. */
export type RunState = {
  version: 1;
  seed: string;
  roomId: number;
  visited: number[];
  /** Wyczyszczone pokoje w kolejności czyszczenia. */
  cleared: number[];
  /** Pokoje, za które gracz dostał już nagrody (anty-farmienie). */
  rewarded: number[];
  /** Pokoje odbite przez wrogów po śmierci. */
  retaken: number[];
  activePads: number[];
  cash: number;
  level: number;
  /** EXP w obrębie bieżącego poziomu. */
  xp: number;
  completed: boolean;
};

export const ROOM_CLEAR_XP = 5;
export const DEATH_CASH_LOSS = 0.1;
export const DEATH_XP_LOSS = 0.1;
export const RETAKE_ON_DEATH = 2;
export const RETAKE_ON_FALL = 1;

export function newRun(map: FloorMap): RunState {
  return {
    version: 1,
    seed: map.seed,
    roomId: map.startId,
    visited: [map.startId],
    cleared: [map.startId],
    rewarded: [map.startId],
    retaken: [],
    activePads: [],
    cash: 0,
    level: 1,
    xp: 0,
    completed: false,
  };
}

/** EXP potrzebne do awansu z poziomu `level`: 100, potem +15% na każdy poziom. */
export const xpToNext = (level: number) => Math.round(100 * Math.pow(1.15, level - 1));

export function addXp(s: RunState, amount: number): { state: RunState; levelsGained: number } {
  let { level, xp } = s;
  xp += amount;
  let gained = 0;
  while (xp >= xpToNext(level)) {
    xp -= xpToNext(level);
    level++;
    gained++;
  }
  return { state: { ...s, level, xp }, levelsGained: gained };
}

export function enterRoom(s: RunState, roomId: number): RunState {
  return {
    ...s,
    roomId,
    visited: s.visited.includes(roomId) ? s.visited : [...s.visited, roomId],
  };
}

/** Czy za ten pokój należą się jeszcze nagrody (nie był odbity / opłacony). */
export const isRewardable = (s: RunState, roomId: number) => !s.rewarded.includes(roomId);

export function onRoomCleared(
  s: RunState,
  map: FloorMap,
  roomId: number,
  loot: { xp: number; cash: number },
): { state: RunState; xp: number; cash: number; levelsGained: number } {
  const room = map.rooms[roomId];
  let state: RunState = {
    ...s,
    cleared: s.cleared.includes(roomId) ? s.cleared : [...s.cleared, roomId],
    retaken: s.retaken.filter((id) => id !== roomId),
    activePads: room.pad && !s.activePads.includes(roomId) ? [...s.activePads, roomId] : s.activePads,
    completed: s.completed || room.goal,
  };
  if (!isRewardable(s, roomId)) return { state, xp: 0, cash: 0, levelsGained: 0 };
  const xp = loot.xp + ROOM_CLEAR_XP;
  state = { ...state, cash: state.cash + loot.cash, rewarded: [...state.rewarded, roomId] };
  const r = addXp(state, xp);
  return { state: r.state, xp, cash: loot.cash, levelsGained: r.levelsGained };
}

/** Punkty odrodzenia: start i aktywne pady. */
export const respawnPoints = (s: RunState, map: FloorMap) => [map.startId, ...s.activePads];

/**
 * Śmierć (albo upadek w szyb): kara i odrodzenie w najbliższym punkcie odrodzenia.
 * Wrogowie odbijają ostatnio wyczyszczone pokoje (bez startu i padów).
 */
export function onDeath(
  s: RunState,
  map: FloorMap,
  retake = RETAKE_ON_DEATH,
): { state: RunState; respawnId: number; cashLost: number; xpLost: number; retakenIds: number[] } {
  const cashLost = Math.floor(s.cash * DEATH_CASH_LOSS);
  const xpLost = Math.min(s.xp, Math.floor(xpToNext(s.level) * DEATH_XP_LOSS));

  const protectedIds = new Set([map.startId, ...s.activePads]);
  const candidates = s.cleared.filter((id) => !protectedIds.has(id));
  const retakenIds = candidates.slice(-retake);

  const dist = distancesFrom(map.rooms, s.roomId);
  const respawnId = respawnPoints(s, map).reduce((a, b) => (dist[b] < dist[a] ? b : a));

  return {
    state: {
      ...s,
      cash: s.cash - cashLost,
      xp: s.xp - xpLost,
      cleared: s.cleared.filter((id) => !retakenIds.includes(id)),
      retaken: [...s.retaken.filter((id) => !retakenIds.includes(id)), ...retakenIds],
      roomId: respawnId,
    },
    respawnId,
    cashLost,
    xpLost,
    retakenIds,
  };
}

/** Teleport z mapy: tylko na start lub aktywny pad. */
export const canTeleport = (s: RunState, map: FloorMap, targetId: number) =>
  targetId !== s.roomId && respawnPoints(s, map).includes(targetId);
