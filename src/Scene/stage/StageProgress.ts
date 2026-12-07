import { requestPhpJson } from '../../auth/PhpApi';
import progression from '../../../php/stage/progression.json';
export interface StageProgress { completedStageIds: number[]; completedStorySceneIds: string[]; coins: number; heroExperience: number; heroExperienceTotal?: number; battleTutorialCompleted?: boolean }
export interface StoryCompletion extends StageProgress { persisted: 'server' | 'device' | 'memory'; saveError?: string }
export interface StageCompletion extends StoryCompletion { reward: number; experienceAward: number }
type CompletionBody = { stageId?: number; runId?: string; chapter?: number; stage?: number; battleTutorialCompleted?: true };
type Pending = { endpoint: 'complete' | 'story-complete' | 'progress'; body: CompletionBody; id: string };
type Journal = { version: 2; confirmed: StageProgress; pending: Pending[] };
const memory = new Map<string, Journal>();
const queues = new Map<string, Promise<unknown>>();
const durable = new Map<string, boolean>();
const synchronizing = new Set<string>();
const syncErrors = new Map<string, string>();
const verified = new Set<string>();
export const STAGE_PROGRESSION = progression.stages;
const empty = (): StageProgress => ({ completedStageIds: [], completedStorySceneIds: [], coins: 0, heroExperience: 0 });
const keyPrefix = 'hanahakuStageProgress:';
export function currentProgressAccountId(): number | null {
  try {
    const id = JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null')?.id;
    const numericId = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;
    return Number.isSafeInteger(numericId) && numericId > 0 ? numericId : null;
  } catch { return null; }
}
const key = () => keyPrefix + (currentProgressAccountId() ?? 'guest');
const tutorialRecord: Pending = { endpoint: 'progress', body: { battleTutorialCompleted: true }, id: 'battle-tutorial' };
function parse(value: unknown): StageProgress {
  const p = value as Partial<StageProgress> | null;
  if (!p || !Array.isArray(p.completedStageIds) || !Number.isFinite(p.coins)) throw new Error('進行データを読み取れません。');
  return { battleTutorialCompleted: p.battleTutorialCompleted === true, completedStageIds: [...new Set(p.completedStageIds.filter(id => STAGE_PROGRESSION.some(s => s.id === id)))],
    completedStorySceneIds: Array.isArray(p.completedStorySceneIds) ? [...new Set(p.completedStorySceneIds.filter(id => typeof id === 'string' && /^\d+:\d+$/.test(id)))] : [], coins: Math.max(0, Number(p.coins)), heroExperience: Number.isSafeInteger(p.heroExperience) ? Math.max(0, p.heroExperience!) : 0, heroExperienceTotal: Number.isSafeInteger(p.heroExperienceTotal) && p.heroExperienceTotal! > 0 ? p.heroExperienceTotal : undefined };
}
function read(k: string): Journal {
  if (memory.has(k)) return memory.get(k)!;
  let journal: Journal = { version: 2, confirmed: empty(), pending: [] };
  try {
    const value = JSON.parse(localStorage.getItem(k) ?? 'null');
    if (value?.version === 2) {
      journal.confirmed = parse(value.confirmed);
      journal.pending = Array.isArray(value.pending) ? value.pending.filter((p: Pending) =>
        p && ((p.endpoint === 'progress' && p.id === tutorialRecord.id && p.body?.battleTutorialCompleted === true) || (p.endpoint === 'complete' && STAGE_PROGRESSION.some(s => s.id === p.body?.stageId) && (p.body.runId === undefined ? p.id === 'stage:' + p.body.stageId : /^(?:[a-f0-9]{32}|[a-f0-9-]{36})$/.test(p.body.runId) && p.id === 'run:' + p.body.runId)) ||
        (p.endpoint === 'story-complete' && Number.isInteger(p.body?.chapter) && (p.body.chapter ?? 0) > 0 && Number.isInteger(p.body?.stage) && (p.body.stage ?? 0) > 0 && p.id === 'story:' + p.body.chapter + ':' + p.body.stage))) : [];
    } else if (value) {
      // 旧版の端末記録もサーバーで確認する。コインは加算せずサーバーを正とする。
      const old = parse(value); journal.confirmed = old;
      journal.pending = [...old.completedStageIds.map(stageId => ({endpoint: 'complete' as const, body: {stageId}, id: 'stage:' + stageId})),
        ...old.completedStorySceneIds.map(id => { const [chapter,stage] = id.split(':').map(Number); return {endpoint: 'story-complete' as const,body:{chapter,stage},id:'story:'+id}; })];
    }
  } catch { /* 壊れた保存は空状態で復旧する。 */ }
  try {
    const account = k.slice(keyPrefix.length);
    if (account !== 'guest' && !journal.confirmed.battleTutorialCompleted &&
        !journal.pending.some(p => p.id === tutorialRecord.id) &&
        localStorage.getItem('hanahaku.battle-tutorial.v1:' + account) === 'done') {
      journal.pending.push(tutorialRecord);
    }
  } catch { /* Legacy storage may be unavailable. */ }
  memory.set(k, journal); return journal;
}
function save(k: string, journal: Journal): void {
  memory.set(k, journal);
  try { localStorage.setItem(k, JSON.stringify(journal)); durable.set(k, true); }
  catch { durable.set(k, false); }
  window.dispatchEvent(new Event('hanahaku-progress-sync'));
}
function view(j: Journal): StageProgress {
  return { ...j.confirmed,
    battleTutorialCompleted: j.confirmed.battleTutorialCompleted === true || j.pending.some(p => p.id === tutorialRecord.id),
    completedStageIds: [...new Set([...j.confirmed.completedStageIds, ...j.pending.filter(p => p.endpoint === 'complete').map(p => p.body.stageId!)])],
    completedStorySceneIds: [...new Set([...j.confirmed.completedStorySceneIds, ...j.pending.filter(p => p.endpoint === 'story-complete').map(p => p.body.chapter + ':' + p.body.stage)])] };
}
export function heroLevel(experience: number): number { return 1 + Math.floor(experience / 100); }
export function getCachedStageProgress(): StageProgress { return view(read(key())); }
export function getProgressSyncStatus(): { pending: number; syncing: boolean; message: string } {
  const k = key(), count = read(k).pending.length, syncing = synchronizing.has(k);
  return { pending: count, syncing, message: syncing ? '進行状況を同期中…' : count ?
    (durable.get(k) === false ? '端末保存が使えません。画面を閉じずに再同期してください。' : '未同期 ' + count + '件・端末に保存済み（報酬は同期後に確定）') : syncErrors.get(k) || (verified.has(k) ? '進行状況を同期済み' : '保存状況は再同期で確認できます') };
}
function serial<T>(k: string, task: () => Promise<T>): Promise<T> {
  const next = (queues.get(k) ?? Promise.resolve()).catch(() => {}).then(task);
  queues.set(k, next); return next;
}
async function request(k: string, endpoint: string, body: CompletionBody = {}): Promise<{ progress: StageProgress; reward: number; experienceAward: number }> {
  if (key() !== k) throw new Error('アカウントが切り替わりました。');
  const expectedAccountId = currentProgressAccountId();
  if (expectedAccountId === null) throw new Error('進行状況を同期するにはログインしてください。');
  const result = await requestPhpJson<{ ok: true; accountId: number; progress: unknown; reward: unknown; experienceAward?: number }>(
    `stage/${endpoint}.php`,
    { body: { ...body, expectedAccountId }, defaultError: '通信に失敗しました。再同期できます。' }
  );
  if (key() !== k || result.accountId !== expectedAccountId) throw new Error('アカウントが切り替わりました。');
  return { progress: parse(result.progress), reward: Number.isFinite(result.reward) ? Number(result.reward) : 0, experienceAward: result.experienceAward ?? 0 };
}
async function sync(k: string): Promise<Map<string, { reward: number; experienceAward: number }>> {
  const rewards = new Map<string, { reward: number; experienceAward: number }>();
  synchronizing.add(k); syncErrors.delete(k); window.dispatchEvent(new Event('hanahaku-progress-sync'));
  try {
    const j = read(k);
    while (j.pending.length) {
      const p = j.pending[0];
      const result = await request(k, p.endpoint, p.id === tutorialRecord.id ? tutorialRecord.body : p.body);
      if (p.id === tutorialRecord.id && !result.progress.battleTutorialCompleted) throw new Error('チュートリアルの完了を確認できませんでした。');
      j.confirmed = result.progress; j.pending.shift(); save(k, j); rewards.set(p.id, result);
    }
    const result = await request(k, 'progress'); j.confirmed = result.progress; save(k, j); verified.add(k);
  } catch (e) { syncErrors.set(k, e instanceof Error ? e.message : '再同期に失敗しました。'); }
  finally { synchronizing.delete(k); window.dispatchEvent(new Event('hanahaku-progress-sync')); }
  return rewards;
}
export function loadStageProgress(): Promise<StageProgress> {
  const k = key(); return serial(k, async () => { await sync(k); return getCachedStageProgress(); });
}
export const syncStageProgress = loadStageProgress;
async function complete(p: Pending): Promise<StageCompletion> {
  const k = key();
  return serial(k, async () => {
    const j = read(k);
    if (!j.pending.some(item => item.id === p.id)) { j.pending.push(p); save(k, j); }
    const rewards = await sync(k);
    const pending = j.pending.some(item => item.id === p.id);
    return { ...view(j), reward: rewards.get(p.id)?.reward ?? 0, experienceAward: rewards.get(p.id)?.experienceAward ?? 0,
      persisted: pending ? durable.get(k) === false ? 'memory' : 'device' : 'server',
      saveError: pending ? (durable.get(k) === false ? '端末にも保存できません。画面を閉じずに再同期してください。' : syncErrors.get(k)) : undefined };
  });
}
export function completeBattleTutorial(accountId: number): void {
  if (currentProgressAccountId() !== accountId) return;
  const k = key();
  const journal = read(k);
  if (!journal.confirmed.battleTutorialCompleted && !journal.pending.some(p => p.id === tutorialRecord.id)) {
    journal.pending.push(tutorialRecord);
    save(k, journal);
  }
  void serial(k, () => sync(k));
}

export function completeStage(stageId: number, runId?: string): Promise<StageCompletion> {
  if (!STAGE_PROGRESSION.some(stage => stage.id === stageId)) return Promise.reject(new Error('ステージが不正です。'));
  runId ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  return complete({ endpoint: 'complete', body: {stageId, runId}, id: 'run:' + runId });
}
export function completeStoryScene(chapter: number, stage: number): Promise<StoryCompletion> {
  if (!Number.isSafeInteger(chapter) || chapter < 1 || !Number.isSafeInteger(stage) || stage < 1) return Promise.reject(new Error('シナリオが不正です。'));
  return complete({ endpoint: 'story-complete', body: {chapter, stage}, id: 'story:' + chapter + ':' + stage });
}

/** 明示的なロード後は、以前のページ内キャッシュと送信済み判定を引き継がない。 */
export function resetProgressAfterLoad(): void {
  const k=key(); memory.delete(k); queues.delete(k); durable.delete(k); syncErrors.delete(k); verified.delete(k)
}
