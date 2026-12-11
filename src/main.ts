import * as Phaser from 'phaser';
import { GalleryScene } from './scenes/GalleryScene';
import { MenuScene } from './scenes/MenuScene';
import { RoomScene } from './scenes/RoomScene';

// Rysujemy w pikselach fizycznych ekranu (ostro na telefonach), a canvas
// skalujemy w dół przez zoom = 1 / devicePixelRatio.
const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#05101a',
  scale: {
    mode: Phaser.Scale.NONE,
    width: Math.round(window.innerWidth * dpr()),
    height: Math.round(window.innerHeight * dpr()),
    zoom: 1 / dpr(),
  },
  input: { activePointers: 4 },
  scene: [MenuScene, RoomScene, GalleryScene],
});

function fit() {
  const d = dpr();
  game.scale.resize(Math.round(window.innerWidth * d), Math.round(window.innerHeight * d));
  game.scale.setZoom(1 / d);
}

window.addEventListener('resize', fit);
screen.orientation?.addEventListener?.('change', () => setTimeout(fit, 100));
(window as unknown as { __game: Phaser.Game }).__game = game;

// Pełny ekran i orientacja pozioma. Przeglądarka pozwala na to tylko w natywnym
// zdarzeniu dotyku/kliknięcia, dlatego nasłuchujemy bezpośrednio na dokumencie.
function goFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return;
  el.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => {})
    .finally(() => setTimeout(fit, 150));
}
document.addEventListener('touchend', goFullscreen, { passive: true });
document.addEventListener('click', goFullscreen);
document.addEventListener('fullscreenchange', () => setTimeout(fit, 150));
