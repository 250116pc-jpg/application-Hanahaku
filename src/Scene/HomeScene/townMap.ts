import { loadDisplaySettings } from '../../display/DisplaySettings'
import { registerGui, registerButton } from '../../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
import Phaser from 'phaser'
import { townAreas, type TownAreaId, type TownMapDestination } from './townAreas'

import townArt from '../../assets/ui/town-map/pixel-town-overview.png'
import homeArt from '../../assets/ui/town-map/pixel-home.png'
import gateArt from '../../assets/ui/town-map/pixel-gate.png'
import marketArt from '../../assets/ui/town-map/pixel-market.png'
import avenueArt from '../../assets/ui/town-map/pixel-avenue.png'
import plazaArt from '../../assets/ui/town-map/pixel-plaza.png'
import { trimFrame } from './village'
import { createHomeButtonImage, preloadHomeButtons } from './buttons'
import { smoothText } from '../../utils/ui/display-quality'
import { getMenuButtonDimensions } from '../../display/MenuButtonLayout'
import smallButtonArt from '../../assets/ui/story_button_wood_small.png'

const mapArt: Record<TownAreaId, string> = {
  atelier: homeArt,
  gate: gateArt,
  market: marketArt,
  avenue: avenueArt,
  plaza: plazaArt,
}
const areaLabelColors: Record<TownAreaId, string> = {
  atelier: '#69474b',
  plaza: '#3a5547',
  market: '#6b513a',
  avenue: '#3e5363',
  gate: '#514658',
}

const fontFamily = '"Yu Gothic", "Meiryo", sans-serif'

export function preloadTownMap(scene: Phaser.Scene): void {
  preloadHomeButtons(scene)
  if (!scene.textures.exists('town-map-close-wood')) scene.load.image('town-map-close-wood', smallButtonArt)
  if (!scene.textures.exists('town-map-overview')) scene.load.image('town-map-overview', townArt)
  for (const [area, url] of Object.entries(mapArt)) {
    const key = 'town-map-art-' + area
    if (!scene.textures.exists(key)) scene.load.image(key, url)
  }
}

