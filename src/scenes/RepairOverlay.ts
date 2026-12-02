import * as Phaser from 'phaser';
import type { Vitals } from '../logic/damage';
import type { Layout } from '../logic/layout';
import { inRect, type Rect } from '../logic/types';

export const REPAIR_PRICE = 2; // $ za punkt pancerza

/** Gag: C.Z.O.K.O. przy każdej rozmowie przedstawia się inaczej. */
const NAMES = [
  'Ciut Zardzewiały, Ogólnie Kompetentny Odkręcacz',
  'Całkiem Zdatny Opiekun Kiepskich Operatorów',
  'Czasem Zawodny Ośrodek Konserwacji Obwodów',
  'Cyfrowy Zespół Obsługi Kadłubów Okrętowych (tak naprawdę)',
];
const GREETINGS = [
  'Bzzzt! Operator! Mój ulubiony klient. Jedyny, ale ulubiony.',
  'Witaj! Przykręcę, dokręcę, odkręcę. Najczęściej w tej kolejności.',
  'Wiesz, dlaczego robot nie chodzi na imprezy? Bo zawsze się ZAWIESZA. Hehe… bzzt.',
  'Znowu dziury? Ten pancerz ma więcej otworów niż mój kalendarz napraw.',
  'C.Z.O.K.O. melduje gotowość! Gotowość w 73 procentach.',
  'Dzień dobry! Albo dobry wieczór. Mój zegar wewnętrzny chodzi tylko w piątki.',
  'Co mówi śrubka do nakrętki? Trzymajmy się razem!',
  'Uwaga, naprawiam! Proszę nie ruszać się przez 3 sekundy. Albo 4.',
  'Oho, wygląda na to, że ktoś się z kimś pokłócił. I przegrał. Ale ty wygrałeś, prawda?',
  'Mój procesor mówi, że cię lubi. Moje kółko mówi, że chce olej.',
  'Wiesz, co robot je na śniadanie? MIKROfalówki! …Tosia mówi, że to nie jest śmieszne.',
  'Witaj z powrotem! Tęskniłem. Policzyłem w tym czasie wszystkie śrubki. Jest ich 4 812.',
  'Naprawa? Robi się! Gratis dorzucam dobry humor. Za humor też trzeba zapłacić.',
  'Bip-bup! To znaczy »cześć«. Albo »zamknij śluzę«. Zapomniałem.',
  'Dlaczego kalkulator jest smutny? Bo ma za dużo problemów do rozwiązania. …Ja nie mam! Mam tylko twój pancerz.',
  'Stachura mówi, że jestem głupkowaty. Ja mówię, że jestem nisko-budżetowy.',
  'Uwaga, uwaga! Przyjmuję zgłoszenie. Zgłoszenie przyjęte. Zgłoszenie się zgubiło. Mów jeszcze raz.',
  'Pancerz jak nowy! No… jak używany. Ale porządnie używany!',
];

export type RepairResult = { kind: 'close' } | { kind: 'repair'; points: number; cost: number } | null;

/** Naprawa pancerza u C.Z.O.K.O. — 2 $ za punkt; przy braku gotówki naprawia, ile się da. */
export function repairQuote(v: Vitals, cash: number) {
  const missing = Math.ceil(v.maxArmor - v.armor);
  const points = Math.min(missing, Math.floor(cash / REPAIR_PRICE));
  return { missing, points, cost: points * REPAIR_PRICE };
}

