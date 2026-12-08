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
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:600,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:4});
  await call('Page.navigate',{url:`http://127.0.0.1:${port}/?tutorial-preview=1`});
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','game');

  await evaluate("window.game=window.__battlePreviewGame;game.scene.stop('StageScene');game.registry.set('home-town-area','atelier');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');true");
  await until('game.scene.isActive("HomeScene") && !!s.townPad','home');
  await check('game.scale.width===1280 && game.scale.height===720','short desktop window starts in fixed 16:9 coordinates');
  // A fullscreen change changes the CSS viewport; the game coordinates stay fixed.
  await call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await delay(250);
  const fills=()=>evaluate('(()=>{const r=game.canvas.getBoundingClientRect();return Math.abs(r.x)<2&&Math.abs(r.y)<2&&Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2})()');
  await check('game.scale.width===1280 && game.scale.height===720','fullscreen keeps the same coordinates');
  if(!await fills())throw Error('Home canvas leaves bars at 1920x1080');console.log('PASS home fills 16:9 fullscreen without bars');
  await evaluate("window.pad=s.townPad;window.beforeX=s.children.getByName('town-player').x;true");
  const point=await evaluate('(()=>{const r=pad.getBounds(),c=game.canvas.getBoundingClientRect();return {x:c.x+(r.centerX+r.width*.35)*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height}})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...point,radiusX:8,radiusY:8,force:1}]});await delay(180);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await check("s.children.getByName('town-player').x>beforeX+10",'touch coordinates still match the pad after fullscreen resize');
  const shot=async name=>{const data=await call('Page.captureScreenshot',{format:'png'});writeFileSync(path.join(os.tmpdir(),name+'.png'),Buffer.from(data.data,'base64'))};
  await shot('hanahaku-home-fullscreen-no-bars');
  await evaluate("game.scene.stop('HomeScene');game.scene.start('TitleScene');window.s=game.scene.getScene('TitleScene');true");
  await until('s.children.list.some(o=>o.name==="ui-layout:TitleScene.start")','title');
  if(!await fills())throw Error('Title canvas leaves bars');console.log('PASS title fills the same fullscreen canvas');
  await check("(()=>{const bg=s.children.list.find(o=>o.texture?.key==='title_bg'),r=bg.getBounds();return r.left<=1&&r.top<=1&&r.right>=1279&&r.bottom>=719})()",'title background covers the game viewport');
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:600,deviceScaleFactor:1,mobile:false});await delay(150);
  await call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await delay(150);
  if(!await fills())throw Error('Repeated fullscreen resize leaves bars');console.log('PASS repeated window/fullscreen changes preserve the full canvas');
  await evaluate("game.scene.stop('TitleScene');game.registry.set('home-town-area','plaza');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');true");
  await until('Boolean(s.townPad && s.children.getByName("town-player"))','plaza');
  if(!await fills())throw Error('Plaza canvas leaves bars');console.log('PASS recreated town uses the same fullscreen viewport');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(150);
  await check('(()=>{const r=game.canvas.getBoundingClientRect();return game.scale.width===1280&&game.scale.height===720&&Math.abs(r.y)<2&&Math.abs(r.height-390)<2&&r.left>=0&&r.right<=844})()','wide mobile fills height and preserves the complete game without cropping');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await delay(150);
  await check('!!document.querySelector(".landscape-guide:not([hidden])")','portrait still shows rotation guidance');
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
