// Ekran ładowania, ekran tytułowy, menu główne, hangar, opcje, test dźwięku, autorzy.
import * as Phaser from 'phaser';
import { audio } from '../audio/engine';
import { music, TRACK_LABELS, type TrackName } from '../audio/music';
import { play, SFX_LABELS, type SfxName } from '../audio/sfx';
import { drawDrone, DRONE_LABEL, PAL, type DroneKind } from '../art/sprites';
import { DRONES } from '../config/balance';
import { clearRun, loadRun } from '../logic/save';
import type { Rect } from '../logic/types';
import { contentRect, DeepBackground, drawPanel, hex, Screen } from './ui';

const DRONE_KEY = 'deep-operator/drone';
const PICK_KEY = 'deep-operator/drone-pick';
const KINDS: DroneKind[] = ['scout', 'colossus', 'tinker'];

const readKind = (key: string): DroneKind | null => {
  try {
    const v = localStorage.getItem(key);
    return v && (KINDS as string[]).includes(v) ? (v as DroneKind) : null;
  } catch {
    return null;
  }
};
/** Dron bieżącej gry (ustalany przy NOWEJ GRZE). */
export const chosenDrone = (): DroneKind => readKind(DRONE_KEY) ?? 'scout';
const pickedDrone = (): DroneKind => readKind(PICK_KEY) ?? chosenDrone();

type Phase = 'boot' | 'title' | 'main' | 'hangar' | 'options' | 'sound' | 'credits';

const STAT_NAMES: [keyof (typeof DRONES)['scout'], string][] = [
  ['P', 'Pancerz'],
  ['T', 'Tarcza'],
  ['Pr', 'Prędkość'],
  ['O', 'Siła ognia'],
  ['Z', 'Zasięg'],
];

const BOOT_LINES = ['Łączenie z dronem…', 'Kalibracja sonaru…', 'Synchronizacja z Tosią…', 'Ciśnienie kadłuba: OK', 'Gotowe.'];

export class MenuScene extends Phaser.Scene {
  private bgG!: Phaser.GameObjects.Graphics;
  private uiG!: Phaser.GameObjects.Graphics;
  private fxG!: Phaser.GameObjects.Graphics;
  private bg!: DeepBackground;
  private ui!: Screen;
  private phase: Phase = 'boot';
  private phaseAt = 0;
  private confirmNew = false;
  private dynamic: Phaser.GameObjects.Text[] = [];
  private bootText?: Phaser.GameObjects.Text;
  private tapText?: Phaser.GameObjects.Text;
  private dronePreview: { kind: DroneKind; x: number; y: number; r: number }[] = [];
  private sliders: { id: 'sfx' | 'music'; rect: Rect }[] = [];
  private dragging: 'sfx' | 'music' | null = null;
  private soundBtnColor: Record<string, number> = {};

  constructor() {
    super('menu');
  }

  init(data: { skipBoot?: boolean }) {
    this.phase = data?.skipBoot ? 'main' : 'boot';
  }

