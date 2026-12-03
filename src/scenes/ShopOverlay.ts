import * as Phaser from 'phaser';
import { SHORT, describe, itemName, itemValue, rollItem, type Item } from '../logic/items';
import type { Layout } from '../logic/layout';
import type { RunState } from '../logic/progress';
import { makeRng } from '../logic/rng';
import { inRect, type Rect } from '../logic/types';

export const OFFER_COUNT = 7;
export const sellPrice = (i: Item) => Math.floor(itemValue(i) / 2 / 10) * 10;

/** Asortyment teleportera: stały dla danego odświeżenia (zmienia się po każdym zaliczonym celu). */
export function shopOffers(run: RunState): Item[] {
  const rng = makeRng(`${run.seed}/shop/${run.shopRefresh}`);
  return Array.from({ length: OFFER_COUNT }, () => rollItem(rng, { subchapter: run.subchapter + 1, depthFrac: 0.5, rarityBonus: 0 }));
}

export type ShopResult =
  | { kind: 'close' }
  | { kind: 'buy'; index: number; item: Item; price: number }
  | { kind: 'sell'; slot: number; price: number }
  | null;

const RARITY_FILL = { common: 0xc9d3d8, rare: 0x2f6fd6, unique: 0xd4a017 };
const RARITY_TEXT = { common: '#0b1c25', rare: '#ffffff', unique: '#1a1200' };
const LINES = [
  'Bierzesz albo nie bierzesz. Złom sam się nie sprzeda.',
  'Teleport gotowy. Mów, czego trzeba.',
  'Świeża dostawa z bazy. Nie marudź.',
  'Odsyłaj, co ci zbędne. Wszystko się przyda.',
];

/**
 * Teleporter zaopatrzenia (Stachura): lewo — lista dostaw (wiersze, nie siatka),
 * środek — plecak 3 × 7 (to samo miejsce co w ekwipunku), prawo — Stachura, opis, KUP / ODEŚLIJ.
 */
