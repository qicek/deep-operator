// Grafika rysowana w kodzie: drony, wrogowie, ikony broni, popiersia.
// Styl: widok prosto z góry, zużyty metal, mało poświaty, paleta z założeń (§4).
import type * as Phaser from 'phaser';
import type { WeaponType } from '../logic/items';

type G = Phaser.GameObjects.Graphics;

export const PAL = {
  turquoise: 0x2ee6d6,
  amber: 0xffb347,
  violet: 0xa77bff,
  magenta: 0xff4fd8,
  red: 0xff2a3d,
  green: 0x3ddc84,
  steel: 0x9fb3b8,
  steelDark: 0x55636b,
  gunmetal: 0x2b343b,
  rust: 0x8a5a3c,
  ink: 0x0b1a24,
};

export type DroneKind = 'scout' | 'colossus' | 'tinker';
export const DRONE_LABEL: Record<DroneKind, { name: string; color: number; blurb: string }> = {
  scout: { name: 'ZWIADOWCA', color: PAL.turquoise, blurb: 'Szybki i zwrotny. Lekki pancerz, dużo miejsca na broń.' },
  colossus: { name: 'TYTAN', color: PAL.amber, blurb: 'Ciężki pancerz i siła ognia. Wolny, ale wytrzymały.' },
  tinker: { name: 'TECHNIK', color: PAL.violet, blurb: 'Najlepszy w zagadkach i z ulepszeniami. Mocna tarcza.' },
};

const lw = (r: number, k = 0.08) => Math.max(1, r * k);

/** Wielokąt foremny / nieregularny ze współrzędnych biegunowych. */
function poly(g: G, cx: number, cy: number, pts: [number, number][], rot = 0) {
  g.fillPoints(
    pts.map(([a, d]) => ({ x: cx + Math.cos(a + rot) * d, y: cy + Math.sin(a + rot) * d })) as Phaser.Math.Vector2[],
    true,
  );
}
function polyStroke(g: G, cx: number, cy: number, pts: [number, number][], rot = 0) {
  g.strokePoints(
    pts.map(([a, d]) => ({ x: cx + Math.cos(a + rot) * d, y: cy + Math.sin(a + rot) * d })) as Phaser.Math.Vector2[],
    true,
  );
}
const ngon = (n: number, d: number, off = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => [off + (i / n) * Math.PI * 2, d]);

/** Rdza i odpryski — drobne plamki w stałych miejscach (bez migotania). */
function wear(g: G, cx: number, cy: number, r: number, seed: number, color = PAL.rust, alpha = 0.55) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle(color, alpha);
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * r * 0.8;
    g.fillCircle(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (0.04 + rnd() * 0.06));
  }
}

// ---------- drony (rysowane w (0,0), przód = oś +x) ----------

/** Noga widziana z góry: udo, goleń i stopa. `swing` = przesunięcie kroku (-1..1). */
function leg(g: G, x: number, y: number, ax: number, ay: number, r: number, swing: number, color: number) {
  const kx = x + ax * r * 0.75 + swing * r * 0.25;
  const ky = y + ay * r * 0.95;
  const fx = x + ax * r * 0.55 + swing * r * 0.45;
  const fy = y + ay * r * 1.25;
  g.lineStyle(lw(r, 0.16), PAL.steelDark, 1).lineBetween(x + ax * r * 0.3, y + ay * r * 0.5, kx, ky);
  g.lineStyle(lw(r, 0.12), PAL.steel, 1).lineBetween(kx, ky, fx, fy);
  g.fillStyle(PAL.gunmetal, 1).fillEllipse(fx, fy, r * 0.42, r * 0.22);
  g.fillStyle(color, 1).fillCircle(kx, ky, r * 0.07);
}

/**
 * Drony rysowane w (x, y), przód = oś +x. `step` (0–1) animuje nogi / gąsienice w ruchu.
 * Zwiadowca: 2 nogi, Tytan: 4 nogi, Technik: gąsienice (założenia §6).
 */