export class RepairOverlay {
  open = false;
  private g: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private buttons: { id: 'repair' | 'close'; rect: Rect }[] = [];
  private quote = { missing: 0, points: 0, cost: 0 };

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(400).setVisible(false);
  }

  show(layout: Layout, v: Vitals, cash: number, line?: string) {
    this.open = true;
    this.quote = repairQuote(v, cash);
    const t = layout.tile;
    const r = layout.room;
    const w = Math.min(r.w * 0.8, t * 14);
    const h = t * 5;
    const box = { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
    const g = this.g.setVisible(true);
    g.clear();
    g.fillStyle(0x020d15, 0.96).fillRoundedRect(box.x, box.y, box.w, box.h, t * 0.2);
    g.lineStyle(Math.max(2, t * 0.04), 0xffc24a, 1).strokeRoundedRect(box.x, box.y, box.w, box.h, t * 0.2);
    // Popiersie (zastępcze): kanciasty robot z jednym okiem.
    g.fillStyle(0x6b5a3e, 1).fillRoundedRect(box.x + t * 0.3, box.y + t * 0.3, t * 1.2, t * 1.1, t * 0.15);
    g.fillStyle(0xffe066, 1).fillCircle(box.x + t * 0.75, box.y + t * 0.75, t * 0.18);
    g.fillStyle(0x1b262d, 1).fillRect(box.x + t * 0.5, box.y + t * 1.05, t * 0.8, t * 0.12);

    this.texts.forEach((x) => x.destroy());
    const fs = t * 0.24;
    const tx = box.x + t * 1.8;
    const tw = box.w - t * 2.1;
    const name = NAMES[Math.floor(Math.random() * NAMES.length)];
    const greet = line ?? GREETINGS[Math.floor(Math.random() * GREETINGS.length)];
    const q = this.quote;
    const status =
      q.missing <= 0
        ? 'Pancerz w pełni sprawny. Nic do roboty! Smutne.'
        : `Pancerz: ${Math.round(v.armor)} / ${v.maxArmor} · naprawa ${q.points} pkt za ${q.cost} $${q.points < q.missing ? ' (tyle cię stać)' : ''}`;
    this.texts = [
      this.scene.add.text(tx, box.y + t * 0.25, `C.Z.O.K.O. — ${name}`, { fontFamily: 'monospace', fontSize: `${Math.round(fs)}px`, color: '#ffc24a', wordWrap: { width: tw } }).setDepth(401),
      this.scene.add.text(tx, box.y + t * 1.0, `„${greet}”`, { fontFamily: 'monospace', fontSize: `${Math.round(fs * 0.9)}px`, color: '#ffffff', wordWrap: { width: tw } }).setDepth(401),
      this.scene.add.text(box.x + t * 0.3, box.y + t * 2.9, status, { fontFamily: 'monospace', fontSize: `${Math.round(fs * 0.9)}px`, color: '#bff6ff', wordWrap: { width: box.w - t * 0.6 } }).setDepth(401),
    ];
    const bw = (box.w - t * 0.9) / 2;
    const by = box.y + box.h - t * 0.95;
    this.buttons = [
      { id: 'repair', rect: { x: box.x + t * 0.3, y: by, w: bw, h: t * 0.65 } },
      { id: 'close', rect: { x: box.x + t * 0.6 + bw, y: by, w: bw, h: t * 0.65 } },
    ];
    for (const b of this.buttons) {
      const can = b.id === 'close' || q.points > 0;
      g.fillStyle(b.id === 'repair' ? (can ? 0x5a4a1a : 0x1a1a14) : 0x0b2a3a, 1).fillRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.1);
      g.lineStyle(Math.max(1, t * 0.03), b.id === 'repair' ? 0xffc24a : 0x2ee6d6, can ? 1 : 0.3).strokeRoundedRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, t * 0.1);
      this.texts.push(
        this.scene.add
          .text(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2, b.id === 'repair' ? `NAPRAW · ${q.cost} $` : 'ZAMKNIJ', {
            fontFamily: 'monospace',
            fontSize: `${Math.round(fs)}px`,
            color: can ? '#ffffff' : '#555555',
          })
          .setOrigin(0.5)
          .setDepth(401),
      );
    }
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.g.setVisible(false).clear();
    this.texts.forEach((x) => x.destroy());
    this.texts = [];
  }

  hit(x: number, y: number): RepairResult {
    const b = this.buttons.find((b) => inRect(b.rect, x, y));
    if (!b) return null;
    if (b.id === 'close') return { kind: 'close' };
    if (this.quote.points <= 0) return null;
    return { kind: 'repair', points: this.quote.points, cost: this.quote.cost };
  }
}
