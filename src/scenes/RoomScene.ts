import * as Phaser from 'phaser';
import { CASH_DROP, DRONE_RADIUS, DRONES, ROOM_COLS, ROOM_ROWS, SPEED_BY_STAT, WALL } from '../config/balance';
import { applyDamage, isDestroyed, vitalsFor, type Vitals } from '../logic/damage';
import { hitEnemy, onContact, spawnEnemy, stepEnemy, type Enemy, type EnemyKind } from '../logic/enemies';
import { TwinStick } from '../logic/input';
import { computeLayout, type Layout } from '../logic/layout';
import { generateFloor, neighborOf, type FloorMap } from '../logic/mapgen';
import { enterRoom, isRewardable, newRun, onDeath, onRoomCleared, xpToNext, type RunState } from '../logic/progress';
import { OPPOSITE, buildRoom, doorRect, type Room, type Side } from '../logic/room';
import { clearRun, loadRun, saveRun } from '../logic/save';
import { RoomState } from '../logic/roomState';
import { vdist, vlen, type Vec } from '../logic/types';
import { BasicWeapon } from '../logic/weapon';
import { Hud, type ButtonId } from './Hud';
import { MapOverlay } from './MapOverlay';
import { MenuOverlay } from './MenuOverlay';
import { readSafeInsets } from './safeArea';

type Shot = { pos: Vec; vel: Vec; damage: number; enemy: boolean };
type Scrap = { pos: Vec; rot: number; size: number };
type Coin = { pos: Vec; value: number };

