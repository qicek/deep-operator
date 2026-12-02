import * as Phaser from 'phaser';
import { CASH_DROP, DRONE_RADIUS, DRONES, ROOM_COLS, ROOM_ROWS, SPEED_BY_STAT, WALL } from '../config/balance';
import { applyDamage, isDestroyed, vitalsFor, type Vitals } from '../logic/damage';
import { hitEnemy, onContact, spawnEnemy, stepEnemy, type Enemy, type EnemyKind } from '../logic/enemies';
import { TwinStick } from '../logic/input';
import { computeLayout, type Layout } from '../logic/layout';
import { OPPOSITE, buildRoom, doorRect, type Neighbors, type Room, type Side } from '../logic/room';
import { RoomState } from '../logic/roomState';
import { vdist, vlen, type Vec } from '../logic/types';
import { BasicWeapon } from '../logic/weapon';
import { Hud } from './Hud';
import { readSafeInsets } from './safeArea';

type Shot = { pos: Vec; vel: Vec; damage: number; enemy: boolean };
type Scrap = { pos: Vec; rot: number; size: number };
type Coin = { pos: Vec; value: number };
type RoomDef = { name: string; neighbors: Neighbors; spawn: [EnemyKind, number, number][] };

const NONE: Neighbors = { n: false, e: false, s: false, w: false };

// Stała mapa M1: trzy pokoje w linii A ↔ B ↔ C.
const ROOMS: RoomDef[] = [
  { name: 'A', neighbors: { ...NONE, e: true }, spawn: [] },
  {
    name: 'B',
    neighbors: { ...NONE, w: true, e: true },
    spawn: [
      ['welder', 14, 2.5],
      ['welder', 15.5, 5],
      ['welder', 14, 7.5],
    ],
  },
  {
    name: 'C',
    neighbors: { ...NONE, w: true },
    spawn: [
      ['welder', 15, 2.5],
      ['welder', 15, 7.5],
      ['scraper', 9, 2],
      ['scraper', 11, 5],
      ['scraper', 9, 8],
    ],
  },
];

const C = {
  floor: 0x0e2230,
  floorLine: 0x173a4e,
  wall: 0x27313b,
  wallEdge: 0x3c4a57,
  open: 0x3ddc84,
  locked: 0xff3355,
  drone: 0x2ee6d6,
  droneDark: 0x15505a,
  enemy: 0x5a4a42,
  eye: 0xff2a3d,
  scrap: 0x4a5056,
};

export class RoomScene extends Phaser.Scene {
  private layout!: Layout;
  private sticks!: TwinStick;
  private hud!: Hud;
  private staticG!: Phaser.GameObjects.Graphics;
  private dynG!: Phaser.GameObjects.Graphics;
  private droneG!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Text;

  private roomIndex = 0;
  private room!: Room;
  private roomState!: RoomState;
  private cleared = new Set<number>();
  private enemies: Enemy[] = [];
  private shots: Shot[] = [];
  private scrap: Scrap[] = [];
  private coins: Coin[] = [];
  private cash = 0;

  private stats = DRONES.scout;
  private speed = SPEED_BY_STAT[DRONES.scout.Pr];
  private weapon = new BasicWeapon();
  private vitals!: Vitals;
  private pos: Vec = { x: 9.5, y: 5 };
  private facing = 0;
  private hurtUntil = 0;
  private deadUntil = 0;
  private lastLocked = true;

  constructor() {
    super('room');
  }

