import Phaser from 'phaser';
import { getCachedStageProgress, loadStageProgress, getProgressSyncStatus, syncStageProgress, STAGE_PROGRESSION, type StageProgress } from '../../Scene/stage/StageProgress';
import './adventure-guide.css';

export function nextAdventureObjective(progress: StageProgress): string {
  for (let id = 1; id <= 11; id++) {
    if (id % 2 && !progress.completedStorySceneIds.includes('1:' + id)) return '冒険へ → エリア1の物語 ' + ((id + 1) / 2) + ' を読む';
    if (!(id % 2) && !progress.completedStageIds.includes(id)) {
      const stage = STAGE_PROGRESSION.find(s => s.id === id)!;
      return '花を編成 → ' + stage.name + ' に挑戦（推奨Lv.' + stage.recommendedLevel + '）';
    }
  }
  return 'エリア1を踏破！ 花の育成と、まだ契約していない花の救出へ';
}

/** 家の目標表示と、未同期の保存状況だけを表示する。 */
export function installAdventureStatus(game: Phaser.Game): void {
  const objective = document.createElement('aside');
  objective.className = 'adventure-objective';
  objective.setAttribute('aria-label', '次の目標');
  objective.hidden = true;
  const syncBadge = document.createElement('button');
  syncBadge.className = 'adventure-sync';
  syncBadge.hidden = true;
  document.body.append(objective, syncBadge);
  let lastScene = '', lastObjective = '', lastSync = '';
  const status = () => {
    const state = getProgressSyncStatus();
    if (lastSync !== state.message) {
      lastSync = state.message;
      syncBadge.textContent = state.message + (state.pending ? ' / 再同期' : '');
    }
    syncBadge.hidden = !state.pending && !state.syncing;
    syncBadge.disabled = state.syncing;
  };
  syncBadge.onclick = () => { void syncStageProgress(); };
  // CanvasとDOMを併用した既存メニューのキー決定を維持する。
  const onKey = (event: KeyboardEvent) => {
    const button = event.target;
    if (button instanceof HTMLButtonElement && (event.code === 'Enter' || event.code === 'Space')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat && !button.disabled) button.click();
    }
  };
  const online = () => { void syncStageProgress(); };
  const step = () => {
    const current = game.scene.getScenes(true).at(-1);
    const name = current?.sys.settings.key ?? '';
    const isHouse = name === 'HomeScene'
      && current?.registry.get('home-town-area') === 'atelier'
      && current?.registry.get('home-town-map-open') !== true;
    objective.hidden = !isHouse;
    if (isHouse) {
      const rect = game.canvas.getBoundingClientRect();
      objective.style.left = rect.left + 24 * rect.width / 1280 + 'px';
      objective.style.top = rect.top + 120 * rect.height / 720 + 'px';
      const text = nextAdventureObjective(getCachedStageProgress());
      if (text !== lastObjective) {
        lastObjective = text;
        const title = document.createElement('strong');
        title.textContent = '次の目標';
        objective.replaceChildren(title, document.createTextNode(text));
      }
    }
    if (name === 'HomeScene' && lastScene !== name) void loadStageProgress();
    lastScene = name;
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('online', online);
  window.addEventListener('hanahaku-progress-sync', status);
  game.events.on(Phaser.Core.Events.POST_STEP, step);
  status();
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('online', online);
    window.removeEventListener('hanahaku-progress-sync', status);
    game.events.off(Phaser.Core.Events.POST_STEP, step);
    objective.remove();
    syncBadge.remove();
  });
}
