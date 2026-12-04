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
  await evaluate('window.game=window.__battlePreviewGame;game.scene.stop("StageScene");game.registry.set("home-town-area","plaza");game.scene.start("HomeScene");window.s=game.scene.getScene("HomeScene");true');
  await until('game.scene.isActive("HomeScene") && s.townPad?.zone?.input?.enabled','night home');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate('(async()=>{window.people=await import("/src/display/PeopleJournal.ts");people.openPeopleJournal(document.body);return true})()');
  await check('document.querySelectorAll(".people-journal nav button").length===5 && document.querySelectorAll(".people-journal nav button:disabled").length===4','three town NPCs start locked');
  await evaluate('document.querySelector(".people-journal").close();true');
  await evaluate('s.children.getByName("town-npc-priest").emit("pointerup",{getDistance:()=>0});true');
  await until('game.scene.isActive("StoryScene") && s.scene.isPaused()','NPC conversation');
  await check('!localStorage.getItem("hanahakuMetPeople:guest")','opening conversation does not unlock yet');
  await evaluate('game.scene.getScene("StoryScene").finishScenario();true');
  await until('game.scene.isActive("HomeScene")','conversation closed');
  await evaluate('people.openPeopleJournal(document.body);true');
  await check('document.querySelectorAll(".people-journal nav button")[2].disabled===false && document.querySelectorAll(".people-journal nav button")[3].disabled','only spoken NPC unlocks');
  await evaluate('document.querySelectorAll(".people-journal nav button")[2].click();true');
  const defaultProfile=JSON.parse(readFileSync('php/town/defaults.json','utf8')).npcs.priest;
  await check(`!!document.querySelector(".people-journal article img") && document.querySelector(".people-journal article p").textContent===${JSON.stringify(defaultProfile.journalDescription)}`, 'portrait and default character description');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(250);
  await check('(()=>{const r=document.querySelector(".people-journal").getBoundingClientRect();return r.width<=innerWidth && r.height<=innerHeight})()','mobile journal fits viewport');
  await evaluate('document.querySelector(".people-journal").close();true');
  await until('!document.querySelector(".people-journal")','previous journal removed');
  await evaluate('localStorage.setItem("hanahakuCurrentUser",JSON.stringify({id:987654321}));people.openPeopleJournal(document.body);true');
  await check('document.querySelectorAll(".people-journal nav button")[2].disabled','another account has no conversation flag');
  if(errors.length) throw Error(errors.join('\n'));} finally {
  socket?.close(); chrome?.kill();
  await server.close();
  await delay(500);
  // 自分で作成した一時プロファイルだけを削除する。
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('hanahaku-ui-check-')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ブラウザ終了待ちでロック中ならOSの一時領域に残す。 */ }
  }
}