const XP_DROP: Record<EnemyKind, number> = { welder: 10, scraper: 6 };
const PAD = { x: ROOM_COLS / 2, y: ROOM_ROWS / 2, r: 0.8 };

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

  private map!: FloorMap;
  private run!: RunState;
  private mapView!: MapOverlay;
  private menu!: MenuOverlay;
  private room!: Room;
  private roomState!: RoomState;
  private rewardable = true;
  private loot = { xp: 0, cash: 0 };
  private enemies: Enemy[] = [];
  private shots: Shot[] = [];
  private scrap: Scrap[] = [];
  private coins: Coin[] = [];
  private pendingRespawn: number | null = null;
  private completedAt = 0;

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
    this.mapView = new MapOverlay(this);
    this.menu = new MenuOverlay(this);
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
    // Autozapis: wracamy dokładnie tam, gdzie gracz skończył.
    const saved = loadRun(window.localStorage);
    if (saved) {
      this.map = generateFloor(saved.seed);
      this.run = saved;
    } else {
      this.startNewMap(null);
    }
    this.enterRoom(this.run.roomId, null);
  }

  private startNewMap(carry: RunState | null) {
    const seed = `run-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    this.map = generateFloor(seed);
    const fresh = newRun(this.map);
    // Poziom, EXP i gotówka przechodzą na kolejną mapę.
    this.run = carry ? { ...fresh, cash: carry.cash, level: carry.level, xp: carry.xp } : fresh;
    saveRun(window.localStorage, this.run);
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

    // Pad teleportacyjny (aktywny po wyczyszczeniu pokoju) i znacznik celu.
    const mr = this.map?.rooms[this.run.roomId];
    if (mr?.pad) {
      const c = this.px(PAD);
      const active = this.run.activePads.includes(mr.id);
      g.fillStyle(active ? 0x0d3b40 : 0x1a2128, 1).fillCircle(c.x, c.y, PAD.r * t);
      g.lineStyle(Math.max(2, t * 0.06), active ? C.drone : 0x4d5a63, 1).strokeCircle(c.x, c.y, PAD.r * t);
      g.lineStyle(Math.max(1, t * 0.03), active ? C.drone : 0x4d5a63, 0.6).strokeCircle(c.x, c.y, PAD.r * t * 0.6);
      g.fillStyle(0xffc24a, 1);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        g.fillRect(c.x + dx * PAD.r * t * 0.8 - t * 0.06, c.y + dy * PAD.r * t * 0.8 - t * 0.06, t * 0.12, t * 0.12);
      }
    }
    if (mr?.goal) {
      const c = this.px(PAD);
      g.lineStyle(Math.max(2, t * 0.06), 0xe04bff, 0.9).strokeRect(c.x - t * 0.7, c.y - t * 0.7, t * 1.4, t * 1.4);
      g.lineStyle(Math.max(1, t * 0.03), 0xe04bff, 0.5).strokeRect(c.x - t * 1.1, c.y - t * 1.1, t * 2.2, t * 2.2);
    }

    // Ściany.
    for (const w of this.room.walls) {
      const p = this.px({ x: w.x, y: w.y });
      g.fillStyle(C.wall, 1).fillRect(p.x, p.y, w.w * t, w.h * t);
    }
    g.lineStyle(Math.max(1, t * 0.05), C.wallEdge, 1).strokeRect(f.x, f.y, f.w, f.h);

    // Lampy w ścianach.
    g.fillStyle(0xffd27a, 0.9);
    // Lewe części górnej i dolnej ściany zajmują paski HUD i opis testowy, więc tam bez lamp.
    for (const lx of [13, 17]) {
      const bottom = this.px({ x: lx, y: ROOM_ROWS + WALL / 2 });
      g.fillRect(bottom.x - t * 0.3, bottom.y - t * 0.05, t * 0.6, t * 0.1);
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

  private get mapRoom() {
    return this.map.rooms[this.run.roomId];
  }

  private enterRoom(id: number, from: Side | null) {
    this.run = enterRoom(this.run, id);
    const mr = this.mapRoom;
    this.room = buildRoom(mr.doors);
    const cleared = this.run.cleared.includes(id);
    this.enemies = cleared ? [] : mr.spawn.map(([kind, x, y]) => spawnEnemy(kind, { x, y }));
    this.roomState = new RoomState(this.enemies.length);
    this.rewardable = isRewardable(this.run, id);
    this.loot = { xp: 0, cash: 0 };
    this.shots = [];
    this.scrap = [];
    this.coins = [];
    // Dron pojawia się przy drzwiach po przeciwnej stronie (albo na środku / obok padu).
    const entry: Record<Side, Vec> = {
      w: { x: 0.8, y: ROOM_ROWS / 2 },
      e: { x: ROOM_COLS - 0.8, y: ROOM_ROWS / 2 },
      n: { x: ROOM_COLS / 2, y: 0.8 },
      s: { x: ROOM_COLS / 2, y: ROOM_ROWS - 0.8 },
    };
    this.pos = from ? { ...entry[OPPOSITE[from]] } : { x: ROOM_COLS / 2, y: ROOM_ROWS / 2 + (mr.pad ? 1.6 : 0) };
    saveRun(window.localStorage, this.run);
    this.drawStatic();
  }

  /** Pokój wyczyszczony: nagrody (jeśli należą się), aktywacja padu, cel, autozapis. */
  private onCleared(now: number) {
    const id = this.run.roomId;
    const wasPad = this.mapRoom.pad && !this.run.activePads.includes(id);
    const r = onRoomCleared(this.run, this.map, id, this.loot);
    this.run = r.state;
    saveRun(window.localStorage, this.run);
    if (r.xp) this.popup(`+${r.xp} EXP`, -0.9, '#8fe3ff');
    if (r.levelsGained) this.hud.showToast(`AWANS! Poziom ${this.run.level}`, now);
    else if (wasPad) this.hud.showToast('Pad aktywny — teleport i odrodzenie z mapy', now);
    if (this.mapRoom.goal) {
      this.completedAt = now + 3500;
      this.overlay.setText('CEL OSIĄGNIĘTY\nPodrozdział ukończony!\nNowa mapa za chwilę…').setVisible(true);
    }
  }

  private die(now: number) {
    const d = onDeath(this.run, this.map);
    this.run = d.state;
    saveRun(window.localStorage, this.run);
    this.pendingRespawn = d.respawnId;
    this.deadUntil = now + 2400;
    this.sticks.reset();
    const where = d.respawnId === this.map.startId ? 'start' : 'najbliższy pad';
    const lost = [`−${d.cashLost} $`, `−${d.xpLost} EXP`];
    const retaken = d.retakenIds.length ? `\nWrogowie odbili pokoje: ${d.retakenIds.length}` : '';
    this.overlay.setText(`DRON ZNISZCZONY\n${lost.join('   ')}${retaken}\nOdrodzenie: ${where}`).setVisible(true);
  }

  // ---------- wejście ----------

  private onDown(p: Phaser.Input.Pointer) {
    const id = this.hud.hit(p.x, p.y);
    if (id) {
      this.onButton(id);
      return;
    }
    if (this.mapView.open) {
      const a = this.mapView.hit(p.x, p.y, this.run, this.map, this.roomState.doorsLocked);
      if (a?.kind === 'close') this.mapView.hide();
      else if (a?.kind === 'info') this.hud.showToast(a.text, this.time.now);
      else if (a?.kind === 'teleport') {
        this.mapView.hide();
        this.enterRoom(a.roomId, null);
        this.hud.showToast('Teleportacja zakończona', this.time.now);
      }
      return;
    }
    if (this.menu.open) {
      const a = this.menu.hit(p.x, p.y);
      if (a === 'close') this.menu.hide();
      if (a === 'new-map') {
        this.menu.hide();
        clearRun(window.localStorage);
        this.vitals = vitalsFor(this.stats);
        this.startNewMap(null);
        this.enterRoom(this.run.roomId, null);
      }
      return;
    }
    this.sticks.pointerDown(p.id, p.x, p.y);
  }

  private onButton(id: ButtonId) {
    const now = this.time.now;
    this.sticks.reset();
    if (id === 'map') {
      this.menu.hide();
      if (this.mapView.open) this.mapView.hide();
      else this.mapView.show(this.layout, this.map);
    } else if (id === 'menu') {
      this.mapView.hide();
      if (this.menu.open) this.menu.hide();
      else this.menu.show(this.layout);
    } else if (id === 'goals') {
      this.hud.showToast(
        this.run.completed ? 'Cel osiągnięty!' : 'Cel: dotrzyj do strefy celu (fioletowa na mapie)',
        now,
      );
    } else if (id === 'grabber') {
      this.hud.showToast('Chwytak jeszcze nie odzyskany', now);
    } else {
      this.hud.showToast('Ekwipunek: w etapie M3', now);
    }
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

    // Otwarta mapa lub menu wstrzymują grę.
    if (this.mapView.open || this.menu.open) {
      this.mapView.draw(now, this.run, this.map, this.layout.tile);
      this.render(now);
      return;
    }

    if (this.deadUntil) {
      if (now >= this.deadUntil) {
        this.deadUntil = 0;
        this.overlay.setVisible(false);
        this.vitals = vitalsFor(this.stats);
        this.enterRoom(this.pendingRespawn ?? this.map.startId, null);
        this.pendingRespawn = null;
      }
      this.render(now);
      return;
    }

    if (this.completedAt) {
      if (now >= this.completedAt) {
        this.completedAt = 0;
        this.overlay.setVisible(false);
        this.startNewMap(this.run);
        this.vitals = vitalsFor(this.stats);
        this.enterRoom(this.run.roomId, null);
      }
      this.render(now);
      return;
    }
    if (this.overlay.visible) this.overlay.setVisible(false);

    this.moveDrone(dt);
    this.fire(now);
    this.updateEnemies(now, dt);
    this.updateShots(dt, now);

    if (this.roomState.doorsLocked !== this.lastLocked) {
      if (!this.roomState.doorsLocked) this.onCleared(now);
      this.drawStatic();
    }
    this.collectCash(dt);
    this.checkExit();

    if (isDestroyed(this.vitals)) this.die(now);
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
    const next = neighborOf(this.map, this.mapRoom, side);
    if (next) this.enterRoom(next.id, side);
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
            // Odbity pokój (po śmierci) nie daje gotówki ani EXP — anty-farmienie.
            if (this.rewardable) {
              this.loot.xp += XP_DROP[e.kind];
              this.loot.cash += CASH_DROP[e.kind];
              this.coins.push({
                pos: { x: e.pos.x + (Math.random() - 0.5) * 0.4, y: e.pos.y + (Math.random() - 0.5) * 0.4 },
                value: CASH_DROP[e.kind],
              });
            }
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
        // Gotówka jest już doliczona przy wyczyszczeniu pokoju; tu tylko efekt.
        this.popup(`+${c.value} $`);
        continue;
      }
      c.pos.x += ((this.pos.x - c.pos.x) / d) * Math.min(k, d);
      c.pos.y += ((this.pos.y - c.pos.y) / d) * Math.min(k, d);
      left.push(c);
    }
    this.coins = left;
  }

  private popup(text: string, dy = -0.6, color = '#ffc24a') {
    const t = this.layout.tile;
    const p = this.px(this.pos);
    const label = this.add
      .text(p.x, p.y + t * dy, text, { fontFamily: 'monospace', fontSize: `${Math.round(t * 0.32)}px`, color })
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

    const r = this.run;
    const info = `M2 · odkryte ${r.visited.length}/${this.map.rooms.length} · poz. ${r.level} · EXP ${r.xp}/${xpToNext(r.level)} · ${r.cash} $`;
    this.hud.draw(this.vitals, info, now);
  }
}