export function drawDrone(g: G, r: number, kind: DroneKind, x = 0, y = 0, step = 0) {
  const sw = Math.sin(step * Math.PI * 2);
  if (kind === 'scout') {
    // Zwiadowca: lekki, dwie nogi, okrągły kokpit, dwa długie działka laserowe.
    leg(g, x, y, 0, -1, r, sw, PAL.turquoise);
    leg(g, x, y, 0, 1, r, -sw, PAL.turquoise);
    g.fillStyle(0x15505a, 1).fillCircle(x, y, r * 0.8);
    g.lineStyle(lw(r), PAL.turquoise, 1).strokeCircle(x, y, r * 0.8);
    g.fillStyle(PAL.steel, 1).fillRoundedRect(x - r * 0.5, y - r * 0.42, r * 0.95, r * 0.84, r * 0.15);
    wear(g, x, y, r * 0.6, 7);
    g.fillStyle(PAL.turquoise, 1).fillRect(x + r * 0.3, y - r * 0.58, r * 0.95, r * 0.2).fillRect(x + r * 0.3, y + r * 0.38, r * 0.95, r * 0.2);
    g.fillStyle(PAL.ink, 1).fillRect(x - r * 0.15, y - r * 0.12, r * 0.45, r * 0.24);
    g.fillStyle(PAL.turquoise, 1).fillCircle(x + r * 0.22, y, r * 0.08);
    return;
  }
  if (kind === 'colossus') {
    // Tytan: ciężki ośmiokąt na czterech nogach, pasy ostrzegawcze, masywne działo plazmowe.
    const s = r * 1.1;
    for (const [ax, ay, ph] of [[0.75, -0.75, 1], [-0.75, -0.75, -1], [0.75, 0.75, -1], [-0.75, 0.75, 1]] as const) {
      const fx = x + ax * s * 1.05 + ph * sw * s * 0.15;
      const fy = y + ay * s * 1.05;
      g.lineStyle(lw(s, 0.2), PAL.steelDark, 1).lineBetween(x + ax * s * 0.4, y + ay * s * 0.4, fx, fy);
      g.fillStyle(PAL.gunmetal, 1).fillCircle(fx, fy, s * 0.2);
      g.lineStyle(lw(s, 0.05), PAL.amber, 0.7).strokeCircle(fx, fy, s * 0.2);
    }
    g.fillStyle(0x5a4020, 1);
    poly(g, x, y, ngon(8, s * 0.8, Math.PI / 8));
    g.lineStyle(lw(s), PAL.amber, 1);
    polyStroke(g, x, y, ngon(8, s * 0.8, Math.PI / 8));
    g.fillStyle(0x8c8f8a, 1);
    poly(g, x, y, ngon(8, s * 0.55, Math.PI / 8));
    wear(g, x, y, s * 0.6, 21, PAL.rust, 0.7);
    g.fillStyle(PAL.amber, 1).fillRect(x + s * 0.18, y - s * 0.5, s * 0.14, s * 1.0);
    g.fillStyle(0x1a1a1a, 1);
    for (let i = 0; i < 4; i++) g.fillRect(x + s * 0.18, y - s * 0.45 + i * s * 0.26, s * 0.14, s * 0.1);
    g.fillStyle(PAL.amber, 1).fillRect(x + s * 0.35, y - s * 0.22, s * 0.85, s * 0.44);
    g.fillStyle(PAL.ink, 1).fillRect(x + s * 1.0, y - s * 0.12, s * 0.22, s * 0.24);
    g.fillStyle(PAL.ink, 1).fillRect(x - s * 0.35, y - s * 0.12, s * 0.35, s * 0.24);
    return;
  }
  // Technik: gąsienice, sześciokątny korpus z cewką, ramię magnetyczne, antena.
  g.fillStyle(PAL.gunmetal, 1).fillRect(x - r * 0.95, y - r * 1.0, r * 1.8, r * 0.36).fillRect(x - r * 0.95, y + r * 0.64, r * 1.8, r * 0.36);
  g.lineStyle(lw(r, 0.05), PAL.steelDark, 1);
  const off = (step % 1) * r * 0.3;
  for (let i = 0; i < 7; i++) {
    const tx = x - r * 0.95 + ((i * r * 0.3 + off) % (r * 1.8));
    g.lineBetween(tx, y - r * 1.0, tx, y - r * 0.64).lineBetween(tx, y + r * 0.64, tx, y + r * 1.0);
  }
  g.fillStyle(0x3b2a5c, 1);
  poly(g, x, y, ngon(6, r * 0.82));
  g.lineStyle(lw(r), PAL.violet, 1);
  polyStroke(g, x, y, ngon(6, r * 0.82));
  g.fillStyle(PAL.steel, 1);
  poly(g, x, y, ngon(6, r * 0.5));
  wear(g, x, y, r * 0.5, 33);
  g.lineStyle(lw(r, 0.07), PAL.violet, 1).strokeCircle(x, y, r * 0.26);
  g.fillStyle(PAL.violet, 1).fillCircle(x, y, r * 0.1);
  g.fillStyle(PAL.violet, 1).fillRect(x + r * 0.45, y - r * 0.1, r * 0.75, r * 0.2);
  // Ramię magnetyczne z boku.
  g.lineStyle(lw(r, 0.1), PAL.steelDark, 1).lineBetween(x + r * 0.1, y - r * 0.5, x + r * 0.7, y - r * 0.75);
  g.fillStyle(PAL.violet, 1).fillRect(x + r * 0.62, y - r * 0.92, r * 0.18, r * 0.34);
  g.lineStyle(lw(r, 0.05), PAL.steel, 1).lineBetween(x - r * 0.4, y + r * 0.2, x - r * 1.05, y + r * 0.42);
  g.fillStyle(PAL.magenta, 1).fillCircle(x - r * 1.05, y + r * 0.42, r * 0.07);
}

