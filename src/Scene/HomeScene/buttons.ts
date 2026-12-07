/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056
 * 氏名：斎藤永聖
 * ================================== */
import Phaser from 'phaser'
import { createImageButton } from '../../utils/ui/image-button'
import { getBodyTextStyle } from '../../utils/ui/styles'
import { smoothText } from '../../utils/ui/display-quality'
import { getMenuButtonDimensions } from '../../display/MenuButtonLayout'
import woodButton from '../../assets/ui/training_button_wood.png'

// ほかの画面で使っている共通部品は、そのまま再公開する。
export { createTextImageButton } from '../../utils/ui/buttons'

const HOME_BUTTON_TEXTURE = 'home-button-wood'

export function preloadHomeButtons(scene: Phaser.Scene): void {
  if (!scene.textures.exists(HOME_BUTTON_TEXTURE)) scene.load.image(HOME_BUTTON_TEXTURE, woodButton)
}

// 透明な余白を除き、ホームと街マップで同じ木目のボタンを使う。
function prepareHomeButtonTexture(scene: Phaser.Scene): void {
  const texture = scene.textures.get(HOME_BUTTON_TEXTURE)
  if (!texture.has('wood')) texture.add('wood', 0, 25, 122, 2122, 459)
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR)
}

export function createHomeButtonImage(
  scene: Phaser.Scene, x: number, y: number, width: number, height: number
): Phaser.GameObjects.Image {
  prepareHomeButtonTexture(scene)
  return scene.add.image(x, y, HOME_BUTTON_TEXTURE, 'wood').setDisplaySize(width, height)
}

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : ホームのメニューボタンを作り、タッチ・キーボード操作を接続する
 * ================================== */
export function createButton(
  scene: Phaser.Scene, x: number, y: number, width: number, label: string, onClick: () => void
): Phaser.GameObjects.Container {
  prepareHomeButtonTexture(scene)
  const dimensions = getMenuButtonDimensions(width, 54)
  const container = scene.add.container(x, y)
  const parts = createImageButton(scene, {
    parent: container, x: 0, y: 0, width: dimensions.width, height: dimensions.height,
    texture: HOME_BUTTON_TEXTURE, frame: 'wood', label,
    layoutId: `${scene.sys.settings.key}.${label}`, hitTarget: 'parent',
    textStyle: getBodyTextStyle(22 * dimensions.fontScale, {
      color: '#fff3d5', padding: { left: 2, right: 2, top: 4, bottom: 4 },
      shadow: { offsetX: 0, offsetY: 1, color: '#000000', blur: 2, fill: true },
    }),
    hoverTint: 0xffe4b5, trigger: 'pointerdown', onClick,
  })
  smoothText(parts.label)
  return container
}
