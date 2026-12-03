import * as Phaser from 'phaser';
import type { Vitals } from '../logic/damage';
import { autoEquip, discard, moveItem, unequip, type Gear, type SlotRef } from '../logic/gear';
import { SHORT, describe, itemName, weaponStats, type Item } from '../logic/items';
import type { Layout } from '../logic/layout';
import { xpToNext, type RunState } from '../logic/progress';
import { inRect, type Rect } from '../logic/types';

type Cell = { ref: SlotRef; rect: Rect; label?: string };
type Btn = { id: 'equip' | 'unequip' | 'discard' | 'close'; rect: Rect; label: string; danger?: boolean };
export type InvResult = { kind: 'close' } | { kind: 'changed' } | { kind: 'discarded'; item: Item } | null;
type Drag = { from: SlotRef; x0: number; y0: number; x: number; y: number; moved: boolean };

const RARITY_FILL = { common: 0xc9d3d8, rare: 0x2f6fd6, unique: 0xd4a017 };
const RARITY_TEXT = { common: '#0b1c25', rare: '#ffffff', unique: '#1a1200' };
const WEAPON_SLOT_NAMES = ['RAMIĘ L', 'RAMIĘ P', 'BARK L', 'BARK P'];

/**
 * Ekwipunek (własny układ): lewo — statystyki i opis przedmiotu z porównaniem,
 * środek — plecak 3 × 7, prawo — gniazda broni, ulepszeń i narzędzia, dół — legenda.
 */
