import Phaser from 'phaser'
import type { TownContent } from './townContent'
import type { TownQuestState } from './townQuests'
import completedStamp from '../../assets/stage/town/quest-completed-stamp.png'
import paperTexture from '../../assets/stage/town/quest-paper-worn.png'
import './quest-board.css'

export interface QuestBoardEntry { id: string; title: string; reward: string; giver: string; description: string; objective: string; done: boolean; status: string }
/** 依頼1件につき紙1枚。件数・配置を固定せず、進行更新後はrefreshで一覧も更新する。 */
export function openQuestBoard(scene: Phaser.Scene, getEntries: () => readonly QuestBoardEntry[], onClose: () => void): { close: () => void; refresh: () => void } {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const dialog = document.createElement('dialog')
  dialog.className = 'town-quest-board'
  dialog.style.setProperty('--quest-paper', `url("${paperTexture}")`)
  dialog.setAttribute('aria-labelledby', 'quest-board-title')
  dialog.innerHTML = `<header><h2 id="quest-board-title">街の掲示板</h2><button type="button" class="quest-board-close">街へ戻る</button></header><div class="quest-board-wood"><div class="quest-board-notices" aria-label="街の依頼"></div><article class="quest-board-detail" hidden></article></div>`
  const wood = dialog.querySelector<HTMLElement>('.quest-board-wood')!
  const notices = dialog.querySelector<HTMLElement>('.quest-board-notices')!
  const detail = dialog.querySelector<HTMLElement>('.quest-board-detail')!
  const closeButton = dialog.querySelector<HTMLButtonElement>('.quest-board-close')!
  let selected: string | null = null
  let closed = false
  const node = <T extends keyof HTMLElementTagNameMap>(tag: T, text: string, className = ''): HTMLElementTagNameMap[T] => {
    const element = document.createElement(tag); element.textContent = text; element.className = className; return element
  }
  const stamp = (className: string): HTMLImageElement => {
    const image = node('img', '', className + ' quest-completed-stamp')
    image.src = completedStamp; image.alt = '達成'; image.draggable = false
    return image
  }
  const refresh = (): void => {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.quest
    const entries = getEntries()
    if (selected && !entries.some(entry => entry.id === selected)) selected = null
    notices.replaceChildren()
    if (!entries.length) notices.append(node('p', '掲示中の依頼はありません。', 'quest-board-empty'))
    for (const data of entries) {
      const id = data.id
      const paper = node('button', '', 'quest-board-note' + (selected === id ? ' is-selected' : '') + (data.done ? ' is-done' : ''))
      paper.type = 'button'; paper.dataset.quest = id; paper.setAttribute('aria-expanded', String(selected === id))
      const sheet = node('span', '', 'quest-paper')
      sheet.append(node('strong', data.title), node('span', data.giver, 'quest-note-giver'), data.done ? stamp('quest-note-status') : node('span', data.status, 'quest-note-status'))
      paper.append(sheet)
      paper.onclick = () => { selected = id; refresh(); detail.querySelector<HTMLHeadingElement>('h3')?.focus() }
      notices.append(paper)
    }
    wood.classList.toggle('has-selection', selected !== null)
    dialog.classList.toggle('is-reading', selected !== null)
    detail.hidden = selected === null
    detail.replaceChildren()
    wood.querySelector('.quest-detail-back')?.remove()
    if (selected) {
      const data = entries.find(entry => entry.id === selected)!
      const back = node('button', '← 掲示板へ', 'quest-detail-back'); back.type = 'button'
      back.onclick = () => { const id = selected; selected = null; refresh(); Array.from(notices.querySelectorAll<HTMLButtonElement>('button')).find(button => button.dataset.quest === id)?.focus() }
      const heading = node('h3', data.title); heading.tabIndex = -1
      const content = node('div', '', 'quest-detail-content')
      detail.append(content)
      wood.append(back)
      if (!data.done) content.append(node('span', data.status, 'quest-detail-status'))
      content.append(heading, node('p', '依頼主　' + data.giver, 'quest-detail-giver'), node('p', data.description, 'quest-detail-description'), node('h4', '今の状況'), node('p', data.objective, 'quest-detail-progress'), node('h4', 'お礼'), node('p', data.reward, 'quest-detail-reward'))
      if (data.done) content.append(stamp('quest-detail-stamp'))
    } else if (focused) Array.from(notices.querySelectorAll<HTMLButtonElement>('button')).find(button => button.dataset.quest === focused)?.focus()
  }
  const position = (): void => {
    const r = scene.game.canvas.getBoundingClientRect()
    dialog.style.setProperty('--quest-view-height', `${r.height}px`)
    Object.assign(dialog.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
  }
  const close = (): void => {
    if (closed) return
    closed = true
    scene.scale.off(Phaser.Scale.Events.RESIZE, position)
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, close)
    window.removeEventListener('resize', position)
    dialog.remove(); onClose(); previous?.focus()
  }
  closeButton.onclick = close
  dialog.addEventListener('cancel', event => { event.preventDefault(); if (selected) { selected = null; refresh(); notices.querySelector<HTMLButtonElement>('button')?.focus() } else close() })
  for (const event of ['pointerdown','pointerup','click','keydown','keyup']) dialog.addEventListener(event, e => e.stopPropagation())
  scene.scale.on(Phaser.Scale.Events.RESIZE, position)
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, close)
  window.addEventListener('resize', position)
  document.body.append(dialog); position(); refresh(); dialog.showModal(); notices.querySelector<HTMLButtonElement>('button')?.focus()
  return { close, refresh }
}

