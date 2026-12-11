// Wspólne elementy ekranów menu: tło głębiny, przyciski z „zużytego metalu”, tekst.
import type * as Phaser from 'phaser';
import { inRect, type Rect } from '../logic/types';
import { readSafeInsets } from './safeArea';

export const FONT = 'monospace';
export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export type Btn = { id: string; rect: Rect; label: string; color: number; small?: boolean; disabled?: boolean; sub?: string };

/** Obszar treści z marginesem na wycięcie aparatu i zaokrąglone rogi. */
export function contentRect(scene: Phaser.Scene): Rect {
  const w = scene.scale.width;
  const h = scene.scale.height;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const ins = readSafeInsets(dpr);
  const m = Math.min(w, h) * 0.04;
  const l = Math.max(ins.left, m * 1.2);
  const r = Math.max(ins.right, m * 1.2);
  return { x: l, y: Math.max(ins.top, m), w: w - l - r, h: h - Math.max(ins.top, m) - Math.max(ins.bottom, m) };
}

type Mote = { x: number; y: number; s: number; v: number; ph: number };

/** Animowane tło: gradient głębiny, plankton, smugi światła z góry, sonar. */
export class DeepBackground {
  private motes: Mote[] = [];
  constructor(private g: Phaser.GameObjects.Graphics) {
    for (let i = 0; i < 70; i++) this.motes.push({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random() * 1.5, v: 0.004 + Math.random() * 0.012, ph: Math.random() * 6 });
  }

  draw(w: number, h: number, time: number, sonar?: { x: number; y: number }) {
    const g = this.g;
    const t = time / 1000;
    g.clear();
    g.fillGradientStyle(0x0a2a3a, 0x0a2a3a, 0x02070c, 0x02070c, 1).fillRect(0, 0, w, h);
    // Smugi światła z powierzchni.
    for (let i = 0; i < 4; i++) {
      const x = w * (0.15 + i * 0.25) + Math.sin(t * 0.3 + i * 1.7) * w * 0.04;
      const wd = w * (0.05 + 0.02 * Math.sin(t * 0.5 + i));
      g.fillStyle(0x7fe8ff, 0.035);
      g.fillTriangle(x - wd * 0.3, 0, x + wd * 0.3, 0, x + wd * 2 + Math.sin(t * 0.2 + i) * w * 0.05, h);
      g.fillTriangle(x - wd * 0.3, 0, x + wd * 2 + Math.sin(t * 0.2 + i) * w * 0.05, h, x - wd * 1.5, h);
    }
    // Plankton dryfujący do góry.
    const u = Math.min(w, h) / 400;
    for (const m of this.motes) {
      const y = ((m.y - t * m.v) % 1 + 1) % 1;
      const x = m.x + Math.sin(t * 0.6 + m.ph) * 0.01;
      g.fillStyle(0x9ff4ff, 0.15 + 0.15 * Math.sin(t * 2 + m.ph)).fillCircle(x * w, y * h, m.s * u);
    }
    if (sonar) {
      for (let k = 0; k < 2; k++) {
        const p = ((t * 0.33 + k * 0.5) % 1);
        g.lineStyle(Math.max(1, u * 1.2), 0x2ee6d6, 0.35 * (1 - p)).strokeCircle(sonar.x, sonar.y, p * Math.min(w, h) * 0.45);
      }
    }
    // Winieta.
    g.fillStyle(0x000000, 0.25).fillRect(0, 0, w, h * 0.04).fillRect(0, h * 0.96, w, h * 0.04);
  }
}

/** Panel z blachy: ciemny środek, nity w rogach, kolorowy pasek akcentu z lewej. */
export function drawPanel(g: Phaser.GameObjects.Graphics, r: Rect, color: number, opts: { pressed?: boolean; disabled?: boolean; alpha?: number; unit?: number } = {}) {
  const u = Math.min(r.w, r.h, opts.unit ?? Infinity);
  const a = opts.alpha ?? 0.92;
  g.fillStyle(opts.pressed ? 0x1d3644 : 0x14232d, a).fillRoundedRect(r.x, r.y, r.w, r.h, u * 0.12);
  g.lineStyle(Math.max(1, u * 0.04), opts.disabled ? 0x3a4650 : 0x4c5d69, 1).strokeRoundedRect(r.x, r.y, r.w, r.h, u * 0.12);
  g.fillStyle(opts.disabled ? 0x3a4650 : color, opts.disabled ? 0.6 : 1).fillRect(r.x + u * 0.12, r.y + r.h * 0.2, Math.max(2, u * 0.08), r.h * 0.6);
  g.fillStyle(0x6b7b86, 1);
  const n = Math.max(1, u * 0.05);
  for (const [x, y] of [[r.x + u * 0.12, r.y + u * 0.12], [r.x + r.w - u * 0.12, r.y + u * 0.12], [r.x + u * 0.12, r.y + r.h - u * 0.12], [r.x + r.w - u * 0.12, r.y + r.h - u * 0.12]])
    g.fillCircle(x, y, n);
}

/** Zarządza przyciskami i tekstami jednego ekranu (odtwarzane przy zmianie ekranu / rozmiaru). */
export class Screen {
  buttons: Btn[] = [];
  texts: Phaser.GameObjects.Text[] = [];
  pressed: string | null = null;
  /** Jednostka ekranu (rozmiar nitów i akcentów na dużych panelach). */
  unit = 40;

  constructor(private scene: Phaser.Scene, public g: Phaser.GameObjects.Graphics) {}

  clear() {
    this.buttons = [];
    this.texts.forEach((t) => t.destroy());
    this.texts = [];
  }

  text(x: number, y: number, s: string, size: number, color = '#d8eef2', o: { ox?: number; oy?: number; bold?: boolean; wrap?: number; align?: string; spacing?: number } = {}) {
    const t = this.scene.add
      .text(x, y, s, {
        fontFamily: FONT,
        fontSize: `${Math.max(8, Math.round(size))}px`,
        color,
        fontStyle: o.bold ? 'bold' : 'normal',
        align: o.align ?? 'left',
        wordWrap: o.wrap ? { width: o.wrap } : undefined,
        letterSpacing: o.spacing ?? 0,
      } as Phaser.Types.GameObjects.Text.TextStyle)
      .setOrigin(o.ox ?? 0, o.oy ?? 0)
      .setDepth(50);
    this.texts.push(t);
    return t;
  }

  button(b: Btn) {
    this.buttons.push(b);
    const size = b.rect.h * (b.small ? 0.36 : 0.4);
    this.text(b.rect.x + b.rect.h * 0.45, b.rect.y + b.rect.h / 2 - (b.sub ? size * 0.45 : 0), b.label, size, b.disabled ? '#5a6a74' : '#e6f6f8', { oy: 0.5, bold: true, spacing: 1 });
    if (b.sub) this.text(b.rect.x + b.rect.h * 0.45, b.rect.y + b.rect.h / 2 + size * 0.55, b.sub, size * 0.62, hex(b.color), { oy: 0.5 });
  }

  drawButtons() {
    for (const b of this.buttons) drawPanel(this.g, b.rect, b.color, { pressed: this.pressed === b.id, disabled: b.disabled, unit: this.unit * 1.3 });
  }

  hit(x: number, y: number): Btn | null {
    return this.buttons.find((b) => !b.disabled && inRect(b.rect, x, y)) ?? null;
  }
}
