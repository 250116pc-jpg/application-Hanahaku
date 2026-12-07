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
  await call('Emulation.setDeviceMetricsOverride',{width:1900,height:890,deviceScaleFactor:1,mobile:false});
  await evaluate('window.game=window.__battlePreviewGame;game.scene.stop("StageScene");game.scale.setGameSize(1538,720);game.scene.start("TitleScene");true');
  await until('game.scene.isActive("TitleScene") && !!game.scene.getScene("TitleScene").textures.exists("title-logo")','title');
  await evaluate(`(async()=>{const {openSceneWithLoading}=await import('/src/utils/ui/scene-loading.ts');openSceneWithLoading(game.scene.getScene('TitleScene'),'SettingsScene',{returnScene:'TitleScene',resumeOnClose:true});return true})()`);
  await until('game.scene.isActive("SettingsScene") && game.scene.getScene("SettingsScene").tabs?.length>0 && !document.querySelector(".scene-loading")','title settings');await delay(400);
  await evaluate('window.settings=game.scene.getScene("SettingsScene");window.walk=o=>[o,...(o.list??[]).flatMap(walk)];window.bg=settings.children.list.flatMap(walk).find(o=>o.texture?.key==="settings-background");true');
  console.log('BACKGROUND '+JSON.stringify(await evaluate('({returnScene:settings.returnScene,resumeOnClose:settings.resumeOnClose,titleVisible:game.scene.getScene("TitleScene").sys.isVisible(),titlePaused:game.scene.isPaused("TitleScene"),viewport:{w:settings.scale.width,h:settings.scale.height},background:bg.getBounds()})')));
  await check('(()=>{const r=bg.getBounds();return r.left<=0 && r.top<=0 && r.right>=settings.scale.width && r.bottom>=settings.scale.height})()','standalone background covers wide viewport');
  await evaluate(`(async()=>{const {updateUiLayoutSettings}=await import('/src/display/UiLayoutSettings.ts');updateUiLayoutSettings({gui:{scale:.7,offsetX:30,offsetY:10}});return true})()`);await delay(150);
  await check('(()=>{const r=bg.getBounds();return r.left<=0 && r.top<=0 && r.right>=settings.scale.width && r.bottom>=settings.scale.height})()','background ignores GUI scale and offset');
  const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(path.join(os.tmpdir(),'hanahaku-settings-background-after.png'),Buffer.from(shot.data,'base64'));
  await evaluate('game.scale.setGameSize(1280,900);true');await delay(150);
  await check('(()=>{const r=bg.getBounds();return r.left<=0 && r.top<=0 && r.right>=settings.scale.width && r.bottom>=settings.scale.height})()','background refits taller viewport');
  await evaluate('settings.closeSettings();true');
  await until('game.scene.isActive("TitleScene") && !game.scene.isActive("SettingsScene") && !document.querySelector(".scene-loading")','return to title');
  await evaluate(`(async()=>{const {updateUiLayoutSettings}=await import('/src/display/UiLayoutSettings.ts');updateUiLayoutSettings({gui:{scale:1,offsetX:0,offsetY:0}});game.scene.stop('TitleScene');game.scale.setGameSize(1538,720);game.scene.start('HomeScene');return true})()`);
  await until('game.scene.isActive("HomeScene") && !!game.scene.getScene("HomeScene").townPad','home');
  await evaluate('game.scene.pause("HomeScene");game.scene.getScene("HomeScene").scene.launch("SettingsScene",{returnScene:"HomeScene",resumeOnClose:true});game.scene.bringToTop("SettingsScene");true');
  await until('game.scene.isActive("SettingsScene") && game.scene.getScene("SettingsScene").input.enabled','home settings');await delay(300);
  await evaluate('window.settings=game.scene.getScene("SettingsScene");true');
  await check('!settings.children.list.flatMap(walk).some(o=>o.texture?.key==="settings-background") && !!settings.popupShade && game.scene.isPaused("HomeScene")','home popup retains original background without standalone image');
  await evaluate('settings.closeSettings();true');
  await until('game.scene.isActive("HomeScene") && !game.scene.isActive("SettingsScene")','home resumed');
  await check('game.scene.getScene("HomeScene").sys.isVisible() && game.scene.getScene("HomeScene").input.enabled','return restores visible usable home');
  if(errors.length)throw Error(errors.join('\n'));
} finally {
  socket?.close(); chrome?.kill();
  await server.close();
  await delay(500);
  // 自分で作成した一時プロファイルだけを削除する。
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('hanahaku-ui-check-')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ブラウザ終了待ちでロック中ならOSの一時領域に残す。 */ }
  }
}
