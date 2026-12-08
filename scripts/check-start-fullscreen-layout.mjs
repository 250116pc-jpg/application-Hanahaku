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
  await evaluate(`window.game=window.__battlePreviewGame;game.scene.stop('StageScene');localStorage.setItem('hanahakuCurrentUser',JSON.stringify({id:987654321,name:'ベッド確認'}));window.saves=[];window.offlineSave=false;window.realFetch=fetch;window.fetch=async(url,options)=>{if(String(url).endsWith('/login.php')||String(url).endsWith('/google-login.php'))return new Response(JSON.stringify({ok:true,user:{id:987654321,name:'ベッド確認'}}));if(String(url).endsWith('/session.php'))return new Response(JSON.stringify({ok:true,user:{id:987654321,name:'ベッド確認'}}));if(String(url).includes('/stage/save-slots.php')){const body=JSON.parse(options.body);window.slotRequests??=[];slotRequests.push(body);window.slots??=[{id:0,savedAt:'2026-12-07T03:00:00Z',coin:123,userName:'ベッド確認',revision:'auto'},...[1,2,3].map(id=>({id,savedAt:null,coin:null,revision:null}))];if(offlineSave)throw new TypeError('Failed to fetch');if(body.action==='save'){slots[body.slot]={id:body.slot,savedAt:'2026-12-07T04:00:00Z',coin:123,userName:'ベッド確認',revision:'r'+body.slot};await new Promise(r=>setTimeout(r,100));}if(body.action==='load')window.loadedSlot=body.slot;if(body.action==='start')window.firstAdventure=false;return new Response(JSON.stringify({ok:true,slots,firstAdventure:window.firstAdventure===true}));}if(String(url).includes('/town/progress.php'))return new Response(JSON.stringify({ok:true,revision:0,progress:{petals:false,found:[],restored:false,delivery:false,delivered:false,keepsakes:[]}}));if(String(url).includes('/stage/play-session.php')){const body=JSON.parse(options.body);return new Response(JSON.stringify({ok:true,accountId:987654321,playSessionId:body.playSessionId,formation:[1,null,null,null]}));}if(String(url).includes('/stage/progress.php'))return new Response(JSON.stringify({ok:true,accountId:987654321,progress:{completedStageIds:[2],completedStorySceneIds:[],coins:123,heroExperience:100,battleTutorialCompleted:true}}));if(String(url).includes('/stage/savepoint.php')){saves.push(JSON.parse(options.body));if(offlineSave)throw new TypeError('Failed to fetch');return new Response(JSON.stringify({ok:true,savedAt:'2026-12-07T03:00:00Z'}));}return realFetch(url,options)};game.registry.set('home-town-area','atelier');game.scale.setGameSize(1280,900);game.scene.start('TitleScene');window.s=game.scene.getScene('TitleScene');true`);

  await until('game.scene.isActive("TitleScene") && s.children.list.some(o=>o.name==="ui-layout:TitleScene.start")','title ready');
  await delay(150);
  await evaluate("window.fullscreenCalls=0;Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:true});Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>window.testFullscreen?document.documentElement:null});document.documentElement.requestFullscreen=()=>{fullscreenCalls++;window.testFullscreen=true;return Promise.resolve()};window.originalSize={w:s.scale.width,h:s.scale.height};window.originalTitle=s.children.list.filter(o=>o.type==='Image'&&['title_bg','title-logo'].includes(o.texture.key)).map(o=>({key:o.texture.key,x:o.x,y:o.y,scaleX:o.scaleX,scaleY:o.scaleY}));true");
  const enter=async()=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})};
  await enter();await until('document.querySelectorAll(".save-slot").length===4','records after fullscreen');
  await check('Boolean(document.fullscreenElement)','start still requests fullscreen (successful API response simulated in headless browser)');
  await check('s.scale.width===originalSize.w && s.scale.height===originalSize.h','fullscreen preserves the existing game coordinate space');
  await evaluate('document.querySelector(".slots-close").click();true');await delay(250);
  await check('!document.querySelector(".save-slots") && s.input.enabled','cancel returns to usable title');
  await check('JSON.stringify(s.children.list.filter(o=>o.type==="Image"&&["title_bg","title-logo"].includes(o.texture.key)).map(o=>({key:o.texture.key,x:o.x,y:o.y,scaleX:o.scaleX,scaleY:o.scaleY})))===JSON.stringify(originalTitle)','cancel preserves background and logo placement');
  await call('Emulation.setDeviceMetricsOverride',{width:1440,height:810,deviceScaleFactor:1,mobile:false});await delay(150);
  await enter();await until('document.querySelectorAll(".save-slot").length===4','records reopen');
  await check('s.scale.width===originalSize.w && s.scale.height===originalSize.h','repeat start after viewport resize keeps coordinates stable');
  await evaluate('document.querySelector(".slots-continue").click();true');
  await until('game.scene.isActive("HomeScene") && !!game.scene.getScene("HomeScene").townPad','home started');
  await check('game.scale.width===originalSize.w && game.scale.height===originalSize.h && Boolean(document.fullscreenElement)','home keeps the same coordinate space and fullscreen');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
  await evaluate("game.scene.stop('HomeScene');window.testFullscreen=false;document.documentElement.requestFullscreen=()=>Promise.reject(new Error('Fullscreen not granted'));game.scene.start('TitleScene');window.s=game.scene.getScene('TitleScene');true");
  await until('s.input.enabled && s.children.list.some(o=>o.name==="ui-layout:TitleScene.start")','mobile title');
  await enter();await until('document.querySelectorAll(".save-slot").length===4','records after rejected fullscreen');
  await check('!document.fullscreenElement && s.scale.width===originalSize.w && s.scale.height===originalSize.h','fullscreen rejection on a narrow viewport also keeps layout stable');
  await evaluate('document.querySelector(".slots-close").click();true');await delay(100);
  await check('s.input.enabled && !document.querySelector(".save-slots")','fullscreen rejection still allows returning to title');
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
