import { playMenuClickIfSilent } from '../../audio/BgmManager';
import './adventure-guide.css';
import Phaser from 'phaser';
/** Canvasの共通ボタンに、Tabで到達できる同じ操作を追加する。 */
export function keyboardAction(scene: Phaser.Scene, target: Phaser.GameObjects.GameObject & { getBounds(): Phaser.Geom.Rectangle }, label: string, action: () => void, allowed: () => boolean = () => true): void {
  if (!label.trim()) return;
  const button = document.createElement('button');
  button.className = 'keyboard-game-button'; button.textContent = label; button.setAttribute('aria-label', label); document.body.append(button);
  const enabled = () => {
    if (!target.scene || !scene.sys.isActive() || !scene.input.enabled || !target.input?.enabled || !allowed() || scene.game.scene.getScenes(true).at(-1) !== scene) return false;
    let item: Phaser.GameObjects.GameObject | null = target;
    while (item) {
      const visible = item as Phaser.GameObjects.Image;
      if (visible.visible === false || visible.alpha === 0) return false;
      item = item.parentContainer;
    }
    return true;
  };
  button.onclick = () => { if (enabled()) { action(); playMenuClickIfSilent(scene); } };
  for (const name of ['keydown', 'keyup']) button.addEventListener(name, event => event.stopPropagation());
  const update = () => {
    button.hidden = !enabled(); if (button.hidden) return;
    const bounds=target.getBounds(), rect=scene.game.canvas.getBoundingClientRect(), camera=scene.cameras.main;
    let fixed=false, parent: Phaser.GameObjects.GameObject | null=target;
    while(parent){if((parent as Phaser.GameObjects.Image).scrollFactorX===0)fixed=true;parent=parent.parentContainer;}
    const sx=rect.width/scene.scale.width,sy=rect.height/scene.scale.height;
    const x=(bounds.x-(fixed?0:camera.scrollX))*sx+rect.left,y=(bounds.y-(fixed?0:camera.scrollY))*sy+rect.top;
    button.hidden = x + bounds.width*sx < rect.left || x > rect.right || y + bounds.height*sy < rect.top || y > rect.bottom;
    Object.assign(button.style,{left:x+'px',top:y+'px',width:bounds.width*sx+'px',height:bounds.height*sy+'px'});
  };
  scene.game.events.on(Phaser.Core.Events.POST_STEP,update);
  const remove=()=>{button.remove();scene.game.events.off(Phaser.Core.Events.POST_STEP,update);scene.events.off(Phaser.Scenes.Events.SHUTDOWN,remove);};
  target.once(Phaser.GameObjects.Events.DESTROY,remove);scene.events.once(Phaser.Scenes.Events.SHUTDOWN,remove);update();
}
