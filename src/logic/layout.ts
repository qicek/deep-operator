import { ROOM_COLS, ROOM_ROWS, WALL } from '../config/balance';
import type { Rect } from './types';

export type Insets = { left: number; right: number; top: number; bottom: number };
export type Layout = {
  mode: 'phone' | 'tablet';
  tile: number;
  /** Pokój razem ze ścianami (px). */
  room: Rect;
  /** Sama podłoga (px). */
  floor: Rect;
  leftPanel: Rect | null;
  rightPanel: Rect | null;
  topBar: Rect | null;
};

export const ROOM_W_TILES = ROOM_COLS + 2 * WALL; // 20.5
export const ROOM_H_TILES = ROOM_ROWS + 2 * WALL; // 11.5
// Progi w polach (niezależne od gęstości pikseli ekranu).
export const MIN_SIDE_PANEL_TILES = 2;
export const MIN_TOP_BAR_TILES = 1.2;
/** Minimalna szerokość pasa na przyciski po odjęciu wycięcia aparatu. */
export const MIN_BUTTON_TILES = 1.3;

const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

export function computeLayout(w: number, h: number, safe: Insets = NO_INSETS): Layout {
  const ay = safe.top;
  const ah = h - safe.top - safe.bottom;

  // Telefon: pokój na środku, na całą wysokość; boczne pasy na przyciski.
  // Wycięcie aparatu może wchodzić w pas, byle zostało miejsce na przyciski.
  const phoneTile = ah / ROOM_H_TILES;
  const side = (w - ROOM_W_TILES * phoneTile) / 2;
  const inset = Math.max(safe.left, safe.right);
  if (side >= MIN_SIDE_PANEL_TILES * phoneTile && side - inset >= MIN_BUTTON_TILES * phoneTile) {
    const room = { x: side, y: ay, w: ROOM_W_TILES * phoneTile, h: ah };
    return {
      mode: 'phone',
      tile: phoneTile,
      room,
      floor: floorOf(room, phoneTile),
      leftPanel: { x: safe.left, y: ay, w: side - safe.left, h: ah },
      rightPanel: { x: room.x + room.w, y: ay, w: side - safe.right, h: ah },
      topBar: null,
    };
  }

  const ax = safe.left;
  const aw = w - safe.left - safe.right;

  // Tablet (i węższe proporcje): przyciski w pasie nad pokojem.
  const tile = Math.min(aw / ROOM_W_TILES, ah / (ROOM_H_TILES + MIN_TOP_BAR_TILES));
  const roomW = ROOM_W_TILES * tile;
  const roomH = ROOM_H_TILES * tile;
  const barH = ah - roomH;
  const room = { x: ax + (aw - roomW) / 2, y: ay + barH, w: roomW, h: roomH };
  return {
    mode: 'tablet',
    tile,
    room,
    floor: floorOf(room, tile),
    leftPanel: null,
    rightPanel: null,
    topBar: { x: ax, y: ay, w: aw, h: barH },
  };
}

function floorOf(room: Rect, tile: number): Rect {
  return {
    x: room.x + WALL * tile,
    y: room.y + WALL * tile,
    w: ROOM_COLS * tile,
    h: ROOM_ROWS * tile,
  };
}
