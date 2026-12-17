import type Phaser from 'phaser';
import './mobile-viewport.css';

export const mobileTouch = () => matchMedia('(any-pointer: coarse)').matches && navigator.maxTouchPoints > 0;
export function mobileGameWidth() {
  if (!mobileTouch()) return 1280;
  const side=Math.min(screen.width,screen.height), long=Math.max(screen.width,screen.height);
  if (!Number.isFinite(long/side)||side<=0) return 1280;
  return Math.max(1280,Math.min(1504,Math.round(720*long/side/8)*8));
}
export function enhanceActorRender(sprite: Phaser.GameObjects.Sprite, multiplier: number): void {
  const actor = sprite as unknown as Phaser.GameObjects.Sprite & Record<"renderWebGL" | "renderCanvas", (...args: unknown[]) => unknown>;
  if (!mobileTouch()) return;
  // Scale the illustration in the renderer only. Arcade Physics, origin and attack coordinates remain unchanged.
  for (const method of ['renderWebGL','renderCanvas'] as const) {
    const render = actor[method];
    if (typeof render !== 'function') continue;
    actor[method] = function (this: typeof actor, ...args: unknown[]) {
      const x=this.scaleX,y=this.scaleY;
      try { this.setScale(x*multiplier,y*multiplier); return render.apply(this,args); }
      finally { this.setScale(x,y); }
    };
  }
}
export function installMobileViewport(game: Phaser.Game): void {
  if (!mobileTouch()) return;
  const root=document.documentElement, app=document.getElementById('app');
  if (!app) return;
  root.classList.add('fl-mobile');
  const button=document.createElement('button');
  button.type='button';button.className='fl-mobile-full';button.hidden=true;
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>';
  document.body.append(button);
  const position=()=>{
    if(!game.isBooted||!game.canvas?.isConnected)return;
    const frame=game.canvas.getBoundingClientRect(), container=app.getBoundingClientRect();
    const side=container.right-frame.right, bottom=container.bottom-frame.bottom;
    const wide=side>=52, tall=bottom>=52, active=Boolean(document.fullscreenElement);
    button.hidden=!root.requestFullscreen||document.fullscreenEnabled===false||matchMedia('(orientation: portrait)').matches||(!wide&&!tall);
    button.setAttribute('aria-label',active?'全画面を終了':'全画面で遊ぶ');
    button.title=active?'全画面を終了':'全画面で遊ぶ';
    button.style.left=(wide?frame.right+(side-46)/2:frame.right-50)+'px';
    button.style.top=(wide?container.top+8:frame.bottom+(bottom-46)/2)+'px';
  };
  const click=async()=>{
    try{if(document.fullscreenElement) await document.exitFullscreen();else await root.requestFullscreen();}
    catch{button.hidden=true;}
  };
  button.addEventListener('click',click);
  let raf=0,lastWidth:number|undefined,lastHeight:number|undefined;
  const refresh=()=>{
    if(raf)return;
    raf=requestAnimationFrame(()=>{
      raf=0;
      if(!game.isBooted||!game.canvas?.isConnected)return;
      const rect=app.getBoundingClientRect();
      if(rect.width!==lastWidth||rect.height!==lastHeight){
        lastWidth=rect.width;lastHeight=rect.height;game.scale.refresh();
      }
      game.scale.updateBounds();
      const b=game.scale.canvasBounds;
      if(b.width>0&&b.height>0)game.scale.displayScale.set(game.scale.baseSize.width/b.width,game.scale.baseSize.height/b.height);
      position();
    });
  };
  const observer=new ResizeObserver(refresh);observer.observe(app);
  if(game.isBooted)refresh();else game.events.once('ready',refresh);
  document.addEventListener('fullscreenchange',refresh);
  window.visualViewport?.addEventListener('resize',refresh);
  game.events.once('destroy',()=>{
    observer.disconnect();cancelAnimationFrame(raf);document.removeEventListener('fullscreenchange',refresh);
    window.visualViewport?.removeEventListener('resize',refresh);button.remove();root.classList.remove('fl-mobile');
  });
}
