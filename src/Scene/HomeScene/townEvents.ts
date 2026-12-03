import { recordTownConversation } from './peopleProgress'
import { requestPhpJson } from '../../auth/PhpApi'
import { portraits, walkers, standingBounds, TOWN_NPC_FRAME_WIDTH } from './townNpcAssets'
import { getTownContent, type TownNpcId } from './townContent'
import Phaser from 'phaser'
import type { StoryScene, TownStoryEvent } from '../story/StoryScene'
import type { TownAreaId } from './townAreas'
import { TOWN_ZOOM } from './townScale'
import { advanceTownQuest, readTownQuests, townQuestKey, type TownQuestState } from './townQuests'
export function preloadTownEvents(scene: Phaser.Scene): void {
  Object.entries(portraits).forEach(([id, url]) => scene.load.image('town-portrait-' + id, url))
  Object.entries(walkers).forEach(([id, data]) => scene.load.spritesheet('town-walker-' + id, data.url, { frameWidth: TOWN_NPC_FRAME_WIDTH, frameHeight: data.height }))
}
export function createTownEvents(scene: Phaser.Scene, area: TownAreaId, canOpen: () => boolean, lock: (open: boolean) => void): { openJournal: () => void } {
  let state = readTownQuests()
  const key = townQuestKey()
  const signedIn = key !== 'hanahakuTownQuests:guest'
  let revision: number | undefined
  let active = true
  let saving = false
  type ProgressResponse = { ok: true; progress: TownQuestState; revision: number; conflict?: boolean }
  const progressRequest = (body: Record<string, unknown>) => requestPhpJson<ProgressResponse>('town/progress.php', { body })
  const applyProgress = (result: ProgressResponse): void => {
    state = result.progress
    revision = result.revision
    try { localStorage.setItem(key, JSON.stringify(state)) } catch { /* server is authoritative */ }
    refreshers.forEach(refresh => refresh())
  }
  const content = getTownContent()
  let talkedNpc: TownNpcId | undefined
  let conversationOpen = false
  const sx = scene.scale.width / 1280, sy = scene.scale.height / 720
  const font = { fontFamily: '"Yu Gothic", "Meiryo", sans-serif', fontSize: '22px', color: '#fff8e8', wordWrap: { width: 620 } }
  const refreshers: (() => void)[] = []
  const close = (): void => {
    if (talkedNpc) recordTownConversation(talkedNpc)
    talkedNpc = undefined
    conversationOpen = false
    lock(false)
    scene.scene.resume()
  }
  const show = (name: string, message: string, portrait?: string, action?: { label: string; run: () => void }): void => {
    if (!conversationOpen && !canOpen()) return
    const data: TownStoryEvent = { name, text: message, portrait: portrait ? 'town-portrait-' + content.npcs[portrait as TownNpcId].asset : undefined, portraitHeight: portrait ? content.npcs[portrait as TownNpcId].portraitHeight : undefined, action, onClose: close }
    if (conversationOpen) {
      (scene.scene.get('StoryScene') as StoryScene).presentTownEvent(data)
      return
    }
    conversationOpen = true
    lock(true)
    scene.scene.launch('StoryScene', { chapter: 0, stage: 0, townEvent: data })
    scene.scene.bringToTop('StoryScene')
    scene.scene.pause()
  }
  const message = (key: string, action?: string, next?: string): void => {
    const data = content.messages[key]
    const variables: Record<string, string> = {
      priest: content.npcs.priest.name, marietta: content.npcs.marietta.name, mio: content.npcs.mio.name,
      petalsReward: content.quests.petals.reward, deliveryReward: content.quests.delivery.reward,
      count: String(state.found.length),
      remaining: [['plaza', '広場'], ['market', '商店街'], ['avenue', '大通り']].filter(([id]) => !state.found.includes(id)).map(([, name]) => name).join('・'),
    }
    const text = data.text.replace(/\{(\w+)\}/g, (_, name: string) => variables[name] ?? '')
    const speaker = data.speaker as TownNpcId
    show(speaker ? content.npcs[speaker].name : '街の記録', text, speaker || undefined,
      action ? { label: data.choice ?? '続ける', run: () => commit(action, next!) } : undefined)
  }
  const commit = async (action: string, nextMessage: string): Promise<void> => {
    if (saving) return
    if (!signedIn) {
      const next = advanceTownQuest(state, action)
      try { localStorage.setItem(key, JSON.stringify(next)) }
      catch { show('保存できませんでした', 'ブラウザーの保存領域を確認して、もう一度お試しください。'); return }
      state = next
      refreshers.forEach(refresh => refresh())
      message(nextMessage)
      return
    }
    if (revision === undefined) {
      show('進行状況を取得できませんでした', '接続を確認してから、街に入り直してください。')
      return
    }
    saving = true
    show('街の記録', '進行状況を保存しています。')
    try {
      const result = await progressRequest({ progress: advanceTownQuest(state, action), revision })
      if (!active) return
      applyProgress(result)
      if (!conversationOpen) return
      if (result.conflict) show('進行状況が更新されました', '最新の状態を読み込みました。もう一度話しかけてください。')
      else message(nextMessage)
    } catch {
      if (active && conversationOpen) show('保存できませんでした', '接続を確認して、もう一度お試しください。')
    } finally { saving = false }
  }
  const openJournal = (): void => {
    const objective = state.petals && !state.restored ? state.found.length === 3 ? content.npcs.priest.name + 'に花びらを届けよう' : '広場・商店街・大通りで光る花びらを探そう'
      : state.delivery && !state.delivered ? content.npcs.mio.name + 'に香り袋を届けよう' : '街の「！」に話しかけよう'
    const rewards = [state.restored ? content.quests.petals.reward : '', state.delivered ? content.quests.delivery.reward : ''].filter(Boolean)
    show('街の手帳', objective + '\n\n' + content.quests.petals.title + '：' + (state.restored ? '達成' : state.petals ? state.found.length + '/3' : '未受注')
      + '\n' + content.quests.delivery.title + '：' + (state.delivered ? '達成' : state.delivery ? '配達中' : '未受注')
      + '\n\n記念品：' + (rewards.join('・') || 'まだありません'))
  }
  const talk = (id: TownNpcId): void => {
    talkedNpc = id
    if (id === 'priest') {
      if (state.restored) message('petals-done')
      else if (!state.petals) message('petals-offer', 'accept-petals', 'petals-accepted')
      else if (state.found.length === 3) message('petals-return', 'restore', 'petals-reward')
      else message('petals-progress')
    } else if (id === 'marietta') {
      if (!state.delivery) message('delivery-offer', 'accept-delivery', 'delivery-accepted')
      else message(state.delivered ? 'delivery-done' : 'delivery-progress')
    } else if (state.delivery && !state.delivered) message('delivery-return', 'deliver', 'delivery-reward')
    else message(state.delivered ? 'gate-done' : 'gate-welcome')
  }
  for (const id of Object.keys(content.npcs) as TownNpcId[]) {
    const npc = { id, ...content.npcs[id] }
    if (npc.area !== area) continue

    const x = npc.x * sx * TOWN_ZOOM
    scene.add.ellipse(x, 570 * sy, 54 * sx, 12 * sy, 0x12202a, .3).setDepth(8)
    const texture = scene.textures.get('town-walker-' + npc.asset)
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
    if (!texture.has('standing')) {
      const bounds = standingBounds(texture.getSourceImage() as HTMLImageElement, walkers[npc.asset].height)
      texture.add('standing', 0, bounds.x, bounds.y, bounds.width, bounds.height)
    }
    const art = scene.add.sprite(x, 568 * sy, 'town-walker-' + npc.asset, 'standing').setOrigin(.5, 1).setDepth(9).setName('town-npc-' + npc.id)
    art.setScale(npc.height * Math.min(sx, sy) / art.height).setInteractive({ useHandCursor: true })
    art.on('pointerup', (p: Phaser.Input.Pointer) => { if (p.getDistance() < 10 && canOpen()) talk(npc.id) })
    const label = scene.add.text(x, 568 * sy - art.displayHeight - 22 * sy, '', { ...font, fontSize: `${18 * sy}px`, backgroundColor: '#193139', padding: { x: 10, y: 6 } }).setOrigin(.5).setDepth(12).setInteractive({ useHandCursor: true })
    label.on('pointerup', (p: Phaser.Input.Pointer) => { if (p.getDistance() < 10 && canOpen()) talk(npc.id) })
    const refresh = (): void => { label.setText((npc.id === 'priest' ? state.restored ? '✓ ' : '! ' : npc.id === 'marietta' ? state.delivery ? '… ' : '! ' : state.delivery && !state.delivered ? '! ' : '… ') + npc.name) }
    refreshers.push(refresh); refresh()
  }
  if (['plaza', 'market', 'avenue'].includes(area)) {
    const x = content.pickups[area as keyof typeof content.pickups] * sx * TOWN_ZOOM
    const sparkle = scene.add.text(x, 520 * sy, '✦', { ...font, fontSize: `${42 * sy}px`, color: '#ffe6a0', padding: { x: 12, y: 8 } }).setOrigin(.5).setDepth(12).setInteractive({ useHandCursor: true }).setName('town-petal-' + area)
    const refresh = (): void => { sparkle.setVisible(state.petals && !state.found.includes(area) && !state.restored) }
    refreshers.push(refresh); refresh()
    scene.tweens.add({ targets: sparkle, alpha: .4, y: 508 * sy, duration: 1000, yoyo: true, repeat: -1 })
    sparkle.on('pointerup', (p: Phaser.Input.Pointer) => { if (p.getDistance() < 10 && canOpen() && sparkle.visible) commit('find:' + area, 'petal-found') })
  }
  if (signedIn) {
    const legacy = state.petals || state.delivery ? state : undefined
    void progressRequest({ legacy }).then(result => {
      if (active) applyProgress(result)
    }).catch(() => { /* cached progress is shown until the next visit */ })
  }
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    active = false
    if (conversationOpen) scene.scene.stop('StoryScene')
  })
  return { openJournal }
}
