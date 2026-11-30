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
  await call('Emulation.setDeviceMetricsOverride', {width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:4});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.shopActions=[];
    const realFetch=window.fetch.bind(window);
    window.fetch=(input,init)=>{
      if(String(input).includes('/shop/state.php')) {
        window.shopActions.push(JSON.parse(init?.body ?? '{}').action);
        return Promise.resolve(new Response(JSON.stringify({ok:true,coin:0,items:{}}),{headers:{'Content-Type':'application/json'}}));
      }
      return realFetch(input,init);
    };
  `});
  await call('Page.navigate',{url:`http://127.0.0.1:${port}/?tutorial-preview=1`});
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.tutorial)','ready');
  await evaluate('window.game=window.__battlePreviewGame;window.s=game.scene.getScene("StageScene");window.contractStarts=0;game.scene.getScene("ContractScene").events.on("create",()=>contractStarts++);true');
  const pressE=async()=>{
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'e',code:'KeyE',windowsVirtualKeyCode:69});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'e',code:'KeyE',windowsVirtualKeyCode:69});
    await delay(150);
  };
  const setup=async()=>{
    await evaluate('s.tutorial.finish(false);s.createRescuePoint(s.physics.world.bounds.width-96);true');
    await delay(200);
  };
  const unlock=async()=>{
    await evaluate('s.enemies.forEach(e=>e.receiveDamage(999999));s.updateRescuePoint();true');
    await delay(200);
  };
  const approach=async()=>{
    await evaluate('s.player.setPosition(s.rescueX-50,s.rescueGroundY);s.player.setVelocity(0,0);s.updateRescuePoint();true');
    await delay(350);
  };
  await setup();
  await check('document.querySelector(".flower-rescue-guide").hidden && document.querySelector(".flower-rescue-icon-hit").disabled','locked flower has no active button');
  await pressE();
  await check('!s.isEnding','E cannot bypass sealed flower');
  await unlock();
  await check('document.querySelector(".flower-rescue-guide").hidden && document.querySelector(".flower-rescue-icon-hit").disabled','far player sees no central guide or action');
  await pressE();
  await check('!s.isEnding','E cannot contract from far away');
  await approach();
  await check('!document.querySelector(".flower-rescue-guide").hidden && !document.querySelector(".flower-rescue-icon-hit").disabled && s.rescueSeal.input.enabled','nearby flower enables icon interaction');
  await check('!s.tutorial.panel.visible && !s.tutorial.replay.visible','tutorial does not overlap rescue guide');
  await check('document.querySelector(".flower-rescue-bubble").textContent.includes("ジニア") && document.querySelector(".flower-rescue-bubble").textContent.includes("アイコンをタップ") && !document.querySelector(".flower-rescue-action") && !document.querySelector(".flower-rescue-goal")', 'Zinnia guides the flower tap without central panels');
  await evaluate('s.scene.pause();true');
  await until('document.querySelector(".flower-rescue-guide").hidden','pause hides rescue controls');
  await evaluate('document.querySelector(".flower-rescue-icon-hit").click();true');
  await check('!s.isEnding','paused button cannot activate');
  await evaluate('s.scene.resume();true');
  await until('!document.querySelector(".flower-rescue-guide").hidden','resume restores rescue guide');
  await evaluate('s.physics.pause();true');
  await until('document.querySelector(".flower-rescue-guide").hidden','modal physics pause hides rescue guide');
  await evaluate('document.querySelector(".flower-rescue-icon-hit").click();true');
  await check('!s.isEnding','modal pause blocks rescue action');
  await evaluate('s.physics.resume();true');
  await until('!document.querySelector(".flower-rescue-guide").hidden','modal close restores guide');
  await evaluate('s.player.setPosition(s.rescueX-300,s.rescueGroundY);s.updateRescuePoint();true');
  await check('document.querySelector(".flower-rescue-guide").hidden && document.querySelector(".flower-rescue-icon-hit").disabled','walking away removes action');
  await approach();
  mkdirSync(new URL('../review-assets/',import.meta.url),{recursive:true});
  const desktop=await call('Page.captureScreenshot',{format:'png'});
  writeFileSync(new URL('../review-assets/flower-rescue-icon-desktop.png',import.meta.url),Buffer.from(desktop.data,'base64'));
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
  await delay(400);
  await check('(()=>{const r=document.querySelector(".flower-rescue-icon-hit").getBoundingClientRect();const c=s.game.canvas.getBoundingClientRect();const x=c.x+(s.rescueSeal.x-s.cameras.main.scrollX)*c.width/s.scale.width;const y=c.y+(s.rescueSeal.y-s.cameras.main.scrollY)*c.height/s.scale.height;return r.height>=44&&r.width>=44&&r.left>=0&&r.right<=844&&r.top>=0&&r.bottom<=390&&Math.abs(r.x+r.width/2-x)<2&&Math.abs(r.y+r.height/2-y)<2})()','mobile touch target follows the actual flower icon');
  const mobile=await call('Page.captureScreenshot',{format:'png'});
  writeFileSync(new URL('../review-assets/flower-rescue-icon-mobile.png',import.meta.url),Buffer.from(mobile.data,'base64'));
  const point=await evaluate('(()=>{const r=document.querySelector(".flower-rescue-icon-hit").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...point}]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{id:1,...point}]});
  await until('game.scene.isActive("ContractScene")','tap opens actual contract scene');
  await until('!document.querySelector(".scene-loading")','transition finishes');
  await check('contractStarts===1 && !document.querySelector(".flower-rescue-guide")','one transition and no leftover rescue controls');
  await check('shopActions.length===1 && shopActions.every(action=>action==="state")','opening contract does not consume items');
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await evaluate('game.scene.stop("ContractScene");game.scene.start("StageScene",{stageId:2,stageNumber:"1-1"});true');
  await until('game.scene.isActive("StageScene") && s.hud?.isReady && !s.isEnding && s.tutorial?.isLearning','restart stage');
  await setup();await unlock();await approach();
  await check('document.querySelectorAll(".flower-rescue-guide").length===1','restart creates exactly one guide');
  await pressE();
  await until('game.scene.isActive("ContractScene")','E still opens contract');
  await until('!document.querySelector(".scene-loading")','keyboard transition finishes');
  await check('contractStarts===2 && !document.querySelector(".flower-rescue-guide")','keyboard transition cleans up controls');
  await evaluate('game.scene.stop("ContractScene");game.scene.start("StageScene",{stageId:2,stageNumber:"1-1"});true');
  await until('game.scene.isActive("StageScene") && s.hud?.isReady && !s.isEnding && s.tutorial?.isLearning','restart for flower tap');
  await setup();await unlock();await approach();
  const flowerPoint=await evaluate('(()=>{const c=s.game.canvas.getBoundingClientRect();return {x:c.x+(s.rescueSeal.x-s.cameras.main.scrollX)*c.width/s.scale.width,y:c.y+(s.rescueSeal.y-s.cameras.main.scrollY)*c.height/s.scale.height}})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:2,...flowerPoint}]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{id:2,...flowerPoint}]});
  await until('game.scene.isActive("ContractScene")','flower itself can be tapped');
  await until('!document.querySelector(".scene-loading")','flower tap transition finishes');
  await check('contractStarts===3 && !document.querySelector(".flower-rescue-guide")','flower tap cleans up controls');
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('PASS flower rescue interaction checks');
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