export class InventoryOverlay {
  open = false;
  gear!: Gear;
  private g: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private cells: Cell[] = [];
  private buttons: Btn[] = [];
  private selected: SlotRef | null = null;
  private confirmDiscard = false;
  private message = '';
  private layout!: Layout;
  private run!: RunState;
  private vitals!: Vitals;
  private mult = 1;
  private drag: Drag | null = null;
  private ghostG: Phaser.GameObjects.Graphics;
  private ghostText: Phaser.GameObjects.Text;

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(400).setVisible(false);
    this.ghostG = scene.add.graphics().setDepth(410).setVisible(false);
    this.ghostText = scene.add.text(0, 0, '', { fontFamily: 'monospace', color: '#0b1c25' }).setOrigin(0.5).setDepth(411).setVisible(false);
  }

  show(layout: Layout, run: RunState, vitals: Vitals, damageMult: number) {
    this.open = true;
    this.layout = layout;
    this.run = run;
    this.gear = run.gear;
    this.vitals = vitals;
    this.mult = damageMult;
    this.selected = null;
    this.message = '';
    this.build();
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.endGhost();
    this.g.setVisible(false).clear();
    this.texts.forEach((t) => t.destroy());
    this.texts = [];
  }

  private item(ref: SlotRef | null): Item | null {
    return ref ? (this.gear[ref.area][ref.index] ?? null) : null;
  }

  /** Dotyk: przycisk albo początek przeciągania przedmiotu. */
  pointerDown(x: number, y: number): InvResult {
    const b = this.buttons.find((b) => inRect(b.rect, x, y));
    if (b) return this.onButton(b.id);
    const c = this.cells.find((c) => inRect(c.rect, x, y));
    if (c && this.item(c.ref)) this.drag = { from: c.ref, x0: x, y0: y, x, y, moved: false };
    else if (c) return this.tapCell(c);
    return null;
  }

  pointerMove(x: number, y: number) {
    if (!this.drag) return;
    this.drag.x = x;
    this.drag.y = y;
    if (!this.drag.moved && Math.hypot(x - this.drag.x0, y - this.drag.y0) > this.layout.tile * 0.15) this.drag.moved = true;
    if (this.drag.moved) this.drawGhost();
  }

  /** Puszczenie: upuszczenie na gnieździe (przeciąganie) albo zwykłe stuknięcie. */
  pointerUp(x: number, y: number): InvResult {
    const d = this.drag;
    this.drag = null;
    this.endGhost();
    if (!d) return null;
    const c = this.cells.find((c) => inRect(c.rect, x, y));
    if (!d.moved) {
      const from = this.cells.find((cc) => cc.ref.area === d.from.area && cc.ref.index === d.from.index)!;
      return this.tapCell(from);
    }
    if (!c || (c.ref.area === d.from.area && c.ref.index === d.from.index)) return null;
    const r = moveItem(this.gear, d.from, c.ref);
    this.message = r.error ?? '';
    if (r.error) {
      this.build();
      return null;
    }
    this.gear = r.gear;
    this.selected = c.ref;
    this.build();
    return { kind: 'changed' };
  }

  /** Stuknięcie: zaznacza przedmiot (opis), drugie stuknięcie innego miejsca przenosi. */
  private tapCell(c: Cell): InvResult {
    this.confirmDiscard = false;
    const it = this.item(c.ref);
    if (!this.selected || !this.item(this.selected)) {
      this.selected = it ? c.ref : null;
      this.message = '';
      this.build();
      return null;
    }
    if (this.selected.area === c.ref.area && this.selected.index === c.ref.index) {
      this.selected = null;
      this.build();
      return null;
    }
    if (it) {
      // Stuknięcie innego przedmiotu: zmiana zaznaczenia (przenosimy przeciąganiem).
      this.selected = c.ref;
      this.message = '';
      this.build();
      return null;
    }
    const r = moveItem(this.gear, this.selected, c.ref);
    this.message = r.error ?? '';
    if (r.error) {
      this.build();
      return null;
    }
    this.gear = r.gear;
    this.selected = c.ref;
    this.build();
    return { kind: 'changed' };
  }

  private drawGhost() {
    const d = this.drag!;
    const it = this.item(d.from);
    if (!it) return;
    const cell = this.cells.find((c) => c.ref.area === d.from.area && c.ref.index === d.from.index)!;
    const w = cell.rect.w;
    const t = this.layout.tile;
    this.ghostG.setVisible(true).clear();
    this.ghostG.fillStyle(RARITY_FILL[it.rarity], 0.9).fillRoundedRect(d.x - w / 2, d.y - w / 2, w, w, t * 0.08);
    this.ghostG.lineStyle(Math.max(3, t * 0.06), 0xe04bff, 1).strokeRoundedRect(d.x - w / 2, d.y - w / 2, w, w, t * 0.08);
    // Podświetlenie miejsca docelowego.
    const target = this.cells.find((c) => inRect(c.rect, d.x, d.y));
    if (target) this.ghostG.lineStyle(Math.max(3, t * 0.06), 0x7dffa8, 1).strokeRoundedRect(target.rect.x, target.rect.y, target.rect.w, target.rect.h, t * 0.08);
    this.ghostText
      .setVisible(true)
      .setText(SHORT[it.type])
      .setColor(RARITY_TEXT[it.rarity])
      .setFontSize(Math.round(w * 0.28))
      .setPosition(d.x, d.y);
  }

  private endGhost() {
    this.ghostG.setVisible(false).clear();
    this.ghostText.setVisible(false);
  }

  private onButton(id: Btn['id']): InvResult {
    if (id === 'close') return { kind: 'close' };
    if (!this.selected) return null;
    const discarded = this.item(this.selected);
    let r: { gear: Gear; error?: string };
    if (id === 'discard') {
      if (!this.confirmDiscard) {
        this.confirmDiscard = true;
        this.build();
        return null;
      }
      r = discard(this.gear, this.selected);
    } else if (id === 'equip') r = autoEquip(this.gear, this.selected);
    else r = unequip(this.gear, this.selected);
    this.confirmDiscard = false;
    this.message = r.error ?? '';
    if (r.error) {
      this.build();
      return null;
    }
    this.gear = r.gear;
    this.selected = null;
    this.build();
    return id === 'discard' && discarded ? { kind: 'discarded', item: discarded } : { kind: 'changed' };
  }

  // ---------- rysowanie ----------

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
    this.cells = [];
    this.buttons = [];

    const L = this.layout;
    const t = L.tile;
    // Okno w obszarze pokoju (jak mapa): boczne przyciski zostają widoczne, rogi ekranu nie ucinają treści.
    const x0 = L.room.x;
    const x1 = L.room.x + L.room.w;
    const y0 = L.room.y;
    const y1 = L.room.y + L.room.h;
    const area = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    g.fillStyle(0x03111a, 1).fillRoundedRect(x0, y0, x1 - x0, y1 - y0, t * 0.2);
    g.lineStyle(Math.max(2, t * 0.04), 0x2ee6d6, 0.8).strokeRoundedRect(x0, y0, x1 - x0, y1 - y0, t * 0.2);

    const pad = t * 0.2;
    const headH = t * 0.7;
    const legendH = t * 0.45;
    const fs = t * 0.22;

    // Nagłówek i zamknięcie.
    this.text(area.x + pad, area.y + pad, 'EKWIPUNEK', t * 0.32, '#bff6ff');
    const close = { x: area.x + area.w - t * 0.6 - t * 1.4, y: area.y + t * 0.35, w: t * 1.4, h: t * 0.6 };
    this.buttons.push({ id: 'close', rect: close, label: '✕ ZAMKNIJ' });

    // Plecak 3 × 7 na środku.
    const contentY = area.y + headH;
    const contentH = area.h - headH - legendH;
    const cell = Math.min((contentH - pad) / 7, t * 1.05) - t * 0.08;
    const gap = t * 0.08;
    const bpW = 3 * cell + 2 * gap;
    const bpX = area.x + (area.w - bpW) / 2;
    const bpY = contentY + (contentH - (7 * cell + 6 * gap)) / 2 + t * 0.15;
    this.text(bpX, bpY - t * 0.35, 'PLECAK', fs, '#6fb7c4');
    for (let i = 0; i < 21; i++) {
      const c = i % 3;
      const r = Math.floor(i / 3);
      this.cells.push({ ref: { area: 'backpack', index: i }, rect: { x: bpX + c * (cell + gap), y: bpY + r * (cell + gap), w: cell, h: cell } });
    }

    // Prawa kolumna: broń (2 × 2), ulepszenia, narzędzie.
    const rx = bpX + bpW + t * 0.5;
    const rw = area.x + area.w - pad - rx;
    const sc = Math.min(cell, (rw - gap * 2) / 3);
    let ry = contentY + t * 0.15;
    this.text(rx, ry, 'BROŃ', fs, '#6fb7c4');
    ry += t * 0.35;
    for (let i = 0; i < this.gear.weapons.length; i++) {
      const c = i % 2;
      const r = Math.floor(i / 2);
      this.cells.push({ ref: { area: 'weapons', index: i }, rect: { x: rx + c * (sc + gap), y: ry + r * (sc + gap), w: sc, h: sc }, label: WEAPON_SLOT_NAMES[i] });
    }
    ry += 2 * (sc + gap) + t * 0.15;
    this.text(rx, ry, 'ULEPSZENIA', fs, '#6fb7c4');
    ry += t * 0.35;
    const perRow = Math.max(2, Math.floor((rw + gap) / (sc + gap)));
    for (let i = 0; i < this.gear.upgrades.length; i++) {
      const c = i % perRow;
      const r = Math.floor(i / perRow);
      this.cells.push({ ref: { area: 'upgrades', index: i }, rect: { x: rx + c * (sc + gap), y: ry + r * (sc + gap), w: sc, h: sc } });
    }
    ry += Math.ceil(this.gear.upgrades.length / perRow) * (sc + gap) + t * 0.15;
    // Narzędzie (chwytak) — stałe gniazdo, na razie nieodzyskane.
    const tool = { x: rx, y: ry, w: sc, h: sc * 0.6 };
    g.fillStyle(0x0b1c25, 1).fillRoundedRect(tool.x, tool.y, tool.w, tool.h, t * 0.08);
    g.lineStyle(Math.max(1, t * 0.025), 0x2a3e46, 1).strokeRoundedRect(tool.x, tool.y, tool.w, tool.h, t * 0.08);
    this.text(tool.x + tool.w / 2, tool.y + tool.h / 2, 'CHWYTAK', t * 0.15, '#4d6670', 0.5);
    this.text(tool.x + tool.w + gap * 2, tool.y + tool.h * 0.2, 'narzędzie:\njeszcze nie odzyskane', t * 0.15, '#4d6670');

    // Komórki.
    for (const c of this.cells) this.drawCell(c);

    // Lewa kolumna: statystyki + opis przedmiotu.
    const lx = area.x + pad;
    const lw = bpX - t * 0.4 - lx;
    this.drawStats(lx, contentY + t * 0.1, lw, fs);
    this.drawDescription(lx, contentY + contentH * 0.42, lw, contentY + contentH - pad, fs);

    // Przyciski.
    for (const b of this.buttons) {
      const col = b.danger ? 0xff3355 : 0x2ee6d6;
      g.fillStyle(b.danger ? 0x3a0f18 : 0x0b2a3a, 1).fillRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.1);
      g.lineStyle(Math.max(1, t * 0.03), col, 1).strokeRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.1);
      this.text(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2, b.label, t * 0.2, '#ffffff', 0.5);
    }

    // Legenda w jednej linii.
    this.text(
      area.x + pad,
      area.y + area.h - legendH + t * 0.1,
      'P1–P3 = poziom przedmiotu · tło: jasne zwykły / niebieskie rzadki / złote unikat · ★ umiejętność specjalna · przeciągnij przedmiot do gniazda',
      t * 0.17,
      '#6fb7c4',
    );
  }

  private drawCell(c: Cell) {
    const g = this.g;
    const t = this.layout.tile;
    const { x, y, w, h } = c.rect;
    const it = this.item(c.ref);
    const sel = this.selected && this.selected.area === c.ref.area && this.selected.index === c.ref.index;
    if (!it) {
      g.fillStyle(0x0b1c25, 1).fillRoundedRect(x, y, w, h, t * 0.08);
      g.lineStyle(Math.max(1, t * 0.025), sel ? 0xe04bff : 0x1f3a46, 1).strokeRoundedRect(x, y, w, h, t * 0.08);
      if (c.label) this.text(x + w / 2, y + h / 2, c.label, t * 0.13, '#2f4a55', 0.5);
      return;
    }
    g.fillStyle(RARITY_FILL[it.rarity], 1).fillRoundedRect(x, y, w, h, t * 0.08);
    g.lineStyle(sel ? Math.max(3, t * 0.07) : Math.max(1, t * 0.025), sel ? 0xe04bff : 0x0b1c25, 1).strokeRoundedRect(x, y, w, h, t * 0.08);
    const col = RARITY_TEXT[it.rarity];
    // Na razie skrót zamiast miniatury 3D (oprawa w M6).
    this.text(x + w / 2, y + h / 2, SHORT[it.type], w * 0.28, col, 0.5);
    this.text(x + w * 0.08, y + h * 0.05, `P${it.tier}`, w * 0.2, col);
    if (it.cat === 'weapon' && it.specials.length) this.text(x + w * 0.68, y + h * 0.04, '★'.repeat(it.specials.length), w * 0.18, col);
    if (it.cat === 'upgrade' && it.type === 'plate') this.text(x + w / 2, y + h * 0.78, `${Math.round((it.durability ?? 1) * 100)}%`, w * 0.17, col, 0.5);
  }

  private drawStats(x: number, y: number, w: number, fs: number) {
    const r = this.run;
    const v = this.vitals;
    const rows: [string, string][] = [
      ['OPERATOR', 'Operator'],
      ['DRON', 'Zwiadowca'],
      ['POZIOM', `${r.level}`],
      ['EXP', `${r.xp} / ${xpToNext(r.level)}`],
      ['GOTÓWKA', `${r.cash} $`],
      ['PANCERZ / TARCZA', `${Math.round(v.armor)} / ${Math.round(v.shield)}`],
      ['OBRAŻENIA', `×${this.mult.toFixed(2)}`],
      ['ZNISZCZONE', `${r.kills}`],
    ];
    const lh = fs * 1.35;
    rows.forEach(([k, val], i) => {
      this.text(x, y + i * lh, k, fs * 0.9, '#6fb7c4');
      this.text(x + w * 0.62, y + i * lh, val, fs * 0.9, '#ffffff');
    });
  }

  private drawDescription(x: number, y: number, w: number, bottom: number, fs: number) {
    const g = this.g;
    const t = this.layout.tile;
    g.lineStyle(Math.max(1, t * 0.02), 0x1f3a46, 1).strokeRoundedRect(x - t * 0.1, y - t * 0.1, w + t * 0.2, bottom - y + t * 0.1, t * 0.1);
    const it = this.item(this.selected);
    if (!it) {
      this.text(x, y, this.message || 'Stuknij przedmiot, żeby zobaczyć opis. Przeciągnij, żeby założyć.', fs * 0.85, this.message ? '#ff8899' : '#6fb7c4').setWordWrapWidth(w);
      return;
    }
    this.text(x, y, itemName(it).toUpperCase(), fs, '#ffc24a').setWordWrapWidth(w);
    const lines = describe(it, this.mult);
    // Porównanie broni z założoną bronią tego samego typu (albo pierwszą założoną).
    if (it.cat === 'weapon' && this.selected!.area === 'backpack') {
      const eq = this.gear.weapons.find((wpn) => wpn?.type === it.type) ?? this.gear.weapons.find(Boolean);
      if (eq) {
        const a = weaponStats(it, this.mult);
        const b = weaponStats(eq, this.mult);
        const d = (v: number) => (v > 0 ? `▲ +${v.toFixed(1)}` : v < 0 ? `▼ ${v.toFixed(1)}` : '=');
        lines.splice(1, 0, ['vs założona', `obr. ${d(a.damage - b.damage)} · strz. ${d(a.rate - b.rate)}`]);
      }
    }
    const lh = fs * 1.2;
    lines.forEach(([k, v], i) => {
      const yy = y + fs * 1.5 + i * lh;
      this.text(x, yy, k, fs * 0.8, k === '★' ? '#ffc24a' : '#6fb7c4');
      const up = v.includes('▲');
      const down = v.includes('▼');
      const color = up && !down ? '#7dffa8' : down && !up ? '#ff8899' : up && down ? '#ffe08a' : '#ffffff';
      this.text(x + w * 0.38, yy, v, fs * 0.8, color).setWordWrapWidth(w * 0.62);
    });
    if (this.message) this.text(x, bottom - t * 1.15, this.message, fs * 0.8, '#ff8899').setWordWrapWidth(w);

    // Przyciski akcji.
    const bh = t * 0.55;
    const by = bottom - bh;
    const bw = (w - t * 0.2) / 2;
    const inSlot = this.selected!.area !== 'backpack';
    this.buttons.push({ id: inSlot ? 'unequip' : 'equip', rect: { x, y: by, w: bw, h: bh }, label: inSlot ? 'ZDEJMIJ' : 'ZAŁÓŻ' });
    this.buttons.push({
      id: 'discard',
      rect: { x: x + bw + t * 0.2, y: by, w: bw, h: bh },
      label: this.confirmDiscard ? 'NA PEWNO?' : 'WYRZUĆ',
      danger: true,
    });
  }
}
