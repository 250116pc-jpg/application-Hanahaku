import type Phaser from 'phaser'
import type { TownAreaId } from './townAreas'

/** Draw destination-specific scenery around the passage, with an open center. */
export function drawTownLandmark(scene: Phaser.Scene, x: number, destination: TownAreaId | 'adventure' | 'requests'): Phaser.GameObjects.Graphics {
  const art = scene.add.graphics({ x, y: 558 }).setName('town-landmark-' + destination)
  const rect = (x: number, y: number, w: number, h: number, color: number): void => {
    art.fillStyle(color).fillRect(x, y, w, h)
  }
  const polygon = (points: Array<[number, number]>, color: number): void => {
    art.fillStyle(color).fillPoints(points.map(([x, y]) => ({ x, y })), true)
  }
  const halfShadow = destination === 'requests' ? 34 : 65
  art.fillStyle(0x28241e, .24).fillRect(-halfShadow, -2, halfShadow * 2, 9)
  art.fillStyle(0x28241e, .16).fillRect(-halfShadow - 7, 0, halfShadow * 2 + 14, 4)
  switch (destination) {
    case 'plaza':
    case 'avenue': {
      // Short uneven rows of stones narrow toward the background.
      const warm = destination === 'plaza'
      const stone = warm ? [0x887a65, 0xa09177, 0x95836b] : [0x807665, 0xa69a83, 0x8f826e]
      polygon([[-73,0],[-44,-17],[-24,-34],[-16,-43],[19,-43],[33,-32],[53,-14],[75,0]], 0x554a3d)
      for (let row = 0; row < 5; row++) {
        const y = -42 + row * 8
        const breadth = 33 + row * 25
        const count = 3 + row
        const w = breadth / count
        for (let i = 0; i < count; i++) {
          const x = -breadth / 2 + i * w
          polygon([[x+2,y],[x+w-2,y],[x+w,y+5],[x+w-2,y+7],[x+2,y+7],[x,y+4]], stone[(i * 2 + row) % 3])
        }
      }
      if (warm) {
        for (const [x, y] of [[-40,-20],[-54,-10],[49,-13],[35,-23]]) {
          rect(x - 4, y, 11, 7, 0x525e3d)
          rect(x, y - 3, 5, 5, 0xcf8c97)
          rect(x + 4, y + 1, 4, 4, 0xe0b470)
        }
      }
      break
    }
    case 'market':
      rect(-65, -103, 9, 103, 0x5e3e30)
      rect(56, -103, 9, 103, 0x5e3e30)
      for (let i = 0; i < 6; i++) {
        const start = -72 + i * 24
        const color = i % 2 ? 0xffde9f : 0xc76550
        polygon([[start,-117],[start+24,-117],[start+19,-88],[start-5,-88]], color)
      }
      rect(-76, -89, 144, 6, 0x9e533e)
      rect(-72, -29, 37, 29, 0x865333)
      rect(-67, -25, 27, 4, 0xd89654)
      rect(39, -23, 31, 23, 0xa96d43)
      rect(44, -18, 21, 3, 0x754c34)
      rect(44, -9, 21, 3, 0x754c34)
      break
    case 'requests':
      rect(-30, -42, 60, 42, 0x513436)
      rect(-24, -42, 48, 37, 0x774355)
      polygon([[-43,-43],[-28,-72],[28,-72],[43,-43]], 0x9a644a)
      polygon([[-31,-47],[-21,-68],[-2,-65],[3,-46]], 0xf4d294)
      polygon([[3,-46],[-2,-65],[21,-70],[32,-50]], 0xffe9b2)
      rect(-21, -61, 12, 2, 0xb48864)
      rect(-23, -56, 14, 2, 0xb48864)
      rect(8, -62, 11, 2, 0xb48864)
      rect(-35, -44, 70, 6, 0x542d35)
      rect(17, -57, 8, 5, 0xb84b59)
      break
  }
  return art
}

/** A hanging shopping bag and coin, sized to read at phone scale. */
export function drawShopSymbol(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Graphics {
  const art = scene.add.graphics({ x, y }).setName('town-shop-symbol')
  art.fillStyle(0x523826).fillRect(-15, -42, 32, 5).fillRect(-2, -39, 4, 9)
  art.fillStyle(0x4d3025).fillRect(-9, -34, 18, 6).fillRect(-12, -29, 5, 12).fillRect(7, -29, 5, 12)
  art.fillStyle(0x57372b).fillRect(-21, -21, 42, 39)
  art.fillStyle(0xbb8250).fillRect(-17, -17, 34, 31)
  art.fillStyle(0xe7ad68).fillRect(-17, -17, 5, 28).fillRect(-12, -17, 25, 4)
  art.fillStyle(0x8c5c40).fillRect(-12, 10, 29, 4)
  art.fillStyle(0x74482e).fillRect(-8, -6, 16, 15)
  art.fillStyle(0xffd77f).fillRect(-5, -4, 10, 11)
  art.fillStyle(0xc58e45).fillRect(0, -2, 2, 7)
  return art
}
