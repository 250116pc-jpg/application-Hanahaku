import { requestPhpJson } from '../auth/PhpApi';
type RecordState = {unlocked: number[]; pending: number[]};
export type AreaUnlockState = {unlocked: number[]; message: string};
const memory = new Map<string,RecordState>();
const valid = (value: unknown): number[] => Array.isArray(value) ? [1,2,3,4,5,6].filter(id=>value.includes(id)) : [];
export function areaUnlockKey(): string {
  try { return 'hanahakuAreaUnlocks:'+(JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null')?.id ?? 'guest'); }
  catch { return 'hanahakuAreaUnlocks:guest'; }
}
function read(key: string): RecordState {
  if (memory.has(key)) return memory.get(key)!;
  let value: RecordState={unlocked:[],pending:[]};
  try { const raw=JSON.parse(localStorage.getItem(key) ?? '{}'); value={unlocked:valid(raw.unlocked),pending:valid(raw.pending)}; } catch { /* 壊れた端末記録はDBから復元する。 */ }
  memory.set(key,value); return value;
}
function write(key: string,value: RecordState): boolean {
  memory.set(key,value);
  try { localStorage.setItem(key,JSON.stringify(value)); return true; } catch { return false; }
}
export function cachedAreaUnlocks(): number[] { const value=read(areaUnlockKey()); return valid([...value.unlocked,...value.pending]); }
export async function syncAreaUnlocks(): Promise<AreaUnlockState> {
  const key=areaUnlockKey(), initial=read(key);
  if (key.endsWith(':guest')) return {unlocked:cachedAreaUnlocks(),message:write(key,initial)?'解放状態はこの端末に保存されます。':'端末に保存できません。ブラウザの保存設定を確認してください。'};
  const sent=[...initial.pending];
  try {
    const result=await requestPhpJson<{ok:true;unlockedAreas:number[]}>('stage/areas.php',{body:{unlock:sent}});
    if (areaUnlockKey()!==key) return {unlocked:[],message:''};
    const latest=read(key);
    const value={unlocked:valid([...latest.unlocked,...result.unlockedAreas]),pending:latest.pending.filter(id=>!sent.includes(id))};
    write(key,value);
    return {unlocked:valid([...value.unlocked,...value.pending]),message:value.pending.length?'解放状態を同期しています…':'解放状態を保存しました。'};
  } catch {
    const value=read(key), stored=write(key,value);
    return {unlocked:valid([...value.unlocked,...value.pending]),message:stored?'通信できません。端末の記録を表示しています。':'保存できませんでした。接続とブラウザの保存設定を確認してください。'};
  }
}
export async function unlockArea(id: number): Promise<AreaUnlockState> {
  if (!Number.isInteger(id) || id<1 || id>6) throw new Error('エリアが不正です。');
  const key=areaUnlockKey(), current=read(key);
  const value={unlocked:valid([...current.unlocked,id]),pending:valid([...current.pending,id])};
  const stored=write(key,value);
  if (key.endsWith(':guest')) return {unlocked:value.unlocked,message:stored?'解放状態をこの端末に保存しました。':'端末に保存できませんでした。'};
  return syncAreaUnlocks();
}
