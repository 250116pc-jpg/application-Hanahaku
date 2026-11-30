import type Phaser from 'phaser';

// 担当：250056 斎藤永聖。タッチ端末の縦画面では横向きの案内を表示する。
export function installLandscapeGuide(game: Phaser.Game): void {
  const touch = window.matchMedia('(hover: none) and (pointer: coarse)');
  const portrait = window.matchMedia('(orientation: portrait)');
  const guide = document.createElement('div');
  guide.className = 'landscape-guide';
  guide.hidden = true;
  guide.setAttribute('role', 'dialog');
  guide.setAttribute('aria-modal', 'true');
  guide.setAttribute('aria-label', '端末を横向きにしてください');
  const icon = document.createElement('div');
  icon.className = 'landscape-guide-phone';
  icon.setAttribute('aria-hidden', 'true');
  const title = document.createElement('h2');
  title.textContent = '端末を横向きにしてください';
  const description = document.createElement('p');
  description.textContent = 'このゲームは横画面で遊べます。横向きにすると続けられます。';
  guide.append(icon, title, description);
  document.body.append(guide);
  let blocking = false;
  let inputWasEnabled = true;
  let pausedStage: Phaser.Scene | undefined;
  const forgetStage = (): void => { pausedStage = undefined; };
  const update = (): void => {
    const next = navigator.maxTouchPoints > 0 && touch.matches && portrait.matches;
    guide.hidden = !next;
    if (!game.isBooted) return;
    if (next !== blocking) {
      blocking = next;
      guide.hidden = !next;
      if (next) {
        inputWasEnabled = game.input.enabled;
        game.input.enabled = false;
      } else {
        game.input.enabled = inputWasEnabled;
        if (pausedStage) {
          const stage = pausedStage;
          pausedStage = undefined;
          stage.events.off('shutdown', forgetStage);
          if (stage.scene.isPaused()) stage.scene.resume();
        }
      }
    }
    if (blocking && game.isBooted && !pausedStage) {
      const stage = game.scene.getScenes(true).find(scene => scene.sys.settings.key === 'StageScene');
      // 設定・バッグなどが既に止めている戦闘は、ここでは再開しない。
      if (stage) {
        pausedStage = stage;
        stage.events.once('shutdown', forgetStage);
        stage.scene.pause();
      }
    }
  };
  const blockInput = (event: Event): void => {
    if (!blocking) return;
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  };
  const inputEvents = ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchmove', 'keydown', 'keyup'];
  for (const name of inputEvents) window.addEventListener(name, blockInput, { capture: true, passive: false });
  touch.addEventListener('change', update);
  portrait.addEventListener('change', update);
  window.addEventListener('resize', update);
  // 起動後やシーン切替後の戦闘にも停止を適用する。
  game.events.on('poststep', update);
  game.events.once('destroy', () => {
    touch.removeEventListener('change', update);
    portrait.removeEventListener('change', update);
    window.removeEventListener('resize', update);
    for (const name of inputEvents) window.removeEventListener(name, blockInput, true);
    pausedStage?.events.off('shutdown', forgetStage);
    game.events.off('poststep', update);
    guide.remove();
  });
  update();
}