export function createTownMap(
  scene: Phaser.Scene, current: TownAreaId,
  travel: (area: TownAreaId, destination: TownMapDestination) => void, onClose: () => void,
): () => void {
  const large = window.matchMedia('(pointer: coarse)').matches || loadDisplaySettings().menuButtonSize === 'large'
  const root = scene.add.container(0, 0).setScale(scene.scale.width / 1280, scene.scale.height / 720)
    .setScrollFactor(0).setDepth(1000)
  registerGui(scene, root)
  const add = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor>(object: T): T => {
    root.add(object)
    object.setScrollFactor(0)
    return object
  }
  const label = (x: number, y: number, value: string, size: number): Phaser.GameObjects.Text =>
    scene.add.text(x, y, value, { fontFamily, fontSize: size + 'px', color: '#243d30' }).setOrigin(.5).setScrollFactor(0)

  add(scene.add.rectangle(640, 360, 1280, 720, 0x172e24, .82)).setInteractive()
  add(scene.add.rectangle(640, 360, 1192, 672, 0x4a3426)).setStrokeStyle(2, 0xb9945c)
  scene.textures.get('town-map-overview').setFilter(Phaser.Textures.FilterMode.NEAREST)
  add(scene.add.image(640, 360, 'town-map-overview')).setDisplaySize(1172, 652)
  add(scene.add.rectangle(640, 360, 1160, 640, 0xe6e5cf, .91)).setStrokeStyle(1, 0x3e7250, .65)

  add(scene.add.rectangle(235, 69, 290, 51, 0xf2f8e8, .97)).setStrokeStyle(1, 0x61916a)
  add(label(235, 69, '花咲く街の地図', 26))
  // 閉じる操作には、ストーリー画面と同じ小型の木目画像を使う。
  const closeTexture = scene.textures.get('town-map-close-wood')
  if (!closeTexture.has('button')) closeTexture.add('button', 0, 297, 155, 1428, 451)
  closeTexture.setFilter(Phaser.Textures.FilterMode.LINEAR)
  const closeSize = getMenuButtonDimensions(120, 44, 60)
  const closeButton = add(scene.add.image(1125, 77, 'town-map-close-wood', 'button'))
    .setDisplaySize(closeSize.width, closeSize.height).setInteractive({ useHandCursor: true })
  const closeCaption = add(label(1125, 77, '閉じる ×', 18 * closeSize.fontScale))
    .setColor('#fff3d5').setFontStyle('bold')
  smoothText(closeCaption)
  closeButton.on('pointerover', () => closeButton.setTint(0xffe4b5))
  closeButton.on('pointerout', () => closeButton.clearTint())
  add(label(640, 666, '建物を選んで移動', 16)).setBackgroundColor('#f2f8e8').setPadding(12, 4)

  // Five explicit routes keep the three-way junctions clear without crossing roads.
  const road = add(scene.add.graphics())
  const routes: Array<[TownAreaId, TownAreaId, 'start' | 'end' | 'straight']> = [
    ['atelier', 'plaza', 'start'],
    ['plaza', 'market', 'start'],
    ['market', 'avenue', 'end'],
    ['plaza', 'avenue', 'straight'],
    ['avenue', 'gate', 'start'],
  ]
  const paths = routes.map(([from, to, bend]) => {
    const a = townAreas[from], b = townAreas[to]
    const start = new Phaser.Math.Vector2(a.mapX, a.mapY + 25)
    const end = new Phaser.Math.Vector2(b.mapX, b.mapY + 25)
    const control = bend === 'start' ? new Phaser.Math.Vector2(start.x, end.y)
      : bend === 'end' ? new Phaser.Math.Vector2(end.x, start.y)
      : new Phaser.Math.Vector2((start.x + end.x) / 2, (start.y + end.y) / 2)
    return new Phaser.Curves.QuadraticBezier(start, control, end).getPoints(40)
  })
  road.lineStyle(13, 0xa99a77, 1)
  paths.forEach(path => road.strokePoints(path, false))
  road.lineStyle(8, 0xe0d2ad, 1)
  paths.forEach(path => road.strokePoints(path, false))

  const landmarks: { id: TownAreaId; name: Phaser.GameObjects.Text; halo: Phaser.GameObjects.Ellipse }[] = []
  let selected: TownAreaId | null = null
  for (const area of Object.values(townAreas)) {
    const { mapX: x, mapY: y } = area
    const key = 'town-map-art-' + area.id
    trimFrame(scene, key, 'landmark', 24)
    const halo = add(scene.add.ellipse(x, y + 18, 190, 78, 0xe9d3a4, .78)).setStrokeStyle(2, 0xfff5d3).setVisible(false)
    const art = add(scene.add.image(x, y + 36, key, 'landmark')).setOrigin(.5, 1)
    art.setScale(Math.min(194 / art.width, 118 / art.height))
    const name = add(label(x, y + 53, area.name, 18)).setColor('#ffffff')
      .setBackgroundColor(areaLabelColors[area.id]).setPadding(10, 4)
    if (area.id === current) {
      add(label(x, y + 84, '● 現在地', 14)).setBackgroundColor('#284f38').setColor('#fffdf1').setPadding(7, 3)
    }
    landmarks.push({ id: area.id, name, halo })
    const hit = add(scene.add.zone(x, y, 198, 147)).setName('town-map-' + area.id)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => halo.setVisible(true))
    hit.on('pointerout', () => halo.setVisible(selected === area.id))
    hit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.getDistance() >= 10) return
      selected = selected === area.id ? null : area.id
      renderDestinations()
    })
  }

  const details = add(scene.add.container(0, 0))
  let closed = false
  const close = (): void => {
    if (closed) return
    closed = true
    root.destroy(true)
    onClose()
  }

  function renderDestinations(): void {
    for (const landmark of landmarks) {
      const active = landmark.id === selected
      landmark.halo.setVisible(active)
      landmark.name.setColor(active ? '#fff0ab' : '#ffffff')
    }
    root.bringToTop(details)
    details.removeAll(true)
    if (!selected) return

    const area = townAreas[selected]
    const width = large ? 300 : 252
    const rowHeight = large ? 68 : 54
    const height = 50 + area.mapDestinations.length * rowHeight
    const x = Phaser.Math.Clamp(area.mapX + (area.mapX < 640 ? 235 : -235), 70 + width / 2, 1210 - width / 2)
    const top = Phaser.Math.Clamp(area.mapY - height / 2, 103, 620 - height)
    details.add(scene.add.rectangle(x, top + height / 2, width, height, 0xf5faee)
      .setStrokeStyle(2, 0x416d4e).setScrollFactor(0).setInteractive())
    details.add(label(x, top + 22, area.name, large ? 24 : 20))
    for (const [index, destination] of area.mapDestinations.entries()) {
      const y = top + 50 + rowHeight / 2 + index * rowHeight
      const available = !destination.notice
      const row = createHomeButtonImage(scene, x, y, width - 24, rowHeight - 10)
        .setAlpha(available ? 1 : .45).setScrollFactor(0).setName('town-destination-' + index)
      details.add(row)
      const caption = label(x, y, available ? destination.label + ' ›' : destination.label + '（未実装）', large ? 23 : 19)
        .setColor('#fff3d5')
      smoothText(caption)
      details.add(caption)
      registerButton(scene, `HomeScene.destination-${area.id}-${index}`, [row, caption], { x, y })
      if (!available) continue
      row.setInteractive({ useHandCursor: true })
      row.on('pointerover', () => row.setTint(0xffe4b5))
      row.on('pointerout', () => row.clearTint())
      row.on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if (pointer.getDistance() >= 10) return
        close()
        travel(area.id, destination)
      })
    }
  }

  registerButton(scene, 'HomeScene.closeMap', [closeButton, closeCaption], { x: 1125, y: 77 })
  closeButton.on('pointerup', close)
  return close
}
