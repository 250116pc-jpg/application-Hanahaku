/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
import Phaser from 'phaser'
import type { TownArea, VillageStop } from './townAreas'

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 受け渡すデータの型と共通設定を定義する
 * ================================== */
type World = Phaser.GameObjects.Container
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 町の景観用の矩形を描く
 * ================================== */
function rect(scene: Phaser.Scene, world: World, x: number, y: number, w: number, h: number, color: number, alpha = 1): Phaser.GameObjects.Rectangle {
  const object = scene.add.rectangle(x, y, w, h, color, alpha)
  world.add(object)
  return object
}
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 指定した小物画像を町へ配置する
 * ================================== */
export function addTownProp(scene: Phaser.Scene, world: World, frame: string, x: number, y: number, scale = 3): void {
  world.add(scene.add.image(x, y, 'home-props', frame).setOrigin(.5, 1).setScale(scale))
}
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 町の小物画像を切り出して利用できるようにする
 * ================================== */
export function prepareTownProps(scene: Phaser.Scene): void {
  const texture = scene.textures.get('home-props')
  const frames: [string, number, number, number, number][] = [
    ['table', 314, 168, 78, 58], ['bench', 451, 88, 89, 42],
    ['flowers', 870, 257, 90, 66], ['barrel', 194, 28, 29, 38], ['tree', 840, 447, 143, 164],
    ['market', 386, 318, 94, 100],
    ['signpost', 480, 18, 35, 48], ['noticeboard', 188, 163, 70, 62],
    ['papers', 260, 165, 27, 49],
  ]
  frames.forEach(([name, x, y, w, h]) => { if (!texture.has(name)) texture.add(name, 0, x, y, w, h) })
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
}
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 町の地面・道・植え込みを描く
 * ================================== */
export function drawTownGround(scene: Phaser.Scene, world: World, area: TownArea): void {
  const indoor = area.id === 'atelier'
  rect(scene, world, area.width / 2, 640, indoor ? 900 : area.width, 164, indoor ? 0x584033 : 0x514f45)
  if (indoor) {
    for (let y = 574; y < 720; y += 32) {
      rect(scene, world, 640, y, 900, 2, 0x38291f)
      for (let x = 190 + (y % 64 ? 0 : 90); x < 1090; x += 180) rect(scene, world, x, y + 16, 2, 30, 0x38291f)
    }
  } else {
    const paving = scene.add.tileSprite(0, 558, area.width, 164, 'town-paving').setOrigin(0)
      .setTileScale(.18, .13)
    paving.setTint(area.id === 'gate' ? 0xa7afba : area.id === 'avenue' ? 0xc1c6b2 : 0xe0d6bf)
    world.add(paving)
    rect(scene, world, area.width / 2, 559, area.width, 3, 0x514b3b, .75)
    rect(scene, world, area.width / 2, 563, area.width, 3, 0xd1c8ac, .4)
    for (let i = 0; i < 8; i++) rect(scene, world, area.width / 2, 636 + i * 12, area.width, 12, 0x272923, .04 + i * .018)

  }
}
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : エリアに応じた建物や景観を描く
 * ================================== */
export function drawTownFeature(scene: Phaser.Scene, world: World, area: TownArea): void {
  if (area.id === 'atelier') {
    rect(scene, world, 640, 360, 1280, 720, 0x28251f)
    rect(scene, world, 640, 378, 900, 360, 0x9e8768)
    rect(scene, world, 640, 198, 924, 20, 0x69503a)
    // Timber framing and a modest window give the room a readable human scale.
    for (const x of [198, 570, 1082]) rect(scene, world, x, 378, 16, 360, 0x69503a)
    rect(scene, world, 640, 332, 900, 13, 0x69503a)
    rect(scene, world, 640, 546, 900, 24, 0x76593e)
    rect(scene, world, 790, 402, 130, 108, 0x4c4233)
    rect(scene, world, 790, 402, 112, 90, 0x849b96)
    rect(scene, world, 790, 402, 6, 90, 0x65513e)
    rect(scene, world, 790, 402, 112, 6, 0x65513e)
    rect(scene, world, 790, 460, 144, 9, 0x66503a)
    addTownProp(scene, world, 'barrel', 955, 558, 1.2)
  } else if (area.id === 'plaza') {
    addTownProp(scene, world, 'tree', 960, 558, 2.2)
    addTownProp(scene, world, 'bench', 800, 558, 1.25)
    addTownProp(scene, world, 'flowers', 710, 558, 1.0)
  } else if (area.id === 'market') {
    addTownProp(scene, world, 'market', 720, 558, 1.6)
    addTownProp(scene, world, 'barrel', 1360, 558, 1.2)
    addTownProp(scene, world, 'flowers', 790, 558, .85)
  } else if (area.id === 'avenue') {
    addTownProp(scene, world, 'tree', 870, 558, 2.2)
    addTownProp(scene, world, 'bench', 460, 558, 1.25)
    addTownProp(scene, world, 'flowers', 730, 558, 1.0)
  } else {
    addTownProp(scene, world, 'tree', 390, 558, 2.2)
  }
}
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : タッチで選べる施設・出入口を配置する
 * ================================== */
export function drawInteractiveProp(scene: Phaser.Scene, world: World, stop: VillageStop): void {
  addTownProp(scene, world, 'table', stop.x, 558, 1.05)
  if (stop.prop === 'bookshelf') {
    // Small bound volumes on the reading desk, scaled to the player's hands.
    for (let i = 0; i < 4; i++) {
      rect(scene, world, stop.x - 17 + i * 10, 504, 8, 18 + i % 2 * 4, [0x675446, 0x516657, 0x6d5360, 0x756b48][i])
      rect(scene, world, stop.x - 17 + i * 10, 501, 6, 2, 0xc7b58b)
    }
  }
}
