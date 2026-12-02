import { describe, expect, it } from 'vitest';
import { RoomState } from '../src/logic/roomState';

describe('RoomState', () => {
  it('drzwi zamknięte do zniszczenia ostatniego wroga', () => {
    const r = new RoomState(2);
    expect(r.doorsLocked).toBe(true);
    r.onEnemyDestroyed();
    expect(r.doorsLocked).toBe(true);
    r.onEnemyDestroyed();
    expect(r.doorsLocked).toBe(false);
  });

  it('ukryty wróg zamyka drzwi ponownie', () => {
    const r = new RoomState(0);
    expect(r.doorsLocked).toBe(false);
    r.onHiddenEnemyReleased();
    expect(r.doorsLocked).toBe(true);
  });
});
