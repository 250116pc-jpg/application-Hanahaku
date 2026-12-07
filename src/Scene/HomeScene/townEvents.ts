import { openQuestBoard, townQuestBoardEntries } from './QuestBoard'
import { currentProgressAccountId, syncStageProgress, getProgressSyncStatus } from '../stage/StageProgress'
import { recordTownConversation } from './peopleProgress'
import { requestPhpJson } from '../../auth/PhpApi'
import { portraits, walkers, standingBounds, townWalkFrames, TOWN_NPC_FRAME_WIDTH } from './townNpcAssets'
import { getTownContent, type TownNpcId } from './townContent'
import Phaser from 'phaser'
import type { StoryScene, TownStoryEvent } from '../story/StoryScene'
import { getTownArea, type TownAreaId } from './townAreas'
import { TOWN_ZOOM } from './townScale'
import { advanceTownQuest, readTownQuests, townQuestKey, type TownQuestState } from './townQuests'
const npcPatrols = {
  priest: { radius: 57, speed: 29, pauseMin: 900, pauseMax: 2900, minWalk: 10 },
  marietta: { radius: 92, speed: 49, pauseMin: 250, pauseMax: 1350, minWalk: 18 },
  mio: { radius: 72, speed: 37, pauseMin: 1300, pauseMax: 3800, minWalk: 13 },
} satisfies Record<TownNpcId, { radius: number; speed: number; pauseMin: number; pauseMax: number; minWalk: number }>

