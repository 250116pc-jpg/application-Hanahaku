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
  await evaluate(`window.game=window.__battlePreviewGame;game.scene.stop('StageScene');localStorage.removeItem('hanahakuCurrentUser');localStorage.removeItem('hanahakuTownQuests:guest');game.registry.set('home-town-area','plaza');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');true`);
  await until('game.scene.isActive("HomeScene") && !!s.townPad','home');await delay(300);
  await evaluate(`(async()=>{window.audio=await import('/src/audio/BgmManager.ts');audio.preloadAudio(s);s.load.start();return true})()`);
  await until("s.cache.audio.exists('bgmStreets')",'town BGM decoded');
  await evaluate("audio.initializeAudio(s);audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),isMuted:false,bgmVolume:.4});true");
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:700,y:300,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:700,y:300,button:'left',clickCount:1});
  await evaluate("audio.playBgm(s,audio.BGM_KEYS.streets);true");
  await until("s.sound.getAllPlaying().some(x=>x.key==='bgmStreets')",'town BGM playing');
  await evaluate("window.talkMusic=s.sound.getAllPlaying().find(x=>x.key==='bgmStreets');true");
  await evaluate('window.npc=s.children.getByName("town-npc-priest");window.player=s.children.getByName("town-player");window.bubble=s.children.getByName("town-npc-label-priest");player.x=npc.x-260;true');await delay(200);
  await check('!bubble.visible','NPC bubble hidden at a distance');
  await evaluate('npc.emit("pointerup",{getDistance:()=>0});true');await delay(100);
  await check('!game.scene.isActive("StoryScene") && game.scene.isActive("HomeScene")','distant NPC tap cannot start conversation');
  await check('!npc.input.enabled && !bubble.input.enabled','distant NPC and hidden bubble both reject pointer input');
  await evaluate('player.x=npc.x-100;true');await delay(400);
  await check('bubble.visible && bubble.getByName("npc-pixel-bubble").type==="Graphics" && bubble.list.filter(o=>o.type==="Text").length===1','nearby NPC shows stepped bubble with name only');
  await check('bubble.list.find(o=>o.type==="Text").style.color==="#4a3c2d"','NPC name uses dark ink rather than signboard colors');
  const shot=async name=>{const r=await call('Page.captureScreenshot',{format:'png'});writeFileSync(path.join(os.tmpdir(),name+'.png'),Buffer.from(r.data,'base64'))};
  await shot('hanahaku-npc-pixel-bubble');
  const firstY=await evaluate('bubble.y');await delay(300);
  await check(`Math.abs(bubble.y-${firstY})>.15`,'NPC bubble gently moves up and down');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await delay(80);
  const stillY=await evaluate('bubble.y');await delay(250);
  await check(`Math.abs(bubble.y-${stillY})<.01`,'reduced motion keeps bubble still');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});

  await evaluate('player.x=npc.x-185*s.scale.width/1280*1.15;true');await delay(50);
  await check('bubble.visible','proximity boundary keeps bubble visible');
  await evaluate('player.x=npc.x-260*s.scale.width/1280*1.15;true');await delay(100);
  await check('!bubble.visible','leaving NPC hides bubble');
  await evaluate('player.x=npc.x-185*s.scale.width/1280*1.15;true');await delay(50);
  await check('!bubble.visible','boundary does not flicker back on');
  await evaluate('player.x=npc.x-90;true');await delay(50);
  await evaluate('player.x=npc.x-400;npc.emit("pointerup",{getDistance:()=>0});bubble.emit("pointerup",{getDistance:()=>0});true');await delay(50);
  await check('!game.scene.isActive("StoryScene") && !bubble.visible','distance is rechecked at tap time before the next update frame');
  await evaluate('player.x=npc.x-90;true');await delay(300);
  const tap=async()=>{const p=await evaluate('(()=>{const r=bubble.getBounds(),c=game.canvas.getBoundingClientRect();return{x:c.x+(r.centerX-s.cameras.main.scrollX)*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height}})()');await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});};
  await tap();await until('game.scene.isActive("StoryScene")','talk');
  await check('!bubble.visible && game.scene.isPaused("HomeScene")','bubble click opens conversation and hides name');
  await check("talkMusic.isPlaying && s.sound.getAllPlaying().find(x=>x.key==='bgmStreets')===talkMusic",'actual NPC conversation keeps the same town BGM playing');
  await evaluate('game.scene.getScene("StoryScene").finishScenario();true');await until('game.scene.isActive("HomeScene")','return');
  await check("talkMusic.isPlaying && s.sound.getAllPlaying().find(x=>x.key==='bgmStreets')===talkMusic",'return from conversation does not restart the town BGM');
  await evaluate('player.x=npc.x-90;true');await delay(100);
  await check('npc.input.enabled && bubble.input.enabled','nearby NPC and bubble both accept pointer input');
  const artPoint=await evaluate('(()=>{const a=npc.input.hitArea,p=npc.getWorldTransformMatrix().transformPoint(a.centerX-npc.displayOriginX,a.centerY-npc.displayOriginY),c=game.canvas.getBoundingClientRect();return{x:c.x+(p.x-s.cameras.main.scrollX)*c.width/s.scale.width,y:c.y+(p.y-s.cameras.main.scrollY)*c.height/s.scale.height}})()');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...artPoint,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...artPoint,button:'left',clickCount:1});
  await until('game.scene.isActive("StoryScene")','nearby character body tap');
  await evaluate('game.scene.getScene("StoryScene").finishScenario();true');await until('game.scene.isActive("HomeScene")','return after character tap');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(400);
  await evaluate('window.npc=s.children.getByName("town-npc-priest");window.player=s.children.getByName("town-player");window.bubble=s.children.getByName("town-npc-label-priest");player.x=npc.x-70;true');await delay(300);
  await check('bubble.visible && bubble.width>bubble.list.find(o=>o.type==="Text").width','mobile name fits its pixel bubble');
  await shot('hanahaku-npc-pixel-bubble-mobile');
  await tap();await until('game.scene.isActive("StoryScene")','mobile talk');
  await check('game.scene.getScene("StoryScene").nameText.text==="司祭少女"','mobile bubble still talks to correct NPC');

  await evaluate('game.scene.getScene("StoryScene").finishScenario();true');await until('game.scene.isActive("HomeScene")','return for exit');
  await evaluate('window.findHome=name=>{const visit=xs=>xs.map(o=>o.name===name?o:o.list?visit(o.list):null).find(Boolean);return visit(s.children.list)};player.x=640*s.scale.width/1280*1.15;true');await delay(350);
  await check('!s.children.getByName("town-scenery").getByName("town-landmark-hit-avenue-caption") && findHome("town-edge-prompt").visible && findHome("town-edge-travel").input.enabled','only the large bottom travel button is displayed');
  await shot('hanahaku-single-travel-button-mobile');
  const exitPoint=await evaluate('(()=>{const r=findHome("town-edge-travel").getBounds(),c=game.canvas.getBoundingClientRect();return{x:c.x+r.centerX*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height}})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...exitPoint,radiusX:10,radiusY:10,force:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await until('game.registry.get("home-town-area")==="avenue" && game.scene.isActive("HomeScene")','lower travel button route');
  await check('game.registry.get("home-town-area")==="avenue"','mobile bottom travel button changes area');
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
