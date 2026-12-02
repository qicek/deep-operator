import { describe, expect, it } from 'vitest';
import { TwinStick } from '../src/logic/input';

const make = () => new TwinStick(2000, [{ x: 0, y: 0, w: 200, h: 300 }], 100);

describe('TwinStick', () => {
  it('lewa połowa = ruch, prawa = celowanie', () => {
    const t = make();
    t.pointerDown(1, 500, 600);
    t.pointerMove(1, 600, 600);
    expect(t.moveVec.x).toBeCloseTo(1);
    expect(t.aimVec).toBeNull();
    t.pointerDown(2, 1500, 600);
    t.pointerMove(2, 1500, 500);
    expect(t.aimVec!.y).toBeCloseTo(-1);
  });

  it('dwa kciuki naraz, trzeci dotyk ignorowany', () => {
    const t = make();
    t.pointerDown(1, 500, 600);
    t.pointerDown(2, 1500, 600);
    t.pointerDown(3, 400, 400);
    t.pointerMove(3, 900, 400);
    t.pointerMove(1, 450, 600);
    expect(t.moveVec.x).toBeCloseTo(-0.5);
  });

  it('puszczenie lewego kciuka nie przerywa celowania', () => {
    const t = make();
    t.pointerDown(1, 500, 600);
    t.pointerDown(2, 1500, 600);
    t.pointerMove(2, 1600, 600);
    t.pointerUp(1);
    expect(t.moveVec).toEqual({ x: 0, y: 0 });
    expect(t.aimVec!.x).toBeCloseTo(1);
  });

  it('dotyk na przycisku nie tworzy drążka', () => {
    const t = make();
    t.pointerDown(1, 100, 100);
    t.pointerMove(1, 180, 100);
    expect(t.moveVec).toEqual({ x: 0, y: 0 });
  });

  it('strefa martwa', () => {
    const t = make();
    t.pointerDown(1, 500, 600);
    t.pointerMove(1, 510, 600);
    expect(t.moveVec).toEqual({ x: 0, y: 0 });
  });

  it('prawy kciuk bez wychylenia: aimHeld = true, wektor zerowy', () => {
    const t = make();
    t.pointerDown(2, 1500, 600);
    expect(t.aimHeld).toBe(true);
    expect(t.aimVec).toEqual({ x: 0, y: 0 });
    t.pointerUp(2);
    expect(t.aimHeld).toBe(false);
  });
});