// ---------- wrogowie (bez obrotu; czerwone oko = AI) ----------

export type EnemyArt =
  | 'welder'
  | 'scraper'
  | 'cell'
  | 'riveter'
  | 'driller'
  | 'grinder'
  | 'mortar'
  | 'fish'
  | 'eel'
  | 'turret'
  | 'shielder'
  | 'hunter'
  | 'carrier';

export const ENEMY_LABEL: Record<EnemyArt, string> = {
  welder: 'Spawacz',
  scraper: 'Skrobak',
  cell: 'Ogniwo',
  riveter: 'Nitownik',
  driller: 'Wiertacz',
  grinder: 'Szlifierz',
  mortar: 'Moździerz',
  fish: 'Ryba',
  eel: 'Węgorz',
  turret: 'Wieżyczka',
  shielder: 'Tarczownik',
  hunter: 'Łowca',
  carrier: 'Transporter',
};

/** Warianty: I rdza i szarość, II żółto-czarne pasy, III czarny pancerz i większe oko. */
const VARIANT = {
  1: { body: 0x5a4a42, trim: 0x8a7466, dark: 0x3a302b, eye: 0.28 },
  2: { body: 0xc9961c, trim: 0xe8c04a, dark: 0x6b5010, eye: 0.3 },
  3: { body: 0x1c1f24, trim: 0x434a53, dark: 0x0e1013, eye: 0.38 },
} as const;
export type Variant = 1 | 2 | 3;

function stripes(g: G, x: number, y: number, w: number, h: number) {
  g.fillStyle(0x111111, 0.85);
  const n = Math.max(2, Math.round(w / (h * 0.6)));
  for (let i = 0; i < n; i += 2) g.fillRect(x + (i / n) * w, y, w / n, h);
}

function eye(g: G, x: number, y: number, r: number, v: Variant) {
  const k = VARIANT[v].eye;
  g.fillStyle(0x2a0005, 1).fillCircle(x, y, r * (k + 0.08));
  g.fillStyle(PAL.red, 1).fillCircle(x, y, r * k);
  g.fillStyle(0xffb0b6, 1).fillCircle(x - r * k * 0.3, y - r * k * 0.3, r * k * 0.3);
}

