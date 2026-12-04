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
  await evaluate('window.game=window.__battlePreviewGame;window.s=game.scene.getScene("StageScene");window.originalGame=game;window.originalPlayer=s.player;window.position={x:s.player.x,y:s.player.y};s.hud.openSettings();true');
  await until('s.scene.isPaused() && game.scene.isActive("SettingsScene")','settings over battle');
  await delay(350);
  await evaluate('window.settings=game.scene.getScene("SettingsScene");settings.renderTab("display");true');
  for(const quality of ['smooth','crisp','smooth']) {
    const loading=await evaluate(`(async()=>{const task=settings.updateDisplay({...settings.display,quality:${JSON.stringify(quality)}});const visible=!!document.querySelector('.scene-loading');await task;return visible})()`);
    if(!loading)throw Error('No quality loading indicator');
    await check(`game.config.pixelArt===${quality==='crisp'} && game.renderer.config.antialias===${quality==='smooth'} && game.textures.get('stage-terrain').source[0].glTexture.minFilter===${quality==='smooth'?9729:9728}`,quality+' GPU texture filter applied without reload');
    await check('game===originalGame && s.player===originalPlayer && s.player.x===position.x && s.player.y===position.y && s.scene.isPaused() && game.scene.isActive("SettingsScene")','same game and battle retained');
    await check('!document.querySelector(".scene-loading") && settings.input.enabled','loading and input lock cleared');
  }
  const counts={};
  for(const fps of [30,60,120]) {
    await evaluate(`settings.updateDisplay({...settings.display,maxFps:${fps}})`);
    await delay(250);
    await check(`game.loop.fpsLimit===${fps} && game.loop.targetFps===${fps} && Math.abs(game.loop._limitRate-1000/${fps})<.01`,'FPS '+fps+' applied without reload');
    counts[fps]=await evaluate('new Promise(resolve=>{let n=0;const count=()=>n++;game.events.on("poststep",count);setTimeout(()=>{game.events.off("poststep",count);resolve(n)},1500)})');
    console.log('Measured '+fps+' limit: '+counts[fps]+' frames / 1.5 seconds');
  }
  if(counts[30]>51 || counts[60]<=counts[30])throw Error('FPS limiter did not affect actual frames '+JSON.stringify(counts));
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
  await evaluate('settings.closeSettings();true');
  await until('s.scene.isActive() && !game.scene.isActive("SettingsScene")','battle resumed');
  await check('game===originalGame && s.player===originalPlayer && game.canvas.style.imageRendering==="auto"','return retains selected quality');
  if(errors.length) throw Error(errors.join('\n'));} finally {
  socket?.close(); chrome?.kill();
  await server.close();
  await delay(500);
  // 自分で作成した一時プロファイルだけを削除する。
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('hanahaku-ui-check-')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ブラウザ終了待ちでロック中ならOSの一時領域に残す。 */ }
  }
}
