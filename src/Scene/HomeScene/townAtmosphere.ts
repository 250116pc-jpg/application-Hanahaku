import Phaser from 'phaser'
import type { TownAreaId } from './townAreas'
import { TOWN_ZOOM } from './townScale'

const atmospheres = {
  atelier: { color: 0xffdc9b, count: 15, wind: 5, rise: 10, opacity: .55 },
  plaza: { color: 0xffefae, count: 26, wind: 22, rise: 8, opacity: .65 },
  market: { color: 0xffc874, count: 23, wind: 14, rise: 7, opacity: .62 },
  avenue: { color: 0xfff6cc, count: 30, wind: 87, rise: 12, opacity: .62 },
  gate: { color: 0x9eeaff, count: 24, wind: 10, rise: 18, opacity: .72 },
} satisfies Record<TownAreaId, { color: number; count: number; wind: number; rise: number; opacity: number }>

export function createTownAtmosphere(scene: Phaser.Scene, area: TownAreaId): void {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const { color, count, wind, rise, opacity } = atmospheres[area]
  const light = scene.add.graphics().setScrollFactor(0).setDepth(8).setName('town-atmosphere')
  light.setScale(scene.scale.width / 1280, scene.scale.height / 720)
  const motes = Array.from({ length: count }, () => ({
    x: Phaser.Math.Between(0, 1280),
    y: Phaser.Math.Between(0, 310),
    size: Phaser.Math.FloatBetween(1.1, 3),
    phase: Phaser.Math.FloatBetween(0, Math.PI * 2),
    speed: Phaser.Math.FloatBetween(.65, 1.4),
  }))
  let time = 0
  const draw = (_time: number, delta: number): void => {
    light.clear()
    if (motion.matches) return
    time += delta / 1000
    for (const mote of motes) {
      const angle = time * mote.speed + mote.phase
      const x = area === 'atelier'
        ? 790 * TOWN_ZOOM + (mote.x - 640) * .15 - scene.cameras.main.scrollX / light.scaleX + Math.sin(angle) * 12
        : Phaser.Math.Wrap(mote.x + time * wind * mote.speed + Math.sin(angle) * 12, -25, 1305)
      const y = 275 + Phaser.Math.Wrap(mote.y - time * rise * mote.speed, 0, 310)
      const alpha = (.5 + Math.sin(angle) * .5) * opacity
      light.fillStyle(color, alpha * .18).fillCircle(x, y, mote.size * 2.6)
      light.fillStyle(color, alpha).fillCircle(x, y, mote.size)
      if (area === 'avenue') light.lineStyle(1, color, alpha * .52).lineBetween(x - 18 * mote.speed, y + 2, x, y)
    }
  }
  scene.events.on(Phaser.Scenes.Events.UPDATE, draw)
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, draw))
}

export function createTownDestinationMarker(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container {
  const marker = scene.add.container(x, y).setDepth(9).setName('town-destination')
    .setScale(scene.scale.width / 1280, scene.scale.height / 720)
  const glow = scene.add.ellipse(0, 0, 54, 18, 0xffc671, .25)
  const ring = scene.add.ellipse(0, 0, 40, 13).setStrokeStyle(2, 0xffe7ad, .9)
  const diamond = scene.add.rectangle(0, -24, 11, 11, 0xffe7ad).setAngle(45)
    .setStrokeStyle(1, 0x744522)
  marker.add([glow, ring, diamond])
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const ripple = scene.tweens.add({ targets: ring, scale: 1.85, alpha: 0, duration: 950, repeat: -1, ease: 'Quad.Out' })
    const hover = scene.tweens.add({ targets: diamond, y: -33, duration: 560, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
    marker.once(Phaser.GameObjects.Events.DESTROY, () => { ripple.stop(); hover.stop() })
  }
  return marker
}