export function townQuestBoardEntries(content: TownContent, state: TownQuestState): QuestBoardEntry[] {
  const entries: QuestBoardEntry[] = (['petals','delivery'] as const).map(id => {
    const petals = id === 'petals'
    const done = petals ? state.restored : state.delivered
    const accepted = petals ? state.petals : state.delivery
    const ready = petals && state.found.length === 3 && state.petals && !state.restored
    const giver = petals ? content.npcs.priest.name : content.npcs.marietta.name
    const variables: Record<string, string> = { priest: content.npcs.priest.name, marietta: content.npcs.marietta.name, mio: content.npcs.mio.name, petalsReward: content.quests.petals.reward, deliveryReward: content.quests.delivery.reward }
    const description = content.messages[petals ? 'petals-offer' : 'delivery-offer'].text.replace(/\{(\w+)\}/g, (_, key: string) => variables[key] ?? '').split(/\n\nお礼/)[0]
    const remaining = [['plaza','広場'],['market','商店街'],['avenue','大通り']].filter(([place]) => !state.found.includes(place)).map(([, label]) => label)
    const objective = done ? '依頼を達成しました。' : !accepted ? (petals ? '広場の' : '商店街の') + giver + 'に話しかける'
      : petals ? ready ? giver + 'に花びらを届ける' : '光る花びら ' + state.found.length + '/3\n探す場所：' + remaining.join('・') : '城門の' + content.npcs.mio.name + 'へ香り袋を届ける'
    return { id, title: content.quests[id].title, reward: content.quests[id].reward + '（記念品）', giver, description, objective, done, status: done ? '達成' : ready ? '報告できます' : accepted ? '進行中' : '未受注' }
  })
  // 開発サーバーだけで増え方を確認する仮の紙。受注・報酬・保存処理には接続しない。
  if (import.meta.env.DEV) entries.push({
    id: 'preview-town-flowers', title: '花壇のお手入れ（テスト）', giver: '花壇係',
    description: '広場の花壇に、新しい花を植える準備をしています。\nお手伝いしてくれる旅人を探しています。',
    objective: '掲示板の表示確認用です。受注・達成はできません。',
    reward: 'なし（表示確認のみ）', done: false, status: '表示テスト',
  })
  return entries
}