  create() {
    this.staticG = this.add.graphics();
    this.dynG = this.add.graphics().setDepth(10);
    this.droneG = this.add.graphics().setDepth(11);
    this.overlay = this.add
      .text(0, 0, '', { fontFamily: 'monospace', color: '#ffffff', align: 'center' })
      .setOrigin(0.5)
      .setDepth(200);
    this.hud = new Hud(this);
    this.sticks = new TwinStick(1, [], 1);
    this.vitals = vitalsFor(this.stats);

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.sticks.pointerMove(p.id, p.x, p.y));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.sticks.pointerUp(p.id));
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.sticks.pointerUp(p.id));

    // Aplikacja w tle: Phaser sam wstrzymuje pętlę gry; zerujemy drążki.
    this.game.events.on(Phaser.Core.Events.HIDDEN, () => this.sticks.reset());
    this.game.events.on(Phaser.Core.Events.VISIBLE, () => (this.lastFrame = 0));
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.relayout());

    this.relayout();
    this.enterRoom(0, null);
  }

  // ---------- układ i rysowanie statyczne ----------

  private relayout() {
    const w = this.scale.width;
    const h = this.scale.height;
    this.cameras.main.setSize(w, h);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.layout = computeLayout(w, h, readSafeInsets(dpr));
    const blocked = this.hud.relayout(this.layout);
    this.sticks.configure(w, blocked, this.layout.tile * 1.1);
    this.overlay.setFontSize(Math.round(this.layout.tile * 0.45)).setPosition(w / 2, h / 2);
    this.drawDrone();
    this.drawStatic();
  }

  private px(v: Vec) {
    const f = this.layout.floor;
    const t = this.layout.tile;
    return { x: f.x + v.x * t, y: f.y + v.y * t };
  }

  private drawStatic() {
    if (!this.room) return;
    const g = this.staticG;
    const t = this.layout.tile;
    const f = this.layout.floor;
    g.clear();

    // Podłoga z kwadratowych płyt.
    g.fillStyle(C.floor, 1).fillRect(f.x, f.y, f.w, f.h);
    g.lineStyle(Math.max(1, t * 0.03), C.floorLine, 1);
    for (let c = 1; c < ROOM_COLS; c++) g.lineBetween(f.x + c * t, f.y, f.x + c * t, f.y + f.h);
    for (let r = 1; r < ROOM_ROWS; r++) g.lineBetween(f.x, f.y + r * t, f.x + f.w, f.y + r * t);

    // Ściany.
    for (const w of this.room.walls) {
      const p = this.px({ x: w.x, y: w.y });
      g.fillStyle(C.wall, 1).fillRect(p.x, p.y, w.w * t, w.h * t);
    }
    g.lineStyle(Math.max(1, t * 0.05), C.wallEdge, 1).strokeRect(f.x, f.y, f.w, f.h);

    // Lampy w ścianach.
    g.fillStyle(0xffd27a, 0.9);
    // Na górnej ścianie po lewej są paski HUD, więc tam bez lamp.
    for (const lx of [2, 6, 13, 17]) {
      const bottom = this.px({ x: lx, y: ROOM_ROWS + WALL / 2 });
      g.fillRect(bottom.x - t * 0.3, bottom.y - t * 0.05, t * 0.6, t * 0.1);
      if (lx < 10) continue;
      const top = this.px({ x: lx, y: -WALL / 2 });
      g.fillRect(top.x - t * 0.3, top.y - t * 0.05, t * 0.6, t * 0.1);
    }

    // Drzwi: zielone = otwarte, czerwone = zamknięte.
    const locked = this.roomState.doorsLocked;
    for (const d of this.room.doors) {
      const r = doorRect(d);
      const p = this.px({ x: r.x, y: r.y });
      g.fillStyle(locked ? 0x2a0e14 : 0x0c2a1c, 1).fillRect(p.x, p.y, r.w * t, r.h * t);
      g.lineStyle(Math.max(2, t * 0.07), locked ? C.locked : C.open, 1).strokeRect(p.x, p.y, r.w * t, r.h * t);
    }
    this.lastLocked = locked;
  }

  private drawDrone() {
    const g = this.droneG;
    const t = this.layout.tile;
    const r = DRONE_RADIUS * t;
    g.clear();
    g.fillStyle(C.droneDark, 1).fillCircle(0, 0, r);
    g.lineStyle(Math.max(1, t * 0.04), C.drone, 1).strokeCircle(0, 0, r);
    // Korpus i dwa działka skierowane w stronę celowania (oś +x).
    g.fillStyle(0x9fb3b8, 1).fillRect(-r * 0.5, -r * 0.45, r * 1.0, r * 0.9);
    g.fillStyle(C.drone, 1).fillRect(r * 0.3, -r * 0.6, r * 0.9, r * 0.22);
    g.fillRect(r * 0.3, r * 0.38, r * 0.9, r * 0.22);
    g.fillStyle(0x0b2a3a, 1).fillRect(-r * 0.15, -r * 0.12, r * 0.45, r * 0.24);
  }

  // ---------- pokoje ----------

  private enterRoom(index: number, from: Side | null) {
    this.roomIndex = index;
    const def = ROOMS[index];
    this.room = buildRoom(def.neighbors);
    const alive = this.cleared.has(index) ? [] : def.spawn;
    this.enemies = alive.map(([kind, x, y]) => spawnEnemy(kind, { x, y }));
    this.roomState = new RoomState(this.enemies.length);
    this.shots = [];
    this.scrap = [];
    this.coins = [];
    // Dron pojawia się przy drzwiach po przeciwnej stronie.
    const entry: Record<Side, Vec> = {
      w: { x: 0.8, y: ROOM_ROWS / 2 },
      e: { x: ROOM_COLS - 0.8, y: ROOM_ROWS / 2 },
      n: { x: ROOM_COLS / 2, y: 0.8 },
      s: { x: ROOM_COLS / 2, y: ROOM_ROWS - 0.8 },
    };
    this.pos = from ? { ...entry[OPPOSITE[from]] } : { x: ROOM_COLS / 2, y: ROOM_ROWS / 2 };
    this.drawStatic();
  }

  private restart() {
    this.cleared.clear();
    this.cash = 0;
    this.vitals = vitalsFor(this.stats);
    this.enterRoom(0, null);
  }

  // ---------- wejście ----------

  private onDown(p: Phaser.Input.Pointer) {
    const id = this.hud.hit(p.x, p.y);
    if (id) {
      const msg = id === 'grabber' ? 'Chwytak jeszcze nie odzyskany' : 'Dostępne w kolejnych wersjach';
      this.hud.showToast(msg, this.time.now);
      return;
    }
    this.sticks.pointerDown(p.id, p.x, p.y);
  }

  // ---------- pętla gry ----------

  private lastFrame = 0;

  update(now: number) {
    // Własny pomiar czasu klatki (realny czas), z limitem na wypadek przycięcia.
    const real = performance.now();
    const dt = this.lastFrame ? Math.min(real - this.lastFrame, 100) : 16;
    this.lastFrame = real;
    const portrait = this.scale.height > this.scale.width;
    if (portrait) {
      this.overlay.setText('Obróć telefon poziomo').setVisible(true);
      return;
    }

    if (this.deadUntil) {
      if (now >= this.deadUntil) {
        this.deadUntil = 0;
        this.overlay.setVisible(false);
        this.restart();
      }
      this.render(now);
      return;
    }
    this.overlay.setVisible(false);

    this.moveDrone(dt);
    this.fire(now);
    this.updateEnemies(now, dt);
    this.updateShots(dt, now);

    if (this.roomState.doorsLocked !== this.lastLocked) {
      if (!this.roomState.doorsLocked) this.cleared.add(this.roomIndex);
      this.drawStatic();
    }
    this.collectCash(dt);
    this.checkExit();

    if (isDestroyed(this.vitals)) {
      this.deadUntil = now + 1800;
      this.sticks.reset();
      this.overlay.setText('DRON ZNISZCZONY\nPowrót do pokoju A').setVisible(true);
    }
    this.render(now);
  }

  private moveDrone(dt: number) {
    const m = this.sticks.moveVec;
    const k = (this.speed * dt) / 1000;
    let x = this.pos.x + m.x * k;
    let y = this.pos.y + m.y * k;
    const r = DRONE_RADIUS;
    const open = (s: Side) => !this.roomState.doorsLocked && this.room.doors.some((d) => d.side === s);
    const lenient = 1 - r * 0.5;
    const midY = ROOM_ROWS / 2;
    const midX = ROOM_COLS / 2;

    if (x > ROOM_COLS - r) {
      if (open('e') && Math.abs(y - midY) <= lenient) y = Phaser.Math.Clamp(y, midY - 1 + r, midY + 1 - r);
      else x = ROOM_COLS - r;
    }
    if (x < r) {
      if (open('w') && Math.abs(y - midY) <= lenient) y = Phaser.Math.Clamp(y, midY - 1 + r, midY + 1 - r);
      else x = r;
    }
    if (y < r) {
      if (open('n') && Math.abs(x - midX) <= lenient) x = Phaser.Math.Clamp(x, midX - 1 + r, midX + 1 - r);
      else y = r;
    }
    if (y > ROOM_ROWS - r) {
      if (open('s') && Math.abs(x - midX) <= lenient) x = Phaser.Math.Clamp(x, midX - 1 + r, midX + 1 - r);
      else y = ROOM_ROWS - r;
    }
    this.pos = { x, y };

    const aim = this.sticks.aimVec;
    if (aim && vlen(aim) > 0) this.facing = Math.atan2(aim.y, aim.x);
    else if (vlen(m) > 0) this.facing = Math.atan2(m.y, m.x);
  }

  private checkExit() {
    const { x, y } = this.pos;
    const out = 0.3;
    let side: Side | null = null;
    if (x > ROOM_COLS + out) side = 'e';
    else if (x < -out) side = 'w';
    else if (y < -out) side = 'n';
    else if (y > ROOM_ROWS + out) side = 's';
    if (!side) return;
    const delta: Record<Side, number> = { e: 1, w: -1, n: 0, s: 0 };
    this.enterRoom(this.roomIndex + delta[side], side);
  }

  private fire(now: number) {
    // Sam dotyk prawej połowy (bez przeciągnięcia) strzela w kierunku, w który patrzy dron.
    let aim = this.sticks.aimHeld ? this.sticks.aimVec : null;
    if (aim && aim.x === 0 && aim.y === 0) aim = { x: Math.cos(this.facing), y: Math.sin(this.facing) };
    const shot = this.weapon.tryFire(now, aim);
    if (!shot) return;
    const start = { x: this.pos.x + shot.dir.x * 0.5, y: this.pos.y + shot.dir.y * 0.5 };
    this.shots.push({ pos: start, vel: { x: shot.dir.x * shot.speed, y: shot.dir.y * shot.speed }, damage: shot.damage, enemy: false });
  }

  private updateEnemies(now: number, dt: number) {
    const next: Enemy[] = [];
    for (const e0 of this.enemies) {
      const { e, shot } = stepEnemy(e0, this.pos, dt);
      if (shot) {
        const start = { x: e.pos.x + shot.dir.x * 0.5, y: e.pos.y + shot.dir.y * 0.5 };
        this.shots.push({ pos: start, vel: { x: shot.dir.x * shot.speed, y: shot.dir.y * shot.speed }, damage: shot.damage, enemy: true });
      }
      let cur = e;
      if (vdist(cur.pos, this.pos) < cur.radius + DRONE_RADIUS) {
        const c = onContact(cur, this.pos, now);
        cur = c.e;
        if (c.damage) this.hurt(c.damage, now);
      }
      next.push(cur);
    }
    // Rozpychanie, żeby wrogowie nie nachodzili na siebie; trzymanie w pokoju.
    for (let i = 0; i < next.length; i++) {
      for (let j = i + 1; j < next.length; j++) {
        const a = next[i].pos;
        const b = next[j].pos;
        const d = vdist(a, b);
        const min = next[i].radius + next[j].radius;
        if (d > 0 && d < min) {
          const push = (min - d) / 2;
          const nx = (b.x - a.x) / d;
          const ny = (b.y - a.y) / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
    for (const e of next) {
      e.pos.x = Phaser.Math.Clamp(e.pos.x, e.radius, ROOM_COLS - e.radius);
      e.pos.y = Phaser.Math.Clamp(e.pos.y, e.radius, ROOM_ROWS - e.radius);
    }
    this.enemies = next;
  }

  private updateShots(dt: number, now: number) {
    const k = dt / 1000;
    const keep: Shot[] = [];
    for (const s of this.shots) {
      s.pos.x += s.vel.x * k;
      s.pos.y += s.vel.y * k;
      if (s.pos.x < 0 || s.pos.x > ROOM_COLS || s.pos.y < 0 || s.pos.y > ROOM_ROWS) continue;
      if (s.enemy) {
        if (vdist(s.pos, this.pos) < DRONE_RADIUS + 0.12) {
          this.hurt(s.damage, now);
          continue;
        }
      } else {
        const idx = this.enemies.findIndex((e) => vdist(s.pos, e.pos) < e.radius + 0.1);
        if (idx >= 0) {
          const e = hitEnemy(this.enemies[idx], s.damage);
          if (e.hp <= 0) {
            this.enemies.splice(idx, 1);
            this.roomState.onEnemyDestroyed();
            this.coins.push({
              pos: { x: e.pos.x + (Math.random() - 0.5) * 0.4, y: e.pos.y + (Math.random() - 0.5) * 0.4 },
              value: CASH_DROP[e.kind],
            });
            for (let i = 0; i < 3; i++) {
              this.scrap.push({
                pos: { x: e.pos.x + (Math.random() - 0.5) * 0.6, y: e.pos.y + (Math.random() - 0.5) * 0.6 },
                rot: Math.random() * Math.PI,
                size: 0.12 + Math.random() * 0.15,
              });
            }
          } else {
            this.enemies[idx] = e;
          }
          continue;
        }
      }
      keep.push(s);
    }
    this.shots = keep;
  }

  /** Po wyczyszczeniu pokoju gotówka sama leci do drona. */
  private collectCash(dt: number) {
    if (this.roomState.doorsLocked || this.coins.length === 0) return;
    const k = (14 * dt) / 1000;
    const left: Coin[] = [];
    for (const c of this.coins) {
      const d = vdist(c.pos, this.pos);
      if (d < 0.3) {
        this.cash += c.value;
        this.popup(`+${c.value} $`);
        continue;
      }
      c.pos.x += ((this.pos.x - c.pos.x) / d) * Math.min(k, d);
      c.pos.y += ((this.pos.y - c.pos.y) / d) * Math.min(k, d);
      left.push(c);
    }
    this.coins = left;
  }

  private popup(text: string) {
    const t = this.layout.tile;
    const p = this.px(this.pos);
    const label = this.add
      .text(p.x, p.y - t * 0.6, text, { fontFamily: 'monospace', fontSize: `${Math.round(t * 0.32)}px`, color: '#ffc24a' })
      .setOrigin(0.5)
      .setDepth(150);
    this.tweens.add({ targets: label, y: p.y - t * 1.4, alpha: 0, duration: 900, onComplete: () => label.destroy() });
  }

  private hurt(dmg: number, now: number) {
    this.vitals = applyDamage(this.vitals, dmg);
    this.hurtUntil = now + 120;
  }

  // ---------- rysowanie dynamiczne ----------

  private render(now: number) {
    const g = this.dynG;
    const t = this.layout.tile;
    g.clear();

    // Złom: matowy, szary, bez świecenia.
    // (dekoracja, nie do zebrania).
    g.fillStyle(C.scrap, 0.55);
    for (const s of this.scrap) {
      const p = this.px(s.pos);
      g.fillRect(p.x - (s.size * t) / 2, p.y - (s.size * t * 0.2), s.size * t, s.size * t * 0.4);
    }

    // Gotówka: bursztynowe żetony.
    for (const c of this.coins) {
      const p = this.px(c.pos);
      g.fillStyle(0xffc24a, 0.25).fillCircle(p.x, p.y, t * 0.2);
      g.fillStyle(0xffc24a, 1).fillCircle(p.x, p.y, t * 0.1);
    }

    for (const e of this.enemies) {
      const p = this.px(e.pos);
      const r = e.radius * t;
      if (e.kind === 'welder') {
        g.fillStyle(C.enemy, 1).fillRect(p.x - r, p.y - r, r * 2, r * 2);
        g.lineStyle(Math.max(1, t * 0.03), 0x8a7466, 1).strokeRect(p.x - r, p.y - r, r * 2, r * 2);
      } else {
        g.lineStyle(Math.max(1, t * 0.04), 0x4b4f55, 1);
        for (let i = 0; i < 3; i++) {
          const ly = p.y - r * 0.7 + i * r * 0.7;
          g.lineBetween(p.x - r * 1.4, ly, p.x + r * 1.4, ly);
        }
        g.fillStyle(e.aggro ? 0x6a5a52 : 0x50555b, 1).fillCircle(p.x, p.y, r);
      }
      // Czerwone oko = AI.
      g.fillStyle(C.eye, 1).fillCircle(p.x, p.y, r * 0.28);
    }

    for (const s of this.shots) {
      const p = this.px(s.pos);
      if (s.enemy) {
        // Wrogie pociski: okrągłe czerwone kule z białą obwódką.
        g.fillStyle(0xff3344, 1).fillCircle(p.x, p.y, t * 0.12);
        g.lineStyle(Math.max(1, t * 0.035), 0xffffff, 1).strokeCircle(p.x, p.y, t * 0.12);
      } else {
        // Nasze pociski: wydłużone bolty w kolorze drona z jasnym rdzeniem.
        const len = Math.hypot(s.vel.x, s.vel.y);
        const tail = { x: p.x - (s.vel.x / len) * t * 0.45, y: p.y - (s.vel.y / len) * t * 0.45 };
        g.lineStyle(t * 0.12, C.drone, 1).lineBetween(tail.x, tail.y, p.x, p.y);
        g.lineStyle(t * 0.05, 0xe8ffff, 1).lineBetween(tail.x, tail.y, p.x, p.y);
      }
    }

    // Drążki (półprzezroczyste).
    const st = this.sticks.sticks;
    for (const s of [st.move, st.aim]) {
      if (!s) continue;
      g.lineStyle(Math.max(2, t * 0.05), 0xffffff, 0.25).strokeCircle(s.origin.x, s.origin.y, st.radius);
      const dx = s.current.x - s.origin.x;
      const dy = s.current.y - s.origin.y;
      const d = Math.hypot(dx, dy);
      const k = d > st.radius ? st.radius / d : 1;
      g.fillStyle(0xffffff, 0.25).fillCircle(s.origin.x + dx * k, s.origin.y + dy * k, st.radius * 0.45);
    }

    const dp = this.px(this.pos);
    this.droneG.setPosition(dp.x, dp.y).setRotation(this.facing).setAlpha(now < this.hurtUntil ? 0.4 : 1);
    this.droneG.setVisible(!this.deadUntil);

    const def = ROOMS[this.roomIndex];
    const info = `M1 · pokój ${def.name}\nwrogowie: ${this.roomState.remaining}\ngotówka: ${this.cash} $`;
    this.hud.draw(this.vitals, info, now);
  }
}
