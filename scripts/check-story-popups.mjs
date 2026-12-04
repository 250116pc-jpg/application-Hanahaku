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
  await evaluate('window.game=window.__battlePreviewGame;game.scene.stop("StageScene");game.scene.start("StoryScene",{chapter:1,stage:1});window.s=game.scene.getScene("StoryScene");true');
  await until('game.scene.isActive("StoryScene") && !!s.scenarioText','story ready');
  await evaluate('s.currentIndex=1;s.showScenario();window.heroEntry=s.log.at(-1);s.currentIndex=5;s.showScenario();window.flowerEntry=s.log.at(-1);s.log=Array.from({length:24},(_,i)=>i%3===0?{name:"語り",text:"花の声に導かれ、主人公は街へ向かった。"}:i%3===1?{...heroEntry,text:"冒険の準備ができたよ。\\n次はどこへ向かおう？"}:{...flowerEntry,text:"まずは、旅立ちの城門へ行きましょう。"});window.index=s.currentIndex;s.openLogPopup();true');
  await check('document.querySelectorAll(".story-popup article").length===24 && document.querySelector(".story-popup").open','all conversation entries shown');
  await check('document.querySelector(".story-popup-body").scrollHeight>document.querySelector(".story-popup-body").clientHeight','long log scrolls inside panel');
  await check('s.popupOpen && !s.input.enabled','story input blocked behind log');
  await check('!document.querySelector(".story-popup").textContent.includes("スクロールで")','unnecessary scroll instruction removed');
  await check('!document.querySelector(".story-popup img") && !document.querySelector(".story-log-bubble") && document.querySelectorAll(".story-log-entry h3").length===16','text-only log with speaker names');
  await evaluate('window.findStoryButton=label=>{const find=o=>o.type==="Text"&&o.text===label?o:o.list?.map(find).find(Boolean);return s.children.list.map(find).find(Boolean)};window.normalMenuHeight=findStoryButton("スキップ").height;window.normalCloseHeight=document.querySelector(".story-popup-close").getBoundingClientRect().height;true');
  await check('!!findStoryButton("ログ") && !!findStoryButton("自動送り") && !!findStoryButton("街へ戻る")','Japanese menu labels');
  await evaluate('(async()=>{const d=await import("/src/display/DisplaySettings.ts");d.saveDisplaySettings({...d.loadDisplaySettings(),menuButtonSize:"large"});return true})()');await delay(100);
  await check('findStoryButton("スキップ").height>normalMenuHeight && document.querySelector(".story-popup-close").getBoundingClientRect().height>normalCloseHeight','menu and log buttons grow with menu size setting');
  await check('(()=>{const r=["スキップ","ログ","自動送り","街へ戻る"].map(label=>findStoryButton(label).getBounds());return r.every((b,i)=>i===0 || r[i-1].right<=b.left)})()','large menu buttons do not overlap');

  const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync('C:/Users/250056/Documents/New project/story-log-preview.png',Buffer.from(shot.data,'base64'));
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await delay(100);
  await check('!document.querySelector(".story-popup") && !s.popupOpen && s.input.enabled && s.currentIndex===index','Escape closes log without advancing story');
  await evaluate('s.openSkipPopup();true');
  await check('document.querySelector(".story-popup-confirm").textContent.includes("スキップする")','skip uses themed confirmation');
  await check('!document.querySelector(".story-popup-confirm .story-popup-close") && document.querySelectorAll(".story-popup-confirm button").length===2','confirmation has only continue and action buttons');
  await evaluate('[...document.querySelectorAll(".story-popup button")].find(b=>b.textContent==="会話を続ける").click();true');
  await check('s.input.enabled && !s.popupOpen && s.currentIndex===index','cancel skip retains story');
  await evaluate('s.openConfirmPopup("会話を終えますか？",()=>{});true');
  await check('[...document.querySelectorAll(".story-popup-confirm button")].map(b=>b.textContent).join("/")==="会話を続ける/会話を終える"','unambiguous conversation end labels');
  await evaluate('document.querySelector(".story-popup-confirm footer button").click();true');

  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
  await evaluate('s.openConfirmPopup("シナリオをスキップしますか？",()=>{window.accepted=true});true');await delay(150);
  await check('(()=>{const r=document.querySelector(".story-popup").getBoundingClientRect();return r.width<=innerWidth && r.height<=innerHeight})()','mobile skip fits viewport');
  const skipShot=await call('Page.captureScreenshot',{format:'png'});writeFileSync('C:/Users/250056/Documents/New project/story-skip-preview.png',Buffer.from(skipShot.data,'base64'));
  await evaluate('document.querySelector(".story-popup-primary").click();true');
  await check('window.accepted && !s.popupOpen && s.input.enabled','confirm executes and restores input');
  await evaluate('s.openLogPopup();s.scene.stop();true');await delay(100);
  await check('!document.querySelector(".story-popup")','scene shutdown removes popup');
  if(errors.length) throw Error(errors.join('\n'));} finally {
  socket?.close(); chrome?.kill();
  await server.close();
  await delay(500);
  // 自分で作成した一時プロファイルだけを削除する。
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('hanahaku-ui-check-')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ブラウザ終了待ちでロック中ならOSの一時領域に残す。 */ }
  }
}
