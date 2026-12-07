import Phaser from 'phaser'
import { getTextStyle } from '../../utils/ui'
import { keyboardAction } from '../../utils/ui/keyboard-action'

/** 会話枠の中で、触れている選択肢を矢印で示して離した時に決定する。 */
export function createSaveChoices(scene: Phaser.Scene, yes: () => void, no: () => void, allowed: () => boolean): Phaser.GameObjects.Container {
  const root = scene.add.container(scene.scale.width - 430, scene.scale.height - 85).setDepth(200).setName('story-town-choice')
  let selected = -1
  let pressed: number | null = null
  let committed = false
  const refreshers: (() => void)[] = []
  const select = (index: number): void => { selected = index; refreshers.forEach(refresh => refresh()) }
  const commit = (index: number): void => {
    if (committed || !allowed()) return
    committed = true
    buttons.forEach(button => button.disableInteractive())
    ;(index === 0 ? yes : no)()
  }
  const buttons = ['はい', 'いいえ'].map((label, index) => {
    const button = scene.add.container(index * 210, 0).setSize(180, 50).setName(index === 0 ? 'save-choice-yes' : 'save-choice-no').setInteractive({ useHandCursor: true })
    const face = scene.add.graphics()
    const arrow = scene.add.triangle(-62, 0, 0, 0, 0, 16, 11, 8, 0xffe2a6).setVisible(false)
    const text = scene.add.text(5, 0, label, getTextStyle(24, { color: '#ffffff' })).setOrigin(.5).setResolution(2)
    const refresh = (): void => {
      const active = selected === index
      arrow.setVisible(active)
      text.setColor(active ? '#ffe2a6' : '#ffffff')
      face.clear().fillStyle(0x658b80, active ? .42 : .08).fillRoundedRect(-90, -25, 180, 50, 4)
      face.lineStyle(active ? 2 : 1, active ? 0xffe2a6 : 0xc4d1ce, active ? .9 : .35).lineBetween(-76, 23, 76, 23)
    }
    refreshers.push(refresh)
    button.add([face, arrow, text])
    button.on('pointerover', () => { if (allowed() && !committed) select(index) })
    button.on('pointerdown', (pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation()
      if (!allowed() || committed) return
      pressed = pointer.id
      select(index)
    })
    button.on('pointerout', () => { pressed = null; select(-1) })
    button.on('pointerupoutside', () => { pressed = null; select(-1) })
    button.on('pointerup', (pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation()
      const ready = pressed === pointer.id && selected === index && pointer.getDistance() < 14
      pressed = null
      if (ready) commit(index)
    })
    keyboardAction(scene, button, label, () => { select(index); commit(index) }, allowed)
    root.add(button)
    return button
  })
  refreshers.forEach(refresh => refresh())
  const onKey = (event: KeyboardEvent): void => {
    if (!allowed() || committed) return
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      event.preventDefault(); select(event.code === 'ArrowLeft' ? 0 : 1)
    } else if ((event.code === 'Enter' || event.code === 'Space') && selected >= 0 && !event.repeat) {
      event.preventDefault(); commit(selected)
    }
  }
  scene.input.keyboard?.on('keydown', onKey)
  root.once(Phaser.GameObjects.Events.DESTROY, () => scene.input.keyboard?.off('keydown', onKey))
  return root
}
