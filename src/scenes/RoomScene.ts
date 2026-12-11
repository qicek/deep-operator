import * as Phaser from 'phaser';
import { CASH_DROP, DRONE_RADIUS, DRONES, KNOCKBACK_BY_WEIGHT, ROOM_COLS, ROOM_ROWS, SHIELD_BY_STAT, SPEED_BY_STAT, WALL } from '../config/balance';
import { applyDamage, isDestroyed, vitalsFor, type Vitals } from '../logic/damage';
import { hitEnemy, onContact, pushAway, spawnEnemy, stepEnemy, type Enemy, type EnemyKind } from '../logic/enemies';
import { addToBackpack, bonuses, platePoints, setPlatePoints } from '../logic/gear';
import { Gun, type ProjKind } from '../logic/guns';
import { CHARGE_RADIUS, CHARGE_TRIGGER, LOOT_CHANCE, NOVA_SHOT_WEAKEN, HOMING, SUB1_POOL, itemName, makeUpgrade, rollItem, type Special } from '../logic/items';
import { TwinStick } from '../logic/input';
import { computeLayout, type Layout } from '../logic/layout';
import { GRABBABLE, INSTALL_SPOT, doorPoint, generateFloor, neighborOf, type FloorMap, type GateKind } from '../logic/mapgen';
import { breakBox, carrySpeed, codeFor, drop, findObject, gateOn, grab, objectsIn, touch, type LiveObject } from '../logic/world';
import { addDrop, damageMult, enterRoom, isRewardable, newRun, nextRun, onDeath, onRoomCleared, pickupRadius, removeDrop, shieldMult, xpToNext, type RunState } from '../logic/progress';
import { OPPOSITE, buildRoom, doorRect, type Room, type Side } from '../logic/room';
import { clearRun, loadRun, saveRun } from '../logic/save';
import { RoomState } from '../logic/roomState';
import { distToSegment, vdist, vlen, type Vec } from '../logic/types';
import { Hud, type ButtonId } from './Hud';
import { MapOverlay } from './MapOverlay';
import { InventoryOverlay } from './InventoryOverlay';
import { Dialog } from './Dialog';
import { MenuOverlay } from './MenuOverlay';
import { RepairOverlay } from './RepairOverlay';
import { ShopOverlay } from './ShopOverlay';
import { readSafeInsets } from './safeArea';
import { audio } from '../audio/engine';
import { drawDrone, drawEnemy, type DroneKind } from '../art/sprites';
import { chosenDrone } from './MenuScene';
import { music } from '../audio/music';
import { play, shotSound } from '../audio/sfx';

type Shot = {
  kind: ProjKind | 'enemy';
  pos: Vec;
  vel: Vec;
  damage: number;
  enemy: boolean;
  pierces: number;
  falloff: number;
  range: number;
  traveled: number;
  specials: Special[];
  freezeChance: number;
  hitIds: number[];
  bounced: boolean;
  /** Wrogi pocisk osłabiony już przez pierścień. */
  weakened: boolean;
};
type Ring = { center: Vec; r: number; range: number; damage: number; specials: Special[]; hitIds: number[] };
type Blast = { pos: Vec; r: number; until: number };
// Położenie 4 gniazd broni względem drona: [do przodu, w bok] (ramiona i barki).
const SLOT_OFFSETS: [number, number][] = [
  [0.45, -0.28],
  [0.45, 0.28],
  [0.2, -0.14],
  [0.2, 0.14],
];
type Scrap = { pos: Vec; rot: number; size: number };
type Coin = { pos: Vec; value: number };

