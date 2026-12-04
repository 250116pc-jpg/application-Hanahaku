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

export function createVillage(scene: Phaser.Scene, area: TownArea, select: (stop: VillageStop) => void) {
  const sx = scene.scale.width / 1280, sy = scene.scale.height / 720
  const world = scene.add.container(0, 558 * sy * (1 - TOWN_ZOOM))
    .setScale(sx * TOWN_ZOOM, sy * TOWN_ZOOM).setName('town-scenery')
  drawTownScenery(scene, world, area)
  const openDoor = area.id === 'atelier' ? createAtelierDoor(scene, world) : undefined

  const addStop = (stop: VillageStop, name: string, y: number, height: number): void => {
    const caption = scene.add.text(stop.x, y, stop.label, {
      fontFamily: '"Yu Gothic", sans-serif', fontSize: '14px', fontStyle: 'bold',
      color: '#fff4db', backgroundColor: '#33282ad9', padding: { x: 8, y: 4 },
    }).setOrigin(.5).setName(name + '-caption')
    const hit = scene.add.zone(stop.x, 558 - height / 2, stop.width, height)
      .setName(name).setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => caption.setColor('#ffd58b'))
    hit.on('pointerout', () => caption.setColor('#fff4db'))
    hit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.getDistance() < 10) select(stop)
    })
    world.add([caption, hit])
  }

  for (const stop of area.stops) {
    const name = stop.scene ? 'town-facility-' + stop.scene : 'town-landmark-hit-requests'
    addStop(stop, name, area.id === 'atelier' ? 475 : 500, area.id === 'atelier' ? 112 : 150)
  }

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
      'town-landmark-hit-' + (exit.area ?? exit.scene), branch ? 443 : 497, branch || gate ? 150 : 112)
  }

  const hud = scene.add.container(0, 0).setScale(sx, sy).setScrollFactor(0).setDepth(30)
  registerGui(scene, hud)
  const status = scene.add.text(640, 668, '', {
    fontFamily: 'sans-serif', fontSize: '17px', color: '#f6e8c6',
  }).setOrigin(.5).setVisible(false)
  hud.add(status)
  return { status, openDoor }
}

// スワイプとホイールで見渡し、移動中だけ主人公を追う。
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 村の表示範囲とスクロール操作を設定する
 * ================================== */
export function setupVillageScroll(scene: Phaser.Scene, player: Phaser.GameObjects.Sprite, travelling: () => boolean, worldWidth: number, blocked: () => boolean, manualInputBlocked: () => boolean = () => false): void {
  const camera = scene.cameras.main
  const sx = scene.scale.width / 1280 * TOWN_ZOOM
  camera.setBounds(0, 0, worldWidth * sx, scene.scale.height)
  const clamp = (x: number): number => Phaser.Math.Clamp(x, 0, worldWidth * sx - scene.scale.width)
  camera.scrollX = clamp(player.x - scene.scale.width / 2)
  let startScroll = camera.scrollX
  const down = (): void => { startScroll = camera.scrollX }
  const move = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.isDown && !blocked() && !manualInputBlocked() && !travelling() && pointer.getDistance() >= 10) {
      camera.scrollX = clamp(startScroll + pointer.downX - pointer.x)
    }
  }
  const wheel = (_pointer: Phaser.Input.Pointer, _objects: Phaser.GameObjects.GameObject[], dx: number, dy: number): void => {
    if (!blocked() && !manualInputBlocked() && !travelling()) camera.scrollX = clamp(camera.scrollX + (dx || dy))
  }
  const update = (): void => {
    if (!blocked() && travelling()) camera.scrollX = clamp(Phaser.Math.Linear(camera.scrollX, player.x - scene.scale.width / 2, .12))
  }
  scene.input.on('pointerdown', down)
  scene.input.on('pointermove', move)
  scene.input.on('wheel', wheel)
  scene.events.on(Phaser.Scenes.Events.UPDATE, update)
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.input.off('pointerdown', down)
    scene.input.off('pointermove', move)
    scene.input.off('wheel', wheel)
    scene.events.off(Phaser.Scenes.Events.UPDATE, update)
  })
}
