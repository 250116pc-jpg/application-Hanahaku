import Phaser from 'phaser';
import { isSmoothTexture } from '../utils/ui/display-quality';
import type { DisplaySettings } from './DisplaySettings';
import '../utils/ui/scene-loading.css';

/** ゲームやシーンを再起動せず、読み込み済み画像の補間を切り替える。 */
export async function applyLiveDisplayQuality(scene: Phaser.Scene, quality: DisplaySettings['quality']): Promise<void> {
  const game = scene.game;
  const overlay = document.createElement('section');
  overlay.className = 'scene-loading is-visible show-loading';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.setAttribute('aria-busy', 'true');
  overlay.innerHTML = '<div class="scene-loading-content"><div class="scene-loading-flower" aria-hidden="true">' +
    Array.from({length:6}, (_, i) => `<i class="scene-loading-petal" style="--petal:${i}"></i>`).join('') +
    '</div><p class="scene-loading-label">画質を反映しています…</p></div>';
  const position = (): void => {
    const rect = game.canvas.getBoundingClientRect();
    Object.assign(overlay.style, {left:`${rect.left}px`, top:`${rect.top}px`, width:`${rect.width}px`, height:`${rect.height}px`});
  };
  const block = (event: Event): void => { event.preventDefault(); event.stopImmediatePropagation(); };
  const enabled = scene.input.enabled;
  scene.input.enabled = false;
  window.addEventListener('keydown', block, true);
  window.addEventListener('keyup', block, true);
  window.addEventListener('resize', position);
  document.body.append(overlay); position();
  try {
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (!scene.sys.isActive()) return;
    const smooth = quality === 'smooth';
    Object.assign(game.config, {pixelArt: !smooth, antialias: smooth, roundPixels: !smooth});
    Object.assign(game.renderer.config, {antialias: smooth, roundPixels: !smooth});
    if (game.renderer instanceof Phaser.Renderer.Canvas.CanvasRenderer) game.renderer.antialias = smooth;
    for (const key of game.textures.getTextureKeys()) {
      const texture = game.textures.get(key);
      if (isSmoothTexture(texture) || texture.source.some(source => source.isCanvas)) continue;
      texture.setFilter(smooth ? Phaser.Textures.FilterMode.LINEAR : Phaser.Textures.FilterMode.NEAREST);
    }
    for (const current of game.scene.scenes) {
      for (const camera of current.cameras?.cameras ?? []) camera.roundPixels = !smooth;
    }
    game.canvas.style.imageRendering = smooth ? 'auto' : 'pixelated';
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  } finally {
    overlay.remove();
    window.removeEventListener('resize', position);
    window.removeEventListener('keydown', block, true);
    window.removeEventListener('keyup', block, true);
    if (scene.sys.isActive()) scene.input.enabled = enabled;
  }
}

/** 起動時から有効なFPSリミッターの上限を更新する（Phaser 3.90）。 */
export function applyLiveFrameRate(game: Phaser.Game, fps: DisplaySettings['maxFps']): void {
  Object.assign(game.loop, {targetFps: fps, fpsLimit: fps, hasFpsLimit: true, _limitRate: 1000 / fps, _target: 1000 / fps});
  game.loop.resetDelta();
}
