import Phaser from 'phaser'
import { playUiSe, resumeAudioFromGesture } from '../../audio/BgmManager'
import type { TownContent } from './townContent'
import type { TownQuestState } from './townQuests'
import { townQuestBoardEntries } from './QuestBoard'
import './town-journal.css'

/** 動画の見開き手帳。依頼の進行は読むだけで、受注・報酬・保存は既存処理に任せる。 */
export function openTownJournal(scene:Phaser.Scene,content:TownContent,getState:()=>TownQuestState,onClose:()=>void):{close:()=>void;refresh:()=>void} {
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null
  const dialog=document.createElement('dialog');dialog.className='town-journal';dialog.tabIndex=-1;dialog.setAttribute('aria-labelledby','town-journal-title')
  dialog.innerHTML='<section class="town-journal-cover"><header><h2 id="town-journal-title">街の手帳</h2><button class="journal-close" type="button">街へ戻る</button></header><div class="journal-book"></div><footer><button class="journal-prev" type="button">‹ 前へ</button><span class="journal-pagination" role="status" aria-live="polite"></span><button class="journal-next" type="button">次へ ›</button></footer></section>'
  const book=dialog.querySelector<HTMLElement>('.journal-book')!,prev=dialog.querySelector<HTMLButtonElement>('.journal-prev')!,next=dialog.querySelector<HTMLButtonElement>('.journal-next')!,counter=dialog.querySelector<HTMLElement>('.journal-pagination')!
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
  let spread=0,closed=false,turn:Animation|undefined,frame=0,targetSpread=0
  const node=<T extends keyof HTMLElementTagNameMap>(tag:T,text:string,className=''):HTMLElementTagNameMap[T]=>{const n=document.createElement(tag);n.textContent=text;n.className=className;return n}
  const entries=()=>townQuestBoardEntries(content,getState())
  const page=(index:number):HTMLElement=>{
    const state=getState(),quests=entries(),side=index%2===0?'left':'right'
    const p=node('article','','journal-page is-'+side);p.dataset.page=String(index+1)
    const body=node('div','','journal-page-content');p.append(body)
    const heading=(text:string)=>{const h=node('h3',text);h.tabIndex=-1;body.append(h)}
    if(index===0){
      heading('次にすること')
      const objective=state.petals&&!state.restored?(state.found.length===3?content.npcs.priest.name+'に花びらを届けよう':'広場・商店街・大通りで光る花びらを探そう'):state.delivery&&!state.delivered?content.npcs.mio.name+'に香り袋を届けよう':'街の「！」に話しかけよう'
      body.append(node('p',objective,'journal-objective'),node('h4','街の依頼','journal-requests-title'))
      for(const [i,q] of quests.entries()){
        const row=node('div','','journal-request-row'),link=node('button',q.title,'journal-request-link');link.type='button';link.dataset.request=q.id;link.onclick=()=>go(i+1)
        row.append(link,node('span',q.status,'journal-request-status'));body.append(row)
      }
    }else if(index===1){
      heading('集めた記念品')
      const rewards=quests.filter(q=>q.done)
      if(!rewards.length)body.append(node('p','まだありません。街の人の依頼を達成すると、ここに記録されます。','journal-empty'))
      for(const q of rewards){const r=node('div','','journal-keepsake');r.append(node('h4',q.reward.replace('（記念品）','')),node('p',q.title+'を達成'));body.append(r)}
    }else{
      const q=quests[Math.floor(index/2)-1]
      if(!q){heading('街の記録');return p}
      heading(q.title+(side==='right'?'の記録':''))
      const status=node('span',q.status,'journal-status'+(q.done?' is-done':''))
      if(side==='left'){const meta=node('div','','journal-meta');meta.append(status,node('span','依頼主　'+q.giver));body.append(meta,node('p',q.description,'journal-description'))}
      else body.append(status,node('h4','今の状況'),node('p',q.objective),node('h4','お礼'),node('p',q.reward))
    }
    return p
  }
  const nav=()=>{const total=entries().length+1;prev.disabled=Boolean(turn)||spread===0;next.disabled=Boolean(turn)||spread>=total-1;counter.textContent=`${spread*2+1}–${spread*2+2} / ${total*2} ページ`;book.setAttribute('aria-busy',String(Boolean(turn)))}
  const render=()=>{spread=Math.min(spread,entries().length);book.replaceChildren(page(spread*2),page(spread*2+1));nav()}
  const finish=()=>{cancelAnimationFrame(frame);turn=undefined;spread=targetSpread;if(!closed){render();book.querySelector<HTMLHeadingElement>('h3')?.focus({preventScroll:true})}}
  const go=(destination:number)=>{
    if(closed||turn||destination<0||destination>entries().length||destination===spread)return
    playUiSe(scene,'page-turn',.55)
    targetSpread=destination
    if(reduced.matches){finish();return}
    const forward=destination>spread,old=spread
    // 動くのは背を軸にした1枚の両面だけ。下の紙面を先に準備しても表面が覆う。
    const left=page((forward?old:destination)*2),right=page((forward?destination:old)*2+1)
    const sheet=node('div','','journal-turn '+(forward?'turn-forward':'turn-backward'));sheet.setAttribute('aria-hidden','true');sheet.inert=true
    const front=page(old*2+(forward?1:0)),back=page(destination*2+(forward?0:1))
    front.classList.add('turn-face','turn-front');back.classList.add('turn-face','turn-reverse');sheet.append(front,back);book.replaceChildren(left,right,sheet)
    const direction=forward?1:-1
    const poses=[{offset:0,angle:0,bend:0},{offset:.22,angle:28,bend:.8},{offset:.5,angle:90,bend:0},{offset:.78,angle:152,bend:-.8},{offset:1,angle:180,bend:0}]
    turn=sheet.animate(poses.map(p=>({offset:p.offset,transform:`rotateY(${p.angle*direction}deg) skewY(${p.bend*direction}deg)`})),{duration:500,easing:'cubic-bezier(.4,.05,.35,.95)',fill:'both'})
    nav()
    const shade=()=>{
      if(!turn||closed)return
      const phase=Number(turn.effect?.getComputedTiming().progress??0),end=poses.findIndex(p=>p.offset>=phase)
      const a=poses[Math.max(0,end-1)],b=poses[Math.max(0,end)],fraction=b.offset===a.offset?0:(phase-a.offset)/(b.offset-a.offset)
      const lift=Math.sin((a.angle+(b.angle-a.angle)*fraction)*Math.PI/180)
      sheet.style.setProperty('--turn-shade',String(lift*.12));sheet.style.setProperty('--turn-lift',String(lift))
      frame=requestAnimationFrame(shade)
    }
    shade()
    void turn.finished.then(()=>{sheet.style.setProperty('--turn-shade','0');sheet.style.setProperty('--turn-lift','0');finish()}).catch(()=>{})
  }
  const refresh=()=>{if(turn)return;render()}
  const position=()=>{const r=scene.game.canvas.getBoundingClientRect();dialog.style.setProperty('--journal-viewport-height',r.height+'px');Object.assign(dialog.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'})}
  const close=()=>{if(closed)return;closed=true;cancelAnimationFrame(frame);turn?.cancel();scene.scale.off(Phaser.Scale.Events.RESIZE,position);scene.events.off(Phaser.Scenes.Events.SHUTDOWN,close);window.removeEventListener('resize',position);reduced.removeEventListener('change',reduceTurn);dialog.remove();onClose();previous?.focus()}
  const reduceTurn=()=>{if(reduced.matches)turn?.finish()}
  reduced.addEventListener('change',reduceTurn)
  prev.onclick=()=>go(spread-1);next.onclick=()=>go(spread+1);dialog.querySelector<HTMLButtonElement>('.journal-close')!.onclick=close
  dialog.addEventListener('pointerdown',()=>resumeAudioFromGesture(scene))
  dialog.addEventListener('keydown',()=>resumeAudioFromGesture(scene))
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()})
  dialog.addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();go(spread+1)}if(e.key==='ArrowLeft'){e.preventDefault();go(spread-1)}})
  let touch:{x:number;y:number}|undefined
  book.addEventListener('pointerdown',e=>{touch=(e.target as HTMLElement).closest('button')?undefined:{x:e.clientX,y:e.clientY}})
  book.addEventListener('pointerup',e=>{if(touch&&Math.abs(e.clientX-touch.x)>65&&Math.abs(e.clientY-touch.y)<40)go(spread+(e.clientX<touch.x?1:-1));touch=undefined})
  book.addEventListener('pointercancel',()=>{touch=undefined})
  for(const event of ['pointerdown','pointerup','click','keydown','keyup'])dialog.addEventListener(event,e=>e.stopPropagation())
  scene.scale.on(Phaser.Scale.Events.RESIZE,position);scene.events.once(Phaser.Scenes.Events.SHUTDOWN,close);window.addEventListener('resize',position)
  document.body.append(dialog);position();render();dialog.showModal();dialog.focus({preventScroll:true})
  return {close,refresh}
}
