/** Blokada drzwi: zamknięte, dopóki w pokoju są wrogowie. */
export class RoomState {
  constructor(private enemies: number) {}

  onEnemyDestroyed() {
    this.enemies = Math.max(0, this.enemies - 1);
  }

  /** Ukryty wróg (kontener / skrzynia) zamyka drzwi ponownie. */
  onHiddenEnemyReleased() {
    this.enemies += 1;
  }

  get doorsLocked() {
    return this.enemies > 0;
  }

  get remaining() {
    return this.enemies;
  }
}
