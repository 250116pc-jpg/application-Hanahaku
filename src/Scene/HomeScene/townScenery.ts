import Phaser from 'phaser'
import { playUiSe } from '../../audio/BgmManager'
import atelier from '../../assets/stage/town/town-atelier.png'
import plaza from '../../assets/stage/town/town-plaza.png'
import market from '../../assets/stage/town/town-market.png'
import avenue from '../../assets/stage/town/avenue-promenade.png'
import gate from '../../assets/stage/town/town-gate.png'
import type { TownArea } from './townAreas'

export const townSceneryAssets = { atelier, plaza, market, avenue, gate }

export function drawTownScenery(scene: Phaser.Scene, world: Phaser.GameObjects.Container, area: TownArea): void {
  const key = 'town-scenery-' + area.id
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST)
  world.add(scene.add.image(0, -2, key, '__BASE').setOrigin(0).setDisplaySize(area.width, 720))
}

export function createAtelierDoor(scene: Phaser.Scene, world: Phaser.GameObjects.Container): (onOpen: () => void) => void {
  const interior = scene.textures.get('town-scenery-atelier')
  const plaza = scene.textures.get('town-scenery-plaza')
  // The animated leaf is cut from the painted door, inside its fixed timber frame.
  const leafFrame = 'door-leaf'
  const viewFrame = 'door-view'
  const x = 618, y = 242, width = 56, height = 93
  if (!interior.has(leafFrame)) interior.add(leafFrame, 0, x, y, width, height)
  if (!plaza.has(viewFrame)) plaza.add(viewFrame, 0, 310, 212, width * 2, height * 2)
  plaza.setFilter(Phaser.Textures.FilterMode.NEAREST)
  const pixelScale = 720 / 432
  const left = x * pixelScale
  const top = y * pixelScale - 2
  const w = width * pixelScale, h = height * pixelScale
  const outside = scene.add.image(left, top, 'town-scenery-plaza', viewFrame)
    .setOrigin(0).setDisplaySize(w, h).setName('atelier-door-view').setVisible(false)
  const leaf = scene.add.image(left, top, 'town-scenery-atelier', leafFrame)
    .setOrigin(0).setDisplaySize(w, h).setName('atelier-door-leaf').setVisible(false)
  world.add([outside, leaf])

  return (onOpen): void => {
    playUiSe(scene, 'house-door-open', .65)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onOpen()
      return
    }
    const caption = world.getByName('town-landmark-hit-plaza-caption') as Phaser.GameObjects.Text | null
    caption?.setVisible(false)
    outside.setVisible(true)
    leaf.setVisible(true)
    scene.tweens.add({
      targets: leaf,
      scaleX: pixelScale * .13,
      duration: 380,
      ease: 'Sine.InOut',
      onComplete: () => { scene.time.delayedCall(105, onOpen) },
    })
  }
}
