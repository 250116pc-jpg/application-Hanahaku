/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
import { getPhpBaseUrl } from '../../auth/PhpBaseUrl';
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 受け渡すデータの型と共通設定を定義する
 * ================================== */
export interface StageProgress {
  completedStageIds: number[];
  completedStorySceneIds: string[];
  coins: number;
}

export interface StageCompletion extends StageProgress {
  reward: number;
  persisted: 'server' | 'device';
  saveError?: string;
}

export interface StoryCompletion extends StageProgress {
  persisted: 'server' | 'device';
  saveError?: string;
}



/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : ユーザーごとの進行状況の保存キーを作る
 * ================================== */
function localProgressKey(): string {
  let userKey = 'guest';
  try {
    const user = JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null') as { id?: number | string } | null;
    if (user?.id !== undefined) userKey = String(user.id);
  } catch { /* Use the guest progress slot when the saved profile is unreadable. */ }
  return `hanahakuStageProgress:${userKey}`;
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 端末に保存されたクリア状況とコインを読み込む
 * ================================== */
function readLocalProgress(): StageProgress {
  try {
    const saved = JSON.parse(localStorage.getItem(localProgressKey()) ?? 'null') as Partial<StageProgress> | null;
    return {
      completedStageIds: Array.isArray(saved?.completedStageIds)
        ? saved.completedStageIds.filter((id): id is number => Number.isInteger(id)) : [],
      completedStorySceneIds: Array.isArray(saved?.completedStorySceneIds)
        ? saved.completedStorySceneIds.filter((id): id is string => typeof id === 'string' && /^\d+:\d+$/.test(id)) : [],
      coins: Number.isFinite(saved?.coins) ? Math.max(0, Number(saved?.coins)) : 0,
    };
  } catch { return { completedStageIds: [], completedStorySceneIds: [], coins: 0 }; }
}

export function getCachedStageProgress(): StageProgress {
  return readLocalProgress();
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : クリア状況とコインを端末へ保存する
 * ================================== */
function writeLocalProgress(progress: StageProgress): void {
  try { localStorage.setItem(localProgressKey(), JSON.stringify(progress)); } catch { /* Browser storage can be disabled. */ }
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : サーバーから受け取った進行データの形式を検証する
 * ================================== */
function parseProgress(value: unknown): StageProgress {
  if (typeof value !== 'object' || value === null || !('completedStageIds' in value) || !Array.isArray(value.completedStageIds) || !('coins' in value) || typeof value.coins !== 'number') {
    throw new Error('進行状況のデータを読み取れませんでした。');
  }
  const completedStorySceneIds = 'completedStorySceneIds' in value && Array.isArray(value.completedStorySceneIds)
    ? value.completedStorySceneIds.filter((id): id is string => typeof id === 'string' && /^\d+:\d+$/.test(id))
    : [];
  return {
    completedStageIds: value.completedStageIds.filter((id): id is number => typeof id === 'number' && Number.isInteger(id)),
    completedStorySceneIds,
    coins: Math.max(0, value.coins),
  };
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 進行取得・クリア保存APIへ送信し、応答を検証する
 * ================================== */
async function request(endpoint: 'progress' | 'complete' | 'story-complete', body: Record<string, number> = {}): Promise<unknown> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${getPhpBaseUrl()}/stage/${endpoint}.php`, {
      method: 'POST', credentials: 'include', cache: 'no-store', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const result: unknown = await response.json();
    if (!response.ok || typeof result !== 'object' || result === null || !('ok' in result) || result.ok !== true) {
      const message = typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string'
        ? result.error : 'ステージの進行状況を保存できませんでした。';
      throw new Error(message);
    }
    return result;
  } finally { window.clearTimeout(timeout); }
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 進行状況をサーバーから取得し、失敗時は端末保存を読む
 * ================================== */
export async function loadStageProgress(): Promise<StageProgress> {
  try {
    const result = await request('progress');
    if (typeof result !== 'object' || result === null || !('progress' in result)) throw new Error('進行状況のデータを読み取れませんでした。');
    const progress = parseProgress(result.progress);
    writeLocalProgress(progress);
    return progress;
  } catch { return readLocalProgress(); }
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : クリア報酬と進行状況を保存し、失敗時は端末保存へ切り替える
 * ================================== */
export async function completeStage(stageId: number, fallbackReward = 100): Promise<StageCompletion> {
  try {
    const result = await request('complete', { stageId });
    if (typeof result !== 'object' || result === null || !('progress' in result) || !('reward' in result) || typeof result.reward !== 'number') {
      throw new Error('クリア結果を保存できませんでした。');
    }
    const progress = parseProgress(result.progress);
    writeLocalProgress(progress);
    return { ...progress, reward: result.reward, persisted: 'server' };
  } catch (error) {
    const progress = readLocalProgress();
    const alreadyCleared = progress.completedStageIds.includes(stageId);
    const next: StageProgress = {
      completedStageIds: alreadyCleared ? progress.completedStageIds : [...progress.completedStageIds, stageId],
      completedStorySceneIds: progress.completedStorySceneIds,
      coins: progress.coins + (alreadyCleared ? 0 : fallbackReward),
    };
    writeLocalProgress(next);
    return {
      ...next,
      reward: alreadyCleared ? 0 : fallbackReward,
      persisted: 'device',
      saveError: error instanceof TypeError || (error instanceof Error && error.name === 'AbortError')
        ? '通信結果を確認できませんでした。接続を確認して進行状況を確認してください。'
        : error instanceof Error ? error.message : 'サーバーに接続できませんでした。',
    };
  }
}

export async function completeStoryScene(chapter: number, stage: number): Promise<StoryCompletion> {
  const sceneId = `${chapter}:${stage}`;
  try {
    const result = await request('story-complete', { chapter, stage });
    if (typeof result !== 'object' || result === null || !('progress' in result)) {
      throw new Error('シナリオの進行状況を保存できませんでした。');
    }
    const progress = parseProgress(result.progress);
    writeLocalProgress(progress);
    return { ...progress, persisted: 'server' };
  } catch (error) {
    const progress = readLocalProgress();
    const next: StageProgress = {
      ...progress,
      completedStorySceneIds: progress.completedStorySceneIds.includes(sceneId)
        ? progress.completedStorySceneIds
        : [...progress.completedStorySceneIds, sceneId],
    };
    writeLocalProgress(next);
    return {
      ...next,
      persisted: 'device',
      saveError: error instanceof TypeError || (error instanceof Error && error.name === 'AbortError')
        ? '通信結果を確認できませんでした。接続を確認して進行状況を確認してください。'
        : error instanceof Error ? error.message : 'サーバーに接続できませんでした。',
    };
  }
}