export function drawEnemy(g: G, kind: EnemyArt, x: number, y: number, r: number, v: Variant = 1, aggro = true) {
  const P = VARIANT[v];
  g.lineStyle(lw(r, 0.08), P.trim, 1);
  switch (kind) {
    case 'welder': {
      // Kwadratowy korpus z palnikiem i butlą.
      g.fillStyle(P.dark, 1).fillCircle(x - r * 0.75, y + r * 0.55, r * 0.35);
      g.fillStyle(P.body, 1).fillRect(x - r, y - r, r * 2, r * 2);
      g.strokeRect(x - r, y - r, r * 2, r * 2);
      if (v === 2) stripes(g, x - r, y + r * 0.55, r * 2, r * 0.3);
      g.fillStyle(P.dark, 1).fillRect(x + r * 0.6, y - r * 0.18, r * 0.75, r * 0.36);
      g.fillStyle(PAL.amber, 0.9).fillCircle(x + r * 1.4, y, r * 0.14);
      wear(g, x, y, r * 0.8, 3);
      break;
    }
    case 'scraper': {
      g.lineStyle(lw(r, 0.1), 0x4b4f55, 1);
      for (let i = 0; i < 3; i++) {
        const ly = y - r * 0.7 + i * r * 0.7;
        g.lineBetween(x - r * 1.4, ly, x + r * 1.4, ly);
      }
      g.fillStyle(aggro ? P.body : 0x50555b, 1).fillCircle(x, y, r);
      g.lineStyle(lw(r, 0.08), P.trim, 1).strokeCircle(x, y, r);
      if (v === 2) stripes(g, x - r * 0.7, y - r * 0.12, r * 1.4, r * 0.24);
      break;
    }
    case 'cell': {
      // Mała bateria z iskrzącymi stykami.
      g.fillStyle(P.body, 1).fillRoundedRect(x - r * 0.8, y - r, r * 1.6, r * 2, r * 0.3);
      g.strokeRoundedRect(x - r * 0.8, y - r, r * 1.6, r * 2, r * 0.3);
      g.fillStyle(PAL.violet, 1).fillRect(x - r * 0.35, y - r * 1.25, r * 0.7, r * 0.25);
      g.fillStyle(PAL.amber, 1).fillRect(x - r * 0.6, y + r * 0.45, r * 1.2, r * 0.2);
      break;
    }
    case 'riveter': {
      g.fillStyle(P.body, 1).fillRoundedRect(x - r, y - r * 0.85, r * 2, r * 1.7, r * 0.25);
      g.strokeRoundedRect(x - r, y - r * 0.85, r * 2, r * 1.7, r * 0.25);
      g.fillStyle(P.dark, 1);
      for (const sy of [-0.5, 0, 0.5]) g.fillRect(x + r * 0.7, y + sy * r - r * 0.1, r * 0.6, r * 0.2);
      g.fillStyle(P.trim, 1);
      for (const [dx, dy] of [[-0.7, -0.6], [-0.7, 0.6], [0.3, -0.6], [0.3, 0.6]]) g.fillCircle(x + dx * r, y + dy * r, r * 0.08);
      if (v === 2) stripes(g, x - r, y - r * 0.85, r * 0.5, r * 1.7);
      break;
    }
    case 'driller': {
      // Ciężki: korpus z wiertłem w kształcie stożka.
      g.fillStyle(P.dark, 1).fillRect(x - r * 1.0, y - r * 1.05, r * 1.6, r * 0.3).fillRect(x - r * 1.0, y + r * 0.75, r * 1.6, r * 0.3);
      g.fillStyle(P.body, 1).fillRoundedRect(x - r * 0.9, y - r * 0.8, r * 1.5, r * 1.6, r * 0.2);
      g.strokeRoundedRect(x - r * 0.9, y - r * 0.8, r * 1.5, r * 1.6, r * 0.2);
      g.fillStyle(0xb8bcc0, 1).fillTriangle(x + r * 0.6, y - r * 0.55, x + r * 0.6, y + r * 0.55, x + r * 1.6, y);
      g.lineStyle(lw(r, 0.05), 0x5a5f66, 1);
      for (let i = 1; i < 4; i++) g.lineBetween(x + r * (0.6 + i * 0.22), y - r * 0.55 * (1 - i * 0.22), x + r * (0.6 + i * 0.22), y + r * 0.55 * (1 - i * 0.22));
      if (v === 2) stripes(g, x - r * 0.9, y - r * 0.15, r * 1.5, r * 0.3);
      break;
    }
    case 'grinder': {
      g.fillStyle(P.body, 1).fillCircle(x, y, r);
      g.strokeCircle(x, y, r);
      g.fillStyle(0x9aa0a6, 1).fillCircle(x + r * 0.95, y, r * 0.45);
      g.lineStyle(lw(r, 0.05), 0x50555b, 1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.lineBetween(x + r * 0.95, y, x + r * 0.95 + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45);
      }
      if (v === 2) stripes(g, x - r * 0.7, y - r * 0.6, r * 1.0, r * 0.22);
      break;
    }
    case 'mortar': {
      g.fillStyle(P.body, 1).fillRect(x - r, y - r * 0.8, r * 2, r * 1.6);
      g.strokeRect(x - r, y - r * 0.8, r * 2, r * 1.6);
      g.fillStyle(P.dark, 1).fillCircle(x, y, r * 0.6);
      g.lineStyle(lw(r, 0.1), P.trim, 1).strokeCircle(x, y, r * 0.6);
      g.fillStyle(0x000000, 1).fillCircle(x, y, r * 0.35);
      if (v === 2) stripes(g, x - r, y + r * 0.5, r * 2, r * 0.3);
      // Oko z boku, bo środek to lufa.
      eye(g, x - r * 0.7, y - r * 0.5, r * 0.6, v);
      return;
    }
    case 'fish': {
      g.fillStyle(P.body, 1).fillEllipse(x, y, r * 2.2, r * 1.2);
      g.strokeEllipse(x, y, r * 2.2, r * 1.2);
      g.fillStyle(P.dark, 1).fillTriangle(x - r * 1.0, y, x - r * 1.6, y - r * 0.6, x - r * 1.6, y + r * 0.6);
      g.fillStyle(PAL.turquoise, 0.4).fillCircle(x - r * 1.75, y, r * 0.18);
      eye(g, x + r * 0.55, y, r * 0.7, v);
      return;
    }
    case 'eel': {
      // Segmentowe ciało w kształcie fali.
      for (let i = 4; i >= 0; i--) {
        const sx = x - i * r * 0.55;
        const sy = y + Math.sin(i * 1.1) * r * 0.35;
        g.fillStyle(i === 0 ? P.body : P.dark, 1).fillCircle(sx, sy, r * (0.75 - i * 0.08));
        g.lineStyle(lw(r, 0.05), PAL.violet, 0.8).strokeCircle(sx, sy, r * (0.75 - i * 0.08));
      }
      eye(g, x + r * 0.15, y, r * 0.7, v);
      return;
    }
    case 'turret': {
      g.fillStyle(0x2a3038, 1);
      poly(g, x, y, ngon(8, r * 1.15, Math.PI / 8));
      g.lineStyle(lw(r, 0.06), 0x55606b, 1);
      polyStroke(g, x, y, ngon(8, r * 1.15, Math.PI / 8));
      g.fillStyle(P.body, 1).fillCircle(x, y, r * 0.7);
      g.lineStyle(lw(r, 0.08), P.trim, 1).strokeCircle(x, y, r * 0.7);
      g.fillStyle(P.dark, 1).fillRect(x + r * 0.4, y - r * 0.15, r * 0.9, r * 0.3);
      break;
    }
    case 'shielder': {
      g.fillStyle(P.body, 1).fillRoundedRect(x - r * 0.9, y - r * 0.8, r * 1.5, r * 1.6, r * 0.2);
      g.strokeRoundedRect(x - r * 0.9, y - r * 0.8, r * 1.5, r * 1.6, r * 0.2);
      // Płyta z przodu.
      g.fillStyle(0x7d868f, 1).fillRoundedRect(x + r * 0.7, y - r * 1.2, r * 0.35, r * 2.4, r * 0.1);
      g.lineStyle(lw(r, 0.06), 0xc8d0d6, 1).strokeRoundedRect(x + r * 0.7, y - r * 1.2, r * 0.35, r * 2.4, r * 0.1);
      if (v === 2) stripes(g, x + r * 0.7, y - r * 1.2, r * 0.35, r * 2.4);
      break;
    }
    case 'hunter': {
      g.fillStyle(P.body, 1).fillTriangle(x + r * 1.3, y, x - r * 0.9, y - r, x - r * 0.9, y + r);
      g.strokeTriangle(x + r * 1.3, y, x - r * 0.9, y - r, x - r * 0.9, y + r);
      g.fillStyle(PAL.red, 0.7).fillRect(x - r * 1.2, y - r * 0.5, r * 0.3, r * 0.15).fillRect(x - r * 1.2, y + r * 0.35, r * 0.3, r * 0.15);
      if (v === 2) stripes(g, x - r * 0.8, y - r * 0.12, r * 1.2, r * 0.24);
      break;
    }
    case 'carrier': {
      g.fillStyle(P.dark, 1).fillRect(x - r * 1.2, y - r * 1.05, r * 2.4, r * 0.3).fillRect(x - r * 1.2, y + r * 0.75, r * 2.4, r * 0.3);
      g.fillStyle(P.body, 1).fillRect(x - r * 1.1, y - r * 0.8, r * 2.2, r * 1.6);
      g.strokeRect(x - r * 1.1, y - r * 0.8, r * 2.2, r * 1.6);
      // Dwie zatoki ze Skrobakami.
      g.fillStyle(0x0a0c0f, 1).fillCircle(x - r * 0.5, y, r * 0.42).fillCircle(x + r * 0.5, y, r * 0.42);
      g.fillStyle(0x50555b, 1).fillCircle(x - r * 0.5, y, r * 0.25).fillCircle(x + r * 0.5, y, r * 0.25);
      if (v === 2) stripes(g, x - r * 1.1, y - r * 0.8, r * 2.2, r * 0.22);
      eye(g, x + r * 0.95, y - r * 0.55, r * 0.5, v);
      return;
    }
  }
  eye(g, x, y, r, v);
}

