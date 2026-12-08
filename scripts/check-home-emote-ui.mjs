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
  await evaluate(`window.game=window.__battlePreviewGame;game.scene.stop('StageScene');localStorage.removeItem('hanahakuCurrentUser');localStorage.removeItem('hanahakuTownQuests:guest');game.registry.set('home-town-area','atelier');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');true`);
  await until('game.scene.isActive("HomeScene") && !!s.townPad','home');await delay(250);

  await evaluate(`(async()=>{window.player=s.children.getByName('town-player');window.actions=await import('/src/animation/homeAnimationData.ts');window.startEmote=(index)=>{const random=Math.random;try{Math.random=()=>((index+.1)/actions.homeClickActions.length);player.emit('pointerup',{getDistance:()=>0})}finally{Math.random=random}};return true})()`);
  const padPoint=()=>evaluate('(()=>{const r=s.townPad.getBounds(),c=game.canvas.getBoundingClientRect();return {x:c.x+(r.centerX+r.width*.36)*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height}})()');
  const touch=async(type,p)=>{await call('Input.dispatchTouchEvent',{type,touchPoints:p?[{id:1,...p,radiusX:8,radiusY:8,force:1}]:[]})};
  const count=await evaluate('actions.homeClickActions.length');
  for(let i=0;i<count;i++){
    await evaluate(`player.setX(700);startEmote(${i});true`);await delay(100);
    const x=await evaluate('player.x'),point=await padPoint();
    await touch('touchStart',point);await delay(180);
    await check(`s.townPad.isHeld && player.x>${x}+10 && Math.abs(player.y-568*s.scale.height/720)<.1 && player.anims.currentAnim.key==='home-player-run'`,'touch interrupts emote '+i);
    await touch('touchEnd');await delay(100);const stopped=await evaluate('player.x');await delay(2100);
    await check(`Math.abs(player.x-${stopped})<.1 && player.anims.currentAnim.key==='home-player-idle' && player.anims.timeScale===1`,'no late callback or teleport '+i);
  }
  // A ground destination also cancels the emote, rather than silently ignoring the tap.
  await evaluate('player.setX(700);startEmote(1);true');await delay(100);
  const ground=await evaluate('(()=>{const c=game.canvas.getBoundingClientRect();return {x:c.x+950*c.width/s.scale.width,y:c.y+620*c.height/s.scale.height}})()');
  await touch('touchStart',ground);await touch('touchEnd');await delay(180);
  await check("player.anims.currentAnim.key==='home-player-run' && Math.abs(player.y-568*s.scale.height/720)<.1",'ground tap interrupts jump');
  // Stop the ground destination with direct movement before testing the next emote.
  await touch('touchStart',await padPoint());await delay(50);await touch('touchEnd');await delay(100);
  // Keyboard movement cancels the same jump/landing callbacks.
  await evaluate('startEmote(1);true');await delay(100);const x=await evaluate('player.x');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37});await delay(180);
  await check(`player.x<${x}-10 && player.anims.currentAnim.key==='home-player-run'`,'keyboard interrupts jump');
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37});await delay(100);
  // Force the idle timer due and verify that peace is interruptible too.
  await evaluate(`const now=s.time.now;s.time.now+=20000;s.time._active.filter(t=>t.loop&&t.delay===1000).forEach(t=>t.callback.call(t.callbackScope));s.time.now=now;true`);
  await check("player.anims.currentAnim.key==='home-player-win'",'idle peace started');
  await touch('touchStart',await padPoint());await delay(120);await check("player.anims.currentAnim.key==='home-player-run'",'touch interrupts idle peace');await touch('touchEnd');
  await evaluate(`(async()=>{window.audio=await import('/src/audio/BgmManager.ts');audio.preloadAudio(s);s.load.start();return true})()`);
  await until("s.cache.audio.exists('ui-page-turn') && s.cache.audio.exists('ui-house-door-open')",'new audio decoded');
  await evaluate(`(async()=>{audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),isMuted:false,seVolume:.4});window.sounds=[];const play=s.sound.play.bind(s.sound);s.sound.play=(key,config)=>{sounds.push({key,volume:config?.volume});return play(key,config)};window.journal=await import('/src/Scene/HomeScene/TownJournal.ts');window.content=await import('/src/Scene/HomeScene/townContent.ts');return true})()`);
  await check("s.cache.audio.get('ui-page-turn').duration<.6 && s.cache.audio.get('ui-house-door-open').duration<.8",'sounds contain one short action with no long trailing silence');
  await evaluate(`(async()=>{window.town=await import('/src/Scene/HomeScene/townScenery.ts');window.doorWorld=s.add.container();window.openDoor=town.createAtelierDoor(s,doorWorld);openDoor(()=>{});return true})()`);
  await check("sounds.filter(x=>x.key==='ui-house-door-open').length===1 && Math.abs(sounds.at(-1).volume-.26)<.001",'door sounds once at opening with SE volume');
  await evaluate(`audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),isMuted:true});openDoor(()=>{});true`);
  await check("sounds.filter(x=>x.key==='ui-house-door-open').length===1",'muted door is silent');
  console.log('PASS home emote and door audio checks');
  if(errors.length)throw Error(errors.join('\n'));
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
