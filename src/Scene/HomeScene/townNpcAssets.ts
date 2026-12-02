import priest from '../../assets/characters/三日月/司祭少女/b3d3ab1b2cb7d712e13d1d9cae6dad1bb4b06e41.png'
import marietta from '../../assets/characters/三日月/マリエッタ/4b4e349fca7a26fb678e10c4e18df964202d4ebb.png'
import mio from '../../assets/characters/三日月/みお/6ec1e3998a05eb3ba56a8605d7bd7e2c16f8c47d.png'
import priestWalk from '../../assets/characters/三日月/司祭少女/a9590582bc1c575a933947ddc6d0ff5e9627a268.png'
import mariettaWalk from '../../assets/characters/三日月/マリエッタ/ddebcce954e9f288eef1122255d1d4dfe061260c.png'
import mioWalk from '../../assets/characters/三日月/みお/54e32dee63152f2bbccaebdceb0ece97d20d1975.png'
export const portraits = { priest, marietta, mio }
export const walkers = { priest: { url: priestWalk, height: 48 }, marietta: { url: mariettaWalk, height: 32 }, mio: { url: mioWalk, height: 48 } }
/** Measure the visible standing pose so transparent padding does not change NPC size. */
export function standingBounds(image: CanvasImageSource, frameHeight: number): { x: number; y: number; width: number; height: number } {
  const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = frameHeight
  const context = canvas.getContext('2d')!
  context.drawImage(image, 32, 0, 32, frameHeight, 0, 0, 32, frameHeight)
  const pixels = context.getImageData(0, 0, 32, frameHeight).data
  let left = 32, top = frameHeight, right = -1, bottom = -1
  for (let y = 0; y < frameHeight; y++) for (let x = 0; x < 32; x++) {
    if (pixels[(y * 32 + x) * 4 + 3] < 16) continue
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  return right < 0 ? { x: 32, y: 0, width: 32, height: frameHeight } : { x: 32 + left, y: top, width: right - left + 1, height: bottom - top + 1 }
}
