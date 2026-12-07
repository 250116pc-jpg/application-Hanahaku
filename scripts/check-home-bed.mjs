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
  await evaluate(`window.game=window.__battlePreviewGame;game.scene.stop('StageScene');localStorage.setItem('hanahakuCurrentUser',JSON.stringify({id:987654321,name:'ベッド確認'}));window.saves=[];window.offlineSave=false;window.realFetch=fetch;window.fetch=async(url,options)=>{if(String(url).includes('/stage/play-session.php')){const body=JSON.parse(options.body);return new Response(JSON.stringify({ok:true,accountId:987654321,playSessionId:body.playSessionId,formation:[1,null,null,null]}));}if(String(url).includes('/stage/progress.php'))return new Response(JSON.stringify({ok:true,accountId:987654321,progress:{completedStageIds:[2],completedStorySceneIds:[],coins:123,heroExperience:100,battleTutorialCompleted:true}}));if(String(url).includes('/stage/savepoint.php')){saves.push(JSON.parse(options.body));if(offlineSave)throw new TypeError('Failed to fetch');return new Response(JSON.stringify({ok:true,savedAt:'2026-12-07T03:00:00Z'}));}return realFetch(url,options)};game.registry.set('home-town-area','atelier');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');true`);
  await until('game.scene.isActive("HomeScene") && !!s.townPad','home');await delay(500);
  await check('!!s.children.getByName("town-scenery").getByName("town-bed") && !!s.children.getByName("town-scenery").getByName("town-facility-save")','bed and save hit area placed in house');
  const screenshot=async name=>{const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(path.join(os.tmpdir(),name+'.png'),Buffer.from(shot.data,'base64'));};
  await check('s.children.getByName("town-scenery").getByName("town-facility-save-caption").type==="Container"','save sign uses icon plate instead of text rectangle');
  await check('!s.children.getByName("town-scenery").getByName("town-facility-FormScene-caption").visible && !s.children.getByName("town-scenery").getByName("town-landmark-hit-plaza-caption").visible','distant furniture and exit labels hidden');
  await evaluate('window.player=s.children.getByName("town-player");player.x=269*s.scale.width/1280*1.15;true');await delay(400);
  await check('s.children.getByName("town-scenery").getByName("town-facility-FormScene-caption").visible && !s.children.getByName("town-scenery").getByName("town-facility-save-caption").visible','approaching workbench shows its label and hides bed label');
  await evaluate('player.x=560*s.scale.width/1280*1.15;true');await delay(350);
  await check('s.children.getByName("town-scenery").getByName("town-facility-save-caption").alpha>.95','near bed label fades in');
  await evaluate('player.x=(560+185)*s.scale.width/1280*1.15;true');await delay(100);
  await check('s.children.getByName("town-scenery").getByName("town-facility-save-caption").visible','label remains at proximity boundary');
  await evaluate('player.x=(560+250)*s.scale.width/1280*1.15;true');await delay(450);
  await check('!s.children.getByName("town-scenery").getByName("town-facility-save-caption").visible','bed label fades out when leaving');
  await evaluate('player.x=(560+185)*s.scale.width/1280*1.15;true');await delay(100);
  await check('!s.children.getByName("town-scenery").getByName("town-facility-save-caption").visible','boundary does not flicker on');
  await evaluate('player.x=640*s.scale.width/1280*1.15;true');await delay(350);
  await screenshot('hanahaku-bed-house');
  const tap=async(x,y)=>{await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});await delay(150);};
  const point=async(expression,scene='s')=>evaluate(`(()=>{const r=(${expression}).getBounds(),c=game.canvas.getBoundingClientRect();return {x:c.x+(r.centerX-${scene}.cameras.main.scrollX)*c.width/${scene}.scale.width,y:c.y+(r.centerY-${scene}.cameras.main.scrollY)*c.height/${scene}.scale.height}})()`);
  const openBed=async(usePlate=false)=>{const p=await point('s.children.getByName("town-scenery").getByName("town-facility-save'+(usePlate?'-caption':'')+'")');if(usePlate){await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await delay(100);await check('s.children.getByName("town-scenery").getByName("town-facility-save-caption").scaleX<1','pressing plate gives visual feedback');await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});}else await tap(p.x,p.y);await until('game.scene.isActive("StoryScene") && !!game.scene.getScene("StoryScene").townEvent','save prompt');await evaluate('window.story=game.scene.getScene("StoryScene");true');};
  const close=async()=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await until('game.scene.isActive("HomeScene") && !game.scene.isActive("StoryScene")','home resumed');};
  const accept=async()=>{for(let i=0;i<12 && !await evaluate('!!story.townChoice?.visible');i++)await tap(650,580);await check('story.townChoice?.visible && story.townChoice.type==="Container"','Yes and No appear in dialogue box');await screenshot('hanahaku-save-choice');const p=await point('story.townChoice.getByName("save-choice-yes")','story');await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await delay(100);await check('story.townChoice.getByName("save-choice-yes").list.some(o=>o.type==="Triangle" && o.visible)','touching Yes shows selection arrow');await screenshot('hanahaku-save-choice-pressed');await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});await delay(150);};
  await openBed(true);
  await until('!!story.townChoice?.visible','yes no choices');
  await check('story.townChoice.getByName("save-choice-yes").getBounds().top>story.scenarioText.getBounds().bottom && story.townChoice.getByName("save-choice-no").getBounds().bottom<story.scale.height-45','choices fit inside dialogue box without overlapping text');
  const noPoint=await point('story.townChoice.getByName("save-choice-no")','story');await tap(noPoint.x,noPoint.y);
  await until('game.scene.isActive("HomeScene") && !game.scene.isActive("StoryScene")','No returns to home');
  await check('saves.length===0','No closes without saving');
  await openBed();await accept();
  await until('story.townEvent.text.includes("セーブしました")','saved result');
  await check('saves.length===1 && saves[0].expectedAccountId===987654321','save sent once for current account');await close();
  await evaluate('offlineSave=true;true');await openBed();await accept();
  await until('story.townEvent.text.includes("通信") || story.townEvent.text.includes("fetch")','offline error');
  await check('!story.townEvent.text.includes("セーブしました") && !!story.townEvent.action','offline save reports failure and offers retry');await close();
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(300);
  await screenshot('hanahaku-bed-house-mobile');
  await check('!!s.children.getByName("town-scenery").getByName("town-bed")','bed remains on mobile');
  await openBed();await until('!!story.townChoice?.visible','mobile choices');
  const mobileNo=await point('story.townChoice.getByName("save-choice-no")','story');
  const saveCount=await evaluate('saves.length');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:mobileNo.x,y:mobileNo.y,radiusX:10,radiusY:10,force:1}]});await delay(100);
  await check('story.townChoice.getByName("save-choice-no").list.some(o=>o.type==="Triangle" && o.visible)','touchscreen press highlights No');
  await screenshot('hanahaku-save-choice-mobile');
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await until('game.scene.isActive("HomeScene") && !game.scene.isActive("StoryScene")','touchscreen No returns home');
  await check('saves.length==='+saveCount,'touchscreen No does not save');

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