// ---------- ikony broni ----------

export function drawWeaponIcon(g: G, type: WeaponType, x: number, y: number, s: number, color = PAL.turquoise) {
  const w = lw(s, 0.06);
  g.fillStyle(PAL.gunmetal, 1).fillRoundedRect(x - s * 0.45, y - s * 0.16, s * 0.6, s * 0.32, s * 0.06);
  g.lineStyle(w, PAL.steelDark, 1).strokeRoundedRect(x - s * 0.45, y - s * 0.16, s * 0.6, s * 0.32, s * 0.06);
  g.fillStyle(PAL.steelDark, 1).fillRect(x - s * 0.3, y + s * 0.12, s * 0.14, s * 0.2);
  g.fillStyle(color, 1);
  switch (type) {
    case 'basic':
      g.fillRect(x + s * 0.15, y - s * 0.06, s * 0.3, s * 0.12);
      break;
    case 'spread':
      g.fillTriangle(x + s * 0.15, y - s * 0.06, x + s * 0.15, y + s * 0.06, x + s * 0.48, y - s * 0.2);
      g.fillTriangle(x + s * 0.15, y - s * 0.06, x + s * 0.15, y + s * 0.06, x + s * 0.48, y + s * 0.2);
      g.fillRect(x + s * 0.15, y - s * 0.04, s * 0.33, s * 0.08);
      break;
    case 'pierce':
      g.fillRect(x + s * 0.15, y - s * 0.08, s * 0.38, s * 0.16);
      g.fillStyle(0xe8ffff, 1).fillRect(x + s * 0.15, y - s * 0.03, s * 0.38, s * 0.06);
      break;
    case 'nova':
      g.lineStyle(w * 1.6, color, 1).strokeCircle(x - s * 0.15, y, s * 0.3);
      g.fillStyle(color, 1).fillCircle(x - s * 0.15, y, s * 0.08);
      break;
    case 'homing':
      g.fillRect(x + s * 0.15, y - s * 0.12, s * 0.22, s * 0.24);
      g.fillStyle(PAL.amber, 1).fillTriangle(x + s * 0.37, y - s * 0.1, x + s * 0.37, y + s * 0.1, x + s * 0.5, y);
      break;
  }
}

