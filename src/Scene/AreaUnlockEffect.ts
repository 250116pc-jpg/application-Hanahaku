import Phaser from 'phaser';
import { playSe } from '../audio/BgmManager';

/** 地図上の新規解放だけを、一度の光と広がる輪で知らせる。 */
export function playAreaUnlockEffect(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, areaId: number): void {
  playSe(scene, 'ui-area-unlock');
  parent.getByName('area-unlock-effect')?.destroy();
  const root = scene.add.container(0, 0).setName('area-unlock-effect');
  parent.add(root);
  const tweens: Phaser.Tweens.Tween[] = [];
  const timers: Phaser.Time.TimerEvent[] = [];
  root.once(Phaser.GameObjects.Events.DESTROY, () => {
    tweens.forEach(tween => tween.stop());
    timers.forEach(timer => timer.remove());
  });
  const badge = scene.add.container(437, 198);
  const plate = scene.add.rectangle(0, 0, 348, 52, 0x183d42, .94).setStrokeStyle(1.5, 0xf4dfa4);
  const label = scene.add.text(0, 0, `✦ エリア ${areaId} を解放しました`, {
    fontFamily:'"Yu Gothic",Meiryo,sans-serif', fontSize:'22px', color:'#fff4d1', fontStyle:'bold',
  }).setOrigin(.5).setResolution(2);
  badge.add([plate,label]); root.add(badge);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.add(scene.add.circle(x, y, 40, 0xffe6a3, .12).setStrokeStyle(3, 0xffe6a3));
    timers.push(scene.time.delayedCall(1600, () => root.destroy()));
    return;
  }
  const light = scene.add.container(x, y); root.add(light);
  for (const radius of [56,40,24]) {
    const halo = scene.add.circle(0, 0, radius, 0xffe9b1, .14).setBlendMode(Phaser.BlendModes.ADD);
    light.add(halo);
  }
  const core = scene.add.star(0, 0, 4, 9, 42, 0xfff9df).setRotation(Math.PI / 4).setBlendMode(Phaser.BlendModes.ADD);
  light.add(core);
  light.setScale(.3).setAlpha(0);
  tweens.push(scene.tweens.add({targets:light, scale:1.35, alpha:1, duration:260, ease:'Cubic.Out'}));
  tweens.push(scene.tweens.add({targets:light, alpha:0, scale:1.7, delay:260, duration:650, ease:'Sine.Out'}));
  for (let i=0; i<2; i++) {
    const ring=scene.add.circle(x,y,25,0xffffff,0).setStrokeStyle(i ? 2 : 3, i ? 0xffe0a0 : 0xfff7d8).setBlendMode(Phaser.BlendModes.ADD);
    root.add(ring);
    tweens.push(scene.tweens.add({targets:ring,scale:i ? 3.2 : 4.2,alpha:0,delay:i*130,duration:1000,ease:'Cubic.Out'}));
  }
  for(let i=0;i<14;i++) {
    const angle=i*Math.PI*2/14;
    const spark=scene.add.star(x+Math.cos(angle)*18,y+Math.sin(angle)*18,4,2,5+i%3,0xfff3c6)
      .setRotation(Math.PI/4).setBlendMode(Phaser.BlendModes.ADD);
    root.add(spark);
    tweens.push(scene.tweens.add({targets:spark,x:x+Math.cos(angle)*(65+i%3*15),y:y+Math.sin(angle)*(65+i%3*15),alpha:0,scale:.15,delay:70,duration:700+i%3*110,ease:'Cubic.Out'}));
  }
  badge.setY(208).setAlpha(0);
  tweens.push(scene.tweens.add({targets:badge,y:198,alpha:1,duration:220,ease:'Cubic.Out'}));
  tweens.push(scene.tweens.add({targets:badge,alpha:0,delay:1400,duration:300,onComplete:()=>root.destroy()}));
}
