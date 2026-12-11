import * as Phaser from 'phaser';
import type { Layout } from '../logic/layout';
import { inRect, type Rect } from '../logic/types';

export type MenuAction = 'new-map' | 'test-sub3' | 'sound' | 'music' | 'main-menu' | 'close' | null;

/** Proste menu (zastępcze): nowa mapa z potwierdzeniem, powrót do gry. */
export class MenuOverlay {
  open = false;
  private g: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private buttons: { id: 'new' | 'test' | 'sound' | 'music' | 'main' | 'close'; rect: Rect; label: string }[] = [];
  private sound = true;
  private musicOn = true;
  private confirm = false;
  private layout!: Layout;

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(300).setVisible(false);
  }

  show(layout: Layout, sound = true, musicOn = true) {
    this.sound = sound;
    this.musicOn = musicOn;
    this.open = true;
    this.confirm = false;
    this.layout = layout;
    this.build();
  }

  setSound(on: boolean, musicOn: boolean) {
    this.sound = on;
    this.musicOn = musicOn;
    this.build();
  }

  hide() {
    this.open = false;
    this.g.setVisible(false).clear();
    this.texts.forEach((x) => x.destroy());
    this.texts = [];
  }

  hit(x: number, y: number): MenuAction {
    const b = this.buttons.find((b) => inRect(b.rect, x, y));
    if (!b) return null;
    if (b.id === 'close') return 'close';
    if (b.id === 'test') return 'test-sub3';
    if (b.id === 'sound') return 'sound';
    if (b.id === 'music') return 'music';
    if (b.id === 'main') return 'main-menu';
    if (!this.confirm) {
      this.confirm = true;
      this.build();
      return null;
    }
    return 'new-map';
  }

  private build() {
    const t = this.layout.tile;
    const r = this.layout.room;
    const w = t * 6;
    const h = t * 1;
    const cx = r.x + r.w / 2;
    const top = r.y + t * 0.9;
    const step = t * 1.2;
    const items: { id: 'new' | 'test' | 'sound' | 'music' | 'main' | 'close'; label: string }[] = [
      { id: 'close', label: 'WRÓĆ DO GRY' },
      { id: 'sound', label: `EFEKTY: ${this.sound ? 'WŁĄCZONE' : 'WYŁĄCZONE'}` },
      { id: 'music', label: `MUZYKA: ${this.musicOn ? 'WŁĄCZONA' : 'WYŁĄCZONA'}` },
      { id: 'main', label: 'WYJŚCIE DO MENU GŁÓWNEGO' },
      { id: 'test', label: 'TEST: podrozdział 3 (sklep, naprawa)' },
      { id: 'new', label: this.confirm ? 'NA PEWNO? STUKNIJ PONOWNIE' : 'NOWA MAPA (od nowa)' },
    ];
    this.buttons = items.map((b, i) => ({ ...b, rect: { x: cx - w / 2, y: top + t * 0.7 + i * step, w, h: t * 0.95 } }));
    const g = this.g.setVisible(true);
    g.clear();
    g.fillStyle(0x020d15, 0.92).fillRect(r.x, r.y, r.w, r.h);
    for (const b of this.buttons) {
      g.fillStyle(b.id === 'new' && this.confirm ? 0x3a0f18 : 0x0b2a3a, 1).fillRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.15);
      g.lineStyle(Math.max(1, t * 0.03), b.id === 'new' && this.confirm ? 0xff3355 : 0x2ee6d6, 1).strokeRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.15);
    }
    this.texts.forEach((x) => x.destroy());
    const fs = `${Math.round(t * 0.26)}px`;
    this.texts = [
      this.scene.add.text(cx, top, 'MENU', { fontFamily: 'monospace', fontSize: `${Math.round(t * 0.4)}px`, color: '#bff6ff' }).setOrigin(0.5).setDepth(301),
      ...this.buttons.map((b) =>
        this.scene.add.text(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2, b.label, { fontFamily: 'monospace', fontSize: fs, color: '#ffffff' }).setOrigin(0.5).setDepth(301),
      ),
    ];
  }
}
