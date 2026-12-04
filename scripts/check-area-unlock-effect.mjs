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
  await evaluate('window.game=window.__battlePreviewGame;game.scene.stop("StageScene");game.scene.start("AreaSelectScene");window.s=game.scene.getScene("AreaSelectScene");true');
  await until('game.scene.isActive("AreaSelectScene") && s.markers?.length===6','area map');
  await evaluate("window.unlockSounds=[];window.originalPlay=s.sound.play;s.sound.play=function(key,config){if(key==='ui-area-unlock')unlockSounds.push(config);return true};true");
  await evaluate('s.selectArea(1);s.checkCurrentLocation();window.effect=s.layout.getByName("area-unlock-effect");true');
  await check('s.areas[0].unlocked && s.statusText.text==="解放済み" && !!effect && s.markers[0].frame.name==="open-1"','new unlock changes marker and plays effect');
  await check("s.cache.audio.exists('ui-area-unlock') && unlockSounds.length===1",'unlock sound is loaded and plays once');
  await evaluate('s.checkCurrentLocation();true');
  await check('s.layout.getByName("area-unlock-effect")===effect','already unlocked does not replay effect');
  await check('unlockSounds.length===1','already unlocked does not replay sound');
  await delay(180);
  const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync('C:/Users/250056/Documents/New project/area-unlock-preview.png',Buffer.from(shot.data,'base64'));
  await until('!s.layout.getByName("area-unlock-effect")','effect cleanup');
  await evaluate('s.selectArea(2);s.checkCurrentLocation();window.previous=s.layout.getByName("area-unlock-effect");s.selectArea(3);s.checkCurrentLocation();true');
  await check('!previous.scene && !!s.layout.getByName("area-unlock-effect") && s.areas[1].unlocked && s.areas[2].unlocked','rapid unlock replaces effect without losing unlock state');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate('s.selectArea(4);s.checkCurrentLocation();true');
  await check('s.layout.getByName("area-unlock-effect").list.length===2','reduced motion uses static highlight and message');
  await until('!s.layout.getByName("area-unlock-effect")','reduced motion cleanup');
  await evaluate(`(async()=>{const audio=await import('/src/audio/BgmManager.ts');window.audio=audio;window.savedAudio=audio.loadAudioSettings(s);audio.applyAudioSettings(s,{...savedAudio,seVolume:.25,isMuted:false});audio.playSe(s,'ui-area-unlock');return true})()`);
  await check('unlockSounds.at(-1).volume===.25','unlock sound follows SE volume');
  await evaluate("window.soundCount=unlockSounds.length;audio.applyAudioSettings(s,{...savedAudio,isMuted:true});audio.playSe(s,'ui-area-unlock');true");
  await check('unlockSounds.length===soundCount','mute prevents unlock sound');
  await evaluate('audio.applyAudioSettings(s,savedAudio);s.sound.play=originalPlay;window.__battlePreviewGame=undefined;true');
  await call('Page.reload');
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','game after reload');
  await evaluate('window.game=window.__battlePreviewGame;game.scene.stop("StageScene");game.scene.start("AreaSelectScene");window.s=game.scene.getScene("AreaSelectScene");true');
  await until('s.markers?.length===6 && s.areas[3].unlocked','unlock restored');
  await check('s.areas.slice(0,4).every(a=>a.unlocked) && !s.layout.getByName("area-unlock-effect")','reload restores unlocks without replaying effect');
  await evaluate('localStorage.setItem("hanahakuCurrentUser",JSON.stringify({id:987654321}));s.scene.restart();true');
  await until('s.markers?.length===6 && s.areas.every(a=>!a.unlocked)','new account');
  await check('s.areas.every(a=>!a.unlocked)','accounts do not share unlocks');
  await evaluate('s.selectArea(5);s.checkCurrentLocation();s.scene.stop();true');await delay(200);
  if(errors.length) throw Error(errors.join('\n'));} finally {
  socket?.close(); chrome?.kill();
  await server.close();
  await delay(500);
  // 自分で作成した一時プロファイルだけを削除する。
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('hanahaku-ui-check-')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ブラウザ終了待ちでロック中ならOSの一時領域に残す。 */ }
  }
}
