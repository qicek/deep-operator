import * as Phaser from 'phaser';
import type { Layout } from '../logic/layout';
import { inRect, type Rect } from '../logic/types';

type Line = { who: string; text: string };

const PORTRAIT: Record<string, { hair: number; skin: number }> = {
  TOSIA: { hair: 0xf2d27a, skin: 0xf0c9a8 },
  'MAJOR K. ROL': { hair: 0xd8d8d8, skin: 0xd9b090 },
  STACHURA: { hair: 0x8a6f5c, skin: 0x8a6f5c },
};

/**
 * Dymek postaci (Tosia, major, Stachura) u góry pokoju. Nie pauzuje gry,
 * ale nie znika sam — gracz zamyka go przyciskiem (niektórzy czytają dłużej).
 * Kolejne komunikaty czekają w kolejce.
 */
export class Dialog {
  private g: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private queue: Line[] = [];
  private box: Rect | null = null;
  private closeBtn: Rect | null = null;
  private layout!: Layout;

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(350).setVisible(false);
  }

  get open() {
    return this.queue.length > 0;
  }

  relayout(layout: Layout) {
    this.layout = layout;
    if (this.open) this.build();
  }

  say(who: string, text: string) {
    // Ten sam komunikat nie dubluje się w kolejce.
    if (this.queue.some((l) => l.text === text)) return;
    this.queue.push({ who, text });
    if (this.queue.length === 1) this.build();
  }

  /** Czy dotyk trafił w dymek (wtedy nie tworzy drążka). Zamyka po stuknięciu przycisku. */
  hit(x: number, y: number): boolean {
    if (!this.open || !this.box) return false;
    if (this.closeBtn && inRect(this.closeBtn, x, y)) {
      this.queue.shift();
      if (this.open) this.build();
      else this.clear();
      return true;
    }
    return inRect(this.box, x, y);
  }

  private clear() {
    this.g.setVisible(false).clear();
    this.texts.forEach((t) => t.destroy());
    this.texts = [];
    this.box = null;
    this.closeBtn = null;
  }

  private build() {
    this.clear();
    if (!this.layout) return;
    const line = this.queue[0];
    const t = this.layout.tile;
    const r = this.layout.room;
    const box = { x: r.x + t * 0.9, y: r.y + t * 0.95, w: r.w - t * 1.8, h: t * 1.9 };
    this.box = box;
    const g = this.g.setVisible(true);
    g.fillStyle(0x061a26, 0.95).fillRoundedRect(box.x, box.y, box.w, box.h, t * 0.18);
    g.lineStyle(Math.max(2, t * 0.04), 0x2ee6d6, 1).strokeRoundedRect(box.x, box.y, box.w, box.h, t * 0.18);
    // Popiersie (zastępcze, docelowo render 3D).
    const p = PORTRAIT[line.who] ?? PORTRAIT.TOSIA;
    const cx = box.x + t * 0.8;
    const cy = box.y + box.h / 2;
    g.fillStyle(0x0b2a3a, 1).fillCircle(cx, cy, t * 0.62);
    g.fillStyle(p.hair, 1).fillCircle(cx, cy - t * 0.08, t * 0.42);
    g.fillStyle(p.skin, 1).fillCircle(cx, cy + t * 0.04, t * 0.3);
    if (line.who === 'TOSIA') g.fillStyle(0x3a8dff, 1).fillCircle(cx - t * 0.1, cy, t * 0.05).fillCircle(cx + t * 0.1, cy, t * 0.05);
    // Przycisk zamknięcia.
    const cb = { x: box.x + box.w - t * 0.95, y: box.y + t * 0.18, w: t * 0.75, h: t * 0.6 };
    this.closeBtn = cb;
    g.fillStyle(0x0b2a3a, 1).fillRoundedRect(cb.x, cb.y, cb.w, cb.h, t * 0.1);
    g.lineStyle(Math.max(1, t * 0.03), 0x2ee6d6, 1).strokeRoundedRect(cb.x, cb.y, cb.w, cb.h, t * 0.1);
    const fs = t * 0.25;
    const more = this.queue.length > 1 ? `  (${this.queue.length - 1} więcej)` : '';
    this.texts = [
      this.scene.add.text(cb.x + cb.w / 2, cb.y + cb.h / 2, this.queue.length > 1 ? 'DALEJ' : 'OK', { fontFamily: 'monospace', fontSize: `${Math.round(fs * 0.85)}px`, color: '#bff6ff' }).setOrigin(0.5).setDepth(351),
      this.scene.add.text(box.x + t * 1.6, box.y + t * 0.15, line.who + more, { fontFamily: 'monospace', fontSize: `${Math.round(fs * 0.9)}px`, color: '#ffc24a' }).setDepth(351),
      this.scene.add
        .text(box.x + t * 1.6, box.y + t * 0.52, line.text, {
          fontFamily: 'monospace',
          fontSize: `${Math.round(fs)}px`,
          color: '#ffffff',
          wordWrap: { width: box.w - t * 2.7 },
        })
        .setDepth(351),
    ];
  }
}
