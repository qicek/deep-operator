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
export const MIN_TOP_BAR_TILES = 1.2;
/** Szerokość pasa na przyciski po odjęciu wycięcia aparatu (z każdej strony). */
export const BUTTON_AREA_TILES = 1.0;
/** O ile najwyżej wolno zmniejszyć pokój, żeby przyciski zmieściły się po bokach. */
export const MAX_PHONE_SHRINK = 0.85;

const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

export function computeLayout(w: number, h: number, safe: Insets = NO_INSETS): Layout {
  const ay = safe.top;
  const ah = h - safe.top - safe.bottom;

  // Telefon: pokój na środku, na całą wysokość; boczne pasy na przyciski.
  // Wycięcie aparatu może wchodzić w pas, byle po jego odjęciu zostało
  // BUTTON_AREA_TILES na przyciski. W razie potrzeby pokój lekko się zmniejsza.
  const fullTile = ah / ROOM_H_TILES;
  const inset = Math.max(safe.left, safe.right);
  const phoneTile = Math.min(fullTile, (w - 2 * inset) / (ROOM_W_TILES + 2 * BUTTON_AREA_TILES));
  if (phoneTile >= MAX_PHONE_SHRINK * fullTile) {
    const roomW = ROOM_W_TILES * phoneTile;
    const roomH = ROOM_H_TILES * phoneTile;
    const side = (w - roomW) / 2;
    const room = { x: side, y: ay + (ah - roomH) / 2, w: roomW, h: roomH };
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
