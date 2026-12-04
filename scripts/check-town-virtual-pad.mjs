import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

// Windowsのインストール済みChrome/Edgeを使う。追加のnpm依存は不要。
const browser = process.env.UI_TEST_BROWSER ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
if (!browser) throw new Error('UI_TEST_BROWSER に Chromium 系ブラウザの実行ファイルを指定してください。');
const profile = mkdtempSync(path.join(os.tmpdir(), 'hanahaku-ui-check-'));
const server = await createServer({ server: { host: '127.0.0.1', port: 5187, open: false }, logLevel: 'error' });
let chrome, socket;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  await server.listen();
  const port = server.httpServer.address().port;
  chrome = spawn(browser, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  chrome.on('error', error => { console.error(error.message); });
  const activePort = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(activePort); i++) await delay(100);
  let debugPort;
  for (let i = 0; i < 100 && !debugPort; i++) {
    try { debugPort = readFileSync(activePort, 'utf8').split('\n')[0]; } catch { await delay(100); }
  }
  if (!debugPort) throw new Error('Browser did not start');
  const tabs = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
  socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const pending = new Map();
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const errors = [];
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const task = pending.get(message.id); pending.delete(message.id);
      if (message.error) task.reject(message.error); else task.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  };
  await call('Runtime.enable');
  await call('Page.enable');
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result?.value;
  };
  const check = async (expression, label) => {
    if (!await evaluate(expression)) throw new Error(label);
    console.log('PASS ' + label);
  };
  const until = async (expression, label) => {
    for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; if (errors.length) throw new Error(errors.join('\n')); await delay(100); }
    throw new Error('Timeout: ' + label + ' ' + JSON.stringify(await evaluate('({step:s?.tutorial?.step,x:s?.player?.x,y:s?.player?.y})')));
  };
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:4});
  await call('Page.navigate',{url:`http://127.0.0.1:${port}/?tutorial-preview=1`});
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','game');
  await evaluate('window.game=window.__battlePreviewGame;game.scene.stop("StageScene");game.registry.set("home-town-area","plaza");game.scene.start("HomeScene");window.s=game.scene.getScene("HomeScene");true');
  await until('game.scene.isActive("HomeScene") && s.townPad?.zone?.input?.enabled','town pad');
  await evaluate('window.player=s.children.getByName("town-player");true');
  await delay(300);
  const padPoint=()=>evaluate('(()=>{const r=s.townPad.getBounds();const c=game.canvas.getBoundingClientRect();return {x:c.x+r.centerX*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height,r:r.width/2*c.width/s.scale.width}})()');
  const touch=async(type,points)=>{await call('Input.dispatchTouchEvent',{type,touchPoints:points.map(p=>({...p,radiusX:10,radiusY:10,force:1}))});await delay(100)};
  const tap=async(x,y,id=1)=>{const p={id,x,y};await touch('touchStart',[p]);await touch('touchEnd',[p])};
  const key=async(code,vk)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:code,code,windowsVirtualKeyCode:vk});await call('Input.dispatchKeyEvent',{type:'keyUp',key:code,code,windowsVirtualKeyCode:vk});await delay(200)};
  const screenPoint=expression=>evaluate(`(()=>{const r=(${expression}).getBounds(),c=game.canvas.getBoundingClientRect();return {x:c.x+(r.centerX-s.cameras.main.scrollX)*c.width/s.scale.width,y:c.y+(r.centerY-s.cameras.main.scrollY)*c.height/s.scale.height}})()`);
  await check('s.townPad.container.visible && s.townPad.container.depth===80','town pad shown below town map');
  const beforePan=await evaluate('s.cameras.main.scrollX');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:700,y:300,button:'left',clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:900,y:300,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:900,y:300,button:'left',clickCount:1});
  await delay(150);
  await check(`Math.abs(s.cameras.main.scrollX-${beforePan})<1`,'mouse drag does not pan background');
  await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:700,y:300,deltaX:160,deltaY:120});
  await delay(150);
  await check(`Math.abs(s.cameras.main.scrollX-${beforePan})<1`,'wheel does not pan background');
  await touch('touchStart',[{id:1,x:700,y:300}]);await touch('touchMove',[{id:1,x:500,y:300}]);await touch('touchEnd',[]);
  await check(`Math.abs(s.cameras.main.scrollX-${beforePan})<1`,'touch drag does not pan background');

  let pad=await padPoint();let finger={id:1,x:pad.x,y:pad.y};
  const start=await evaluate('player.x');
  const scrollStart=await evaluate('s.cameras.main.scrollX');
  await touch('touchStart',[finger]);
  await delay(200);
  await check(`Math.abs(player.x-${start})<1`,'neutral pad does not move player');
  finger={id:1,x:pad.x+pad.r*.8,y:pad.y};
  await touch('touchMove',[finger]);await delay(350);
  await check(`player.x>${start}+60 && player.anims.currentAnim.key==="home-player-run"`,'dragging pad walks and animates player');
  await check(`s.townPad.isHeld && s.cameras.main.scrollX>${scrollStart}+10`,'camera follows player while pad is held');
  await touch('touchEnd',[finger]);
  const released=await evaluate('player.x');await delay(300);
  await check(`Math.abs(player.x-${released})<1 && !s.townPad.isHeld && s.townPad.knob.x===0`,'release stops movement without a ground-tap destination');
  const beforeLeft=await evaluate('player.x');pad=await padPoint();finger={id:1,x:pad.x-pad.r*.8,y:pad.y};
  await touch('touchStart',[finger]);await delay(300);await touch('touchEnd',[finger]);
  await check(`player.x<${beforeLeft}-40 && player.flipX`,'pad walks left and changes facing');
  // Ground-tap automatic walking remains available, and direct input cancels it.
  const ground=await evaluate('(()=>{const c=game.canvas.getBoundingClientRect();return {x:c.x+1000*c.width/s.scale.width,y:c.y+620*c.height/s.scale.height}})()');
  const beforeAuto=await evaluate('player.x');await tap(ground.x,ground.y);await delay(300);
  await check(`player.x>${beforeAuto}+50`,'ground tap still starts automatic walking');
  pad=await padPoint();finger={id:1,x:pad.x-pad.r*.8,y:pad.y};await touch('touchStart',[finger]);await delay(250);await touch('touchEnd',[finger]);
  const cancelled=await evaluate('player.x');await delay(400);
  await check(`Math.abs(player.x-${cancelled})<1`,'pad cancels automatic walking');
  // The map must not receive a live pad or resume an old held gesture.
  pad=await padPoint();finger={id:1,x:pad.x+pad.r*.8,y:pad.y};await touch('touchStart',[finger]);
  await key('KeyM',77);
  await check('!s.townPad.container.visible && !s.townPad.zone.input.enabled && !s.townPad.isHeld','town map hides and releases pad');
  const mapX=await evaluate('player.x');await touch('touchMove',[{...finger,x:finger.x+30}]);await touch('touchEnd',[finger]);await delay(200);
  await check(`Math.abs(player.x-${mapX})<1`,'player stays still behind map');
  await key('Escape',27);
  await check('s.townPad.container.visible && s.townPad.zone.input.enabled','closing map restores pad');
  await evaluate('(async()=>{const d=await import("/src/display/DisplaySettings.ts");d.saveDisplaySettings({...d.loadDisplaySettings(),virtualPadSize:"large"});return true})()');
  await check('s.townPad.container.scaleX===1.25','town uses shared large pad setting');
  pad=await padPoint();finger={id:1,x:pad.x+pad.r*.8,y:pad.y};await touch('touchStart',[finger]);
  await evaluate('s.scene.pause();true');await until('s.scene.isPaused() && !s.townPad.isHeld','pause releases town pad');
  await touch('touchEnd',[finger]);const pausedX=await evaluate('player.x');
  await evaluate('s.scene.resume();true');await delay(300);
  await check(`Math.abs(player.x-${pausedX})<1`,'resume has no stuck input');
  // Pick a real facility in the home area: it should walk first, then enter on arrival.
  await evaluate('game.scene.stop("HomeScene");game.registry.set("home-town-area","atelier");game.scene.start("HomeScene");true');
  await until('game.scene.isActive("HomeScene") && s.townPad?.zone.input.enabled','home area');
  await evaluate('window.player=s.children.getByName("town-player");true');await delay(300);
  const facility=()=>screenPoint('s.children.getByName("town-scenery").list.find(o=>o.name==="town-facility-EncyclopediaScene")');
  const facilityPoint=await facility();await tap(facilityPoint.x,facilityPoint.y);await delay(150);
  await check('game.scene.isActive("HomeScene") && player.anims.currentAnim.key==="home-player-run"','facility tap walks before entering');
  pad=await padPoint();finger={id:1,x:pad.x-pad.r*.8,y:pad.y};await touch('touchStart',[finger]);await delay(150);await touch('touchEnd',[finger]);await delay(250);
  await check('game.scene.isActive("HomeScene") && player.anims.currentAnim.key==="home-player-idle"','pad cancels facility destination');
  const destination=await facility();await tap(destination.x,destination.y);
  await until('game.scene.isActive("EncyclopediaScene")','automatic arrival enters chosen facility');
  await check('!game.scene.isActive("HomeScene")','facility transition leaves town');
  // Return with a fresh pad; mobile coordinates must also follow the resized canvas.
  await evaluate('game.scene.stop("EncyclopediaScene");game.scene.start("HomeScene");true');
  await until('game.scene.isActive("HomeScene") && s.townPad?.zone.input.enabled','return home');
  await evaluate('window.player=s.children.getByName("town-player");true');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(400);
  pad=await padPoint();finger={id:1,x:pad.x-pad.r*.8,y:pad.y};
  const mobileX=await evaluate('player.x');await touch('touchStart',[finger]);await delay(250);await touch('touchEnd',[finger]);
  await check(`player.x<${mobileX}-30`,'mobile town pad moves player');
  await check('(()=>{const r=s.townPad.container.getBounds();return r.left>=0&&r.bottom<=s.scale.height})()','large pad stays inside town viewport');
  // Tap the real character and sample every emote frame, including the movement/jump reactions.
  await until('player.anims.currentAnim.key==="home-player-idle"','idle before character tap');
  await evaluate('window.emoteClicks=0;window.emoteSamples=0;window.emotePadHidden=false;player.once("pointerup",()=>emoteClicks++);window.checkEmote=()=>{if(player.anims.currentAnim.key!=="home-player-idle"){emoteSamples++;emotePadHidden ||= !s.townPad.container.visible;}};s.events.on("update",checkEmote);true');
  const character=await evaluate('(()=>{const a=player.input.hitArea;const p=player.getWorldTransformMatrix().transformPoint(a.centerX-player.displayOriginX,a.centerY-player.displayOriginY);const c=game.canvas.getBoundingClientRect();return {x:c.x+(p.x-s.cameras.main.scrollX)*c.width/s.scale.width,y:c.y+(p.y-s.cameras.main.scrollY)*c.height/s.scale.height}})()');
  await tap(character.x,character.y);
  await until('emoteClicks===1 && player.anims.currentAnim.key==="home-player-idle"','character emote finishes');
  await evaluate('s.events.off("update",checkEmote);true');
  await check('emoteSamples>0 && !emotePadHidden && s.townPad.container.visible','virtual pad remains visible throughout character emote');
  mkdirSync(new URL('../review-assets/',import.meta.url),{recursive:true});
  const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(new URL('../review-assets/town-virtual-pad-mobile.png',import.meta.url),Buffer.from(shot.data,'base64'));
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('PASS town virtual pad checks');
} catch (error) {
  console.error(error); process.exitCode = 1;
} finally {
  socket?.close(); chrome?.kill();
  await server.close();
  await delay(500);
  // 自分で作成した一時プロファイルだけを削除する。
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('hanahaku-ui-check-')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ブラウザ終了待ちでロック中ならOSの一時領域に残す。 */ }
  }
}