export class ShopOverlay {
  open = false;
  private g: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private rows: { index: number; rect: Rect }[] = [];
  private cells: { index: number; rect: Rect }[] = [];
  private buttons: { id: 'buy' | 'sell' | 'close'; rect: Rect; label: string }[] = [];
  private sel: { from: 'shop' | 'bag'; index: number } | null = null;
  private say = '';
  private layout!: Layout;
  private run!: RunState;
  private offers: Item[] = [];

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(400).setVisible(false);
  }

  show(layout: Layout, run: RunState) {
    this.open = true;
    this.layout = layout;
    this.sel = null;
    this.say = LINES[Math.floor(Math.random() * LINES.length)];
    this.update(run);
  }

  /** Odświeżenie po zakupie / sprzedaży. */
  update(run: RunState, say?: string) {
    this.run = run;
    this.offers = shopOffers(run);
    if (say) this.say = say;
    this.build();
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.g.setVisible(false).clear();
    this.texts.forEach((t) => t.destroy());
    this.texts = [];
  }

  hit(x: number, y: number): ShopResult {
    const b = this.buttons.find((b) => inRect(b.rect, x, y));
    if (b?.id === 'close') return { kind: 'close' };
    if (b?.id === 'buy' && this.sel?.from === 'shop') {
      const item = this.offers[this.sel.index];
      const price = itemValue(item);
      if (this.run.cash < price) return this.speak('Za mało gotówki, operatorze.');
      if (!this.run.gear.backpack.includes(null)) return this.speak('Plecak pełny. Najpierw coś odeślij.');
      const r: ShopResult = { kind: 'buy', index: this.sel.index, item, price };
      this.sel = null;
      this.say = 'Leci. Trzymaj.';
      return r;
    }
    if (b?.id === 'sell' && this.sel?.from === 'bag') {
      const item = this.run.gear.backpack[this.sel.index];
      if (!item) return null;
      const r: ShopResult = { kind: 'sell', slot: this.sel.index, price: sellPrice(item) };
      this.sel = null;
      this.say = 'Odebrałem. Coś się z tego zrobi.';
      return r;
    }
    const row = this.rows.find((r) => inRect(r.rect, x, y));
    if (row) {
      this.sel = { from: 'shop', index: row.index };
      this.build();
      return null;
    }
    const cell = this.cells.find((c) => inRect(c.rect, x, y));
    if (cell && this.run.gear.backpack[cell.index]) {
      this.sel = { from: 'bag', index: cell.index };
      this.build();
    }
    return null;
  }

  private speak(text: string): null {
    this.say = text;
    this.build();
    return null;
  }

  private text(x: number, y: number, s: string, size: number, color = '#bff6ff', origin = 0) {
    const t = this.scene.add
      .text(x, y, s, { fontFamily: 'monospace', fontSize: `${Math.round(size)}px`, color })
      .setOrigin(origin, origin === 0.5 ? 0.5 : 0)
      .setDepth(401);
    this.texts.push(t);
    return t;
  }

  private build() {
    const g = this.g.setVisible(true);
    g.clear();
    this.texts.forEach((t) => t.destroy());
    this.texts = [];
    this.rows = [];
    this.cells = [];
    this.buttons = [];
    const L = this.layout;
    const t = L.tile;
    // Okno w obszarze pokoju (jak mapa): boczne przyciski zostają widoczne, rogi ekranu nie ucinają treści.
    const x0 = L.room.x;
    const x1 = L.room.x + L.room.w;
    const y0 = L.room.y;
    const y1 = L.room.y + L.room.h;
    g.fillStyle(0x03111a, 1).fillRoundedRect(x0, y0, x1 - x0, y1 - y0, t * 0.2);
    g.lineStyle(Math.max(2, t * 0.04), 0x2ee6d6, 0.8).strokeRoundedRect(x0, y0, x1 - x0, y1 - y0, t * 0.2);
    const pad = t * 0.2;
    const fs = t * 0.22;

    this.text(x0 + pad, y0 + pad, 'TELEPORTER ZAOPATRZENIA', t * 0.3, '#ffc24a');
    this.text(x0 + pad, y0 + pad + t * 0.38, `Gotówka: ${this.run.cash} $`, fs, '#ffffff');
    this.buttons.push({ id: 'close', rect: { x: x1 - t * 2, y: y0 + t * 0.35, w: t * 1.4, h: t * 0.6 }, label: '✕ ZAMKNIJ' });

    // Plecak 3 × 7 na środku (jak w ekwipunku).
    const contentY = y0 + t * 0.9;
    const contentH = y1 - contentY - pad;
    const gap = t * 0.08;
    const cell = Math.min((contentH - pad) / 7, t * 1.0) - gap;
    const bpW = 3 * cell + 2 * gap;
    const bpX = x0 + (x1 - x0 - bpW) / 2;
    const bpY = contentY + t * 0.35;
    this.text(bpX, bpY - t * 0.33, 'PLECAK (stuknij, by odesłać)', fs * 0.8, '#6fb7c4');
    for (let i = 0; i < 21; i++) {
      const rect = { x: bpX + (i % 3) * (cell + gap), y: bpY + Math.floor(i / 3) * (cell + gap), w: cell, h: cell };
      this.cells.push({ index: i, rect });
      this.drawItem(this.run.gear.backpack[i], rect, this.sel?.from === 'bag' && this.sel.index === i);
    }

    // Lewa kolumna: lista dostaw.
    const lx = x0 + pad;
    const lw = bpX - t * 0.4 - lx;
    this.text(lx, contentY, 'DOSTAWY OD STACHURY', fs, '#6fb7c4');
    const rowH = Math.min(t * 0.75, (contentH - t * 0.5) / OFFER_COUNT);
    this.offers.forEach((it, i) => {
      const bought = this.run.shopBought.includes(i);
      const rect = { x: lx, y: contentY + t * 0.4 + i * rowH, w: lw, h: rowH - t * 0.08 };
      const sel = this.sel?.from === 'shop' && this.sel.index === i;
      g.fillStyle(bought ? 0x070f14 : 0x0b1c25, 1).fillRoundedRect(rect.x, rect.y, rect.w, rect.h, t * 0.08);
      g.lineStyle(sel ? Math.max(3, t * 0.06) : 1, sel ? 0xe04bff : 0x1f3a46, 1).strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, t * 0.08);
      const chip = { x: rect.x + t * 0.08, y: rect.y + t * 0.06, w: rect.h - t * 0.12, h: rect.h - t * 0.12 };
      if (bought) {
        this.text(rect.x + t * 0.2, rect.y + rect.h / 2 - fs * 0.5, 'sprzedane', fs * 0.85, '#2f4a55');
        return;
      }
      this.drawItem(it, chip, false);
      this.text(chip.x + chip.w + t * 0.15, rect.y + rect.h / 2 - fs * 0.5, itemName(it), fs * 0.85, '#ffffff');
      this.text(rect.x + rect.w - t * 0.15, rect.y + rect.h / 2, `${itemValue(it)} $`, fs * 0.85, this.run.cash >= itemValue(it) ? '#ffc24a' : '#7a6a40', 0.5).setOrigin(1, 0.5);
      this.rows.push({ index: i, rect });
    });

    // Prawa kolumna: Stachura, opis, akcja.
    const rx = bpX + bpW + t * 0.4;
    const rw = x1 - pad - rx;
    let ry = contentY;
    // Popiersie (zastępcze): łysa głowa z blizną.
    const face = { x: rx + t * 0.5, y: ry + t * 0.55 };
    g.fillStyle(0x8a6f5c, 1).fillCircle(face.x, face.y, t * 0.42);
    g.lineStyle(Math.max(2, t * 0.05), 0x4a2f25, 1).lineBetween(face.x - t * 0.25, face.y - t * 0.3, face.x + t * 0.1, face.y + t * 0.25);
    g.fillStyle(0x1b262d, 1).fillRect(face.x - t * 0.42, face.y + t * 0.35, t * 0.84, t * 0.25);
    this.text(rx + t * 1.1, ry, 'STACHURA', fs, '#ffc24a');
    this.text(rx + t * 1.1, ry + t * 0.3, `„${this.say}”`, fs * 0.8, '#ffffff').setWordWrapWidth(rw - t * 1.1);
    ry += t * 1.4;
    const item = this.sel ? (this.sel.from === 'shop' ? this.offers[this.sel.index] : this.run.gear.backpack[this.sel.index]) : null;
    if (item) {
      this.text(rx, ry, itemName(item).toUpperCase(), fs, '#ffc24a').setWordWrapWidth(rw);
      describe(item).forEach(([k, v], i) => {
        this.text(rx, ry + t * 0.35 + i * fs * 1.2, k, fs * 0.78, k === '★' ? '#ffc24a' : '#6fb7c4');
        this.text(rx + rw * 0.35, ry + t * 0.35 + i * fs * 1.2, v, fs * 0.78, '#ffffff').setWordWrapWidth(rw * 0.65);
      });
      const btn = { x: rx, y: y1 - pad - t * 0.65, w: rw, h: t * 0.6 };
      if (this.sel!.from === 'shop') this.buttons.push({ id: 'buy', rect: btn, label: `KUP · ${itemValue(item)} $` });
      else this.buttons.push({ id: 'sell', rect: btn, label: `ODEŚLIJ · +${sellPrice(item)} $` });
    } else {
      this.text(rx, ry, 'Stuknij dostawę, żeby kupić,\nalbo przedmiot w plecaku,\nżeby go odesłać (50% wartości).', fs * 0.8, '#6fb7c4');
    }
    for (const b of this.buttons) {
      const buy = b.id === 'buy';
      g.fillStyle(buy ? 0x5a1a7a : 0x0b2a3a, 1).fillRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.1);
      g.lineStyle(Math.max(1, t * 0.03), buy ? 0xe04bff : 0x2ee6d6, 1).strokeRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.1);
      this.text(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2, b.label, t * 0.22, '#ffffff', 0.5);
    }
  }

  private drawItem(it: Item | null, r: Rect, sel: boolean) {
    const g = this.g;
    const t = this.layout.tile;
    if (!it) {
      g.fillStyle(0x0b1c25, 1).fillRoundedRect(r.x, r.y, r.w, r.h, t * 0.08);
      g.lineStyle(1, 0x1f3a46, 1).strokeRoundedRect(r.x, r.y, r.w, r.h, t * 0.08);
      return;
    }
    g.fillStyle(RARITY_FILL[it.rarity], 1).fillRoundedRect(r.x, r.y, r.w, r.h, t * 0.08);
    g.lineStyle(sel ? Math.max(3, t * 0.07) : 1, sel ? 0xe04bff : 0x0b1c25, 1).strokeRoundedRect(r.x, r.y, r.w, r.h, t * 0.08);
    this.text(r.x + r.w / 2, r.y + r.h / 2, SHORT[it.type], r.w * 0.28, RARITY_TEXT[it.rarity], 0.5);
    this.text(r.x + r.w * 0.08, r.y + r.h * 0.04, `P${it.tier}`, r.w * 0.2, RARITY_TEXT[it.rarity]);
  }
}