const XP_DROP: Record<EnemyKind, number> = { welder: 10, scraper: 6 };
const PAD_R = 0.8;
const CENTER = { x: ROOM_COLS / 2, y: ROOM_ROWS / 2 };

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

  private droneKind: DroneKind = 'scout';
  private stats = DRONES.scout;
  private speed = SPEED_BY_STAT[DRONES.scout.Pr];
  private guns: (Gun | null)[] = [];
  private inventory!: InventoryOverlay;
  private rings: Ring[] = [];
  private blasts: Blast[] = [];
  private invulnerableUntil = 0;
  private lastKillPos: Vec = { x: ROOM_COLS / 2, y: ROOM_ROWS / 2 };
  private fullBackpackToastAt = 0;
  /** Otwarcie drzwi 0–1 (rozsuwane od środka, gdy dron podjedzie). */
  private doorOpen: Record<Side, number> = { n: 0, e: 0, s: 0, w: 0 };
  /** Teleportacja: dron znika (out), potem pojawia się w nowym pokoju (in). */
  private tele: { target: number; phase: 'out' | 'in'; t0: number } | null = null;
  private shop!: ShopOverlay;
  private repair!: RepairOverlay;
  /** Ostatnio dotknięty przełącznik (żeby jedno najechanie = jedno wciśnięcie). */
  private touchedKey: string | null = null;
  /** Maszyna otwiera okno raz na podjechanie. */
  private machineArmed = { teleporter: true, repair: true };
  private laserHitAt = 0;
  private live: LiveObject[] = [];
  private dialog!: Dialog;
  /** Animacja odnawiania tarczy z med-kita. */
  private shieldFx = 0;
  /** Wytrzymałość skrzyń w bieżącym pokoju. */
  private boxHp: Record<string, number> = {};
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
    // Ta sama instancja sceny wraca po wyjściu do menu — zerujemy stan chwilowy.
    this.tele = null;
    this.pendingRespawn = null;
    this.lastFrame = 0;
    this.deadUntil = 0;
    this.hurtUntil = 0;
    this.shots = [];
    this.rings = [];
    this.blasts = [];
    this.coins = [];
    this.scrap = [];
    this.enemies = [];
    this.live = [];
    this.introAt = 0;
    this.droneKind = chosenDrone();
    this.stats = DRONES[this.droneKind];
    this.speed = SPEED_BY_STAT[this.stats.Pr];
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
    this.inventory = new InventoryOverlay(this);
    this.shop = new ShopOverlay(this);
    this.repair = new RepairOverlay(this);
    this.dialog = new Dialog(this);
    this.sticks = new TwinStick(1, [], 1);

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.inventory.open) this.inventory.pointerMove(p.x, p.y);
      else this.sticks.pointerMove(p.id, p.x, p.y);
    });
    const up = (p: Phaser.Input.Pointer) => {
      if (this.inventory.open) this.onInventory(this.inventory.pointerUp(p.x, p.y));
      this.sticks.pointerUp(p.id);
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);

    // Aplikacja w tle: Phaser sam wstrzymuje pętlę gry; zerujemy drążki.
    const onHidden = () => {
      this.sticks.reset();
      void audio.ctx?.suspend();
    };
    const onVisible = () => {
      this.lastFrame = 0;
      void audio.ctx?.resume();
    };
    const onResize = () => this.relayout();
    this.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
    this.game.events.on(Phaser.Core.Events.VISIBLE, onVisible);
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    // Scena bywa uruchamiana ponownie (powrót z menu) — sprzątamy nasłuchy.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.HIDDEN, onHidden);
      this.game.events.off(Phaser.Core.Events.VISIBLE, onVisible);
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
    });

    this.relayout();
    // Autozapis: wracamy dokładnie tam, gdzie gracz skończył.
    const saved = loadRun(window.localStorage);
    if (saved) {
      this.map = generateFloor(saved.seed, { subchapter: saved.subchapter });
      this.run = saved;
    } else {
      this.startNewMap(null);
    }
    this.syncDrone();
    this.enterRoom(this.run.roomId, null);
  }

  private startNewMap(carry: RunState | null) {
    const seed = `run-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    const sub = carry ? carry.subchapter + 1 : 1;
    this.map = generateFloor(seed, { subchapter: sub });
    // Poziom, EXP, gotówka, ekwipunek i fabuła przechodzą na kolejną mapę.
    this.run = carry ? nextRun(this.map, carry) : newRun(this.map);
    saveRun(window.localStorage, this.run);
    this.introAt = 1;
  }

  private introAt = 0;

  /** Komunikat Tosi na początku podrozdziału. */
  private storyIntro(now: number) {
    const sub = this.run.subchapter;
    const text =
      sub === 1
        ? 'Tosia: Najpierw odzyskaj chwytak — leży gdzieś w szczątkach kapsuły.'
        : sub === 2
          ? 'Tosia: Namierzyłam teleporter i robota naprawczego. Przynieś je chwytakiem tutaj, na start.'
          : 'Tosia: Teleporter Stachury i C.Z.O.K.O. czekają na starcie. Powodzenia!';
    void now;
    this.dialog.say('TOSIA', text.replace(/^Tosia: /, ''));
  }

  /** Czy drzwi po danej stronie są zamknięte (wrogowie albo nierozwiązana zagadka). */
  private sideLocked(s: Side): GateKind | 'enemies' | null {
    if (this.roomState.doorsLocked) return 'enemies';
    return gateOn(this.map, this.run.world, this.run.roomId, s, neighborOf(this.map, this.mapRoom, s)?.id);
  }

  /** Odtwarza broń i stan drona z zapisu (po starcie, zmianie ekwipunku, awansie). */
  private syncDrone() {
    this.guns = this.run.gear.weapons.map((w) => (w ? new Gun(w) : null));
    const base = vitalsFor(this.stats);
    const maxShield = Math.round(SHIELD_BY_STAT[this.stats.T] * shieldMult(this.run.level));
    this.vitals = {
      ...base,
      maxShield,
      shield: Math.min(maxShield, this.run.shield ?? maxShield),
      armor: Math.min(base.maxArmor, this.run.armor ?? base.maxArmor),
    };
  }

  private saveVitals() {
    this.run = { ...this.run, armor: this.vitals.armor, shield: this.vitals.shield };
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
    this.dialog?.relayout(this.layout);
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
    if (mr?.padPos && (mr.pad || mr.id === this.map.startId)) {
      const c = this.px(mr.padPos);
      const active = mr.id === this.map.startId || this.run.activePads.includes(mr.id);
      g.fillStyle(active ? 0x0d3b40 : 0x1a2128, 1).fillCircle(c.x, c.y, PAD_R * t);
      g.lineStyle(Math.max(2, t * 0.06), active ? C.drone : 0x4d5a63, 1).strokeCircle(c.x, c.y, PAD_R * t);
      g.lineStyle(Math.max(1, t * 0.03), active ? C.drone : 0x4d5a63, 0.6).strokeCircle(c.x, c.y, PAD_R * t * 0.6);
      g.fillStyle(0xffc24a, 1);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        g.fillRect(c.x + dx * PAD_R * t * 0.8 - t * 0.06, c.y + dy * PAD_R * t * 0.8 - t * 0.06, t * 0.12, t * 0.12);
      }
    }
    if (mr?.goal) {
      const c = this.px(CENTER);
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

    // Otwory drzwiowe (same skrzydła rysujemy dynamicznie — rozsuwają się).
    for (const d of this.room.doors) {
      const r = doorRect(d);
      const p = this.px({ x: r.x, y: r.y });
      g.fillStyle(0x070d12, 1).fillRect(p.x, p.y, r.w * t, r.h * t);
    }
    this.lastLocked = this.roomState.doorsLocked;
  }

  private drawDrone() {
    const g = this.droneG;
    const t = this.layout.tile;
    const r = DRONE_RADIUS * t;
    g.clear();
    drawDrone(g, r, this.droneKind);
  }

  // ---------- pokoje ----------

  private get mapRoom() {
    return this.map.rooms[this.run.roomId];
  }

  private enterRoom(id: number, from: Side | null) {
    this.run = enterRoom(this.run, id);
    const mr = this.mapRoom;
    this.room = buildRoom(mr.doors, mr.exit);
    this.boxHp = {};
    const cleared = this.run.cleared.includes(id);
    this.enemies = cleared ? [] : mr.spawn.map(([kind, x, y]) => spawnEnemy(kind, { x, y }));
    this.roomState = new RoomState(this.enemies.length);
    this.rewardable = isRewardable(this.run, id);
    this.loot = { xp: 0, cash: 0 };
    this.doorOpen = { n: 0, e: 0, s: 0, w: 0 };
    this.live = objectsIn(this.map, this.run.world, id);
    this.touchedKey = null;
    this.shots = [];
    this.rings = [];
    this.blasts = [];
    this.scrap = [];
    this.coins = [];
    // Osłona wejścia: chwila niewrażliwości po wejściu do pokoju z wrogami.
    const shieldMs = bonuses(this.run.gear).entryShieldMs;
    this.invulnerableUntil = this.enemies.length && shieldMs ? this.time.now + shieldMs : 0;
    // Aktywny pad odnawia ładunki awaryjne.
    if (mr.pad && this.run.activePads.includes(id)) this.run = { ...this.run, chargesUsed: 0 };
    // Dron pojawia się przy drzwiach po przeciwnej stronie (albo na środku / obok padu).
    const entry: Record<Side, Vec> = {
      w: { x: 0.8, y: ROOM_ROWS / 2 },
      e: { x: ROOM_COLS - 0.8, y: ROOM_ROWS / 2 },
      n: { x: ROOM_COLS / 2, y: 0.8 },
      s: { x: ROOM_COLS / 2, y: ROOM_ROWS - 0.8 },
    };
    // Po teleporcie / odrodzeniu dron stoi na płycie teleportacyjnej.
    const spot = mr.padPos ? { ...mr.padPos } : { ...CENTER };
    this.pos = from ? { ...entry[OPPOSITE[from]] } : spot;
    this.run = { ...this.run, armor: this.vitals?.armor ?? null, shield: this.vitals?.shield ?? null };
    saveRun(window.localStorage, this.run);
    this.drawStatic();
  }

  /** Pokój wyczyszczony: nagrody (jeśli należą się), aktywacja padu, cel, autozapis. */
  private onCleared(now: number) {
    const id = this.run.roomId;
    const wasPad = this.mapRoom.pad && !this.run.activePads.includes(id);
    const b = bonuses(this.run.gear);
    const loot = { xp: this.loot.xp, cash: Math.round(this.loot.cash * (1 + b.cash)) };
    const before = this.run.level;
    const r = onRoomCleared(this.run, this.map, id, loot);
    this.run = r.state;
    // Med-kity odnawiają tarczę po wyczyszczeniu pokoju (sumują się).
    if (b.medkit > 0 && this.vitals.shield < this.vitals.maxShield) {
      const add = Math.round(this.vitals.maxShield * b.medkit);
      this.vitals = { ...this.vitals, shield: Math.min(this.vitals.maxShield, this.vitals.shield + add) };
      this.popup(`+${add} tarczy`, -1.2, '#3aa8ff');
      this.shieldFx = now;
      play('shield');
    }
    if (this.run.level !== before) this.syncDrone();
    // Łup: najwyżej jeden przedmiot na pokój (cel = pewny łup), tylko za pierwsze wyczyszczenie.
    if (r.xp > 0 && this.mapRoom.medkit && this.run.subchapter === 1) {
      // Podrozdział 1: pewny med-kit w połowie drogi.
      this.run = addDrop(this.run, id, { item: makeUpgrade('medkit'), x: this.lastKillPos.x, y: this.lastKillPos.y });
    } else if (r.xp > 0 && (this.mapRoom.goal || Math.random() < LOOT_CHANCE)) {
      const maxDepth = Math.max(...this.map.rooms.map((m) => m.depth));
      const pool = this.run.subchapter === 1 ? SUB1_POOL : {};
      const item = rollItem(Math.random, { subchapter: this.run.subchapter, depthFrac: this.mapRoom.depth / maxDepth, rarityBonus: b.rarity, ...pool });
      this.run = addDrop(this.run, id, { item, x: this.lastKillPos.x, y: this.lastKillPos.y });
    }
    this.saveVitals();
    if (r.xp) this.popup(`+${r.xp} EXP`, -0.9, '#8fe3ff');
    if (r.levelsGained) {
      this.hud.showToast(`AWANS! Poziom ${this.run.level}`, now);
      play('levelup');
    }
    else if (wasPad) this.hud.showToast('Pad aktywny — teleport i odrodzenie z mapy', now);
    if (this.mapRoom.goal) this.hud.showToast('Grodź końcowa otwarta — przejdź, żeby iść dalej', now);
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
    audio.unlock();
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
        this.sticks.reset();
        this.tele = { target: a.roomId, phase: 'out', t0: this.time.now };
        play('teleport');
      }
      return;
    }
    if (this.inventory.open) {
      this.onInventory(this.inventory.pointerDown(p.x, p.y));
      return;
    }
    if (this.shop.open) {
      this.onShop(this.shop.hit(p.x, p.y));
      return;
    }
    if (this.repair.open) {
      const a = this.repair.hit(p.x, p.y);
      if (a?.kind === 'close') this.repair.hide();
      if (a?.kind === 'repair') {
        this.vitals = { ...this.vitals, armor: Math.min(this.vitals.maxArmor, this.vitals.armor + a.points) };
        this.run = { ...this.run, cash: this.run.cash - a.cost };
        this.saveVitals();
        this.repair.hide();
        this.repair.show(this.layout, this.vitals, this.run.cash, 'Gotowe! Bzzt. Pancerz jak nowy. No, prawie.');
        play('repair');
      }
      return;
    }
    if (this.menu.open) {
      const a = this.menu.hit(p.x, p.y);
      if (a === 'close') this.menu.hide();
      if (a === 'main-menu') {
        this.saveVitals();
        music.play('menu');
        this.scene.start('menu', { skipBoot: true });
        return;
      }
      if (a === 'sound') {
        audio.set('sfx', audio.settings.sfx > 0 ? 0 : 0.8);
        this.menu.setSound(audio.settings.sfx > 0, audio.settings.music > 0);
        return;
      }
      if (a === 'music') {
        audio.set('music', audio.settings.music > 0 ? 0 : 0.6);
        this.menu.setSound(audio.settings.sfx > 0, audio.settings.music > 0);
        return;
      }
      if (a === 'test-sub3') {
        // Skrót testowy: od razu podrozdział 3 z chwytakiem, teleporterem i C.Z.O.K.O.
        this.menu.hide();
        const prev = { ...this.run, subchapter: 2, cash: Math.max(this.run.cash, 5000) };
        this.startNewMap(prev);
        this.syncDrone();
        this.enterRoom(this.run.roomId, null);
        return;
      }
      if (a === 'new-map') {
        this.menu.hide();
        clearRun(window.localStorage);
        this.startNewMap(null);
        this.syncDrone();
        this.enterRoom(this.run.roomId, null);
      }
      return;
    }
    if (this.dialog.hit(p.x, p.y)) return;
    this.sticks.pointerDown(p.id, p.x, p.y);
  }

  private onInventory(a: import('./InventoryOverlay').InvResult) {
    if (!a) return;
    if (a.kind === 'close') {
      this.inventory.hide();
      return;
    }
    this.run = { ...this.run, gear: this.inventory.gear };
    this.guns = this.run.gear.weapons.map((w) => (w ? new Gun(w) : null));
    if (a.kind === 'discarded') {
      // Wyrzucony przedmiot ląduje na podłodze, poza zasięgiem zbierania.
      const spot = this.freeSpotAway(pickupRadius(this.run.level) + DRONE_RADIUS + 1.2);
      this.run = addDrop(this.run, this.run.roomId, { item: a.item, x: spot.x, y: spot.y });
    }
    saveRun(window.localStorage, this.run);
  }

  /** Miejsce na podłodze w odległości `dist` od drona (w granicach pokoju). */
  private freeSpotAway(dist: number): Vec {
    const inside = (p: Vec) => p.x > 0.8 && p.x < ROOM_COLS - 0.8 && p.y > 0.8 && p.y < ROOM_ROWS - 0.8;
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < 16; i++) {
      const a = base + (i * Math.PI) / 8;
      const p = { x: this.pos.x + Math.cos(a) * dist, y: this.pos.y + Math.sin(a) * dist };
      if (inside(p)) return p;
    }
    // Awaryjnie: najdalszy róg pokoju.
    const corners = [
      { x: 1, y: 1 },
      { x: ROOM_COLS - 1, y: 1 },
      { x: 1, y: ROOM_ROWS - 1 },
      { x: ROOM_COLS - 1, y: ROOM_ROWS - 1 },
    ];
    return corners.reduce((a, b) => (vdist(b, this.pos) > vdist(a, this.pos) ? b : a));
  }

  private onShop(a: import('./ShopOverlay').ShopResult) {
    if (!a) return;
    if (a.kind === 'close') {
      this.shop.hide();
      return;
    }
    if (a.kind === 'buy') {
      const gear = addToBackpack(this.run.gear, a.item);
      if (!gear) return;
      this.run = { ...this.run, gear, cash: this.run.cash - a.price, shopBought: [...this.run.shopBought, a.index] };
    } else {
      const backpack = [...this.run.gear.backpack];
      backpack[a.slot] = null;
      this.run = { ...this.run, gear: { ...this.run.gear, backpack }, cash: this.run.cash + a.price };
    }
    saveRun(window.localStorage, this.run);
    this.shop.update(this.run);
  }

  private onButton(id: ButtonId) {
    const now = this.time.now;
    play('ui_click');
    this.sticks.reset();
    this.shop.hide();
    this.repair.hide();
    if (id !== 'inventory') this.inventory.hide();
    if (id === 'map') {
      this.menu.hide();
      if (this.mapView.open) this.mapView.hide();
      else this.mapView.show(this.layout, this.map);
    } else if (id === 'menu') {
      this.mapView.hide();
      if (this.menu.open) this.menu.hide();
      else this.menu.show(this.layout, audio.settings.sfx > 0, audio.settings.music > 0);
    } else if (id === 'goals') {
      const w = this.run.world;
      const goals =
        this.run.subchapter === 1 && !w.story.grabber
          ? 'Cel: odzyskaj chwytak, potem dotrzyj do strefy celu'
          : this.run.subchapter === 2 && !(w.story.teleporter && w.story.repair)
            ? `Cel: przynieś na start ${w.story.teleporter ? '' : 'teleporter '}${w.story.repair ? '' : 'C.Z.O.K.O.'}`.trim()
            : this.run.completed
              ? 'Cel osiągnięty!'
              : 'Cel: dotrzyj do strefy celu (fioletowa na mapie)';
      this.hud.showToast(goals, now);
    } else if (id === 'grabber') {
      this.useGrabber(now);
    } else if (this.inventory.open) {
      this.inventory.hide();
    } else if (this.roomState.doorsLocked) {
      // Anty-exploit: bez zmiany ekwipunku w walce.
      void now;
      this.dialog.say('TOSIA', 'Ekwipunek jest zablokowany w walce — najpierw oczyść pokój.');
    } else {
      this.mapView.hide();
      this.menu.hide();
      this.inventory.show(this.layout, this.run, this.vitals, damageMult(this.run.level));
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
    const w = this.run.world;
    this.hud.setGrabber(w.story.grabber && (!this.roomState.doorsLocked || !!w.carried), w.carried ? 'PUŚĆ' : 'CHWYTAK');
    if (this.introAt) {
      this.introAt = 0;
      this.storyIntro(now);
    }
    if (this.mapView.open || this.menu.open || this.inventory.open || this.shop.open || this.repair.open) {
      this.mapView.draw(now, this.run, this.map, this.layout.tile, bonuses(this.run.gear));
      this.render(now);
      return;
    }

    if (this.tele) {
      const T = 450;
      if (this.tele.phase === 'out' && now - this.tele.t0 >= T) {
        this.enterRoom(this.tele.target, null);
        this.tele = { target: this.tele.target, phase: 'in', t0: now };
      } else if (this.tele.phase === 'in' && now - this.tele.t0 >= T) {
        this.tele = null;
      }
      this.render(now);
      return;
    }

    if (this.deadUntil) {
      if (now >= this.deadUntil) {
        this.deadUntil = 0;
        this.overlay.setVisible(false);
        this.syncDrone();
        this.enterRoom(this.pendingRespawn ?? this.map.startId, null);
        this.pendingRespawn = null;
        this.tele = { target: this.run.roomId, phase: 'in', t0: now };
      }
      this.render(now);
      return;
    }

    if (this.completedAt) {
      if (now >= this.completedAt) {
        this.completedAt = 0;
        this.overlay.setVisible(false);
        this.startNewMap(this.run);
        this.syncDrone();
        this.enterRoom(this.run.roomId, null);
      }
      this.render(now);
      return;
    }
    if (this.overlay.visible) this.overlay.setVisible(false);

    music.play(this.roomState.doorsLocked ? 'combat' : 'calm');
    this.updateDoors(dt);
    this.updateObjects(now);
    this.moveDrone(dt);
    this.fire(now);
    this.updateEnemies(now, dt);
    this.updateShots(dt, now);

    if (this.roomState.doorsLocked !== this.lastLocked) {
      if (!this.roomState.doorsLocked) this.onCleared(now);
      this.drawStatic();
    }
    this.updateRings(now, dt);
    this.collectCash(dt);
    this.pickUpItems(now);
    this.checkExit();

    if (isDestroyed(this.vitals)) this.die(now);
    this.render(now);
  }

  private moveDrone(dt: number) {
    const m = this.sticks.moveVec;
    const k = (this.speed * carrySpeed(this.map, this.run.world) * dt) / 1000;
    let x = this.pos.x + m.x * k;
    let y = this.pos.y + m.y * k;
    const r = DRONE_RADIUS;
    const open = (s: Side) => !this.sideLocked(s) && this.doorOpen[s] > 0.7 && this.room.doors.some((d) => d.side === s);
    const half = (s: Side) => (this.room.doors.find((d) => d.side === s)?.width ?? 2) / 2;
    const lenient = (s: Side) => half(s) - r * 0.5;
    const midY = ROOM_ROWS / 2;
    const midX = ROOM_COLS / 2;

    if (x > ROOM_COLS - r) {
      if (open('e') && Math.abs(y - midY) <= lenient('e')) y = Phaser.Math.Clamp(y, midY - half('e') + r, midY + half('e') - r);
      else x = ROOM_COLS - r;
    }
    if (x < r) {
      if (open('w') && Math.abs(y - midY) <= lenient('w')) y = Phaser.Math.Clamp(y, midY - half('w') + r, midY + half('w') - r);
      else x = r;
    }
    if (y < r) {
      if (open('n') && Math.abs(x - midX) <= lenient('n')) x = Phaser.Math.Clamp(x, midX - half('n') + r, midX + half('n') - r);
      else y = r;
    }
    if (y > ROOM_ROWS - r) {
      if (open('s') && Math.abs(x - midX) <= lenient('s')) x = Phaser.Math.Clamp(x, midX - half('s') + r, midX + half('s') - r);
      else y = ROOM_ROWS - r;
    }
    const pushed = this.pushOutOfSolids({ x, y }, r);
    this.pos = pushed;

    const aim = this.sticks.aimVec;
    if (aim && vlen(aim) > 0) this.facing = Math.atan2(aim.y, aim.x);
    else if (vlen(m) > 0) this.facing = Math.atan2(m.y, m.x);
  }

  /** Skrzynie (do rozbicia i z zagadki) są przeszkodami dla drona i wrogów. */
  private solids(): LiveObject[] {
    return this.live.filter((o) => o.obj.kind === 'box' || o.obj.kind === 'crate');
  }

  private pushOutOfSolids(p: Vec, r: number): Vec {
    let { x, y } = p;
    for (const o of this.solids()) {
      const h = 0.4;
      const cx = Phaser.Math.Clamp(x, o.x - h, o.x + h);
      const cy = Phaser.Math.Clamp(y, o.y - h, o.y + h);
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d < r) {
        if (d === 0) {
          x = o.x + (x >= o.x ? h + r : -h - r);
        } else {
          x = cx + (dx / d) * r;
          y = cy + (dy / d) * r;
        }
      }
    }
    return { x, y };
  }

  private solidAt(p: Vec): LiveObject | undefined {
    return this.solids().find((o) => Math.abs(p.x - o.x) < 0.42 && Math.abs(p.y - o.y) < 0.42);
  }

  /** Rozbita skrzynia: gotówka, przedmiot, pułapka (robot) albo nic. */
  private smashBox(o: LiveObject, now: number) {
    play('box');
    this.run = { ...this.run, world: breakBox(this.run.world, o.key) };
    this.live = this.live.filter((x) => x.key !== o.key);
    for (let i = 0; i < 4; i++) {
      this.scrap.push({ pos: { x: o.x + (Math.random() - 0.5) * 0.7, y: o.y + (Math.random() - 0.5) * 0.7 }, rot: 0, size: 0.12 + Math.random() * 0.1 });
    }
    const roll = Math.random();
    if (roll < 0.5) {
      const cash = 5 + Math.floor(Math.random() * 16);
      this.run = { ...this.run, cash: this.run.cash + cash };
      this.coins.push({ pos: { x: o.x, y: o.y }, value: cash });
      if (!this.roomState.doorsLocked) this.popup(`+${cash} $`);
    } else if (roll < 0.65) {
      const pool = this.run.subchapter === 1 ? SUB1_POOL : {};
      const item = rollItem(Math.random, { subchapter: this.run.subchapter, depthFrac: 0.5, rarityBonus: bonuses(this.run.gear).rarity, ...pool });
      this.run = addDrop(this.run, this.run.roomId, { item, x: o.x, y: o.y });
    } else if (roll < 0.8) {
      // Pułapka: w skrzyni siedział robot — drzwi znów się zamykają.
      this.spawnAmbush(1, { x: o.x, y: o.y });
      this.hud.showToast('Pułapka! W skrzyni był robot', now);
    }
    saveRun(window.localStorage, this.run);
  }

  /** Wrogowie wypuszczeni w trakcie (pułapka, zła kolejność przełączników). */
  private spawnAmbush(n: number, at?: Vec) {
    for (let i = 0; i < n; i++) {
      const p = at ?? {
        x: Math.random() < 0.5 ? 1.2 : ROOM_COLS - 1.2,
        y: 1.5 + Math.random() * (ROOM_ROWS - 3),
      };
      const e = { ...spawnEnemy('scraper', p), aggro: true };
      this.enemies.push(e);
      this.roomState.onHiddenEnemyReleased();
    }
    this.drawStatic();
  }

  /** Chwytak: złap najbliższy obiekt albo puść niesiony (tylko bez wrogów w pokoju). */
  private useGrabber(now: number) {
    const w = this.run.world;
    if (!w.story.grabber) {
      this.hud.showToast('Chwytak jeszcze nie odzyskany', now);
      return;
    }
    if (this.roomState.doorsLocked) {
      this.dialog.say('TOSIA', 'Ze względów bezpieczeństwa chwytak działa tylko wtedy, gdy w pokoju nie ma przeciwników.');
      return;
    }
    if (w.carried) {
      const front = {
        x: Phaser.Math.Clamp(this.pos.x + Math.cos(this.facing) * 0.9, 0.6, ROOM_COLS - 0.6),
        y: Phaser.Math.Clamp(this.pos.y + Math.sin(this.facing) * 0.9, 0.6, ROOM_ROWS - 0.6),
      };
      const r = drop(this.map, w, this.run.roomId, front.x, front.y);
      this.run = { ...this.run, world: r.w };
      if (r.ev?.kind === 'installed') {
        play('solved');
        this.dialog.say(
          'TOSIA',
          r.ev.machine === 'teleporter'
            ? 'Teleporter zainstalowany! Stachura jest na łączach — podjedź do płyty, żeby handlować.'
            : 'C.Z.O.K.O. zainstalowany! Naprawi pancerz za drobną opłatą. I opowie suchara. Niestety.',
        );
      } else if (r.ev?.kind === 'solved') this.onSolved(r.ev.gateRoom, now);
      saveRun(window.localStorage, this.run);
      return;
    }
    const near = this.live
      .filter((o) => GRABBABLE.includes(o.obj.kind) && vdist(o, this.pos) < 1.5)
      .sort((a, b) => vdist(a, this.pos) - vdist(b, this.pos))[0];
    if (!near) {
      this.hud.showToast('Podjedź bliżej obiektu, który da się złapać', now);
      return;
    }
    this.run = { ...this.run, world: grab(w, near) };
    saveRun(window.localStorage, this.run);
  }

  private onSolved(_gateRoom: number, now: number) {
    play('solved');
    this.run = { ...this.run, shopRefresh: this.run.shopRefresh + 1 };
    this.hud.showToast('Zagadka rozwiązana — przejście otwarte!', now);
    this.drawStatic();
  }

  /** Obiekty w pokoju: chwytak, karta, przełączniki, lasery, maszyny na starcie. */
  private updateObjects(now: number) {
    this.live = objectsIn(this.map, this.run.world, this.run.roomId);
    const clear = !this.roomState.doorsLocked;
    let onSwitch: string | null = null;
    for (const o of this.live) {
      const d = vdist(o, this.pos);
      const k = o.obj.kind;
      if ((k === 'grabber' || k === 'card') && d < 0.75) {
        const r = touch(this.map, this.run.world, this.run.roomId, o);
        this.run = { ...this.run, world: r.w };
        if (r.ev?.kind === 'grabber') {
          play('pickup');
          this.dialog.say('TOSIA', 'Chwytak odzyskany! Działa tylko w pokojach bez wrogów — tak, to dla twojego bezpieczeństwa. Przycisk CHWYTAK po prawej.');
        }
        if (r.ev?.kind === 'card') {
          this.onSolved(r.ev.gateRoom, now);
          this.hud.showToast('Karta-klucz! Bursztynowe drzwi są otwarte.', now);
        }
        saveRun(window.localStorage, this.run);
      }
      if (k === 'switch' && clear && d < 0.6) {
        onSwitch = o.key;
        if (this.touchedKey !== o.key) {
          this.touchedKey = o.key;
          const r = touch(this.map, this.run.world, this.run.roomId, o);
          this.run = { ...this.run, world: r.w };
          if (r.ev?.kind === 'switch-wrong') {
            this.hud.showToast(r.ev.spawn ? 'Zła kolejność! AI wysyła roboty' : 'Zła kolejność — sprawdź tablicę z symbolami', now);
            if (r.ev.spawn) this.spawnAmbush(r.ev.spawn);
            play('wrong');
          }
          if (r.ev?.kind === 'solved') this.onSolved(r.ev.gateRoom, now);
          saveRun(window.localStorage, this.run);
        }
      }
      if (k === 'laser' && this.laserOn(o, now) === 'on') {
        const b = { x: o.obj.x2!, y: o.obj.y2! };
        if (distToSegment(this.pos, o, b) < DRONE_RADIUS + 0.08 && now > this.laserHitAt) {
          this.laserHitAt = now + 500;
          this.hurt(10, now);
        }
        for (const e of [...this.enemies]) {
          if (distToSegment(e.pos, o, b) < e.radius + 0.08 && Math.random() < 0.05) this.damageEnemy(e, 8, [], 0, e.pos, now);
        }
      }
    }
    if (!onSwitch) this.touchedKey = null;

    // Podrozdział 1: podpowiedź Tosi przy grodzi końcowej.
    const mr = this.mapRoom;
    if (mr.exit && clear && this.run.subchapter === 1 && !this.run.world.hints.includes('exit') && vdist(doorPoint(mr.exit), this.pos) < 3.5) {
      this.run = { ...this.run, world: { ...this.run.world, hints: [...this.run.world.hints, 'exit'] } };
      saveRun(window.localStorage, this.run);
      this.dialog.say(
        'TOSIA',
        'Przechodząc przez tę grodź, idziesz dalej. Jeśli nie odwiedziłeś wszystkich zakamarków tego etapu, możesz się jeszcze wrócić. Jeśli masz wszystko — idź, tylko bądź ostrożny.',
      );
    }

    // Maszyny na starcie: podjedź, żeby otworzyć teleporter Stachury albo naprawę C.Z.O.K.O.
    if (this.run.roomId === this.map.startId && clear && !this.run.world.carried) {
      for (const m of ['teleporter', 'repair'] as const) {
        if (!this.run.world.story[m]) continue;
        const d = vdist(INSTALL_SPOT[m], this.pos);
        if (d > 2) this.machineArmed[m] = true;
        if (d < 1.2 && this.machineArmed[m]) {
          this.machineArmed[m] = false;
          this.sticks.reset();
          if (m === 'teleporter') {
            this.shop.show(this.layout, this.run);
            play('shop');
          } else {
            this.repair.show(this.layout, this.vitals, this.run.cash);
            play('czoko');
          }
        }
      }
    }
  }

  /** Kurtyna laserowa: włączona / ostrzeżenie (migotanie 0,5 s) / wyłączona. */
  private laserOn(o: LiveObject, now: number): 'on' | 'warn' | 'off' {
    const p = o.obj.period ?? 3200;
    const t = (now + (o.obj.phase ?? 0)) % p;
    if (t < p * 0.45) return 'on';
    if (t > p - 500) return 'warn';
    return 'off';
  }

  /** Drzwi rozsuwają się, gdy dron podjedzie, a pokój jest odblokowany. */
  private updateDoors(dt: number) {
    for (const d of this.room.doors) {
      const p = doorPoint(d.side);
      // Histereza: otwórz bliżej niż 2,4 pola, zamknij dopiero dalej niż 3,2 (bez migotania).
      const dist = vdist(p, this.pos);
      const isOpen = this.doorOpen[d.side] > 0;
      const want = !this.sideLocked(d.side) && (dist < 2.4 || (isOpen && dist < 3.2)) ? 1 : 0;
      const step = (dt / 1000) * 4;
      const cur = this.doorOpen[d.side];
      if (cur === 0 && want === 1) play('door');
      this.doorOpen[d.side] = want === 1 ? Math.min(1, cur + step) : Math.max(0, cur - step);
    }
  }

  private drawDoors(g: Phaser.GameObjects.Graphics) {
    const t = this.layout.tile;
    for (const d of this.room.doors) {
      const lock = this.sideLocked(d.side);
      // Czerwone = wrogowie, bursztynowe = karta-klucz, fioletowe = zagadka, zielone = otwarte.
      const light = !lock ? C.open : lock === 'enemies' ? C.locked : lock === 'card' ? 0xffc24a : 0xe04bff;
      const r = doorRect(d);
      const p = this.px({ x: r.x, y: r.y });
      const W = r.w * t;
      const H = r.h * t;
      const open = this.doorOpen[d.side];
      const horizontal = d.side === 'n' || d.side === 's';
      // Dwa skrzydła rozsuwają się od środka na boki (jak w Star Treku).
      const leaf = ((horizontal ? W : H) / 2) * (1 - open);
      g.fillStyle(d.exit ? 0x4a3f2a : 0x3a4652, 1);
      if (horizontal) {
        g.fillRect(p.x, p.y, leaf, H).fillRect(p.x + W - leaf, p.y, leaf, H);
      } else {
        g.fillRect(p.x, p.y, W, leaf).fillRect(p.x, p.y + H - leaf, W, leaf);
      }
      g.lineStyle(Math.max(1, t * 0.03), 0x56636f, 1);
      if (horizontal) {
        if (leaf > 1) g.strokeRect(p.x, p.y, leaf, H).strokeRect(p.x + W - leaf, p.y, leaf, H);
      } else if (leaf > 1) g.strokeRect(p.x, p.y, W, leaf).strokeRect(p.x, p.y + H - leaf, W, leaf);
      // Grodź końcowa: ostrzegawcze pasy na skrzydłach.
      if (d.exit && leaf > 2) {
        g.lineStyle(Math.max(2, t * 0.06), 0xffc24a, 0.8);
        const n = Math.floor(leaf / (t * 0.35));
        for (let i = 0; i < n; i++) {
          const o2 = i * t * 0.35;
          if (horizontal) {
            g.lineBetween(p.x + o2, p.y, p.x + o2 + t * 0.2, p.y + H);
            g.lineBetween(p.x + W - o2, p.y, p.x + W - o2 - t * 0.2, p.y + H);
          } else {
            g.lineBetween(p.x, p.y + o2, p.x + W, p.y + o2 + t * 0.2);
            g.lineBetween(p.x, p.y + H - o2, p.x + W, p.y + H - o2 - t * 0.2);
          }
        }
      }
      // Światełko na środku: czerwone = zamknięte, zielone = otwarte.
      const cx = p.x + W / 2;
      const cy = p.y + H / 2;
      const lr = t * 0.11;
      if (open < 0.2) {
        g.fillStyle(light, 0.35).fillCircle(cx, cy, lr * 2.2);
        g.fillStyle(light, 1).fillCircle(cx, cy, lr);
      } else {
        // Przy otwartych drzwiach światła na framugach.
        const a = horizontal ? { x: p.x - t * 0.12, y: cy } : { x: cx, y: p.y - t * 0.12 };
        const b = horizontal ? { x: p.x + W + t * 0.12, y: cy } : { x: cx, y: p.y + H + t * 0.12 };
        g.fillStyle(light, 1).fillCircle(a.x, a.y, lr * 0.8).fillCircle(b.x, b.y, lr * 0.8);
      }
    }
  }

  private drawObjects(g: Phaser.GameObjects.Graphics, now: number) {
    const t = this.layout.tile;
    const w = this.run.world;
    const pulse = 0.5 + 0.5 * Math.sin(now / 250);
    const progress = w.switches[this.run.roomId] ?? 0;
    const order = codeFor(this.map, this.run.roomId)?.order ?? [];
    const solvedHere = w.solved.includes(this.run.roomId);
    const symbol = (x: number, y: number, sym: number, size: number, color: number) => {
      g.fillStyle(color, 1);
      if (sym === 0) g.fillTriangle(x, y - size, x - size, y + size * 0.8, x + size, y + size * 0.8);
      else if (sym === 1) {
        g.fillTriangle(x, y - size, x + size, y, x - size, y);
        g.fillTriangle(x, y + size, x + size, y, x - size, y);
      } else if (sym === 2) g.fillCircle(x, y, size * 0.85);
      else if (sym === 3) g.fillRect(x - size * 0.8, y - size * 0.8, size * 1.6, size * 1.6);
      else {
        g.fillRect(x - size, y - size * 0.3, size * 2, size * 0.6);
        g.fillRect(x - size * 0.3, y - size, size * 0.6, size * 2);
      }
    };
    for (const o of this.live) {
      const p = this.px(o);
      switch (o.obj.kind) {
        case 'grabber':
          g.fillStyle(C.drone, 0.2 + 0.2 * pulse).fillCircle(p.x, p.y, t * 0.5);
          g.lineStyle(Math.max(2, t * 0.06), C.drone, 1).lineBetween(p.x - t * 0.2, p.y + t * 0.25, p.x, p.y - t * 0.2).lineBetween(p.x + t * 0.2, p.y + t * 0.25, p.x, p.y - t * 0.2);
          break;
        case 'card':
          g.fillStyle(0xffc24a, 0.25 + 0.2 * pulse).fillCircle(p.x, p.y, t * 0.4);
          g.fillStyle(0xffc24a, 1).fillRect(p.x - t * 0.22, p.y - t * 0.14, t * 0.44, t * 0.28);
          break;
        case 'switch': {
          const idx = order.indexOf(o.obj.symbol!);
          const lit = solvedHere || idx < progress;
          g.fillStyle(0x1b262d, 1).fillCircle(p.x, p.y, t * 0.4);
          g.lineStyle(Math.max(2, t * 0.05), lit ? C.open : 0xe04bff, 1).strokeCircle(p.x, p.y, t * 0.4);
          symbol(p.x, p.y, o.obj.symbol!, t * 0.18, lit ? C.open : 0xe04bff);
          break;
        }
        case 'code': {
          // Tablica na dolnej ścianie: kolejność symboli (może dotyczyć przełączników w innym pokoju).
          const ord = o.obj.order ?? [];
          const own = o.obj.forRoom === this.run.roomId;
          const done = w.solved.includes(o.obj.forRoom!);
          const prog = w.switches[o.obj.forRoom!] ?? 0;
          const wPanel = t * (0.6 * ord.length + 0.4);
          g.fillStyle(0x0b1c25, 1).fillRect(p.x - wPanel / 2, p.y - t * 0.25, wPanel, t * 0.5);
          if (!own) g.lineStyle(Math.max(1, t * 0.03), 0xe04bff, 0.6).strokeRect(p.x - wPanel / 2, p.y - t * 0.25, wPanel, t * 0.5);
          ord.forEach((sym, i) =>
            symbol(p.x - wPanel / 2 + t * 0.5 + i * t * 0.6, p.y, sym, t * 0.13, done || (own && i < prog) ? C.open : 0xe04bff),
          );
          break;
        }
        case 'box': {
          // Skrzynia do rozbicia (strzałami) albo przeniesienia chwytakiem.
          const dmg = 1 - Math.max(0, this.boxHp[o.key] ?? 15) / 15;
          g.fillStyle(0x5a4630, 1).fillRect(p.x - t * 0.4, p.y - t * 0.4, t * 0.8, t * 0.8);
          g.lineStyle(Math.max(1, t * 0.04), 0x8a6d47, 1).strokeRect(p.x - t * 0.4, p.y - t * 0.4, t * 0.8, t * 0.8);
          g.lineStyle(Math.max(1, t * 0.03), 0x8a6d47, 1).lineBetween(p.x - t * 0.4, p.y, p.x + t * 0.4, p.y).lineBetween(p.x, p.y - t * 0.4, p.x, p.y + t * 0.4);
          if (dmg > 0.3) g.lineStyle(Math.max(1, t * 0.03), 0x1b120a, 1).lineBetween(p.x - t * 0.3, p.y - t * 0.2, p.x + t * 0.1, p.y + t * 0.3);
          break;
        }
        case 'plate':
          g.lineStyle(Math.max(2, t * 0.06), solvedHere ? C.open : 0xe04bff, 1).strokeRect(p.x - t * 0.5, p.y - t * 0.5, t, t);
          g.fillStyle(solvedHere ? C.open : 0xe04bff, 0.15).fillRect(p.x - t * 0.5, p.y - t * 0.5, t, t);
          break;
        case 'socket': {
          const done = w.solved.includes(o.obj.forRoom!);
          g.lineStyle(Math.max(2, t * 0.06), done ? C.open : 0x8a5cff, 1).strokeCircle(p.x, p.y, t * 0.4);
          break;
        }
        case 'laser': {
          const st = this.laserOn(o, now);
          const a = this.px(o);
          const b = this.px({ x: o.obj.x2!, y: o.obj.y2! });
          if (st === 'on') {
            g.lineStyle(t * 0.16, 0xff2244, 0.35).lineBetween(a.x, a.y, b.x, b.y);
            g.lineStyle(t * 0.05, 0xffd0d8, 1).lineBetween(a.x, a.y, b.x, b.y);
          } else if (st === 'warn' && Math.floor(now / 80) % 2 === 0) {
            g.lineStyle(t * 0.03, 0xff2244, 0.6).lineBetween(a.x, a.y, b.x, b.y);
          }
          // Emitery: metalowe słupki z soczewką na obu końcach.
          for (const e of [a, b]) {
            g.fillStyle(0x3a4652, 1).fillRect(e.x - t * 0.2, e.y - t * 0.2, t * 0.4, t * 0.4);
            g.lineStyle(Math.max(1, t * 0.03), 0x56636f, 1).strokeRect(e.x - t * 0.2, e.y - t * 0.2, t * 0.4, t * 0.4);
            g.fillStyle(st === 'off' ? 0x5a2030 : 0xff2244, 1).fillCircle(e.x, e.y, t * 0.09);
          }
          break;
        }
        default:
          this.drawGrabbable(g, o.obj.kind, p.x, p.y);
      }
    }
    // Zainstalowane maszyny na starcie.
    if (this.run.roomId === this.map.startId) {
      for (const m of ['teleporter', 'repair'] as const) {
        if (!w.story[m]) continue;
        const p = this.px(INSTALL_SPOT[m]);
        this.drawGrabbable(g, m, p.x, p.y);
        g.lineStyle(Math.max(1, t * 0.03), 0xffc24a, 0.3 + 0.3 * pulse).strokeCircle(p.x, p.y, t * 1.2);
      }
    }
    // Niesiony obiekt przed dronem.
    if (w.carried) {
      const k = findObject(this.map, w.carried).kind;
      const p = this.px({ x: this.pos.x + Math.cos(this.facing) * 0.75, y: this.pos.y + Math.sin(this.facing) * 0.75 });
      g.lineStyle(Math.max(1, t * 0.03), C.drone, 0.7).lineBetween(this.px(this.pos).x, this.px(this.pos).y, p.x, p.y);
      this.drawGrabbable(g, k, p.x, p.y);
    }
  }

  private drawGrabbable(g: Phaser.GameObjects.Graphics, kind: string, x: number, y: number) {
    const t = this.layout.tile;
    if (kind === 'box') {
      g.fillStyle(0x5a4630, 1).fillRect(x - t * 0.36, y - t * 0.36, t * 0.72, t * 0.72);
      g.lineStyle(Math.max(1, t * 0.04), 0x8a6d47, 1).strokeRect(x - t * 0.36, y - t * 0.36, t * 0.72, t * 0.72);
      return;
    }
    if (kind === 'crate') {
      // Ciężka skrzynia z zagadki (płyta naciskowa): fioletowe okucia.
      g.lineStyle(Math.max(2, t * 0.05), 0xe04bff, 0.8).strokeRect(x - t * 0.44, y - t * 0.44, t * 0.88, t * 0.88);
      g.fillStyle(0x6b5233, 1).fillRect(x - t * 0.38, y - t * 0.38, t * 0.76, t * 0.76);
      g.lineStyle(Math.max(1, t * 0.04), 0x9c7a4a, 1).strokeRect(x - t * 0.38, y - t * 0.38, t * 0.76, t * 0.76).lineBetween(x - t * 0.38, y - t * 0.38, x + t * 0.38, y + t * 0.38);
    } else if (kind === 'cell') {
      g.fillStyle(0x8a5cff, 0.3).fillCircle(x, y, t * 0.4);
      g.fillStyle(0x2a1a4a, 1).fillRoundedRect(x - t * 0.16, y - t * 0.3, t * 0.32, t * 0.6, t * 0.08);
      g.fillStyle(0xc6a8ff, 1).fillRect(x - t * 0.08, y - t * 0.18, t * 0.16, t * 0.36);
    } else if (kind === 'teleporter') {
      g.fillStyle(0x1b262d, 1).fillCircle(x, y, t * 0.55);
      g.lineStyle(Math.max(2, t * 0.06), 0xffc24a, 1).strokeCircle(x, y, t * 0.55).strokeCircle(x, y, t * 0.3);
    } else if (kind === 'repair') {
      g.fillStyle(0x6b5a3e, 1).fillRoundedRect(x - t * 0.35, y - t * 0.35, t * 0.7, t * 0.7, t * 0.1);
      g.fillStyle(0xffe066, 1).fillCircle(x, y - t * 0.05, t * 0.12);
    }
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
    if (side === this.mapRoom.exit) {
      // Przejście przez grodź końcową: koniec podrozdziału.
      this.completedAt = this.time.now + 3000;
      this.sticks.reset();
      this.overlay.setText('PODROZDZIAŁ UKOŃCZONY\nNowa mapa za chwilę…').setVisible(true);
      return;
    }
    const next = neighborOf(this.map, this.mapRoom, side);
    if (next) this.enterRoom(next.id, side);
  }

  private fire(now: number) {
    // Sam dotyk prawej połowy (bez przeciągnięcia) strzela w kierunku, w który patrzy dron.
    let aim = this.sticks.aimHeld ? this.sticks.aimVec : null;
    if (aim && aim.x === 0 && aim.y === 0) aim = { x: Math.cos(this.facing), y: Math.sin(this.facing) };
    if (!aim) return;
    const mult = damageMult(this.run.level);
    const fwd = { x: Math.cos(this.facing), y: Math.sin(this.facing) };
    const side = { x: -fwd.y, y: fwd.x };
    // Wszystkie bronie strzelają naraz, każda ze swojego gniazda.
    this.guns.forEach((gun, slot) => {
      if (!gun) return;
      const shots = gun.fire(now, aim, mult);
      if (shots.length) play(shotSound(gun.item.type));
      for (const p of shots) {
        if (p.kind === 'ring') {
          this.rings.push({ center: { ...this.pos }, r: DRONE_RADIUS, range: p.range, damage: p.damage, specials: p.specials, hitIds: [] });
          continue;
        }
        const [f, l] = SLOT_OFFSETS[slot];
        const lat = l + p.lateral;
        const start = { x: this.pos.x + fwd.x * f + side.x * lat, y: this.pos.y + fwd.y * f + side.y * lat };
        this.shots.push({
          kind: p.kind,
          pos: start,
          vel: { x: p.dir.x * p.speed, y: p.dir.y * p.speed },
          damage: p.damage,
          enemy: false,
          pierces: p.pierces,
          falloff: p.falloff,
          range: p.range,
          traveled: 0,
          specials: p.specials,
          freezeChance: p.freezeChance,
          hitIds: [],
          bounced: false,
          weakened: false,
        });
      }
    });
  }

  private enemyShot(pos: Vec, dir: Vec, speed: number, damage: number): Shot {
    return {
      kind: 'enemy',
      pos,
      vel: { x: dir.x * speed, y: dir.y * speed },
      damage,
      enemy: true,
      pierces: 0,
      falloff: 1,
      range: 40,
      traveled: 0,
      specials: [],
      freezeChance: 0,
      hitIds: [],
      bounced: false,
      weakened: false,
    };
  }

  private updateEnemies(now: number, dt: number) {
    const next: Enemy[] = [];
    for (const e0 of this.enemies) {
      const { e, shot } = stepEnemy(e0, this.pos, dt, now);
      if (shot) {
        const start = { x: e.pos.x + shot.dir.x * 0.4, y: e.pos.y + shot.dir.y * 0.4 };
        this.shots.push(this.enemyShot(start, shot.dir, shot.speed, shot.damage));
        play('enemyShot');
      }
      let cur = e;
      if (vdist(cur.pos, this.pos) < cur.radius + DRONE_RADIUS) {
        const c = onContact(cur, this.pos, now);
        cur = c.e;
        if (c.damage) this.hurt(c.damage, now);
        if (c.exploded) {
          // Skrobak wybucha przy 3. uderzeniu.
          this.blasts.push({ pos: { ...cur.pos }, r: 0.9, until: now + 250 });
          this.killEnemy(cur);
          continue;
        }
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
      this.clampEnemy(e);
      const p = this.pushOutOfSolids(e.pos, e.radius);
      e.pos.x = p.x;
      e.pos.y = p.y;
    }
    this.enemies = next;
  }

  private clampEnemy(e: Enemy) {
    e.pos.x = Phaser.Math.Clamp(e.pos.x, e.radius, ROOM_COLS - e.radius);
    e.pos.y = Phaser.Math.Clamp(e.pos.y, e.radius, ROOM_ROWS - e.radius);
  }

  /** Zniszczenie wroga: złom, gotówka i EXP (tylko w pokojach, za które należą się nagrody). */
  private killEnemy(e: Enemy) {
    play('explode');
    this.enemies = this.enemies.filter((x) => x.uid !== e.uid);
    this.roomState.onEnemyDestroyed();
    this.lastKillPos = { x: Phaser.Math.Clamp(e.pos.x, 1, ROOM_COLS - 1), y: Phaser.Math.Clamp(e.pos.y, 1, ROOM_ROWS - 1) };
    this.run = { ...this.run, kills: this.run.kills + 1 };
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
        size: 0.1 + Math.random() * 0.12,
      });
    }
  }

  /** Trafienie wroga pociskiem / pierścieniem, z efektami umiejętności specjalnych. */
  private damageEnemy(e: Enemy, dmg: number, specials: Special[], freezeChance: number, from: Vec, now: number) {
    play('hit');
    let cur = hitEnemy(e, dmg);
    if (cur.hp <= 0) {
      this.killEnemy(cur);
      return;
    }
    if (freezeChance && Math.random() < freezeChance) {
      // Zamrożenie: lekkich do 1 s, średnich 0,5 s, ciężkich tylko spowalnia.
      if (cur.weight === 'C') cur = { ...cur, slowUntil: now + 1500 };
      else cur = { ...cur, frozenUntil: now + (cur.weight === 'L' ? 1000 : 500) };
    }
    if (specials.includes('slow')) cur = { ...cur, slowUntil: now + 1500 };
    if (specials.includes('knockback')) {
      cur = pushAway(cur, from, KNOCKBACK_BY_WEIGHT[cur.weight] * 0.5, now);
    }
    this.enemies = this.enemies.map((x) => (x.uid === cur.uid ? cur : x));
  }

  private pickTarget(pos: Vec, specials: Special[]): Enemy | null {
    if (!this.enemies.length) return null;
    if (specials.includes('targetWeakest')) return this.enemies.reduce((a, b) => (b.hp < a.hp ? b : a));
    if (specials.includes('targetStrongest')) return this.enemies.reduce((a, b) => (b.hp > a.hp ? b : a));
    return this.enemies.reduce((a, b) => (vdist(b.pos, pos) < vdist(a.pos, pos) ? b : a));
  }

  private updateShots(dt: number, now: number) {
    const k = dt / 1000;
    const keep: Shot[] = [];
    for (const s of this.shots) {
      if (s.kind === 'missile') {
        // Pocisk samonaprowadzający skręca w stronę celu.
        const target = this.pickTarget(s.pos, s.specials);
        if (target) {
          const want = Math.atan2(target.pos.y - s.pos.y, target.pos.x - s.pos.x);
          const cur = Math.atan2(s.vel.y, s.vel.x);
          let diff = Phaser.Math.Angle.Wrap(want - cur);
          diff = Phaser.Math.Clamp(diff, -HOMING.turn * k, HOMING.turn * k);
          const a = cur + diff;
          s.vel = { x: Math.cos(a) * HOMING.speed, y: Math.sin(a) * HOMING.speed };
        }
      }
      const dx = s.vel.x * k;
      const dy = s.vel.y * k;
      s.pos.x += dx;
      s.pos.y += dy;
      s.traveled += Math.hypot(dx, dy);
      if (s.traveled > s.range) continue;

      const outX = s.pos.x < 0 || s.pos.x > ROOM_COLS;
      const outY = s.pos.y < 0 || s.pos.y > ROOM_ROWS;
      if (outX || outY) {
        // Rykoszet: jedno odbicie od ściany.
        if (!s.enemy && s.specials.includes('ricochet') && !s.bounced) {
          s.bounced = true;
          if (outX) s.vel.x = -s.vel.x;
          if (outY) s.vel.y = -s.vel.y;
          s.pos.x = Phaser.Math.Clamp(s.pos.x, 0, ROOM_COLS);
          s.pos.y = Phaser.Math.Clamp(s.pos.y, 0, ROOM_ROWS);
        } else continue;
      }

      const solid = this.solidAt(s.pos);
      if (solid) {
        if (s.enemy || solid.obj.kind === 'crate') continue;
        // Skrzynię da się rozbić; pocisk przebijający traci na niej 2 przebicia.
        const hp = (this.boxHp[solid.key] ?? 15) - s.damage;
        this.boxHp[solid.key] = hp;
        if (hp <= 0) this.smashBox(solid, now);
        if (s.pierces >= 2 && !s.hitIds.includes(-1)) {
          s.pierces -= 2;
          s.hitIds.push(-1);
        } else continue;
      }
      if (s.enemy) {
        if (vdist(s.pos, this.pos) < DRONE_RADIUS + 0.12) {
          this.hurt(s.damage, now);
          continue;
        }
      } else {
        const e = this.enemies.find((x) => !s.hitIds.includes(x.uid) && vdist(s.pos, x.pos) < x.radius + 0.1);
        if (e) {
          this.damageEnemy(e, s.damage, s.specials, s.freezeChance, s.pos, now);
          if (s.pierces > 0) {
            s.pierces--;
            s.hitIds.push(e.uid);
            s.damage *= s.falloff;
          } else continue;
        }
      }
      keep.push(s);
    }
    this.shots = keep;
  }

  /** Broń odśrodkowa: rozszerzający się pierścień — rani każdego wroga raz, słabiej z odległością. */
  private updateRings(now: number, dt: number) {
    const k = dt / 1000;
    const keep: Ring[] = [];
    for (const ring of this.rings) {
      ring.r += 6 * k;
      if (ring.r > ring.range) continue;
      for (const e of [...this.enemies]) {
        if (ring.hitIds.includes(e.uid)) continue;
        if (Math.abs(vdist(e.pos, ring.center) - ring.r) < e.radius + 0.15) {
          ring.hitIds.push(e.uid);
          const dmg = ring.damage * (1 - (0.5 * ring.r) / ring.range);
          this.damageEnemy(e, dmg, ring.specials, 0, ring.center, now);
        }
      }
      // Wrogie pociski w pierścieniu: osłabione o 50% albo zniszczone.
      this.shots = this.shots.filter((s) => {
        if (!s.enemy || s.weakened || Math.abs(vdist(s.pos, ring.center) - ring.r) > 0.25) return true;
        if (ring.specials.includes('destroyShots')) return false;
        s.weakened = true;
        s.damage *= 1 - NOVA_SHOT_WEAKEN;
        return true;
      });
      keep.push(ring);
    }
    this.rings = keep;
  }

  /** Podnoszenie łupu w zasięgu (rośnie z poziomem, maks. 2 pola). */
  private pickUpItems(now: number) {
    const drops = this.run.drops[this.run.roomId];
    if (!drops?.length) return;
    const reach = pickupRadius(this.run.level) + DRONE_RADIUS;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if (vdist(d, this.pos) > reach) continue;
      const gear = addToBackpack(this.run.gear, d.item);
      if (!gear) {
        if (now > this.fullBackpackToastAt) {
          this.hud.showToast('Plecak pełny — wyrzuć coś w ekwipunku', now);
          this.fullBackpackToastAt = now + 4000;
        }
        return;
      }
      this.run = { ...removeDrop(this.run, this.run.roomId, i), gear };
      this.popup(itemName(d.item), -1, '#ffffff');
      play('pickup');
      saveRun(window.localStorage, this.run);
    }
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
        play('coin');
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
    if (now < this.invulnerableUntil) return;
    // Najpierw płyty osłonowe (po kolei), potem tarcza i pancerz.
    let rest = dmg;
    const plates = platePoints(this.run.gear).map(([i, pts]): [number, number] => {
      const take = Math.min(pts, rest);
      rest -= take;
      return [i, pts - take];
    });
    if (plates.length) {
      let gear = setPlatePoints(this.run.gear, plates);
      // Płyta zużyta do zera zostaje zniszczona i znika z ekwipunku.
      const broken = gear.upgrades.some((u) => u?.type === 'plate' && (u.durability ?? 1) <= 0);
      if (broken) {
        gear = { ...gear, upgrades: gear.upgrades.map((u) => (u?.type === 'plate' && (u.durability ?? 1) <= 0 ? null : u)) };
        this.hud.showToast('Płyta osłonowa zniszczona', now);
        this.blasts.push({ pos: { ...this.pos }, r: 0.7, until: now + 200 });
      }
      this.run = { ...this.run, gear };
    }
    this.vitals = applyDamage(this.vitals, rest);
    this.hurtUntil = now + 120;
    play('hurt');

    // Ładunek awaryjny: wybuch, gdy pancerz spada do ok. 5%.
    const b = bonuses(this.run.gear);
    const low = this.vitals.armor > 0 && this.vitals.armor <= this.vitals.maxArmor * CHARGE_TRIGGER;
    if (low && this.run.chargesUsed < b.charges) {
      this.run = { ...this.run, chargesUsed: this.run.chargesUsed + 1 };
      this.blasts.push({ pos: { ...this.pos }, r: CHARGE_RADIUS, until: now + 400 });
      for (const e of [...this.enemies]) {
        if (vdist(e.pos, this.pos) <= CHARGE_RADIUS) this.damageEnemy(e, b.chargePower, ['knockback'], 0, this.pos, now);
      }
      this.hud.showToast('Ładunek awaryjny!', now);
    }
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

    this.drawDoors(g);
    this.drawObjects(g, now);

    // Łup: skrzynka w kolorze rzadkości (biały / niebieski / złoty).
    const pulse = 0.5 + 0.5 * Math.sin(now / 250);
    for (const d of this.run.drops[this.run.roomId] ?? []) {
      const p = this.px(d);
      const col = { common: 0xdfe8ec, rare: 0x3a8dff, unique: 0xffc24a }[d.item.rarity];
      const sz = t * 0.42;
      g.fillStyle(col, 0.18 + 0.12 * pulse).fillCircle(p.x, p.y, sz);
      g.fillStyle(0x1b262d, 1).fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      g.lineStyle(Math.max(2, t * 0.05), col, 1).strokeRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      g.lineStyle(Math.max(1, t * 0.03), col, 0.7).lineBetween(p.x - sz / 2, p.y, p.x + sz / 2, p.y);
    }

    // Pierścienie broni odśrodkowej i wybuchy.
    for (const ring of this.rings) {
      const c = this.px(ring.center);
      g.lineStyle(Math.max(2, t * 0.08), C.drone, 0.8 * (1 - ring.r / ring.range) + 0.2).strokeCircle(c.x, c.y, ring.r * t);
    }
    this.blasts = this.blasts.filter((b) => b.until > now);
    for (const b of this.blasts) {
      const c = this.px(b.pos);
      g.fillStyle(0xffb347, 0.35).fillCircle(c.x, c.y, b.r * t);
      g.lineStyle(Math.max(2, t * 0.06), 0xffe0a0, 0.9).strokeCircle(c.x, c.y, b.r * t);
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
      drawEnemy(g, e.kind, p.x, p.y, r, 1, e.aggro);
      if (now < e.frozenUntil) g.lineStyle(Math.max(2, t * 0.05), 0xbfefff, 1).strokeCircle(p.x, p.y, r * 1.3);
      else if (now < e.slowUntil) g.lineStyle(Math.max(1, t * 0.03), 0x8fb8ff, 0.8).strokeCircle(p.x, p.y, r * 1.25);
    }

    for (const s of this.shots) {
      const p = this.px(s.pos);
      if (s.enemy) {
        // Wrogie pociski: okrągłe czerwone kule z białą obwódką.
        const rr = t * (s.weakened ? 0.08 : 0.12);
        g.fillStyle(0xff3344, s.weakened ? 0.6 : 1).fillCircle(p.x, p.y, rr);
        g.lineStyle(Math.max(1, t * 0.035), 0xffffff, 1).strokeCircle(p.x, p.y, rr);
      } else if (s.kind === 'pellet') {
        g.fillStyle(C.drone, 1).fillCircle(p.x, p.y, t * 0.06);
      } else if (s.kind === 'missile') {
        const len = Math.hypot(s.vel.x, s.vel.y);
        const tail = { x: p.x - (s.vel.x / len) * t * 0.3, y: p.y - (s.vel.y / len) * t * 0.3 };
        g.lineStyle(t * 0.14, 0xe8ffff, 1).lineBetween(tail.x, tail.y, p.x, p.y);
        g.fillStyle(0xffb347, 0.8).fillCircle(tail.x, tail.y, t * 0.08);
      } else {
        // Nasze pociski: wydłużone bolty w kolorze drona z jasnym rdzeniem.
        const len = Math.hypot(s.vel.x, s.vel.y);
        const tail = { x: p.x - (s.vel.x / len) * t * 0.45, y: p.y - (s.vel.y / len) * t * 0.45 };
        const wide = s.kind === 'bolt' && s.falloff < 1 ? 1.4 : 1; // przebijająca: grubszy bolt
        g.lineStyle(t * 0.12 * wide, C.drone, 1).lineBetween(tail.x, tail.y, p.x, p.y);
        g.lineStyle(t * 0.05 * wide, 0xe8ffff, 1).lineBetween(tail.x, tail.y, p.x, p.y);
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
    // Tarcza energetyczna: im mniej mocy, tym słabsza poświata; błysk przy trafieniu.
    const sf = this.vitals.maxShield ? this.vitals.shield / this.vitals.maxShield : 0;
    if (sf > 0 && !this.deadUntil) {
      const hit = now < this.hurtUntil + 80 ? 0.35 : 0;
      g.fillStyle(0x3aa8ff, (0.05 + 0.1 * sf + hit * sf) * (this.tele ? 0.3 : 1)).fillCircle(dp.x, dp.y, t * 0.6);
      g.lineStyle(Math.max(1, t * 0.03), 0x8fd0ff, 0.15 + 0.5 * sf + hit).strokeCircle(dp.x, dp.y, t * 0.6);
    }
    if (this.shieldFx && now - this.shieldFx < 900) {
      // Med-kit: niebieskie pierścienie zbiegające się do drona.
      const k = (now - this.shieldFx) / 900;
      for (let i = 0; i < 3; i++) {
        const kk = Math.min(1, k + i * 0.15);
        g.lineStyle(Math.max(2, t * 0.05), 0x3aa8ff, 0.8 * (1 - kk)).strokeCircle(dp.x, dp.y, t * (1.6 - kk * 1.0));
      }
    }
    if (this.tele) {
      // Teleport: dron rozmywa się w słupie światła.
      const k = Math.min(1, (now - this.tele.t0) / 450);
      const vis = this.tele.phase === 'out' ? 1 - k : k;
      g.fillStyle(0x8fe3ff, 0.35 * (1 - Math.abs(vis - 0.5) * 2) + 0.1).fillCircle(dp.x, dp.y, t * (0.5 + 0.4 * (1 - vis)));
      g.lineStyle(Math.max(2, t * 0.05), 0xe8ffff, 0.8).strokeCircle(dp.x, dp.y, t * (0.9 - 0.4 * vis));
    }
    if (now < this.invulnerableUntil) {
      g.lineStyle(Math.max(2, t * 0.06), 0x8fe3ff, 0.5 + 0.4 * pulse).strokeCircle(dp.x, dp.y, t * 0.65);
    }
    let alpha = now < this.hurtUntil ? 0.4 : 1;
    let scale = 1;
    if (this.tele) {
      const k = Math.min(1, (now - this.tele.t0) / 450);
      const vis = this.tele.phase === 'out' ? 1 - k : k;
      alpha *= vis;
      scale = 0.6 + 0.4 * vis;
    }
    this.droneG.setPosition(dp.x, dp.y).setRotation(this.facing).setAlpha(alpha).setScale(scale);
    this.droneG.setVisible(!this.deadUntil);

    const r = this.run;
    const info = `M4.1 · podrozdz. ${r.subchapter} · odkryte ${r.visited.length}/${this.map.rooms.length} · poz. ${r.level} · EXP ${r.xp}/${xpToNext(r.level)} · ${r.cash} $`;
    this.hud.draw(this.vitals, info, now);
  }
}