export function preloadTownEvents(scene: Phaser.Scene): void {
  Object.entries(portraits).forEach(([id, url]) => scene.load.image('town-portrait-' + id, url))
  Object.entries(walkers).forEach(([id, data]) => scene.load.spritesheet('town-walker-' + id, data.url, { frameWidth: TOWN_NPC_FRAME_WIDTH, frameHeight: data.height }))
}
export function createTownEvents(scene: Phaser.Scene, area: TownAreaId, playerX: () => number, canOpen: () => boolean, lock: (open: boolean) => void): { openJournal: () => void; openSavePoint: () => void; openBoard: () => void } {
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
  const show = (name: string, message: string, portrait?: string, action?: { label: string; run: () => void; icon?: 'bed' }): void => {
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
  let board: ReturnType<typeof openQuestBoard> | undefined
  refreshers.push(() => board?.refresh())
  const openBoard = (): void => {
    if (!canOpen() || board) return
    lock(true)
    scene.scene.pause()
    board = openQuestBoard(scene, () => townQuestBoardEntries(content, state), () => {
      board = undefined
      if (active) { lock(false); scene.scene.resume() }
    })
  }
  const openSavePoint = (): void => {
    const accountId = currentProgressAccountId()
    if (!accountId) { show('旅の記録', 'セーブするにはログインしてください。'); return }
    const save = async (): Promise<void> => {
      if (saving || currentProgressAccountId() !== accountId) return
      saving = true
      show('旅の記録', 'セーブしています…')
      try {
        await syncStageProgress()
        if (currentProgressAccountId() !== accountId || !active) return
        if (getProgressSyncStatus().pending) throw new Error('未同期の記録があります。通信を確認して、もう一度お試しください。')
        const result = await requestPhpJson<{ ok: true; savedAt: string }>('stage/savepoint.php', { body: { expectedAccountId: accountId } })
        if (!active || !conversationOpen || currentProgressAccountId() !== accountId) return
        show('旅の記録', 'セーブしました。\n' + new Date(result.savedAt).toLocaleString('ja-JP') + '\n\n現在のコイン・所持品・育成・編成を保存しました。出撃・クリア時にも自動保存されます。')
      } catch (error) {
        if (active && conversationOpen && currentProgressAccountId() === accountId) show('旅の記録', 'セーブできませんでした。通信を確認して、もう一度お試しください。', undefined, { label: 'もう一度セーブする', icon: 'bed', run: () => { void save() } })
      } finally { saving = false }
    }
    show('旅の記録', '冒険の記録をセーブしますか？\nコイン・所持品・育成・編成を保存します。', undefined, { label: 'セーブする', icon: 'bed', run: () => { void save() } })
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
    const shadow = scene.add.ellipse(x, 570 * sy, 54 * sx, 12 * sy, 0x12202a, .3).setDepth(8)
    const texture = scene.textures.get('town-walker-' + npc.asset)
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
    if (!texture.has('standing')) {
      const bounds = standingBounds(texture.getSourceImage() as HTMLImageElement, walkers[npc.asset].height)
      texture.add('standing', 0, bounds.x, bounds.y, bounds.width, bounds.height)
    }
    const art = scene.add.sprite(x, 568 * sy, 'town-walker-' + npc.asset, 'standing').setOrigin(.5, 1).setDepth(9).setName('town-npc-' + npc.id)
    const baseScale = npc.height * Math.min(sx, sy) / art.height
    art.setScale(baseScale).setInteractive({ useHandCursor: true })
    const headY = 568 * sy - art.displayHeight
    const plate = scene.add.rectangle(0, 0, 1, 1, 0x142d35, .94).setStrokeStyle(1, 0xbab395, .8)
    const tip = scene.add.triangle(0, 0, 0, 0, 10 * sx, 0, 5 * sx, 5 * sy, 0x142d35, .94)
    const name = scene.add.text(0, -9 * sy, '', { ...font, fontSize: `${18 * sy}px`, fontStyle: 'bold', align: 'center', wordWrap: { width: 240 * sx, useAdvancedWrap: true } }).setOrigin(.5).setResolution(2)
    const label = scene.add.container(x, headY - 44 * sy, [plate, tip, name]).setDepth(12).setName('town-npc-label-' + npc.id).setVisible(false)
    let nearby = false
    const updateLabel = (): void => {
      const distance = Math.abs(playerX() - art.x)
      // 表示と非表示の距離をずらして、境目でのちらつきを防ぐ。
      nearby = distance <= (nearby ? 210 : 170) * sx * TOWN_ZOOM
      label.setVisible(nearby && !conversationOpen && canOpen())
      if (label.input) label.input.enabled = label.visible
    }
    // The sheets are ordered front, left, right, back, with three poses per row.
    const standing = texture.get('standing')
    const footOrigin = (standing.cutY - 2 * walkers[npc.asset].height + standing.cutHeight) / walkers[npc.asset].height
    const face = (direction: number, column = 1): void => {
      art.setFrame((direction < 0 ? 3 : 6) + column).setOrigin(.5, footOrigin)
    }
    face(Phaser.Math.Between(0, 1) ? 1 : -1)
    const town = getTownArea(area)
    const unit = sx * TOWN_ZOOM
    const pace = npcPatrols[npc.id]
    const min = Math.max(town.walkBounds?.min ?? 100, npc.x - pace.radius) * unit
    const max = Math.min(town.walkBounds?.max ?? town.width - 100, npc.x + pace.radius) * unit
    let destination = art.x
    let pause = Phaser.Math.Between(500, 1300)
    let walkDistance = 0
    let idleTime = 0
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const distancePerFrame = walkers[npc.asset].footReach * baseScale / 2
    const patrol = (_time: number, elapsed: number): void => {
      updateLabel()
      if (conversationOpen) return
      const delta = Math.min(elapsed, 50)
      if (pause > 0) {
        pause -= delta
        if (pause > 0) {
          idleTime += delta
          // Scale from the feet to keep the standing character on the same ground line.
          const breath = reducedMotion.matches ? 0 : .012 * (1 - Math.cos(idleTime * Math.PI / 880))
          art.setScale(baseScale, baseScale * (1 + breath))
          return
        }
        art.setScale(baseScale)
        // Sample any point in reach except the immediate area around the current position.
        const gap = pace.minWalk * unit
        const left = Math.max(0, art.x - gap - min)
        const right = Math.max(0, max - art.x - gap)
        const offset = Math.random() * (left + right)
        if (left + right === 0) {
          pause = pace.pauseMin
          return
        }
        destination = offset < left ? min + offset : art.x + gap + offset - left
      }
      const remaining = destination - art.x
      const direction = Math.sign(remaining)
      const step = pace.speed * unit * delta / 1000
      const previousX = art.x
      art.x = Math.abs(remaining) <= step ? destination : art.x + direction * step
      walkDistance += Math.abs(art.x - previousX)
      shadow.x = label.x = art.x
      if (art.x === destination) {
        if (direction !== 0) face(direction)
        pause = Phaser.Math.Between(pace.pauseMin, pace.pauseMax)
        walkDistance = 0
        idleTime = 0
      } else {
        const frames = direction < 0 ? townWalkFrames.left : townWalkFrames.right
        // Start at the passing pose and advance by distance to keep the planted foot steady.
        const phase = (2 + Math.floor(walkDistance / distancePerFrame)) % frames.length
        art.setFrame(frames[phase]).setOrigin(.5, footOrigin)
      }
    }
    scene.events.on(Phaser.Scenes.Events.UPDATE, patrol)
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, patrol))
    const startTalk = (pointer: Phaser.Input.Pointer): void => {
      if (pointer.getDistance() >= 10 || !canOpen()) return
      art.setScale(baseScale)
      face(playerX() < art.x ? -1 : 1)
      pause = 650
      idleTime = 0
      walkDistance = 0
      label.setVisible(false)
      talk(npc.id)
    }
    art.on('pointerup', startTalk)
    label.on('pointerup', startTalk)
    const refresh = (): void => {
      const status = npc.id === 'priest' ? state.restored ? '✓ ' : '! ' : npc.id === 'marietta' ? state.delivery ? '' : '! ' : state.delivery && !state.delivered ? '! ' : ''
      name.setText(status + npc.name)
      const height = name.height + 14 * sy
      const width = Math.max(112 * sx, name.width + 28 * sx)
      name.y = 0
      plate.setSize(width, height)
      tip.setPosition(0, height / 2 + 2 * sy)
      label.y = headY - height / 2 - 13 * sy
      label.setSize(width, height).setInteractive({ useHandCursor: true })
      updateLabel()
    }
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
  return { openJournal, openSavePoint, openBoard }
}
