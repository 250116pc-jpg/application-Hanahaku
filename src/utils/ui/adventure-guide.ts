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

/** チュートリアルが終わるまでは、冒険への入口だけ案内する。 */
export function homeAdventureObjective(area: string): string {
  let completed = false;
  try {
    const user = JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null');
    completed = Number.isSafeInteger(user?.id) && user.id > 0
      && localStorage.getItem(`hanahaku.battle-tutorial.v1:${user.id}`) === 'done';
  } catch { /* 保存を読めない場合は最初の案内を表示する。 */ }
  return completed ? nextAdventureObjective(getCachedStageProgress())
    : area === 'gate' ? '右の門から冒険へ進もう' : '街マップから「旅立ちの城門」へ行こう';
}

/** 未同期の保存状況を表示し、ホーム入場時に進行を読み込む。 */
export function installAdventureStatus(game: Phaser.Game): void {
  const syncBadge = document.createElement('button');
  syncBadge.className = 'adventure-sync';
  syncBadge.hidden = true;
  document.body.append(syncBadge);
  let lastScene = '', lastSync = '';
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
    syncBadge.remove();
  });
}
