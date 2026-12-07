import { playUiSe, resumeAudioFromGesture } from '../../audio/BgmManager'
import Phaser from 'phaser'
import { requestPhpJson } from '../../auth/PhpApi'
import { currentFormationForSave, currentPlayAccount } from '../../auth/PlaySession'
import './save-slots.css'
type Slot = { id:number; savedAt:string|null; revision:string|null; coin:number|null; userName?:string|null }
type Result = { ok:true; slots:Slot[]; firstAdventure?:boolean }
export function openSaveSlots(scene:Phaser.Scene, accountId:number, beforeWrite:()=>Promise<void>, onLoad:()=>Promise<void>, onClose:()=>void, options:{loadOnly?:boolean; continueLatest?:boolean; onContinue?:()=>void; autoStartFirst?:boolean}={}):void {
  const dialog=document.createElement('dialog');dialog.className='save-slots';dialog.setAttribute('aria-label','冒険の記録')
  dialog.innerHTML='<section><header><h2>冒険の記録</h2><button class="slots-close" type="button">戻る</button></header><nav><button data-mode="save" type="button">セーブ</button><button data-mode="load" type="button">ロード</button></nav><p class="slots-guide"></p><div class="slots-list"></div><div class="slots-confirm" hidden></div><p class="slots-message" role="status"></p></section>'
  const list=dialog.querySelector<HTMLElement>('.slots-list')!,confirm=dialog.querySelector<HTMLElement>('.slots-confirm')!,message=dialog.querySelector<HTMLElement>('.slots-message')!,guide=dialog.querySelector<HTMLElement>('.slots-guide')!
  let slots:Slot[]=[],mode:'save'|'load'=options.loadOnly?'load':'save',busy=false,closed=false,selectedId:number|null=null
  const button=(label:string,run:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=run;return b}
  const api=async(body:Record<string,unknown>)=>{
    if(currentPlayAccount()!==accountId)throw new Error('アカウントが切り替わりました。')
    const result=await requestPhpJson<Result>('stage/save-slots.php',{body:{expectedAccountId:accountId,...body}})
    if(currentPlayAccount()!==accountId)throw new Error('アカウントが切り替わりました。')
    return result
  }
  const errorText=(error:unknown)=>error instanceof TypeError || (error instanceof DOMException && error.name==='AbortError')?'通信結果を確認できませんでした。接続を確認し、一覧を開き直してください。':error instanceof Error?error.message:'記録を処理できませんでした。'
  const shutdown=()=>{busy=false;close()}

  const close=()=>{if(busy||closed)return;closed=true;scene.scale.off('resize',position);window.removeEventListener('resize',position);scene.events.off('shutdown',shutdown);dialog.remove();onClose()}
  const position=()=>{const r=scene.game.canvas.getBoundingClientRect();Object.assign(dialog.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'})}
  const render=()=>{
    dialog.querySelector<HTMLElement>('nav')!.hidden=Boolean(options.loadOnly)
    dialog.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=busy)
    dialog.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)))
    guide.textContent=mode==='save'?'保存する枠を選んでください。自動保存で手動の枠は上書きされません。':'記録を選んで再開します。進行状況・所持品などが保存時点に戻ります。'
    list.replaceChildren()
    for(const slot of slots){
      if(mode==='save'&&slot.id===0)continue
      const b=button('',()=>select(slot));b.className='save-slot';b.dataset.slot=String(slot.id);b.classList.toggle('is-selected',selectedId===slot.id);b.setAttribute('aria-pressed',String(selectedId===slot.id));b.disabled=busy||(mode==='load'&&!slot.savedAt)
      const title=document.createElement('strong');title.textContent=slot.id===0?'自動保存':'記録 '+slot.id
      const info=document.createElement('span');info.textContent=slot.savedAt?new Date(slot.savedAt).toLocaleString('ja-JP')+'　／　'+slot.coin+' G':'空き枠'
      const meta=document.createElement('span');meta.className='slot-meta'
      if(slot.savedAt){const owner=document.createElement('span');owner.className='slot-owner';owner.textContent=slot.userName??'ユーザー名未登録';meta.append(owner)}
      meta.append(info);b.append(title,meta);list.append(b)
    }
  }
  const execute=async(slot:Slot)=>{
    if(busy||closed)return
    busy=true;confirm.hidden=true;message.textContent=mode==='save'?'セーブしています…':'記録を読み込んでいます…';render()
    try {
      await beforeWrite()
      const result=await api({action:mode,slot:slot.id,revision:slot.revision,formation:mode==='save'?currentFormationForSave():undefined})
      if(closed)return
      slots=result.slots
      if(mode==='load'){await onLoad();playUiSe(scene,'load-complete',.65);busy=false;close();return}
      playUiSe(scene,'save-success',.65)
      message.textContent='記録 '+slot.id+' にセーブしました。'
    }catch(error){message.textContent=errorText(error);}
    finally{busy=false;if(!closed)render()}
  }
  const select=(slot:Slot)=>{
    if(busy)return
    selectedId=slot.id;render()
    confirm.replaceChildren();confirm.hidden=false
    const name=slot.id===0?'自動保存':'記録 '+slot.id
    const text=document.createElement('p');text.textContent=mode==='save'?(slot.savedAt?'記録 '+slot.id+' を上書きしますか？':'記録 '+slot.id+' にセーブしますか？'):'「'+name+'」をロードしますか？今の状態は置き換わります。'
    confirm.append(text,button('いいえ',()=>{confirm.hidden=true;list.querySelector<HTMLButtonElement>('[data-slot="'+slot.id+'"]')?.focus()}),button('はい',()=>void execute(slot)))
    confirm.querySelector<HTMLButtonElement>('button')?.focus()
  }
  dialog.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.onclick=()=>{if(busy)return;mode=b.dataset.mode as typeof mode;selectedId=null;confirm.hidden=true;message.textContent='';render()})
  dialog.querySelector<HTMLButtonElement>('.slots-close')!.onclick=close
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(busy)return;if(!confirm.hidden)confirm.hidden=true;else close()})
  for(const event of ['pointerdown','pointerup','click','keydown','keyup'])dialog.addEventListener(event,e=>{if(event==='pointerdown'||event==='keydown')resumeAudioFromGesture(scene);e.stopPropagation()})
  scene.scale.on('resize',position);window.addEventListener('resize',position);scene.events.once('shutdown',shutdown)
  const continueAdventure=async()=>{
    if(busy||closed)return
    busy=true;render();message.textContent='冒険の準備をしています…'
    try { await api({action:'start'});if(!closed){busy=false;playUiSe(scene,'load-complete',.65);options.onContinue?.();close()} }
    catch(error){message.textContent=errorText(error)}
    finally{busy=false;if(!closed)render()}
  }
  if(options.continueLatest){const latest=button('最新の記録で始める',()=>void continueAdventure());latest.className='slots-continue';dialog.querySelector('header')!.after(latest)}
  document.body.append(dialog);position();if(!options.autoStartFirst)dialog.showModal()
  const loadList=async()=>{
    busy=true;render();message.textContent='記録を確認しています…'
    try {
      const result=await api({action:'list'});if(closed)return
      slots=result.slots;message.textContent=''
      if(options.autoStartFirst && result.firstAdventure===true){
        await api({action:'start'});if(closed)return
        busy=false;options.onContinue?.();close();return
      }
      if(!dialog.open)dialog.showModal()
    }catch(e){
      if(closed)return
      if(!dialog.open)dialog.showModal()
      message.textContent=errorText(e);const retry=button('もう一度確認',()=>void loadList());list.replaceChildren(retry)
    }finally{
      busy=false
      if(!closed){if(slots.length)render();else dialog.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=false)}
    }
  }
  void loadList()
}
