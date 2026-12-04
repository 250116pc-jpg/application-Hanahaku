import priest from '../../assets/characters/三日月/司祭少女/b3d3ab1b2cb7d712e13d1d9cae6dad1bb4b06e41.png'
import marietta from '../../assets/characters/三日月/マリエッタ/4b4e349fca7a26fb678e10c4e18df964202d4ebb.png'
import mio from '../../assets/characters/三日月/みお/6ec1e3998a05eb3ba56a8605d7bd7e2c16f8c47d.png'
import priestWalk from '../../assets/characters/三日月/司祭少女/town-walk.png'
import mariettaWalk from '../../assets/characters/三日月/マリエッタ/town-walk.png'
import mioWalk from '../../assets/characters/三日月/みお/town-walk.png'
export const portraits = { priest, marietta, mio }
export const TOWN_NPC_FRAME_WIDTH = 64
const TOWN_NPC_FRAME_HEIGHT = 80
export const walkers = {
  priest: { url: priestWalk, height: TOWN_NPC_FRAME_HEIGHT, footReach: 5 },
  marietta: { url: mariettaWalk, height: TOWN_NPC_FRAME_HEIGHT, footReach: 7 },
  mio: { url: mioWalk, height: TOWN_NPC_FRAME_HEIGHT, footReach: 8 },
}

// Keep the two contact poses in the direction rows and store the transitions below them.
export const townWalkFrames = {
  left: [3, 12, 13, 14, 5, 15, 16, 17],
  right: [6, 18, 19, 20, 8, 21, 22, 23],
}
/** Measure the visible side-facing pose so transparent padding does not change NPC size. */
export function standingBounds(image: CanvasImageSource, frameHeight: number): { x: number; y: number; width: number; height: number } {
  const frameWidth = TOWN_NPC_FRAME_WIDTH
  const canvas = document.createElement('canvas'); canvas.width = frameWidth; canvas.height = frameHeight
  const context = canvas.getContext('2d')!
  const rowY = frameHeight * 2
  context.drawImage(image, frameWidth, rowY, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight)
  const pixels = context.getImageData(0, 0, frameWidth, frameHeight).data
  let left = frameWidth, top = frameHeight, right = -1, bottom = -1
  for (let y = 0; y < frameHeight; y++) for (let x = 0; x < frameWidth; x++) {
    if (pixels[(y * frameWidth + x) * 4 + 3] < 16) continue
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  return right < 0 ? { x: frameWidth, y: rowY, width: frameWidth, height: frameHeight } : { x: frameWidth + left, y: rowY + top, width: right - left + 1, height: bottom - top + 1 }
}
