import Phaser from 'phaser'
export type FacilityIcon = 'bed' | 'book' | 'party' | 'way'

/** 家具の案内とセーブ確認に使う、控えめな縁取りのプレート。 */
export function createFacilityPlate(scene: Phaser.Scene, x: number, y: number, label: string, icon: FacilityIcon, name: string,
  activate: () => void, fontSize = 16): Phaser.GameObjects.Container {
  const height = fontSize >= 22 ? 58 : 38
  const text = scene.add.text(15, 0, label, { fontFamily: '"Yu Gothic",Meiryo,sans-serif', fontSize: `${fontSize}px`, fontStyle: 'bold', color: '#fff0d0', shadow: { offsetX: 0, offsetY: 1, color: '#000000', blur: 1, fill: true } }).setOrigin(.5).setResolution(2)
  const width = Math.max(fontSize >= 22 ? 220 : 110, text.width + 65)
  const plate = scene.add.container(x, y).setName(name).setSize(width, height).setInteractive({ useHandCursor: true })
  const face = scene.add.graphics()
  const symbol = scene.add.graphics().setPosition(-width / 2 + 23, 0)
  const points = (values: number[]): Phaser.Geom.Point[] => Array.from({ length: values.length / 2 }, (_, index) => new Phaser.Geom.Point(values[index * 2], values[index * 2 + 1]))
  const path = (dy: number): Phaser.Geom.Point[] => points([-width/2+6,-height/2+dy,width/2-6,-height/2+dy,width/2,-height/2+6+dy,width/2,height/2-6+dy,width/2-6,height/2+dy,-width/2+6,height/2+dy,-width/2,height/2-6+dy,-width/2,-height/2+6+dy])
  const draw = (state: 'idle' | 'hover' | 'pressed'): void => {
    face.clear().fillStyle(0x100e0c,.6).fillPoints(path(3),true)
    face.fillStyle(state==='pressed'?0x244b49:state==='hover'?0x3b5148:0x283c38,.97).fillPoints(path(0),true)
    face.lineStyle(1.5,state==='idle'?0xa69a77:0xe5c68c).strokePoints(path(0),true)
    face.lineStyle(1,0xead7ac,state==='pressed'?.15:.4).lineBetween(-width/2+10,-height/2+4,width/2-10,-height/2+4)
    face.fillStyle(0xcbb68b,.8).fillCircle(-width/2+7,0,1.5).fillCircle(width/2-7,0,1.5)
    symbol.clear().lineStyle(1.7,0xe9d4a7).fillStyle(0xe9d4a7)
    if(icon==='bed') {
      symbol.lineBetween(-10,-6,-10,8).lineBetween(10,-3,10,8).lineBetween(-10,3,10,3).strokeRect(-7,-2,17,5).strokeRect(-8,-6,5,5)
    } else if(icon==='book') {
      symbol.strokePoints(points([-10,-8,-2,-7,0,-4,2,-7,10,-8,10,7,2,8,0,10,-2,8,-10,7]),true).lineBetween(0,-4,0,10)
    } else if(icon==='party') {
      symbol.strokeCircle(0,-6,3).strokeCircle(-7,-2,2).strokeCircle(7,-2,2).lineBetween(-4,3,4,3).lineBetween(-4,3,-5,9).lineBetween(4,3,5,9).lineBetween(-10,4,-10,9).lineBetween(10,4,10,9)
    } else symbol.strokeCircle(0,0,8).lineBetween(-4,0,4,0).lineBetween(1,-3,4,0).lineBetween(4,0,1,3)
    plate.setScale(state==='pressed'?.97:1)
  }
  plate.add([face,symbol,text])
  draw('idle')
  plate.on('pointerover',(pointer: Phaser.Input.Pointer)=>draw(pointer.isDown?'pressed':'hover')).on('pointerout',()=>draw('idle'))
  plate.on('pointerdown',(_pointer: Phaser.Input.Pointer,_x: number,_y: number,event: Phaser.Types.Input.EventData)=>{event.stopPropagation();draw('pressed')})
  plate.on('pointerup',(pointer: Phaser.Input.Pointer,_x: number,_y: number,event: Phaser.Types.Input.EventData)=>{event.stopPropagation();draw('idle');if(pointer.getDistance()<10)activate()})
  plate.on('pointerupoutside',()=>draw('idle'))
  // 家具側の広い当たり判定からも同じ押下表示を呼べる。
  plate.setData('drawState',draw)
  return plate
}
