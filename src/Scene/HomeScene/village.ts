import { createFacilityPlate } from './facilityPlate'
import Phaser from 'phaser'
import { TOWN_ZOOM } from './townScale'
import { registerGui } from '../../utils/ui/layout'
import type { TownArea, VillageStop } from './townAreas'
import { createAtelierDoor, drawTownScenery } from './townScenery'

// 素材の透明な余白を除いたフレーム。元の画像ファイルは変更しない。
export function trimFrame(scene: Phaser.Scene, key: string, frame = 'building', alphaThreshold = 0): void {
  const texture = scene.textures.get(key)
  if (texture.has(frame)) return
  const source = texture.getSourceImage() as HTMLImageElement
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const context = canvas.getContext('2d')!
  context.drawImage(source, 0, 0)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  let left = canvas.width, top = canvas.height, right = 0, bottom = 0
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    if (pixels[(y * canvas.width + x) * 4 + 3] <= alphaThreshold) continue
    left = Math.min(left, x); right = Math.max(right, x)
    top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  texture.add(frame, 0, left, top, right - left + 1, bottom - top + 1)
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
}

export function createVillage(scene: Phaser.Scene, area: TownArea, select: (stop: VillageStop) => void, playerX: () => number) {
  const sx = scene.scale.width / 1280, sy = scene.scale.height / 720
  const world = scene.add.container(0, 558 * sy * (1 - TOWN_ZOOM))
    .setScale(sx * TOWN_ZOOM, sy * TOWN_ZOOM).setName('town-scenery')
  drawTownScenery(scene, world, area)
  if (area.id === 'atelier') {
    trimFrame(scene, 'town-bed')
    const bed = scene.add.image(560, 585, 'town-bed', 'building').setOrigin(.5, 1).setName('town-bed')
    bed.setScale(270 / bed.width)
    world.add(bed)
  }
  const openDoor = area.id === 'atelier' ? createAtelierDoor(scene, world) : undefined

  const proximity: Array<{ caption: Phaser.GameObjects.Container; x: number; nearby: boolean }> = []
  const addStop = (stop: VillageStop, name: string, y: number, height: number, showCaption=true): void => {
    const caption = showCaption ? createFacilityPlate(scene, stop.x, y, stop.label, stop.action === 'save' ? 'bed' : stop.prop === 'bookshelf' ? 'book' : stop.prop === 'workbench' ? 'party' : 'way', name + '-caption', () => select(stop)) : undefined
    if(caption){caption.setVisible(false).setAlpha(0);proximity.push({ caption, x: stop.x, nearby: false })}
    const hit = scene.add.zone(stop.x, 558 + (stop.action === 'save' ? 20 : 0) - height / 2, stop.width, height)
      .setName(name).setInteractive({ useHandCursor: true })
    const drawState = (caption?.getData('drawState') ?? (()=>{})) as (state: 'idle' | 'hover' | 'pressed') => void
    hit.on('pointerover', (pointer: Phaser.Input.Pointer) => drawState(pointer.isDown ? 'pressed' : 'hover'))
    hit.on('pointerdown', () => drawState('pressed'))
    hit.on('pointerout', () => drawState('idle'))
    hit.on('pointerupoutside', () => drawState('idle'))
    hit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      drawState('idle')
      if (pointer.getDistance() < 10) select(stop)
    })
    world.add(caption ? [caption,hit] : [hit])
  }

  for (const stop of area.stops) {
    const name = stop.action === 'save' ? 'town-facility-save' : stop.scene ? 'town-facility-' + stop.scene : 'town-landmark-hit-requests'
    addStop(stop, name, stop.action === 'save' ? 479 : area.id === 'atelier' ? 475 : 500, area.id === 'atelier' ? 112 : 150)
  }

  // 移動先は画面下の大きなボタンで案内する。出口上の看板は重ねない。
  for (const side of ['left', 'right', 'branch'] as const) {
    const exit = area.exits[side]
    if (!exit) continue
    const branch = side === 'branch'
    const gate = exit.scene === 'AreaSelectScene'
    const x = branch ? area.width / 2 : gate ? 1047
      : side === 'left' ? 160 : area.walkBounds?.max ?? area.width - 220
    const door = branch || gate || area.walkBounds ? x : side === 'left' ? 60 : area.width - 60
    const label = side === 'left' ? '← ' + exit.label : branch ? '↑ ' + exit.label : exit.label + ' →'
    addStop({ ...exit, x, door, key: '', label, width: branch || gate ? 220 : 140 },
      'town-landmark-hit-' + (exit.area ?? exit.scene), branch ? 443 : 497, branch || gate ? 150 : 112, false)
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const updateCaptions = (_time: number, delta: number): void => {
    const x = playerX() / (sx * TOWN_ZOOM)
    for (const entry of proximity) {
      // 入る距離と離れる距離を分け、歩行中の境目で点滅させない。
      entry.nearby = Math.abs(x - entry.x) <= (entry.nearby ? 210 : 170)
      const target = entry.nearby ? 1 : 0
      const alpha = reducedMotion.matches ? target : Phaser.Math.Linear(entry.caption.alpha, target, 1 - Math.exp(-Math.min(delta, 1000) / 90))
      entry.caption.setAlpha(Math.abs(alpha - target) < .02 ? target : alpha).setVisible(entry.nearby || alpha > .02)
      if (entry.caption.input) entry.caption.input.enabled = entry.nearby
    }
  }
  updateCaptions(0, 1000)
  scene.events.on(Phaser.Scenes.Events.UPDATE, updateCaptions)
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, updateCaptions))

  const hud = scene.add.container(0, 0).setScale(sx, sy).setScrollFactor(0).setDepth(30)
  registerGui(scene, hud)
  const status = scene.add.text(640, 668, '', {
    fontFamily: 'sans-serif', fontSize: '17px', color: '#f6e8c6',
  }).setOrigin(.5).setVisible(false)
  hud.add(status)
  return { status, openDoor }
}

// 手動では見渡さず、移動中だけ主人公を追う。
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 村の表示範囲とスクロール操作を設定する
 * ================================== */
export function setupVillageScroll(scene: Phaser.Scene, player: Phaser.GameObjects.Sprite, travelling: () => boolean, worldWidth: number, blocked: () => boolean): void {
  const camera = scene.cameras.main
  const sx = scene.scale.width / 1280 * TOWN_ZOOM
  camera.setBounds(0, 0, worldWidth * sx, scene.scale.height)
  const clamp = (x: number): number => Phaser.Math.Clamp(x, 0, worldWidth * sx - scene.scale.width)
  camera.scrollX = clamp(player.x - scene.scale.width / 2)
  const update = (): void => {
    if (!blocked() && travelling()) camera.scrollX = clamp(Phaser.Math.Linear(camera.scrollX, player.x - scene.scale.width / 2, .12))
  }
  scene.events.on(Phaser.Scenes.Events.UPDATE, update)
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, update)
  })
}
