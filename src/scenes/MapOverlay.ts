import * as Phaser from 'phaser';
import type { Layout } from '../logic/layout';
import { STEP, type FloorMap, type MapRoom } from '../logic/mapgen';
import { canTeleport, type RunState } from '../logic/progress';
import type { Side } from '../logic/room';
import { makeRng } from '../logic/rng';
import { inRect, type Rect } from '../logic/types';

const SIDES: Side[] = ['n', 'e', 's', 'w'];

export type MapAction = { kind: 'teleport'; roomId: number } | { kind: 'close' } | { kind: 'info'; text: string } | null;

/**
 * Okno mapy w stylu sonaru: pokazuje odwiedzone pokoje, urwane korytarze
 * do nieodkrytych, rozmytą strefę celu i pady (teleport stuknięciem).
 */
export class MapOverlay {
  open = false;
  private g: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private area!: Rect;
  private cell = 0;
  private origin = { x: 0, y: 0 };
  private bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  private closeBtn!: Rect;
  private goalOffset = { x: 0, y: 0 };

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(300).setVisible(false);
  }

  show(layout: Layout, map: FloorMap) {
    this.open = true;
    const t = layout.tile;
    this.area = { x: layout.room.x + t * 0.3, y: layout.room.y + t * 0.3, w: layout.room.w - t * 0.6, h: layout.room.h - t * 0.6 };
    const xs = map.rooms.map((r) => r.gx);
    const ys = map.rooms.map((r) => r.gy);
    this.bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    const legendW = t * 4.2;
    const mapW = this.area.w - legendW;
    const cols = this.bounds.maxX - this.bounds.minX + 2;
    const rows = this.bounds.maxY - this.bounds.minY + 2;
    this.cell = Math.min(mapW / cols, (this.area.h - t * 1.2) / rows);
    this.origin = {
      x: this.area.x + (mapW - this.cell * (cols - 1)) / 2,
      y: this.area.y + t * 0.2 + (this.area.h - t * 1.2 - this.cell * (rows - 1)) / 2,
    };
    // Strefa celu jest przesunięta (stała dla danej mapy), żeby nie wskazywała dokładnego pokoju.
    const rng = makeRng(map.seed + '/goal');
    this.goalOffset = { x: (rng() - 0.5) * 1.6, y: (rng() - 0.5) * 1.6 };
    this.closeBtn = { x: this.area.x + this.area.w - legendW + t * 0.3, y: this.area.y + this.area.h - t * 1.1, w: legendW - t * 0.6, h: t * 0.8 };

    this.texts.forEach((x) => x.destroy());
    const fs = `${Math.round(t * 0.22)}px`;
    const lx = this.area.x + this.area.w - legendW + t * 0.3;
    const legend = [
      ['MAPA · SONAR', '#bff6ff'],
      ['', ''],
      ['■ odwiedzony', '#2ee6d6'],
      ['■ wrogowie', '#ff3355'],
      ['▣ pad (stuknij = teleport)', '#ffc24a'],
      ['◎ strefa celu', '#e04bff'],
      ['─ niezbadane wyjście', '#6fb7c4'],
      ['□ wykryte radarem', '#2e8a96'],
    ];
    this.texts = legend.map(([text, color], i) =>
      this.scene.add.text(lx, this.area.y + t * 0.3 + i * t * 0.42, text, { fontFamily: 'monospace', fontSize: fs, color: color || '#ffffff', wordWrap: { width: legendW - t * 0.4 } }).setDepth(301),
    );
    this.texts.push(
      this.scene.add
        .text(this.closeBtn.x + this.closeBtn.w / 2, this.closeBtn.y + this.closeBtn.h / 2, 'ZAMKNIJ', { fontFamily: 'monospace', fontSize: fs, color: '#bff6ff' })
        .setOrigin(0.5)
        .setDepth(301),
    );
    this.g.setVisible(true);
  }

  hide() {
    this.open = false;
    this.g.setVisible(false).clear();
    this.texts.forEach((x) => x.destroy());
    this.texts = [];
  }

  private center(r: { gx: number; gy: number }) {
    return {
      x: this.origin.x + (r.gx - this.bounds.minX + 0.5) * this.cell,
      y: this.origin.y + (r.gy - this.bounds.minY + 0.5) * this.cell,
    };
  }

  hit(x: number, y: number, run: RunState, map: FloorMap, locked: boolean): MapAction {
    if (inRect(this.closeBtn, x, y)) return { kind: 'close' };
    const room = map.rooms.find((r) => {
      if (!run.visited.includes(r.id)) return false;
      const c = this.center(r);
      return Math.abs(c.x - x) < this.cell * 0.45 && Math.abs(c.y - y) < this.cell * 0.45;
    });
    if (!room) return null;
    if (room.id === run.roomId) return { kind: 'info', text: 'Jesteś tutaj' };
    if (!canTeleport(run, map, room.id)) {
      return { kind: 'info', text: room.pad ? 'Pad nieaktywny — wyczyść jego pokój' : 'Teleport tylko na start lub aktywny pad' };
    }
    if (locked) return { kind: 'info', text: 'Najpierw wyczyść ten pokój' };
    return { kind: 'teleport', roomId: room.id };
  }

  draw(now: number, run: RunState, map: FloorMap, t: number, radar: { radar: number; radarEnemies: boolean } = { radar: 0, radarEnemies: false }) {
    if (!this.open) return;
    const g = this.g;
    const c = this.cell;
    g.clear();
    g.fillStyle(0x020d15, 0.96).fillRoundedRect(this.area.x, this.area.y, this.area.w, this.area.h, t * 0.2);
    g.lineStyle(Math.max(2, t * 0.04), 0x2ee6d6, 0.8).strokeRoundedRect(this.area.x, this.area.y, this.area.w, this.area.h, t * 0.2);

    const visited = new Set(run.visited);
    const cur = map.rooms[run.roomId];
    const cc = this.center(cur);

    // Pierścienie sonaru i omiot.
    for (let i = 1; i <= 4; i++) g.lineStyle(1, 0x2ee6d6, 0.08).strokeCircle(cc.x, cc.y, c * i * 1.5);
    const ang = (now / 1000) * 1.6;
    const len = c * 7;
    for (let i = 0; i < 14; i++) {
      const a = ang - i * 0.05;
      g.lineStyle(Math.max(2, c * 0.05), 0x2ee6d6, 0.28 * (1 - i / 14)).lineBetween(cc.x, cc.y, cc.x + Math.cos(a) * len, cc.y + Math.sin(a) * len);
    }

    // Strefa celu (rozmyta, ok. 3 x 3 pokoje).
    const goal = map.rooms[map.goalId];
    const gc = this.center({ gx: goal.gx + this.goalOffset.x, gy: goal.gy + this.goalOffset.y });
    const pulse = 1 + Math.sin(now / 400) * 0.05;
    for (let i = 4; i >= 1; i--) g.fillStyle(0xe04bff, 0.06).fillCircle(gc.x, gc.y, c * 0.45 * i * pulse);

    // Korytarze między odwiedzonymi pokojami i urwane wyjścia do nieodkrytych.
    for (const r of map.rooms) {
      if (!visited.has(r.id)) continue;
      const p = this.center(r);
      for (const s of SIDES) {
        if (!r.doors[s]) continue;
        const [dx, dy] = STEP[s];
        const other = map.rooms.find((o) => o.gx === r.gx + dx && o.gy === r.gy + dy) as MapRoom;
        if (visited.has(other.id)) {
          g.lineStyle(c * 0.14, 0x1f6f78, 1).lineBetween(p.x, p.y, p.x + dx * c, p.y + dy * c);
        } else {
          // Urwany korytarz: „tu coś jest, jeszcze tam nie byłem”.
          g.lineStyle(c * 0.1, 0x6fb7c4, 0.8).lineBetween(p.x + dx * c * 0.35, p.y + dy * c * 0.35, p.x + dx * c * 0.62, p.y + dy * c * 0.62);
        }
      }
    }

    // Radar: pokoje wokół bieżącego (zarysy), wersja unikatowa pokazuje też liczbę wrogów w sąsiednich.
    const size = c * 0.68;
    if (radar.radar > 0) {
      for (const r of map.rooms) {
        if (visited.has(r.id)) continue;
        if (Math.max(Math.abs(r.gx - cur.gx), Math.abs(r.gy - cur.gy)) > radar.radar) continue;
        const p = this.center(r);
        g.lineStyle(Math.max(1, c * 0.03), 0x2e8a96, 0.7).strokeRoundedRect(p.x - size / 2, p.y - size / 2, size, size, size * 0.22);
        if (radar.radarEnemies && Math.abs(r.gx - cur.gx) + Math.abs(r.gy - cur.gy) === 1 && !run.cleared.includes(r.id)) {
          const n = r.spawn.length;
          for (let i = 0; i < n; i++) g.fillStyle(0xff3355, 1).fillCircle(p.x - size * 0.3 + (i % 3) * size * 0.3, p.y - size * 0.15 + Math.floor(i / 3) * size * 0.3, c * 0.05);
        }
      }
    }

    for (const r of map.rooms) {
      if (!visited.has(r.id)) continue;
      const p = this.center(r);
      const cleared = run.cleared.includes(r.id);
      const fill = cleared ? 0x0f3a42 : 0x3a0f18;
      const edge = cleared ? 0x2ee6d6 : 0xff3355;
      g.fillStyle(fill, 1).fillRoundedRect(p.x - size / 2, p.y - size / 2, size, size, size * 0.22);
      g.lineStyle(Math.max(1, c * 0.04), edge, r.id === run.roomId ? 1 : 0.7).strokeRoundedRect(p.x - size / 2, p.y - size / 2, size, size, size * 0.22);
      if (r.pad) {
        const active = run.activePads.includes(r.id);
        const ps = size * 0.36;
        if (active) g.fillStyle(0xffc24a, 1).fillRect(p.x - ps / 2, p.y - ps / 2, ps, ps);
        else g.lineStyle(Math.max(1, c * 0.04), 0xffc24a, 0.8).strokeRect(p.x - ps / 2, p.y - ps / 2, ps, ps);
      }
      if (r.id === map.startId) {
        g.lineStyle(Math.max(1, c * 0.04), 0xffc24a, 1).strokeCircle(p.x, p.y, size * 0.16);
      }
    }

    // Bieżąca pozycja: pulsujący pierścień.
    const ring = size * (0.62 + 0.08 * Math.sin(now / 200));
    g.lineStyle(Math.max(2, c * 0.06), 0xffffff, 0.9).strokeCircle(cc.x, cc.y, ring);

    // Przycisk zamknięcia.
    const b = this.closeBtn;
    g.fillStyle(0x0b2a3a, 1).fillRoundedRect(b.x, b.y, b.w, b.h, t * 0.12);
    g.lineStyle(Math.max(1, t * 0.03), 0x2ee6d6, 1).strokeRoundedRect(b.x, b.y, b.w, b.h, t * 0.12);
  }
}
