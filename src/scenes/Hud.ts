import * as Phaser from 'phaser';
import type { Layout } from '../logic/layout';
import type { Vitals } from '../logic/damage';
import type { Rect } from '../logic/types';
import { inRect } from '../logic/types';

export type ButtonId = 'menu' | 'goals' | 'map' | 'inventory' | 'grabber';

type Button = { id: ButtonId; label: string; rect: Rect; enabled: boolean };

const LEFT: [ButtonId, string][] = [
  ['menu', 'MENU'],
  ['goals', 'CELE'],
  ['map', 'MAPA'],
];
const RIGHT: [ButtonId, string][] = [
  ['inventory', 'EKWIP.'],
  ['grabber', 'CHWYTAK'],
];

/** Paski pancerza i tarczy na górnej ścianie pokoju + przyciski boczne (zastępcze). */
export class Hud {
  private g: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];
  /** Stan przycisku chwytaka (zmienia się w trakcie gry). */
  private grabber: { enabled: boolean; label: string } = { enabled: false, label: 'CHWYTAK' };
  private buttons: Button[] = [];
  private info: Phaser.GameObjects.Text;
  private toast: Phaser.GameObjects.Text;
  private toastUntil = 0;
  private layout!: Layout;
  /** Wyświetlane wartości pasków (płynnie dążą do faktycznych). */
  private shown = { shield: -1, armor: -1, at: 0 };

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(100);
    this.info = scene.add.text(0, 0, '', { fontFamily: 'monospace', color: '#6fb7c4' }).setDepth(101);
    this.toast = scene.add
      .text(0, 0, '', { fontFamily: 'monospace', color: '#ffffff', backgroundColor: '#0b2a3a' })
      .setDepth(102)
      .setOrigin(0.5)
      .setVisible(false);
  }

  /** Przelicza przyciski dla nowego układu; zwraca ich prostokąty (do blokowania drążków). */
  relayout(layout: Layout): Rect[] {
    this.layout = layout;
    this.labels.forEach((l) => l.destroy());
    this.labels = [];
    this.buttons = [];
    const t = layout.tile;
    const size = t * 0.85;
    const gap = t * 0.22;
    // Zaokrąglone rogi ekranu: przyciski z dala od rogów.
    const corner = t * 0.75;

    if (layout.mode === 'phone') {
      const place = (panel: Rect, items: [ButtonId, string][]) =>
        items.forEach(([id, label], i) => {
          const margin = t * 0.08;
          const w = Math.min(panel.w - margin * 2, t * 1.25);
          this.buttons.push({
            id,
            label,
            enabled: id !== 'grabber',
            rect: { x: panel.x + (panel.w - w) / 2, y: panel.y + corner + i * (size + gap), w, h: size },
          });
        });
      place(layout.leftPanel!, LEFT);
      place(layout.rightPanel!, RIGHT);
    } else {
      const bar = layout.topBar!;
      const h = Math.min(bar.h - gap * 2, size);
      const w = t * 1.25;
      const y = bar.y + (bar.h - h) / 2;
      LEFT.forEach(([id, label], i) =>
        this.buttons.push({ id, label, enabled: true, rect: { x: bar.x + corner + i * (w + gap), y, w, h } }),
      );
      RIGHT.forEach(([id, label], i) =>
        this.buttons.push({
          id,
          label,
          enabled: id !== 'grabber',
          rect: { x: bar.x + bar.w - corner - (RIGHT.length - i) * (w + gap) + gap, y, w, h },
        }),
      );
    }

    const fontSize = `${Math.round(t * 0.18)}px`;
    for (const b of this.buttons) {
      if (b.id === 'grabber') {
        b.enabled = this.grabber.enabled;
        b.label = this.grabber.label;
      }
      this.labels.push(
        this.scene.add
          .text(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2, b.label, {
            fontFamily: 'monospace',
            fontSize,
            color: b.enabled ? '#bff6ff' : '#4d6670',
          })
          .setOrigin(0.5)
          .setDepth(101),
      );
    }
    this.info.setFontSize(Math.round(t * 0.22));
    this.toast.setFontSize(Math.round(t * 0.3)).setPadding(t * 0.3, t * 0.15, t * 0.3, t * 0.15);
    return this.buttons.map((b) => b.rect);
  }

  /** Aktualizuje przycisk chwytaka (nieaktywny bez chwytaka / w walce, „PUŚĆ” przy niesieniu). */
  setGrabber(enabled: boolean, label: string) {
    if (this.grabber.enabled === enabled && this.grabber.label === label) return;
    this.grabber = { enabled, label };
    const i = this.buttons.findIndex((b) => b.id === 'grabber');
    if (i < 0) return;
    this.buttons[i].enabled = enabled;
    this.buttons[i].label = label;
    this.labels[i]?.setText(label).setColor(enabled ? '#bff6ff' : '#4d6670');
  }

  /** Zwraca id przycisku pod palcem albo null. */
  hit(x: number, y: number): ButtonId | null {
    const b = this.buttons.find((b) => inRect(b.rect, x, y));
    return b ? b.id : null;
  }

  showToast(text: string, now: number) {
    const r = this.layout.room;
    this.toast.setText(text).setPosition(r.x + r.w / 2, r.y + r.h * 0.82).setVisible(true);
    this.toastUntil = now + 1800;
  }

  draw(v: Vitals, infoText: string, now: number) {
    const g = this.g;
    const L = this.layout;
    const t = L.tile;
    g.clear();

    // Paski na górnej ścianie, po lewej stronie (drzwi są na środku).
    const x = L.floor.x;
    const w = t * 6;
    const h = t * 0.16;
    const y1 = L.room.y + t * 0.16;
    const y2 = y1 + h + t * 0.1;
    const bar = (y: number, frac: number, color: number) => {
      g.fillStyle(0x05101a, 0.9).fillRect(x, y, w, h);
      g.fillStyle(color, 1).fillRect(x, y, w * Math.max(0, frac), h);
      g.lineStyle(Math.max(1, t * 0.02), 0x6fb7c4, 0.6).strokeRect(x, y, w, h);
    };
    const dt = this.shown.at ? Math.min(0.1, (now - this.shown.at) / 1000) : 1;
    this.shown.at = now;
    const ease = (cur: number, target: number, max: number) =>
      cur < 0 ? target : target > cur ? Math.min(target, cur + max * 0.6 * dt) : Math.max(target, cur - max * 2 * dt);
    this.shown.shield = ease(this.shown.shield, v.shield, v.maxShield);
    this.shown.armor = ease(this.shown.armor, v.armor, v.maxArmor);
    bar(y1, this.shown.shield / v.maxShield, 0x3aa8ff);
    bar(y2, this.shown.armor / v.maxArmor, 0xff9a2e);

    for (const b of this.buttons) {
      g.fillStyle(0x0b2a3a, b.enabled ? 0.9 : 0.5).fillRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.15);
      g.lineStyle(Math.max(1, t * 0.03), b.enabled ? 0x2ee6d6 : 0x2a3e46, 1).strokeRoundedRect(
        b.rect.x,
        b.rect.y,
        b.rect.w,
        b.rect.h,
        t * 0.15,
      );
    }

    const infoPos = { x: L.floor.x, y: L.floor.y + L.floor.h + t * 0.22 };
    this.info.setText(infoText).setPosition(infoPos.x, infoPos.y);

    if (now > this.toastUntil) this.toast.setVisible(false);
  }
}
