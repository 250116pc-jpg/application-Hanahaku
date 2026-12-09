import { loadDisplaySettings } from '../../display/DisplaySettings'
import { registerGui, registerButton } from '../../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
import Phaser from 'phaser'
import { townAreas, type TownAreaId, type TownMapDestination } from './townAreas'

import townArt from '../../assets/ui/town-map/town-map-parchment.png'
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

// 地図上の配置だけを調整し、町の移動先や座標のデータは変更しない。
const MAP_OFFSET_Y = 55
const LANDMARK_SIZE = { width: 224, height: 136 }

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
    .setScrollFactor(0).setDepth(1000).setName('home-town-map')
  registerGui(scene, root)
  const add = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor>(object: T): T => {
    root.add(object)
    object.setScrollFactor(0)
    return object
  }
  const label = (x: number, y: number, value: string, size: number): Phaser.GameObjects.Text =>
    smoothText(scene.add.text(x, y, value, { fontFamily, fontSize: size + 'px', color: '#31483d' }).setOrigin(.5).setScrollFactor(0))

  /* 白に近い紙の地図を重ね、金色の枠と見出しで他の画面に合わせる。
   * 背景だけを滑らかにし、建物のドット絵はそのまま使う。
   */
  add(scene.add.rectangle(640, 360, 1280, 720, 0x30261a, .68)).setInteractive()
  const paperShadow = add(scene.add.graphics())
  paperShadow.fillStyle(0x291b12, .3).fillRoundedRect(51, 32, 1192, 672, 10)
  add(scene.add.rectangle(640, 360, 1196, 676, 0xe9d8b7)).setStrokeStyle(2, 0xad8142)
  scene.textures.get('town-map-overview').setFilter(Phaser.Textures.FilterMode.LINEAR)
  add(scene.add.image(640, 360, 'town-map-overview')).setDisplaySize(1192, 672)
  add(label(220, 85, '花咲く街の地図', 29)).setFontFamily('"Yu Mincho", "Hiragino Mincho ProN", serif').setFontStyle('bold')
  const ornament = add(scene.add.graphics())
  ornament.lineStyle(1, 0xbd9a5b, .75).lineBetween(106, 116, 1180, 116)
  ornament.fillStyle(0xb99352).fillTriangle(636, 116, 640, 112, 644, 116).fillTriangle(636, 116, 640, 120, 644, 116)
  // 閉じる操作には、ストーリー画面と同じ小型の木目画像を使う。
  const closeTexture = scene.textures.get('town-map-close-wood')
  if (!closeTexture.has('button')) closeTexture.add('button', 0, 297, 155, 1428, 451)
  closeTexture.setFilter(Phaser.Textures.FilterMode.LINEAR)
  const closeSize = getMenuButtonDimensions(large ? 146 : 132, large ? 54 : 46, 60)
  const closeButton = add(scene.add.image(1125, 77, 'town-map-close-wood', 'button'))
    .setDisplaySize(closeSize.width, closeSize.height).setInteractive({ useHandCursor: true }).setName('town-map-close')
  const closeCaption = add(label(1125, 77, '閉じる ×', 19 * closeSize.fontScale))
    .setColor('#fff3d5').setFontStyle('bold')
  smoothText(closeCaption)
  closeButton.on('pointerover', () => closeButton.setTint(0xffe4b5))
  closeButton.on('pointerout', () => closeButton.clearTint())
  add(label(640, 643, '建物を選んで移動', 16)).setColor('#796a51')
  add(scene.add.circle(112, 643, 7, 0xe7efd8)).setStrokeStyle(2, 0x548065)
  add(label(161, 643, '現在地', 15)).setColor('#536e57')
  add(scene.add.circle(232, 643, 7, 0xffedb9)).setStrokeStyle(2, 0xb28a48)
  add(label(281, 643, '選択中', 15)).setColor('#82643a')
  /* 方位マークは閉じるボタンの下へ置き、城門との間に余白を取る。
   * 親コンテナの座標を変えると、図形とNの文字をまとめて移動できる。
   */
  const compass = add(scene.add.container(1125, 190)).setName('town-map-compass')
  const compassArt = scene.add.graphics().setScrollFactor(0)
  compassArt.lineStyle(1, 0xb49b6c, .7).strokeCircle(0, 0, 26)
  compassArt.lineBetween(0, -28, 0, 28).lineBetween(-28, 0, 28, 0)
  compassArt.fillStyle(0xa58047).fillTriangle(0, -23, -7, 0, 7, 0)
  compassArt.fillStyle(0xf4e6c8).fillTriangle(0, 23, -7, 0, 7, 0)
  compass.add([compassArt, label(0, -43, 'N', 15).setColor('#8b724b')])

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
    const start = new Phaser.Math.Vector2(a.mapX, a.mapY + MAP_OFFSET_Y + 25)
    const end = new Phaser.Math.Vector2(b.mapX, b.mapY + MAP_OFFSET_Y + 25)
    const control = bend === 'start' ? new Phaser.Math.Vector2(start.x, end.y)
      : bend === 'end' ? new Phaser.Math.Vector2(end.x, start.y)
      : new Phaser.Math.Vector2((start.x + end.x) / 2, (start.y + end.y) / 2)
    return new Phaser.Curves.QuadraticBezier(start, control, end).getPoints(40)
  })
  road.lineStyle(15, 0xc9b48d, .85)
  paths.forEach(path => road.strokePoints(path, false))
  road.lineStyle(10, 0xfff6df, 1)
  paths.forEach(path => road.strokePoints(path, false))

  road.lineStyle(1.5, 0xae9465, .65)
  for (const path of paths) for (let index = 0; index < path.length - 1; index += 4) road.strokePoints(path.slice(index, index + 2), false)

  const landmarks: { id: TownAreaId; name: Phaser.GameObjects.Text; plate: Phaser.GameObjects.Rectangle; halo: Phaser.GameObjects.Ellipse }[] = []
  let selected: TownAreaId | null = null
  for (const area of Object.values(townAreas)) {
    const x = area.mapX, y = area.mapY + MAP_OFFSET_Y
    const key = 'town-map-art-' + area.id
    trimFrame(scene, key, 'landmark', 24)
    if (area.id === current) add(scene.add.ellipse(x, y + 32, 218, 82, 0xe1ecd4, .65)).setStrokeStyle(2, 0x6b926f, .8)
    const halo = add(scene.add.ellipse(x, y + 32, 222, 84, 0xffe2a1, .6)).setStrokeStyle(2, 0xcba052).setVisible(false)
    const art = add(scene.add.image(x, y + 36, key, 'landmark')).setOrigin(.5, 1)
    art.setScale(Math.min(LANDMARK_SIZE.width / art.width, LANDMARK_SIZE.height / art.height))
    const name = label(x, y + 65, area.name, 20).setColor(areaLabelColors[area.id]).setFontStyle('bold').setPadding(12, 5)
    const plate = add(scene.add.rectangle(x, y + 65, Math.max(88, name.width), name.height, 0xfffaf0, .95)).setStrokeStyle(1, 0xcbb17c)
    add(name)
    if (area.id === current) {
      add(label(x, y + 103, '現在地', 15)).setBackgroundColor('#e8f0de').setColor('#3f6a4d').setPadding(12, 3).setName('town-map-current-location')
    }
    landmarks.push({ id: area.id, name, plate, halo })
    const hit = add(scene.add.zone(x, y + 4, 236, 208)).setName('town-map-' + area.id)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => halo.setVisible(true))
    hit.on('pointerout', () => halo.setVisible(selected === area.id))
    hit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.getDistance() >= 10) return
      selected = selected === area.id ? null : area.id
      renderDestinations()
    })
  }

  const details = add(scene.add.container(0, 0)).setName('town-map-selection')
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
      landmark.name.setColor(active ? '#80561f' : areaLabelColors[landmark.id])
      landmark.plate.setFillStyle(active ? 0xffefcc : 0xfffaf0, .95).setStrokeStyle(active ? 2 : 1, active ? 0xb88a42 : 0xcbb17c)
    }
    root.bringToTop(details)
    details.removeAll(true)
    if (!selected) return

    const area = townAreas[selected]
    const width = large ? 324 : 288
    const rowHeight = large ? 76 : 64
    const height = 76 + area.mapDestinations.length * rowHeight
    const x = Phaser.Math.Clamp(area.mapX + (area.mapX < 640 ? 260 : -260), 70 + width / 2, 1210 - width / 2)
    const top = Phaser.Math.Clamp(area.mapY + MAP_OFFSET_Y - height / 2, 125, 615 - height)
    details.add(scene.add.rectangle(x + 4, top + height / 2 + 5, width, height, 0x5c4028, .18).setScrollFactor(0))
    details.add(scene.add.rectangle(x, top + height / 2, width, height, 0xfff9eb, .99)
      .setStrokeStyle(2, 0xb78c45).setScrollFactor(0).setInteractive())
    details.add(label(x, top + 28, area.name, large ? 26 : 23).setFontStyle('bold'))
    details.add(scene.add.rectangle(x, top + 52, width - 36, 1, 0xd2b078).setScrollFactor(0))
    for (const [index, destination] of area.mapDestinations.entries()) {
      const y = top + 64 + rowHeight / 2 + index * rowHeight
      const available = !destination.notice
      const row = createHomeButtonImage(scene, x, y, width - 32, rowHeight - 12)
        .setAlpha(available ? 1 : .45).setScrollFactor(0).setName('town-destination-' + index)
      details.add(row)
      const caption = label(x, y, available ? destination.label + ' ›' : destination.label + '（未実装）', large ? 24 : 21)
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
