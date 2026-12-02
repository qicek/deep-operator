import { DOOR_WIDTH, ROOM_COLS, ROOM_ROWS, WALL } from '../config/balance';
import type { Rect } from './types';

export type Side = 'n' | 'e' | 's' | 'w';
export type Neighbors = Record<Side, boolean>;
export type Door = { side: Side; center: number; width: number };
export type Room = { cols: number; rows: number; doors: Door[]; walls: Rect[] };

/**
 * Pokój w układzie pól: podłoga od (0,0) do (19,10), ściany na zewnątrz podłogi.
 * Drzwi (2 pola) na środku boku, tylko tam, gdzie jest sąsiad.
 */
export function buildRoom(neighbors: Neighbors): Room {
  const cols = ROOM_COLS;
  const rows = ROOM_ROWS;
  const doors: Door[] = [];
  const walls: Rect[] = [];

  const horizontal = (side: 'n' | 's', y: number) => {
    const has = neighbors[side];
    const c = cols / 2;
    if (!has) {
      walls.push({ x: -WALL, y, w: cols + 2 * WALL, h: WALL });
      return;
    }
    doors.push({ side, center: c, width: DOOR_WIDTH });
    walls.push({ x: -WALL, y, w: c - DOOR_WIDTH / 2 + WALL, h: WALL });
    walls.push({ x: c + DOOR_WIDTH / 2, y, w: cols - c - DOOR_WIDTH / 2 + WALL, h: WALL });
  };
  const vertical = (side: 'e' | 'w', x: number) => {
    const has = neighbors[side];
    const c = rows / 2;
    if (!has) {
      walls.push({ x, y: 0, w: WALL, h: rows });
      return;
    }
    doors.push({ side, center: c, width: DOOR_WIDTH });
    walls.push({ x, y: 0, w: WALL, h: c - DOOR_WIDTH / 2 });
    walls.push({ x, y: c + DOOR_WIDTH / 2, w: WALL, h: rows - c - DOOR_WIDTH / 2 });
  };

  horizontal('n', -WALL);
  horizontal('s', rows);
  vertical('w', -WALL);
  vertical('e', cols);
  return { cols, rows, doors, walls };
}

/** Prostokąt otworu drzwi (w polach), na linii ściany. */
export function doorRect(d: Door): Rect {
  const half = d.width / 2;
  switch (d.side) {
    case 'n': return { x: d.center - half, y: -WALL, w: d.width, h: WALL };
    case 's': return { x: d.center - half, y: ROOM_ROWS, w: d.width, h: WALL };
    case 'w': return { x: -WALL, y: d.center - half, w: WALL, h: d.width };
    case 'e': return { x: ROOM_COLS, y: d.center - half, w: WALL, h: d.width };
  }
}

export const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };
