import type Phaser from 'phaser'
import { openSaveSlots } from './SaveSlots'
import { currentPlayAccount, resetPlaySession, ensurePlaySession } from '../../auth/PlaySession'
import { syncStageProgress, getProgressSyncStatus, resetProgressAfterLoad, loadStageProgress } from '../stage/StageProgress'
export async function prepareLoadedRecord(accountId:number):Promise<void> {
  if(currentPlayAccount()!==accountId)throw new Error('アカウントが切り替わりました。')
  for(const prefix of ['hanahakuStageProgress:','hanahakuTownQuests:','hanahakuMetPeople:','hanahaku.battle-tutorial.v1:'])localStorage.removeItem(prefix+accountId)
  resetProgressAfterLoad();resetPlaySession()
  await ensurePlaySession();await loadStageProgress()
  if(currentPlayAccount()!==accountId)throw new Error('アカウントが切り替わりました。')
}
/** タイトル・メール・Google共通。ホームの起動は記録選択後に限定する。 */
export function openStartupRecords(scene:Phaser.Scene,accountId:number,enter:()=>void,cancel:()=>void):void {
  let entering=false
  scene.input.enabled=false
  const begin=()=>{if(entering||currentPlayAccount()!==accountId)return;entering=true;scene.input.enabled=true;scene.registry.set('home-town-area','atelier');scene.registry.remove('home-town-x-atelier');enter()}
  openSaveSlots(scene,accountId,async()=>{
    await syncStageProgress()
    if(currentPlayAccount()!==accountId)throw new Error('アカウントが切り替わりました。')
    if(getProgressSyncStatus().pending)throw new Error('未同期の記録があります。接続を確認してください。')
  },async()=>{await prepareLoadedRecord(accountId);begin()},()=>{
    if(!entering && scene.scene.isActive()){scene.input.enabled=true;cancel()}
  },{loadOnly:true,continueLatest:true,onContinue:begin,autoStartFirst:true})
}
