import townPaving from '../../assets/stage/town/limestone-paving.png'
import { TOWN_ZOOM } from './townScale'
import { registerGui } from '../../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
import Phaser from 'phaser'
import house1 from '../../assets/stage/MedievalHousesFree/MedievalHousesFree/House_1.png'
import house2 from '../../assets/stage/MedievalHousesFree/MedievalHousesFree/House_2.png'
import tavern from '../../assets/stage/MedievalShopsFree/MedievalShopsFree/Tavern.png'
import props from '../../assets/stage/Cainos/Pixel Art Platformer - Village Props/Texture/TX Village Props.png'
import type { TownArea, VillageStop } from './townAreas'
import { prepareTownProps, drawTownGround, drawTownFeature, drawInteractiveProp } from './townScenery'

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 村の表示部品を定義する
 * ================================== */
export const villageAssets = { 'home-house1': house1, 'home-house2': house2, 'home-tavern': tavern, 'home-props': props, 'town-paving': townPaving }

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

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 村の画像と施設を配置する
 * ================================== */
export function createVillage(scene: Phaser.Scene, area: TownArea, select: (stop: VillageStop) => void): Phaser.GameObjects.Text {
  const sx = scene.scale.width / 1280, sy = scene.scale.height / 720
  const world = scene.add.container(0, 558 * sy * (1 - TOWN_ZOOM)).setScale(sx * TOWN_ZOOM, sy * TOWN_ZOOM).setName('town-scenery')
  prepareTownProps(scene)
  drawTownFeature(scene, world, area)
  drawTownGround(scene, world, area)
  const textStyle = { fontFamily: 'sans-serif', fontSize: '22px', color: '#fff4d5', stroke: '#382a23', strokeThickness: 3 }
  const exitStops: VillageStop[] = Object.entries(area.exits).map(([side, exit]) => ({
    x: side === 'branch' ? area.width / 2 : side === 'left' ? 92 : area.walkBounds ? area.walkBounds.max - 20 : area.width - 92,
    door: side === 'branch' ? area.width / 2 : side === 'left' ? 60 : area.width - 60,
    key: '', label: (side === 'left' ? '← ' : '') + exit.label + (side === 'right' ? ' →' : side === 'branch' ? ' ↑' : ''),
    width: side === 'branch' ? 220 : 160, area: exit.area, scene: exit.scene,
  }))
  const caption = (x: number, y: number, value: string): Phaser.GameObjects.Text => {
    const text = scene.add.text(x, y, value, {
      fontFamily: '"Yu Gothic", sans-serif', fontSize: '17px', color: '#f1e8ce',
      stroke: '#302d25', strokeThickness: 3, shadow: { offsetY: 2, color: '#211d17', blur: 2, fill: true },
    }).setOrigin(.5, 1)
    world.add(text)
    return text
  }
  const wire = (hit: Phaser.GameObjects.GameObject, stop: VillageStop): void => {
    hit.setInteractive({ useHandCursor: true })
    hit.on('pointerup', (pointer: Phaser.Input.Pointer) => { if (pointer.getDistance() < 10) select(stop) })
  }
  for (const stop of [...area.stops, ...exitStops]) {
    if (stop.key) {
      trimFrame(scene, stop.key)
      const art = scene.add.image(stop.x, 558, stop.key, 'building').setOrigin(.5, 1)
        .setName('town-building-' + stop.scene)
      const buildingTint = stop.scene === 'ShopScene' ? 0xf0debe : 0xffffff
      art.setScale(stop.width / art.width).setTint(buildingTint)
      world.add(art)
      wire(art, stop)
      art.on('pointerover', () => art.setTint(0xffe5aa))
      art.on('pointerout', () => art.setTint(buildingTint))
      // A quiet entrance label replaces the freestanding billboard.
      const name = caption(stop.door, 444, stop.label)
      wire(name, stop)
    } else if (stop.prop) {
      drawInteractiveProp(scene, world, stop)
      const zone = scene.add.zone(stop.x, 520, 116, 92)
      world.add(zone)
      wire(zone, stop)
      const name = caption(stop.x, 482, stop.label)
      wire(name, stop)
    } else if (stop.notice) {
      const board = scene.add.image(stop.x, 558, 'home-props', 'noticeboard').setOrigin(.5, 1).setScale(1.55)
      const papers = scene.add.image(stop.x, 506, 'home-props', 'papers').setScale(.65)
      world.add([board, papers])
      wire(board, stop)
      const name = caption(stop.x, 453, stop.label)
      wire(name, stop)
    } else {
      const sign = scene.add.image(stop.x, 558, 'home-props', 'signpost').setOrigin(.5, 1).setScale(1.5)
        .setName('town-waypost')
      world.add(sign)
      const hit = scene.add.zone(stop.x, 519, 98, 92)
      world.add(hit)
      wire(hit, stop)
      const name = caption(stop.x, 477, stop.label)
      wire(name, stop)
      hit.on('pointerover', () => sign.setTint(0xffe5b8))
      hit.on('pointerout', () => sign.clearTint())
    }
  }
  const hud = scene.add.container(0, 0).setScale(sx, sy).setScrollFactor(0).setDepth(30)
  registerGui(scene, hud)
  hud.add(scene.add.text(32, 28, area.name, { ...textStyle, fontSize: '26px' }))
  hud.add(scene.add.text(34, 66, area.description, { fontFamily: 'sans-serif', fontSize: '17px', color: '#fff4d5', stroke: '#382a23', strokeThickness: 3 }))
  const status = scene.add.text(640, 668, '', {
    fontFamily: 'sans-serif', fontSize: '17px', color: '#f6e8c6',
  }).setOrigin(.5).setVisible(false)
  hud.add(status)
  return status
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