  create() {
    this.bgG = this.add.graphics();
    this.fxG = this.add.graphics().setDepth(20);
    this.uiG = this.add.graphics().setDepth(10);
    this.bg = new DeepBackground(this.bgG);
    this.ui = new Screen(this, this.uiG);
    this.phaseAt = this.time.now;
    this.build();

    const onResize = () => this.build();
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, onResize));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.dragging && this.setSlider(this.dragging, p.x));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    if (this.phase !== 'boot') music.play('menu');
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.phaseAt = this.time.now;
    this.confirmNew = false;
    this.build();
  }

  // ---------- budowa ekranów ----------

  private build() {
    this.ui.clear();
    this.dynamic = [];
    this.dronePreview = [];
    this.sliders = [];
    this.bootText = this.tapText = undefined;
    const c = contentRect(this);
    const u = Math.min(c.w / 24, c.h / 12);
    const ui = this.ui;
    ui.unit = u;

    const title = (y: number, size: number) => {
      ui.text(c.x, y, 'DEEP OPERATOR', size, hex(PAL.turquoise), { bold: true, spacing: size * 0.12 });
    };
    const back = () => ui.button({ id: 'back', label: '‹ WRÓĆ', color: PAL.steel, rect: { x: c.x, y: c.y + c.h - u * 1.3, w: u * 4.5, h: u * 1.2 }, small: true });
    const header = (s: string) => ui.text(c.x, c.y, s, u * 0.9, hex(PAL.turquoise), { bold: true, spacing: u * 0.08 });

    switch (this.phase) {
      case 'boot':
      case 'title': {
        const cx = c.x + c.w / 2;
        ui.text(cx, c.y + c.h * 0.3, 'DEEP OPERATOR', u * 2.1, hex(PAL.turquoise), { ox: 0.5, oy: 0.5, bold: true, spacing: u * 0.3 });
        ui.text(cx, c.y + c.h * 0.3 + u * 1.7, 'ROK 2089 · AI PRZEJĘŁA ŚWIAT · TY PRZEJMUJESZ DRONA', u * 0.48, '#9fb3b8', { ox: 0.5, oy: 0.5, spacing: 2 });
        this.bootText = ui.text(cx, c.y + c.h * 0.72 + u * 0.8, '', u * 0.42, '#7fa8b4', { ox: 0.5, oy: 0.5 });
        this.tapText = ui.text(cx, c.y + c.h * 0.78, 'DOTKNIJ EKRANU', u * 0.6, '#e6f6f8', { ox: 0.5, oy: 0.5, bold: true, spacing: 3 }).setVisible(false);
        ui.text(c.x + c.w, c.y + c.h, 'wersja testowa 0.5', u * 0.35, '#4c6470', { ox: 1, oy: 1 });
        break;
      }
      case 'main': {
        title(c.y, u * 1.3);
        ui.text(c.x, c.y + u * 1.6, 'ROZDZIAŁ 1 · GŁĘBIA', u * 0.45, '#9fb3b8', { spacing: 2 });
        const save = loadRun(window.localStorage);
        const bw = Math.min(c.w * 0.42, u * 11);
        const bh = u * 1.45;
        let y = c.y + u * 3;
        if (save) {
          ui.button({ id: 'continue', label: 'KONTYNUUJ', sub: `podrozdział ${save.subchapter} · poziom ${save.level} · ${DRONE_LABEL[chosenDrone()].name}`, color: PAL.green, rect: { x: c.x, y, w: bw, h: bh } });
          y += bh + u * 0.35;
        }
        ui.button({
          id: 'new',
          label: this.confirmNew ? 'NADPISAĆ ZAPIS? STUKNIJ' : 'NOWA GRA',
          sub: `dron: ${DRONE_LABEL[pickedDrone()].name}`,
          color: this.confirmNew ? PAL.red : PAL.amber,
          rect: { x: c.x, y, w: bw, h: bh },
        });
        y += bh + u * 0.35;
        ui.button({ id: 'hangar', label: 'HANGAR', sub: 'wybór drona', color: PAL.violet, rect: { x: c.x, y, w: bw, h: bh } });
        y += bh + u * 0.6;
        const sw = (bw - u * 0.3) / 2;
        const sh = u * 1.1;
        ui.button({ id: 'options', label: 'OPCJE', color: PAL.steel, small: true, rect: { x: c.x, y, w: sw, h: sh } });
        ui.button({ id: 'credits', label: 'AUTORZY', color: PAL.steel, small: true, rect: { x: c.x + sw + u * 0.3, y, w: sw, h: sh } });
        y += sh + u * 0.3;
        ui.button({ id: 'gallery', label: 'GALERIA', color: PAL.magenta, small: true, rect: { x: c.x, y, w: sw, h: sh } });
        ui.button({ id: 'sound', label: 'TEST DŹWIĘKU', color: PAL.magenta, small: true, rect: { x: c.x + sw + u * 0.3, y, w: sw, h: sh } });
        // Podgląd drona po prawej.
        const k = save ? chosenDrone() : pickedDrone();
        const px = c.x + bw + (c.w - bw) / 2;
        this.dronePreview.push({ kind: k, x: px, y: c.y + c.h * 0.5, r: Math.min(c.h * 0.22, (c.w - bw) * 0.2) });
        ui.text(px, c.y + c.h * 0.5 + Math.min(c.h * 0.22, (c.w - bw) * 0.2) * 2, DRONE_LABEL[k].name, u * 0.6, hex(DRONE_LABEL[k].color), { ox: 0.5, oy: 0.5, bold: true, spacing: 3 });
        break;
      }
      case 'hangar': {
        header('HANGAR');
        const save = loadRun(window.localStorage);
        ui.text(c.x + c.w, c.y + u * 0.2, save ? 'Wybrany dron poleci od NOWEJ GRY.' : 'Stuknij kartę, żeby wybrać drona.', u * 0.4, '#9fb3b8', { ox: 1 });
        const gap = u * 0.4;
        const cw = (c.w - gap * 2) / 3;
        const top = c.y + u * 1.5;
        const ch = c.h - u * 3.1;
        const pick = pickedDrone();
        KINDS.forEach((k, i) => {
          const r = { x: c.x + i * (cw + gap), y: top, w: cw, h: ch };
          const L = DRONE_LABEL[k];
          this.ui.buttons.push({ id: `pick-${k}`, rect: r, label: '', color: L.color });
          ui.text(r.x + cw / 2, r.y + u * 0.5, L.name, u * 0.62, hex(L.color), { ox: 0.5, bold: true, spacing: 3 });
          if (k === pick) ui.text(r.x + cw / 2, r.y + u * 1.25, '● WYBRANY', u * 0.36, hex(PAL.green), { ox: 0.5 });
          this.dronePreview.push({ kind: k, x: r.x + cw / 2, y: r.y + ch * 0.33, r: Math.min(cw * 0.14, ch * 0.1) });
          const sy = r.y + ch * 0.53;
          STAT_NAMES.forEach(([key, name], j) => {
            ui.text(r.x + u * 0.6, sy + j * u * 0.55, name, u * 0.34, '#b8cdd2', { oy: 0.5 });
            void key;
          });
          ui.text(r.x + cw / 2, r.y + ch - u * 0.35, L.blurb, u * 0.32, '#8ea4ab', { ox: 0.5, oy: 1, wrap: cw - u * 0.8, align: 'center' });
        });
        back();
        break;
      }
      case 'options': {
        header('OPCJE');
        const sw = Math.min(c.w * 0.6, u * 14);
        const x0 = c.x + (c.w - sw) / 2;
        (['sfx', 'music'] as const).forEach((id, i) => {
          const y = c.y + u * 3 + i * u * 2.4;
          ui.text(x0, y - u * 0.9, id === 'sfx' ? 'EFEKTY DŹWIĘKOWE' : 'MUZYKA', u * 0.48, '#d8eef2', { bold: true, spacing: 2 });
          this.sliders.push({ id, rect: { x: x0, y: y - u * 0.35, w: sw, h: u * 0.7 } });
        });
        ui.text(x0, c.y + u * 8, 'Dźwięk i muzyka są generowane na bieżąco w grze.\nW trakcie gry: MENU → EFEKTY / MUZYKA.', u * 0.36, '#7fa8b4');
        back();
        break;
      }
      case 'sound': {
        header('TEST DŹWIĘKU');
        ui.text(c.x + c.w, c.y + u * 0.2, 'Stuknij, żeby odsłuchać', u * 0.4, '#9fb3b8', { ox: 1 });
        const tracks = Object.keys(TRACK_LABELS) as TrackName[];
        const mw = (c.w - u * 0.3 * tracks.length) / (tracks.length + 1);
        const my = c.y + u * 1.4;
        tracks.forEach((tr, i) =>
          ui.button({
            id: `music-${tr}`,
            label: `♪ ${TRACK_LABELS[tr]}`,
            small: true,
            color: music.current === tr ? PAL.green : PAL.violet,
            rect: { x: c.x + i * (mw + u * 0.3), y: my, w: mw, h: u * 1.0 },
          }),
        );
        ui.button({ id: 'music-stop', label: '■ CISZA', small: true, color: PAL.red, rect: { x: c.x + tracks.length * (mw + u * 0.3), y: my, w: mw, h: u * 1.0 } });
        const names = Object.keys(SFX_LABELS) as SfxName[];
        const cols = 5;
        const gap = u * 0.2;
        const bw = (c.w - gap * (cols - 1)) / cols;
        const rows = Math.ceil(names.length / cols);
        const top = my + u * 1.35;
        const bh = Math.min(u * 0.95, (c.y + c.h - u * 1.5 - top) / rows - gap);
        names.forEach((n, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const color = n.startsWith('shot') ? PAL.turquoise : n.startsWith('ui') ? PAL.steel : n === 'secret' || n === 'czoko' ? PAL.magenta : PAL.amber;
          this.soundBtnColor[n] = color;
          ui.button({ id: `sfx-${n}`, label: SFX_LABELS[n], small: true, color, rect: { x: c.x + col * (bw + gap), y: top + row * (bh + gap), w: bw, h: bh } });
        });
        back();
        break;
      }
      case 'credits': {
        header('AUTORZY');
        const lines = [
          ['Pomysł i projekt gry', 'Karol Kotowski'],
          ['Programowanie, grafika, dźwięk i muzyka', 'Claude (Anthropic) — wszystko generowane w kodzie'],
          ['Silnik', 'Phaser 4 (licencja MIT)'],
          ['Aplikacja Android', 'Capacitor (licencja MIT)'],
        ];
        lines.forEach(([a, b], i) => {
          const y = c.y + u * 2 + i * u * 1.6;
          ui.text(c.x + c.w / 2, y, a, u * 0.4, '#7fa8b4', { ox: 0.5 });
          ui.text(c.x + c.w / 2, y + u * 0.6, b, u * 0.55, '#e6f6f8', { ox: 0.5, bold: true });
        });
        back();
        break;
      }
    }
  }

  // ---------- dotyk ----------

  private onDown(p: Phaser.Input.Pointer) {
    audio.unlock();
    if (this.phase === 'boot') return;
    if (this.phase === 'title') {
      play('ui_open');
      music.play('menu');
      this.go('main');
      return;
    }
    const s = this.sliders.find((sl) => p.x >= sl.rect.x - 20 && p.x <= sl.rect.x + sl.rect.w + 20 && Math.abs(p.y - (sl.rect.y + sl.rect.h / 2)) < sl.rect.h * 1.2);
    if (s) {
      this.dragging = s.id;
      this.setSlider(s.id, p.x);
      return;
    }
    const b = this.ui.hit(p.x, p.y);
    this.ui.pressed = b?.id ?? null;
  }

  private onUp(p: Phaser.Input.Pointer) {
    if (this.dragging) {
      if (this.dragging === 'sfx') play('ui_click');
      this.dragging = null;
      return;
    }
    const b = this.ui.hit(p.x, p.y);
    const was = this.ui.pressed;
    this.ui.pressed = null;
    if (!b || b.id !== was) return;
    this.action(b.id);
  }

  private setSlider(id: 'sfx' | 'music', x: number) {
    const s = this.sliders.find((sl) => sl.id === id);
    if (!s) return;
    audio.set(id, (x - s.rect.x) / s.rect.w);
  }

  private action(id: string) {
    if (id.startsWith('sfx-')) {
      play(id.slice(4) as SfxName);
      return;
    }
    if (id.startsWith('music-')) {
      play('ui_click');
      const tr = id.slice(6);
      music.play(tr === 'stop' ? null : (tr as TrackName));
      this.build();
      return;
    }
    if (id.startsWith('pick-')) {
      play('ui_click');
      try {
        localStorage.setItem(PICK_KEY, id.slice(5));
      } catch {
        /* nic */
      }
      this.build();
      return;
    }
    switch (id) {
      case 'continue':
        play('ui_open');
        this.scene.start('room');
        return;
      case 'new':
        if (loadRun(window.localStorage) && !this.confirmNew) {
          play('wrong');
          this.confirmNew = true;
          this.build();
          return;
        }
        play('teleport');
        clearRun(window.localStorage);
        try {
          localStorage.setItem(DRONE_KEY, pickedDrone());
        } catch {
          /* nic */
        }
        this.scene.start('room');
        return;
      case 'back':
        play('ui_back');
        if (this.phase === 'sound') music.play('menu');
        this.go('main');
        return;
      case 'gallery':
        play('ui_open');
        this.scene.start('gallery');
        return;
      case 'hangar':
      case 'options':
      case 'sound':
      case 'credits':
        play('ui_open');
        this.go(id);
        return;
    }
  }

  // ---------- animacja ----------

  update(time: number) {
    const w = this.scale.width;
    const h = this.scale.height;
    const c = contentRect(this);
    const u = Math.min(c.w / 24, c.h / 12);
    this.bg.draw(w, h, time, this.phase === 'main' && this.dronePreview[0] ? this.dronePreview[0] : { x: w / 2, y: h * 0.45 });
    this.uiG.clear();
    this.fxG.clear();
    const el = time - this.phaseAt;

    if (this.phase === 'boot' || this.phase === 'title') {
      const dur = 2400;
      const p = Math.min(1, el / dur);
      const bw = Math.min(c.w * 0.5, u * 12);
      const bx = c.x + (c.w - bw) / 2;
      const by = c.y + c.h * 0.72;
      if (this.phase === 'boot') {
        drawPanel(this.uiG, { x: bx - u * 0.15, y: by - u * 0.15, w: bw + u * 0.3, h: u * 0.6 }, PAL.turquoise, { alpha: 0.6 });
        this.uiG.fillStyle(PAL.turquoise, 1).fillRect(bx + u * 0.3, by + u * 0.05, (bw - u * 0.4) * p, u * 0.2);
        this.bootText?.setText(BOOT_LINES[Math.min(BOOT_LINES.length - 1, Math.floor(p * BOOT_LINES.length))]);
        if (p >= 1) {
          this.phase = 'title';
          this.phaseAt = time;
          this.bootText?.setVisible(false);
          this.tapText?.setVisible(true);
        }
      } else {
        this.tapText?.setAlpha(0.45 + 0.55 * Math.abs(Math.sin(el / 600)));
      }
      // Dron przepływający przez ekran tytułowy.
      const dx = c.x + ((el / 9000 + 0.2) % 1.2) * (c.w + u * 4) - u * 2;
      drawDrone(this.fxG, u * 0.7, 'scout', dx, c.y + c.h * 0.55 + Math.sin(el / 700) * u * 0.3, el / 500);
      return;
    }

    this.ui.drawButtons();

    for (const d of this.dronePreview) {
      // Podgląd z góry: dron rysowany w osi +x; obracamy przez rysowanie w obróconym układzie.
      const g = this.fxG;
      const halo = d.r * 1.6;
      g.lineStyle(Math.max(1, u * 0.05), DRONE_LABEL[d.kind].color, 0.25).strokeCircle(d.x, d.y, halo);
      g.lineStyle(Math.max(1, u * 0.03), DRONE_LABEL[d.kind].color, 0.15).strokeCircle(d.x, d.y, halo * 1.25);
      drawDrone(g, d.r, d.kind, d.x, d.y, time / 600);
    }

    if (this.phase === 'hangar') {
      const gap = u * 0.4;
      const cw = (c.w - gap * 2) / 3;
      const ch = c.h - u * 3.1;
      KINDS.forEach((k, i) => {
        const r = { x: c.x + i * (cw + gap), y: c.y + u * 1.5, w: cw, h: ch };
        const sel = pickedDrone() === k;
        if (sel) this.uiG.lineStyle(Math.max(2, u * 0.08), DRONE_LABEL[k].color, 1).strokeRoundedRect(r.x - u * 0.06, r.y - u * 0.06, r.w + u * 0.12, r.h + u * 0.12, u * 0.2);
        const st = DRONES[k];
        const sy = r.y + ch * 0.53;
        STAT_NAMES.forEach(([key], j) => {
          const bx = r.x + u * 3.6;
          const bw = r.w - u * 4.2;
          for (let s = 0; s < 5; s++) {
            const on = s < st[key];
            this.uiG.fillStyle(on ? DRONE_LABEL[k].color : 0x24333d, on ? 1 : 1).fillRect(bx + s * (bw / 5), sy + j * u * 0.55 - u * 0.12, bw / 5 - u * 0.08, u * 0.24);
          }
        });
      });
    }

    if (this.phase === 'options') {
      for (const s of this.sliders) {
        const v = audio.settings[s.id];
        const r = s.rect;
        this.uiG.fillStyle(0x14232d, 1).fillRoundedRect(r.x, r.y + r.h * 0.35, r.w, r.h * 0.3, r.h * 0.15);
        this.uiG.fillStyle(s.id === 'sfx' ? PAL.turquoise : PAL.violet, 1).fillRoundedRect(r.x, r.y + r.h * 0.35, Math.max(r.h * 0.3, r.w * v), r.h * 0.3, r.h * 0.15);
        this.uiG.fillStyle(0xe6f6f8, 1).fillCircle(r.x + r.w * v, r.y + r.h / 2, r.h * 0.42);
        this.uiG.fillStyle(0x14232d, 1).fillCircle(r.x + r.w * v, r.y + r.h / 2, r.h * 0.2);
      }
    }
  }
}
