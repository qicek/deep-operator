// Galeria grafik: drony, wrogowie (warianty I–III), broń z pociskami, przykładowe pokoje, postacie.
import * as Phaser from 'phaser';
import { audio } from '../audio/engine';
import { play, shotSound } from '../audio/sfx';
import { drawDrone, drawEnemy, drawPortrait, drawWeaponIcon, DRONE_LABEL, ENEMY_LABEL, PAL, type DroneKind, type EnemyArt, type Portrait, type Variant } from '../art/sprites';
import { WEAPON_NAMES, type WeaponType } from '../logic/items';
import type { Rect } from '../logic/types';
import { contentRect, DeepBackground, drawPanel, hex, Screen } from './ui';

type Tab = 'drones' | 'enemies' | 'weapons' | 'rooms' | 'people';
const TABS: [Tab, string][] = [
  ['drones', 'DRONY'],
  ['enemies', 'WROGOWIE'],
  ['weapons', 'BROŃ'],
  ['rooms', 'POKOJE'],
  ['people', 'POSTACIE'],
];
const ENEMIES = Object.keys(ENEMY_LABEL) as EnemyArt[];
const WEAPONS: WeaponType[] = ['basic', 'spread', 'pierce', 'nova', 'homing'];
type RoomKind = 'empty' | 'enemies' | 'obstacles' | 'water';
const ROOM_LABEL: Record<RoomKind, string> = { empty: 'Pusty pokój', enemies: 'Z wrogami', obstacles: 'Z przeszkodami i szybem', water: 'Zalany' };

const DIALOG: Record<Portrait, [string, string]> = {
  tosia: ['TOSIA', 'Tik-tak, operatorze. Naukowcy nie mają całego dnia.'],
  stachura: ['STACHURA', 'Bierzesz albo nie bierzesz. Złom sam się nie sprzeda.'],
  czoko: ['C.Z.O.K.O.', 'Bip-bup! To znaczy »cześć«. Albo »zamknij śluzę«. Zapomniałem.'],
};

export class GalleryScene extends Phaser.Scene {
  private bg!: DeepBackground;
  private ui!: Screen;
  private bgG!: Phaser.GameObjects.Graphics;
  private uiG!: Phaser.GameObjects.Graphics;
  private artG!: Phaser.GameObjects.Graphics;
  private tab: Tab = 'drones';
  private variant: Variant = 1;
  private room: RoomKind = 'water';
  private area!: Rect;
  private u = 10;
  private cells: { rect: Rect; key: string }[] = [];
  private lastShot: Record<string, number> = {};

  constructor() {
    super('gallery');
  }