// ---------- popiersia postaci (do dymków) ----------

export type Portrait = 'tosia' | 'stachura' | 'czoko';

export function drawPortrait(g: G, who: Portrait, x: number, y: number, s: number) {
  g.fillStyle(0x0b1a24, 1).fillRoundedRect(x - s / 2, y - s / 2, s, s, s * 0.08);
  g.lineStyle(lw(s, 0.03), PAL.turquoise, 0.8).strokeRoundedRect(x - s / 2, y - s / 2, s, s, s * 0.08);
  const cx = x;
  const cy = y + s * 0.05;
  if (who === 'tosia') {
    g.fillStyle(0xe8c46a, 1).fillEllipse(cx, cy - s * 0.02, s * 0.62, s * 0.7); // włosy
    g.fillStyle(0x2b3a4a, 1).fillRect(cx - s * 0.3, cy + s * 0.28, s * 0.6, s * 0.2); // kombinezon
    g.fillStyle(0xf2c9a8, 1).fillEllipse(cx, cy + s * 0.02, s * 0.42, s * 0.5);
    g.fillStyle(0xe8c46a, 1).fillEllipse(cx - s * 0.06, cy - s * 0.2, s * 0.44, s * 0.18); // grzywka
    g.fillStyle(0x3aa0ff, 1).fillCircle(cx - s * 0.09, cy + s * 0.02, s * 0.035).fillCircle(cx + s * 0.09, cy + s * 0.02, s * 0.035);
    g.lineStyle(lw(s, 0.02), 0xb05a5a, 1).lineBetween(cx - s * 0.05, cy + s * 0.14, cx + s * 0.06, cy + s * 0.13);
    // Słuchawki z mikrofonem.
    g.lineStyle(lw(s, 0.04), 0x2a2f36, 1).beginPath().arc(cx, cy, s * 0.3, Math.PI * 1.05, Math.PI * 1.95).strokePath();
    g.fillStyle(PAL.turquoise, 1).fillRoundedRect(cx - s * 0.33, cy - s * 0.05, s * 0.09, s * 0.16, s * 0.03).fillRoundedRect(cx + s * 0.24, cy - s * 0.05, s * 0.09, s * 0.16, s * 0.03);
    g.lineStyle(lw(s, 0.02), 0x2a2f36, 1).lineBetween(cx - s * 0.28, cy + s * 0.1, cx - s * 0.1, cy + s * 0.2);
  } else if (who === 'stachura') {
    g.fillStyle(0x3a3328, 1).fillRect(cx - s * 0.34, cy + s * 0.25, s * 0.68, s * 0.22);
    g.fillStyle(0xd4a988, 1).fillEllipse(cx, cy, s * 0.48, s * 0.56);
    g.lineStyle(lw(s, 0.03), 0x9a5a4a, 1).lineBetween(cx + s * 0.04, cy - s * 0.22, cx + s * 0.16, cy + s * 0.1); // blizna
    g.lineStyle(lw(s, 0.04), 0x2a2a2a, 1).lineBetween(cx - s * 0.14, cy - s * 0.05, cx - s * 0.04, cy - s * 0.03).lineBetween(cx + s * 0.04, cy - s * 0.03, cx + s * 0.14, cy - s * 0.05);
    g.fillStyle(0x6b5a48, 1).fillEllipse(cx, cy + s * 0.16, s * 0.3, s * 0.12); // zarost
  } else {
    g.fillStyle(0x6a6f74, 1).fillRoundedRect(cx - s * 0.28, cy - s * 0.25, s * 0.56, s * 0.48, s * 0.06);
    g.lineStyle(lw(s, 0.03), 0x9aa0a6, 1).strokeRoundedRect(cx - s * 0.28, cy - s * 0.25, s * 0.56, s * 0.48, s * 0.06);
    wear(g, cx, cy, s * 0.25, 11, PAL.rust, 0.8);
    g.fillStyle(0x0b1a24, 1).fillRect(cx - s * 0.2, cy - s * 0.12, s * 0.4, s * 0.16);
    g.fillStyle(PAL.amber, 1).fillCircle(cx - s * 0.09, cy - s * 0.04, s * 0.05).fillCircle(cx + s * 0.1, cy - s * 0.04, s * 0.035);
    g.fillStyle(0x2a2f36, 1).fillRect(cx - s * 0.12, cy + s * 0.1, s * 0.24, s * 0.06);
    g.lineStyle(lw(s, 0.025), 0x9aa0a6, 1).lineBetween(cx + s * 0.15, cy - s * 0.25, cx + s * 0.2, cy - s * 0.38);
    g.fillStyle(PAL.green, 1).fillCircle(cx + s * 0.2, cy - s * 0.38, s * 0.03);
  }
}
