import type { TownContent, TownNpcId } from '../src/Scene/HomeScene/townContent'
import { portraits, walkers, standingBounds } from '../src/Scene/HomeScene/townNpcAssets'

type Result = { content?: TownContent; revision?: string }
const names = { priest: '司祭少女（花びら依頼）', marietta: 'マリエッタ（配達依頼）', mio: 'みお（配達先）' }
const areas = { atelier: '家', plaza: '広場', market: '商店街', avenue: '大通り', gate: '城門' }
const messageNames: Record<string, string> = {
  'petals-offer':'花びら：依頼前', 'petals-accepted':'花びら：受注時', 'petals-progress':'花びら：収集中',
  'petals-return':'花びら：報告前', 'petals-reward':'花びら：報酬獲得', 'petals-done':'花びら：達成後', 'petal-found':'花びら：拾った時',
  'delivery-offer':'配達：依頼前', 'delivery-accepted':'配達：受注時', 'delivery-progress':'配達：進行中',
  'delivery-return':'配達：受け渡し前', 'delivery-reward':'配達：報酬獲得', 'delivery-done':'配達：達成後',
  'gate-welcome':'城門：通常会話', 'gate-done':'城門：達成後'
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); if (text) node.textContent = text; return node
}
export function initializeTownEditor(request: (body: Record<string, unknown>) => Promise<Result>): void {
  const host = document.querySelector<HTMLElement>('#town-editor')!
  const form = el('form'); const fields = el('fieldset'); fields.className = 'town-editor-fields'
  const status = el('p'); status.className = 'status'; status.setAttribute('aria-live','polite')
  const save = el('button','街の設定を保存'); save.type = 'submit'; save.className = 'button'; save.disabled = true
  const reload = el('button','保存済みの設定を読み込む'); reload.type = 'button'; reload.className = 'button button-secondary'
  const toolbar=el('div');toolbar.className='town-savebar';toolbar.append(status,reload,save);form.append(fields,toolbar);form.noValidate=true;host.append(form)
  let revision = '', draft: TownContent, dirty = false
  let revealInvalid: (event: Event) => void = () => {}
  fields.addEventListener('invalid',event=>revealInvalid(event),true)
  const changed = (): void => { dirty = true; status.textContent = '未保存の変更があります。'; save.disabled = false }
  const field = (parent: HTMLElement, title: string, value: string | number, update: (value: string) => void, options?: Record<string,string>, limits?: [number, number, number]): void => {
    const label = el('label',title); label.className = 'field'
    const input = options ? el('select') : el('input')
    if (input instanceof HTMLSelectElement) Object.entries(options!).forEach(([key,name])=>{const option=el('option',name);option.value=key;input.append(option)})
    else { input.type = typeof value === 'number' ? 'number' : 'text'; input.required = true; if(limits){input.min=String(limits[0]);input.max=String(limits[1]);input.step=String(limits[2])} }
    input.value=String(value); input.addEventListener('input',()=>{update(input.value);changed()}); label.append(input);parent.append(label)
  }
  const render = (): void => {
    fields.replaceChildren()
    const tabs=el('nav');tabs.className='town-tabs';tabs.setAttribute('aria-label','街の編集カテゴリ');fields.append(tabs)
    const panels:Record<string,HTMLDivElement>={},buttons:Record<string,HTMLButtonElement>={}
    const selectTab=(id:string):void=>{for(const key of Object.keys(panels)){panels[key].hidden=key!==id;buttons[key].setAttribute('aria-pressed',String(key===id))}}
    for(const [id,title] of [['npcs','NPC配置'],['quests','依頼・報酬'],['messages','会話文']]){
      const button=el('button',title);button.type='button';button.addEventListener('click',()=>selectTab(id));tabs.append(button);buttons[id]=button
      const panel=el('div');panel.dataset.townPanel=id;fields.append(panel);panels[id]=panel
    }
    selectTab('npcs')
    const npcList=el('nav');npcList.className='town-record-list';npcList.setAttribute('aria-label','NPCを選択');panels.npcs.append(npcList)
    const npcCards:HTMLElement[]=[],npcButtons:HTMLButtonElement[]=[]
    const pickNpc=(index:number):void=>{npcCards.forEach((card,i)=>card.hidden=i!==index);npcButtons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)))}
    panels.npcs.append(el('p','街ではドット絵、会話では立ち絵を使用します。プレビューで大きさを確認できます。'))

    for (const id of Object.keys(names) as TownNpcId[]) {
      const npc=draft.npcs[id], section=el('section');section.className='town-npc-card';section.hidden=npcCards.length>0
      const index=npcCards.length,button=el('button',npc.name);button.type='button';button.setAttribute('aria-pressed',String(index===0));button.addEventListener('click',()=>pickNpc(index));npcList.append(button);npcButtons.push(button);npcCards.push(section)
      const grid=el('div');grid.className='town-editor-grid';section.append(grid);panels.npcs.append(section)
      const preview=el('canvas');preview.width=240;preview.height=170;preview.className='town-sprite-preview';preview.setAttribute('aria-label','NPCの大きさプレビュー')
      const portrait=el('img');portrait.className='town-portrait-preview';portrait.alt='会話用立ち絵'
      let serial=0
      const draw=():void=>{ const version=++serial;const image=new Image();const asset=walkers[npc.asset];portrait.src=portraits[npc.asset];image.onload=()=>{if(version!==serial)return;const ctx=preview.getContext('2d')!;ctx.clearRect(0,0,240,170);ctx.imageSmoothingEnabled=false;ctx.fillStyle='#eaf0e7';ctx.fillRect(0,0,240,170);ctx.strokeStyle='#72806e';ctx.beginPath();ctx.moveTo(12,145);ctx.lineTo(228,145);ctx.stroke();const bounds=standingBounds(image,asset.height);const width=bounds.width*npc.height/bounds.height;ctx.drawImage(image,bounds.x,bounds.y,bounds.width,bounds.height,120-width/2,145-npc.height,width,npc.height);ctx.fillStyle='#273c30';ctx.font='14px sans-serif';ctx.fillText(npc.height+' px',12,24)};image.src=asset.url }
      field(grid,'名前',npc.name,v=>{npc.name=v;button.textContent=v})
      const roleLabel=el('label','図鑑の肩書き（任意・40文字まで）');roleLabel.className='field'
      const role=el('input');role.type='text';role.maxLength=40;role.value=npc.journalRole ?? '';role.addEventListener('input',()=>{npc.journalRole=role.value;changed()});roleLabel.append(role);grid.append(roleLabel)
      const descriptionLabel=el('label','キャラ詳細（任意・800文字まで）');descriptionLabel.className='field'
      const description=el('textarea');description.rows=5;description.maxLength=800;description.value=npc.journalDescription ?? '';description.placeholder='未入力なら図鑑では説明を表示しません。';description.addEventListener('input',()=>{npc.journalDescription=description.value;changed()});descriptionLabel.append(description);grid.append(descriptionLabel)
      field(grid,'配置エリア',npc.area,v=>npc.area=v as typeof npc.area,areas)
      field(grid,'横位置（エリア内の座標）',npc.x,v=>npc.x=Number(v),undefined,[140,1460,1])
      field(grid,'街での身長（基準112px）',npc.height,v=>{npc.height=Number(v);draw()},undefined,[64,150,1])
      field(grid,'素材（歩行絵・立ち絵の組）',npc.asset,v=>{npc.asset=v as TownNpcId;draw()},names)
      field(grid,'会話の立ち絵高さ（画面比）',npc.portraitHeight,v=>npc.portraitHeight=Number(v),undefined,[.35,.79,.01])
      const previews=el('aside');previews.className='town-previews';previews.append(el('h3','街での表示'),preview,el('h3','会話の立ち絵'),portrait);section.append(previews);draw()
    }
    const quest=el('section');quest.append(el('h3','依頼と記念品'));panels.quests.append(quest)
    const grid=el('div');grid.className='town-editor-grid';quest.append(grid)
    for(const id of ['petals','delivery'] as const){field(grid,(id==='petals'?'収集':'配達')+'依頼のタイトル',draft.quests[id].title,v=>draft.quests[id].title=v);field(grid,'報酬の記念品名',draft.quests[id].reward,v=>draft.quests[id].reward=v)}
    for(const id of ['plaza','market','avenue'] as const)field(grid,areas[id]+'：花びらの横位置',draft.pickups[id],v=>draft.pickups[id]=Number(v),undefined,[140,id==='market'?1460:1140,1])
    const mobileLabel=el('label','編集する会話');mobileLabel.className='field town-mobile-select';const mobileSelect=el('select');mobileLabel.append(mobileSelect);panels.messages.append(mobileLabel)
    const messageLayout=el('div');messageLayout.className='town-message-layout';panels.messages.append(messageLayout)
    const messageList=el('nav');messageList.className='town-message-list';messageList.setAttribute('aria-label','編集する会話');messageLayout.append(messageList)
    const messageBody=el('div');messageLayout.append(messageBody)
    const help=el('details');help.className='town-help';help.append(el('summary','名前・報酬を自動で差し込むには'),el('p','{priest} {marietta} {mio}：NPC名 ／ {petalsReward} {deliveryReward}：報酬名 ／ {count}：収集数 ／ {remaining}：残りの場所'))
    messageBody.append(help)
    const messageCards:HTMLElement[]=[],messageButtons:HTMLButtonElement[]=[]
    const pickMessage=(index:number):void=>{mobileSelect.value=String(index);messageCards.forEach((card,i)=>card.hidden=i!==index);messageButtons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)))}

    mobileSelect.addEventListener('change',()=>pickMessage(Number(mobileSelect.value)))
    for(const [id,message] of Object.entries(draft.messages)){
      const section=el('section');section.append(el('h3',messageNames[id]??id));section.hidden=messageCards.length>0
      const index=messageCards.length,button=el('button',messageNames[id]??id);button.type='button';button.setAttribute('aria-pressed',String(index===0));button.addEventListener('click',()=>pickMessage(index));messageList.append(button);messageButtons.push(button);messageCards.push(section);messageBody.append(section)
      const option=el('option',messageNames[id]??id);option.value=String(index);mobileSelect.append(option)
      field(section,'話者',message.speaker,v=>message.speaker=v,{'':'街の記録',...names})
      const label=el('label','文章');label.className='field';const text=el('textarea');text.value=message.text;text.rows=8;text.maxLength=800;text.required=true;text.addEventListener('input',()=>{message.text=text.value;changed()});label.append(text);section.append(label)
      const count=el('p',message.text.length+' / 800文字 · ゲーム内では３行ずつ表示');count.className='hint';section.append(count);text.addEventListener('input',()=>count.textContent=text.value.length+' / 800文字 · ゲーム内では３行ずつ表示')
      if(message.choice!==undefined)field(section,'選択肢の文章',message.choice,v=>message.choice=v)
    }
    revealInvalid=event=>{
      const target=event.target as HTMLElement
      const group=target.closest<HTMLElement>('[data-town-panel]')
      if(group)selectTab(group.dataset.townPanel!)
      const npcIndex=npcCards.findIndex(card=>card.contains(target));if(npcIndex>=0)pickNpc(npcIndex)
      const messageIndex=messageCards.findIndex(card=>card.contains(target));if(messageIndex>=0)pickMessage(messageIndex)
    }
  }
  const load=async():Promise<void>=>{
    if(dirty){status.textContent='未保存の変更があります。保存するかページを再読み込みしてください。';return}
    fields.disabled=true;save.disabled=true;reload.disabled=true;status.textContent='街の設定を読み込み中…'
    try{const result=await request({action:'townContent'});if(!result.content||!result.revision)throw new Error('設定を取得できません。');draft=structuredClone(result.content);revision=result.revision;render();status.textContent='保存後、ゲームを再読み込みすると反映されます。'}
    catch(error){status.textContent=error instanceof Error?error.message:'読み込みに失敗しました。'}
    finally{fields.disabled=false;reload.disabled=false}
  }
  form.addEventListener('submit',event=>{event.preventDefault();if(!draft||!form.reportValidity())return;void(async()=>{
    fields.disabled=true;save.disabled=true;reload.disabled=true
    try{const result=await request({action:'setTownContent',content:draft,revision});if(!result.content||!result.revision)throw new Error('保存結果を確認できません。');revision=result.revision;dirty=false;status.textContent='保存しました。ゲームを再読み込みしてください。'}
    catch(error){status.textContent=error instanceof Error?error.message:'保存に失敗しました。'}
    finally{fields.disabled=false;save.disabled=!dirty;reload.disabled=false}
  })()})
  reload.addEventListener('click',()=>void load())
  window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=''}})
  void load()
}
