import type { Rect, Vec } from './types';
import { inRect } from './types';

export const DEADZONE = 0.15;

type Stick = { id: number; origin: Vec; current: Vec };

/**
 * Dwa pływające drążki: lewa połowa ekranu = ruch, prawa = celowanie i strzał.
 * Drążek pojawia się w miejscu dotyku. Dotyk na przycisku (blocked) nie tworzy drążka.
 */
export class TwinStick {
  private moveStick: Stick | null = null;
  private aimStick: Stick | null = null;

  constructor(
    private screenW: number,
    private blocked: Rect[],
    private radius: number,
  ) {}

  configure(screenW: number, blocked: Rect[], radius: number) {
    this.screenW = screenW;
    this.blocked = blocked;
    this.radius = radius;
  }

  pointerDown(id: number, x: number, y: number) {
    if (this.blocked.some((r) => inRect(r, x, y))) return;
    const stick = { id, origin: { x, y }, current: { x, y } };
    if (x < this.screenW / 2) {
      if (!this.moveStick) this.moveStick = stick;
    } else if (!this.aimStick) {
      this.aimStick = stick;
    }
  }

  pointerMove(id: number, x: number, y: number) {
    const s = this.find(id);
    if (s) s.current = { x, y };
  }

  pointerUp(id: number) {
    if (this.moveStick?.id === id) this.moveStick = null;
    if (this.aimStick?.id === id) this.aimStick = null;
  }

  reset() {
    this.moveStick = null;
    this.aimStick = null;
  }

  /** Wektor ruchu, długość 0–1. */
  get moveVec(): Vec {
    return this.moveStick ? this.vector(this.moveStick) : { x: 0, y: 0 };
  }

  /** Kierunek celowania (długość 0–1) albo null, gdy prawy kciuk nie dotyka ekranu. */
  get aimVec(): Vec | null {
    return this.aimStick ? this.vector(this.aimStick) : null;
  }

  /** Prawy kciuk dotyka ekranu (także bez wychylenia — wtedy strzał w kierunku drona). */
  get aimHeld(): boolean {
    return this.aimStick !== null;
  }

  /** Do rysowania drążków. */
  get sticks() {
    return { move: this.moveStick, aim: this.aimStick, radius: this.radius };
  }

  private find(id: number) {
    if (this.moveStick?.id === id) return this.moveStick;
    if (this.aimStick?.id === id) return this.aimStick;
    return null;
  }

  private vector(s: Stick): Vec {
    const dx = s.current.x - s.origin.x;
    const dy = s.current.y - s.origin.y;
    const len = Math.hypot(dx, dy) / this.radius;
    if (len < DEADZONE) return { x: 0, y: 0 };
    const k = Math.min(len, 1) / (len * this.radius);
    return { x: dx * k, y: dy * k };
  }
}