  create() {
    this.bgG = this.add.graphics();
    this.uiG = this.add.graphics().setDepth(10);
    this.artG = this.add.graphics().setDepth(30);
    this.bg = new DeepBackground(this.bgG);
    this.ui = new Screen(this, this.uiG);
    this.build();
    const onResize = () => this.build();
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, onResize));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      audio.unlock();
      this.ui.pressed = this.ui.hit(p.x, p.y)?.id ?? null;
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const b = this.ui.hit(p.x, p.y);
      const was = this.ui.pressed;
      this.ui.pressed = null;
      if (b && b.id === was) this.action(b.id);
      else if (!b) this.tapCell(p.x, p.y);
    });
  }

  private action(id: string) {
    if (id === 'back') {
      play('ui_back');
      this.scene.start('menu', { skipBoot: true });
      return;
    }
    if (id.startsWith('tab-')) {
      play('ui_click');
      this.tab = id.slice(4) as Tab;
      this.build();
      return;
    }
    if (id.startsWith('room-')) {
      play('door');
      this.room = id.slice(5) as RoomKind;
      this.build();
      return;
    }
    if (id.startsWith('var-')) {
      play('ui_click');
      this.variant = Number(id.slice(4)) as Variant;
      this.build();
    }
  }

  /** Stuknięcie w element galerii odtwarza pasujący dźwięk. */
  private tapCell(x: number, y: number) {
    const c = this.cells.find((k) => x >= k.rect.x && x <= k.rect.x + k.rect.w && y >= k.rect.y && y <= k.rect.y + k.rect.h);
    if (!c) return;
    if (c.key.startsWith('w-')) play(shotSound(c.key.slice(2) as WeaponType));
    else if (c.key.startsWith('e-')) play('explode');
    else if (c.key === 'p-czoko') play('czoko');
    else if (c.key === 'p-stachura') play('shop');
    else if (c.key.startsWith('p-')) play('ui_open');
    else if (c.key.startsWith('d-')) play('teleport');
    else if (c.key === 'r-water') play('secret');
    else play('door');
  }

  private build() {
    const ui = this.ui;
    ui.clear();
    this.cells = [];
    const c = contentRect(this);
    const u = (this.u = Math.min(c.w / 24, c.h / 12));
    ui.unit = u;
    ui.text(c.x, c.y, 'GALERIA', u * 0.8, hex(PAL.magenta), { bold: true, spacing: u * 0.08 });
    const tw = (c.w - u * 5.6) / TABS.length;
    TABS.forEach(([id, label], i) =>
      ui.button({ id: `tab-${id}`, label, small: true, color: this.tab === id ? PAL.magenta : PAL.steelDark, rect: { x: c.x + u * 5.6 + i * tw, y: c.y, w: tw - u * 0.15, h: u * 0.95 } }),
    );
    ui.button({ id: 'back', label: '‹ WRÓĆ', color: PAL.steel, small: true, rect: { x: c.x, y: c.y + c.h - u * 1.1, w: u * 4, h: u * 1.0 } });
    const a = (this.area = { x: c.x, y: c.y + u * 1.3, w: c.w, h: c.h - u * 2.6 });
    if (this.tab !== 'enemies' && this.tab !== 'rooms') ui.text(c.x + u * 4.4, c.y + c.h - u * 0.6, 'Stuknij element, żeby usłyszeć jego dźwięk.', u * 0.34, '#7fa8b4', { oy: 0.5 });

    switch (this.tab) {
      case 'drones': {
        const kinds: DroneKind[] = ['scout', 'colossus', 'tinker'];
        const cw = a.w / 3;
        const motif = { scout: 'lasery · 2 nogi · zryw', colossus: 'plazma · 4 nogi · taranowanie', tinker: 'elektryczność · gąsienice · 5. gniazdo' };
        kinds.forEach((k, i) => {
          const r = { x: a.x + i * cw, y: a.y, w: cw - u * 0.3, h: a.h };
          this.cells.push({ rect: r, key: `d-${k}` });
          ui.text(r.x + r.w / 2, r.y + u * 0.4, DRONE_LABEL[k].name, u * 0.6, hex(DRONE_LABEL[k].color), { ox: 0.5, bold: true, spacing: 3 });
          ui.text(r.x + r.w / 2, r.y + r.h - u * 0.4, motif[k], u * 0.34, '#9fb3b8', { ox: 0.5, oy: 1 });
        });
        break;
      }
      case 'enemies': {
        ([1, 2, 3] as Variant[]).forEach((v, i) =>
          ui.button({ id: `var-${v}`, label: ['I  rdza', 'II  pasy', 'III  czarny'][i], small: true, color: this.variant === v ? PAL.red : PAL.steelDark, rect: { x: a.x + a.w - (3 - i) * u * 3.6, y: c.y + c.h - u * 1.1, w: u * 3.4, h: u * 1.0 } }),
        );
        const cols = 7;
        const cw = a.w / cols;
        const ch = a.h / 2;
        ENEMIES.forEach((e, i) => {
          const r = { x: a.x + (i % cols) * cw, y: a.y + Math.floor(i / cols) * ch, w: cw - u * 0.2, h: ch - u * 0.2 };
          this.cells.push({ rect: r, key: `e-${e}` });
          ui.text(r.x + r.w / 2, r.y + r.h - u * 0.25, ENEMY_LABEL[e], u * 0.36, '#c8d8dc', { ox: 0.5, oy: 1 });
        });
        break;
      }
      case 'weapons': {
        const lh = a.h / WEAPONS.length;
        WEAPONS.forEach((w, i) => {
          const r = { x: a.x, y: a.y + i * lh, w: a.w, h: lh - u * 0.15 };
          this.cells.push({ rect: r, key: `w-${w}` });
          ui.text(r.x + u * 2.3, r.y + r.h / 2, WEAPON_NAMES[w], u * 0.42, '#d8eef2', { oy: 0.5, bold: true });
        });
        break;
      }
      case 'rooms': {
        const kinds: RoomKind[] = ['empty', 'enemies', 'obstacles', 'water'];
        const bw = u * 3.9;
        kinds.forEach((k, i) =>
          ui.button({ id: `room-${k}`, label: ['PUSTY', 'WROGOWIE', 'PRZESZKODY', 'WODA'][i], small: true, color: this.room === k ? PAL.magenta : PAL.steelDark, rect: { x: a.x + a.w - (4 - i) * (bw + u * 0.15), y: c.y + c.h - u * 1.1, w: bw, h: u * 1.0 } }),
        );
        this.cells.push({ rect: a, key: `r-${this.room}` });
        ui.text(a.x, a.y, ROOM_LABEL[this.room], u * 0.4, '#c8d8dc', { bold: true });
        break;
      }
      case 'people': {
        const who: Portrait[] = ['tosia', 'stachura', 'czoko'];
        const rh = a.h / 3;
        who.forEach((p, i) => {
          const r = { x: a.x, y: a.y + i * rh, w: a.w, h: rh - u * 0.25 };
          this.cells.push({ rect: r, key: `p-${p}` });
          const [name, line] = DIALOG[p];
          ui.text(r.x + r.h + u * 0.4, r.y + u * 0.35, name, u * 0.46, p === 'tosia' ? hex(PAL.turquoise) : p === 'stachura' ? hex(PAL.amber) : '#ffc24a', { bold: true, spacing: 2 });
          ui.text(r.x + r.h + u * 0.4, r.y + u * 1.05, line, u * 0.42, '#e6f6f8', { wrap: r.w - r.h - u * 4.5 });
          ui.text(r.x + r.w - u * 0.4, r.y + r.h - u * 0.3, 'OK ›', u * 0.4, hex(PAL.green), { ox: 1, oy: 1, bold: true });
        });
        break;
      }
    }
  }

  update(time: number) {
    const w = this.scale.width;
    const h = this.scale.height;
    this.bg.draw(w, h, time);
    this.uiG.clear();
    this.ui.drawButtons();
    const g = this.artG;
    g.clear();
    const u = this.u;
    const a = this.area;

    switch (this.tab) {
      case 'drones':
        for (const cell of this.cells) {
          const k = cell.key.slice(2) as DroneKind;
          drawPanel(this.uiG, cell.rect, DRONE_LABEL[k].color, { alpha: 0.6, unit: u * 1.3 });
          const r = Math.min(cell.rect.w * 0.2, cell.rect.h * 0.18);
          const cx = cell.rect.x + cell.rect.w / 2;
          const cy = cell.rect.y + cell.rect.h * 0.5;
          // Dron „idzie” po okręgu — widać animację nóg / gąsienic.
          drawDrone(g, r, k, cx, cy, time / 450);
          g.lineStyle(Math.max(1, u * 0.04), DRONE_LABEL[k].color, 0.2).strokeCircle(cx, cy, r * 1.8);
        }
        break;
      case 'enemies':
        for (const cell of this.cells) {
          drawPanel(this.uiG, cell.rect, PAL.red, { alpha: 0.55, unit: u * 1.1 });
          const e = cell.key.slice(2) as EnemyArt;
          const r = Math.min(cell.rect.w, cell.rect.h) * 0.24;
          drawEnemy(g, e, cell.rect.x + cell.rect.w / 2, cell.rect.y + cell.rect.h * 0.45 + Math.sin(time / 500 + cell.rect.x) * u * 0.05, r, this.variant, true);
        }
        break;
      case 'weapons':
        for (const cell of this.cells) {
          const wt = cell.key.slice(2) as WeaponType;
          drawPanel(this.uiG, cell.rect, PAL.turquoise, { alpha: 0.5, unit: u * 1.1 });
          drawWeaponIcon(g, wt, cell.rect.x + u * 1.2, cell.rect.y + cell.rect.h / 2, cell.rect.h * 0.8);
          this.drawProjectileDemo(g, wt, { x: cell.rect.x + u * 9, y: cell.rect.y, w: cell.rect.w - u * 9.3, h: cell.rect.h }, time);
        }
        break;
      case 'rooms':
        for (const cell of this.cells) this.drawMiniRoom(g, { x: cell.rect.x, y: cell.rect.y + u * 0.2, w: cell.rect.w, h: cell.rect.h - u * 0.2 }, cell.key.slice(2) as RoomKind, time);
        break;
      case 'people':
        for (const cell of this.cells) {
          drawPanel(this.uiG, cell.rect, PAL.turquoise, { alpha: 0.85, unit: u * 1.2 });
          drawPortrait(g, cell.key.slice(2) as Portrait, cell.rect.x + cell.rect.h / 2 + u * 0.1, cell.rect.y + cell.rect.h / 2, cell.rect.h * 0.82);
        }
        break;
    }
    void a;
  }

  /** Pas z dronem strzelającym daną bronią do celu — pokazuje wygląd pocisków. */
  private drawProjectileDemo(g: Phaser.GameObjects.Graphics, wt: WeaponType, r: Rect, time: number) {
    const u = this.u;
    const sx = r.x + u * 0.8;
    const cy = r.y + r.h / 2;
    const tx = r.x + r.w - u * 1.2;
    const period = wt === 'nova' ? 1400 : 900;
    const p = (time % period) / period;
    drawDrone(g, r.h * 0.22, 'scout', sx, cy);
    drawEnemy(g, 'welder', tx, cy + Math.sin(time / 700) * r.h * 0.15, r.h * 0.16, 1);
    const len = tx - sx;
    const col = PAL.turquoise;
    if (wt === 'basic' || wt === 'pierce') {
      const wide = wt === 'pierce' ? 1.5 : 1;
      for (let k = 0; k < (wt === 'basic' ? 3 : 1); k++) {
        const q = (p + k / 3) % 1;
        const x = sx + u * 0.6 + q * (len - u * 0.6);
        g.lineStyle(u * 0.14 * wide, col, 1).lineBetween(x - u * 0.5, cy, x, cy);
        g.lineStyle(u * 0.06 * wide, 0xe8ffff, 1).lineBetween(x - u * 0.5, cy, x, cy);
      }
    } else if (wt === 'spread') {
      for (let i = -2; i <= 2; i++) {
        const ang = (i * 10 * Math.PI) / 180;
        const d = u * 0.6 + p * len * 0.7;
        g.fillStyle(col, 1 - p * 0.5).fillCircle(sx + Math.cos(ang) * d, cy + Math.sin(ang) * d, u * 0.08);
      }
    } else if (wt === 'nova') {
      g.lineStyle(u * 0.12, col, 1 - p).strokeCircle(sx, cy, u * 0.4 + p * r.h * 0.9);
    } else {
      // Pocisk samonaprowadzający: łuk w stronę celu.
      const x = sx + p * len;
      const y = cy - Math.sin(p * Math.PI) * r.h * 0.35;
      const x2 = sx + (p - 0.05) * len;
      const y2 = cy - Math.sin((p - 0.05) * Math.PI) * r.h * 0.35;
      g.lineStyle(u * 0.14, 0xe8ffff, 1).lineBetween(x2, y2, x, y);
      g.fillStyle(PAL.amber, 0.8).fillCircle(x2, y2, u * 0.09);
    }
    // Rytmiczny dźwięk tylko po stuknięciu (bez spamu) — znacznik czasu na przyszłość.
    void this.lastShot;
  }

  /** Miniatura pokoju 19 × 10 w obszarze r. */
  private drawMiniRoom(g: Phaser.GameObjects.Graphics, r: Rect, kind: RoomKind, time: number) {
    const t = Math.min(r.w / 20.5, r.h / 11.5);
    const W = t * 20.5;
    const H = t * 11.5;
    const ox = r.x + (r.w - W) / 2;
    const oy = r.y + (r.h - H) / 2;
    const fx = ox + t * 0.75;
    const fy = oy + t * 0.75;
    const at = (cx: number, cy: number) => ({ x: fx + cx * t, y: fy + cy * t });
    // Ściany z pasami na górnej ścianie.
    g.fillStyle(0x27313b, 1).fillRect(ox, oy, W, H);
    g.lineStyle(Math.max(1, t * 0.05), 0x3c4a57, 1).strokeRect(ox, oy, W, H);
    g.fillStyle(0x323e49, 1);
    for (let i = 0; i < 10; i++) g.fillRect(ox + t * (1 + i * 2), oy + t * 0.15, t * 0.9, t * 0.12);
    // Podłoga.
    g.fillStyle(0x0e2230, 1).fillRect(fx, fy, t * 19, t * 10);
    g.lineStyle(Math.max(1, t * 0.03), 0x173a4e, 1);
    for (let c = 1; c < 19; c++) g.lineBetween(fx + c * t, fy, fx + c * t, fy + t * 10);
    for (let rr = 1; rr < 10; rr++) g.lineBetween(fx, fy + rr * t, fx + t * 19, fy + rr * t);
    // Drzwi na środku boków.
    const locked = kind === 'enemies';
    const dc = locked ? 0xff3355 : 0x3ddc84;
    g.fillStyle(dc, 0.9).fillRect(fx + t * 8.5, oy, t * 2, t * 0.3).fillRect(fx + t * 8.5, oy + H - t * 0.3, t * 2, t * 0.3);
    g.fillRect(ox, fy + t * 4, t * 0.3, t * 2).fillRect(ox + W - t * 0.3, fy + t * 4, t * 0.3, t * 2);

    const ts = time / 1000;
    if (kind === 'empty') {
      // Pad teleportacyjny i ślady walki.
      const p = at(15, 7.5);
      g.lineStyle(Math.max(2, t * 0.06), PAL.turquoise, 1).strokeCircle(p.x, p.y, t * 0.8);
      g.lineStyle(Math.max(1, t * 0.03), PAL.turquoise, 0.6).strokeCircle(p.x, p.y, t * 0.5);
      g.fillStyle(0x0a1a24, 0.8).fillCircle(at(5, 3).x, at(5, 3).y, t * 0.5).fillCircle(at(11, 6).x, at(11, 6).y, t * 0.35);
      g.fillStyle(0x4a5056, 1).fillRect(at(5.3, 3.1).x, at(5.3, 3.1).y, t * 0.3, t * 0.15).fillRect(at(10.7, 6.2).x, at(10.7, 6.2).y, t * 0.25, t * 0.2);
      drawDrone(g, t * 0.4, 'scout', at(9.5, 5).x, at(9.5, 5).y);
    } else if (kind === 'enemies') {
      const d = at(4, 5);
      drawDrone(g, t * 0.4, 'scout', d.x, d.y);
      const foes: [EnemyArt, number, number][] = [['welder', 13, 2.5], ['welder', 14.5, 7], ['scraper', 10, 4], ['scraper', 11.5, 8], ['turret', 16.5, 5]];
      for (const [e, x, y] of foes) {
        const p = at(x + Math.sin(ts + x) * 0.2, y + Math.cos(ts * 0.8 + y) * 0.2);
        drawEnemy(g, e, p.x, p.y, t * (e === 'scraper' ? 0.22 : 0.3), 1);
      }
      // Bolty drona i wroga kula.
      const q = (ts * 1.5) % 1;
      const b = at(4.6 + q * 7, 5 - q * 1);
      g.lineStyle(t * 0.12, PAL.turquoise, 1).lineBetween(b.x - t * 0.4, b.y + t * 0.06, b.x, b.y);
      const e = at(13 - q * 6, 2.5 + q * 2);
      g.fillStyle(0xff3344, 1).fillCircle(e.x, e.y, t * 0.12);
      g.lineStyle(Math.max(1, t * 0.035), 0xffffff, 1).strokeCircle(e.x, e.y, t * 0.12);
    } else if (kind === 'obstacles') {
      // Szyb z kładką: ciemna głębia, ściany w perspektywie, światła w dole.
      const s = at(7, 2);
      const sw = t * 5;
      const sh = t * 6;
      g.fillStyle(0x02060a, 1).fillRect(s.x, s.y, sw, sh);
      g.fillStyle(0x1a242d, 1);
      g.fillTriangle(s.x, s.y, s.x + t * 0.8, s.y + t * 0.8, s.x, s.y + sh).fillTriangle(s.x + t * 0.8, s.y + t * 0.8, s.x + t * 0.8, s.y + sh - t * 0.8, s.x, s.y + sh);
      g.fillTriangle(s.x + sw, s.y, s.x + sw - t * 0.8, s.y + t * 0.8, s.x + sw, s.y + sh).fillTriangle(s.x + sw - t * 0.8, s.y + t * 0.8, s.x + sw - t * 0.8, s.y + sh - t * 0.8, s.x + sw, s.y + sh);
      for (let i = 0; i < 3; i++) g.fillStyle(PAL.amber, 0.3 + 0.3 * Math.sin(ts * 2 + i)).fillCircle(s.x + sw * (0.3 + i * 0.2), s.y + sh * 0.55, t * 0.08);
      // Pasy ostrzegawcze na krawędzi.
      g.fillStyle(0xd9a520, 1).fillRect(s.x, s.y - t * 0.12, sw, t * 0.12).fillRect(s.x, s.y + sh, sw, t * 0.12);
      // Kładka.
      g.fillStyle(0x55636b, 1).fillRect(s.x - t * 0.2, s.y + t * 2.5, sw + t * 0.4, t * 1);
      g.lineStyle(Math.max(1, t * 0.04), 0x9fb3b8, 1);
      for (let i = 0; i <= 5; i++) g.lineBetween(s.x + i * t, s.y + t * 2.5, s.x + i * t, s.y + t * 3.5);
      // Skrzynie i beczki.
      for (const [x, y] of [[2.5, 1.5], [3.5, 1.5], [15, 7.5]]) {
        const p = at(x, y);
        g.fillStyle(0x6b4f2a, 1).fillRect(p.x - t * 0.45, p.y - t * 0.45, t * 0.9, t * 0.9);
        g.lineStyle(Math.max(1, t * 0.05), 0x9a7a44, 1).strokeRect(p.x - t * 0.45, p.y - t * 0.45, t * 0.9, t * 0.9).lineBetween(p.x - t * 0.45, p.y - t * 0.45, p.x + t * 0.45, p.y + t * 0.45);
      }
      for (const [x, y] of [[16, 2], [16.8, 2.6]]) {
        const p = at(x, y);
        g.fillStyle(0x8a2a1a, 1).fillCircle(p.x, p.y, t * 0.35);
        g.lineStyle(Math.max(1, t * 0.05), PAL.amber, 1).strokeCircle(p.x, p.y, t * 0.35);
        g.fillStyle(PAL.amber, 1).fillCircle(p.x, p.y, t * 0.1);
      }
      // Kurtyna laserowa między emiterami (miga).
      const a1 = at(2, 7);
      const a2 = at(6, 8.5);
      for (const p of [a1, a2]) {
        g.fillStyle(0x3a4650, 1).fillCircle(p.x, p.y, t * 0.22);
        g.fillStyle(PAL.red, 1).fillCircle(p.x, p.y, t * 0.09);
      }
      const on = Math.sin(ts * 3) > -0.3;
      if (on) {
        g.lineStyle(t * 0.12, PAL.red, 0.5).lineBetween(a1.x, a1.y, a2.x, a2.y);
        g.lineStyle(t * 0.04, 0xffd0d4, 1).lineBetween(a1.x, a1.y, a2.x, a2.y);
      }
      drawDrone(g, t * 0.4, 'colossus', at(4, 4.5).x, at(4, 4.5).y);
    } else {
      // Zalany pokój: woda w części podłogi, fale, wyspy suchego, Ryba w wodzie.
      const w0 = at(5, 0);
      g.fillStyle(0x0a3a5c, 0.85).fillRect(w0.x, w0.y, t * 14, t * 10);
      g.lineStyle(Math.max(1, t * 0.04), 0x5fd0ff, 0.35);
      for (let i = 0; i < 12; i++) {
        const y = w0.y + (i + 0.5) * (t * 10 / 12);
        const ph = ts * 1.5 + i;
        if (y > at(0, 3.8).y && y < at(0, 6.2).y) continue;
        g.beginPath();
        for (let k = 0; k <= 28; k++) {
          const x = w0.x + (k / 28) * t * 14;
          const yy = y + Math.sin(ph + k * 0.6) * t * 0.08;
          if (k === 0) g.moveTo(x, yy);
          else g.lineTo(x, yy);
        }
        g.strokePath();
      }
      // Suchy pomost przez wodę.
      g.fillStyle(0x0e2230, 1).fillRect(w0.x, at(0, 4).y, t * 9, t * 2);
      g.lineStyle(Math.max(1, t * 0.05), 0xd9a520, 0.8).strokeRect(w0.x, at(0, 4).y, t * 9, t * 2);
      // Zawór pompy.
      const v = at(17, 1.5);
      g.fillStyle(0x3a4650, 1).fillCircle(v.x, v.y, t * 0.45);
      g.lineStyle(Math.max(2, t * 0.08), PAL.magenta, 1).strokeCircle(v.x, v.y, t * 0.35);
      g.lineBetween(v.x - t * 0.35, v.y, v.x + t * 0.35, v.y).lineBetween(v.x, v.y - t * 0.35, v.x, v.y + t * 0.35);
      const fp = at(12 + Math.sin(ts * 0.7) * 4, 8 + Math.sin(ts * 1.4) * 0.6);
      drawEnemy(g, 'fish', fp.x, fp.y, t * 0.25, 1);
      const ep = at(15 + Math.cos(ts * 0.5) * 2, 2.2);
      drawEnemy(g, 'eel', ep.x, ep.y, t * 0.25, 2);
      drawDrone(g, t * 0.4, 'tinker', at(2.5, 5).x, at(2.5, 5).y);
    }
  }
}
