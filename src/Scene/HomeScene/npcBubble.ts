import type Phaser from 'phaser'
/** 四角の段差だけで描く名前用吹き出し。道案内の看板とは配色も輪郭も分ける。 */
export function drawNpcBubble(graphics:Phaser.GameObjects.Graphics,width:number,height:number,pixel:number):void {
  const p=pixel,l=-width/2,t=-height/2,r=width/2,b=height/2
  const shape=(left:number,top:number,right:number,bottom:number,step:number,tail:number)=>[
    {x:left+2*step,y:top},{x:right-2*step,y:top},{x:right-2*step,y:top+step},{x:right-step,y:top+step},{x:right-step,y:top+2*step},{x:right,y:top+2*step},
    {x:right,y:bottom-2*step},{x:right-step,y:bottom-2*step},{x:right-step,y:bottom-step},{x:right-2*step,y:bottom-step},{x:right-2*step,y:bottom},
    {x:2*p,y:bottom},{x:2*p,y:bottom+p},{x:p,y:bottom+p},{x:p,y:tail},{x:-p,y:tail},{x:-p,y:bottom+p},{x:-2*p,y:bottom+p},{x:-2*p,y:bottom},
    {x:left+2*step,y:bottom},{x:left+2*step,y:bottom-step},{x:left+step,y:bottom-step},{x:left+step,y:bottom-2*step},{x:left,y:bottom-2*step},{x:left,y:top+2*step},{x:left+step,y:top+2*step},{x:left+step,y:top+step},{x:left+2*step,y:top+step},
  ]
  graphics.clear()
  graphics.fillStyle(0x211c18,.28).fillPoints(shape(l+p,t+2*p,r+p,b+2*p,p,b+5*p),true)
  graphics.fillStyle(0x493f33,1).fillPoints(shape(l,t,r,b,p,b+3*p),true)
  graphics.fillStyle(0xfff3d4,1).fillPoints(shape(l+p,t+p,r-p,b-p,p,b+2*p),true)
}
