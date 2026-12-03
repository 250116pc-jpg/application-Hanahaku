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
let chrome, socket, original, saved = false;
const api = 'http://localhost/php/アプリケーション開発/application-Hanahaku/php/admin/manage.php';
const request = async body => { const response=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();if(!response.ok||!result.ok)throw new Error(result.error);return result; };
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
  original = await request({action:'townContent'});
  let testHeight=original.content.npcs.priest.height===114?113:114;
  const profileText='図鑑連携テスト\n街で会った人物の紹介文です。';
  await call('Page.navigate',{url:`http://127.0.0.1:${port}/admin/`});
  await until('document.querySelector("#town-editor canvas") && !document.querySelector("#town-editor fieldset").disabled','editor loaded');
  await check('document.querySelectorAll("[data-town-panel=messages] textarea").length===15','all dialogue variants editable');
  await evaluate(`(()=>{const field=[...document.querySelectorAll('#town-editor label')].find(x=>x.textContent.startsWith('図鑑の肩書き')).querySelector('input');field.value='図鑑連携テスト';field.dispatchEvent(new Event('input',{bubbles:true}));const note=[...document.querySelectorAll('#town-editor label')].find(x=>x.textContent.startsWith('キャラ詳細')).querySelector('textarea');note.value=${JSON.stringify(profileText)};note.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);

  await evaluate(`(()=>{const field=[...document.querySelectorAll('#town-editor label')].find(x=>x.textContent.startsWith('街での身長')).querySelector('input');field.value='${testHeight}';field.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#town-editor button[type=submit]').click();return true})()`);
  await until('document.querySelector("#town-editor .status").textContent.startsWith("保存しました")','save through admin');saved=true;
  testHeight++;
  await evaluate(`(()=>{const field=[...document.querySelectorAll('#town-editor label')].find(x=>x.textContent.startsWith('街での身長')).querySelector('input');field.value='${testHeight}';field.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#town-editor button[type=submit]').click();return true})()`);
  await until('document.querySelector("#town-editor .status").textContent.startsWith("保存しました")','second save');
  const content=await request({action:'townContent'});if(content.content.npcs.priest.height!==testHeight)throw new Error('Saved size mismatch');
  console.log('PASS admin UI saves size through real API');
  if(content.content.npcs.priest.journalDescription!==profileText || content.content.npcs.priest.journalRole!=='図鑑連携テスト')throw new Error('Profile not saved');
  console.log('PASS admin profile fields save through API');
  await evaluate('window.scrollTo(0,0);true');await delay(300);
  const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(new URL('../review-assets/town-admin-editor.png',import.meta.url),Buffer.from(shot.data,'base64'));
  await evaluate('[...document.querySelectorAll(".town-tabs button")].find(b=>b.textContent==="会話文").click();true');
  await check('document.querySelectorAll(".town-message-layout section:not([hidden])").length===1','only selected conversation is displayed');
  await evaluate('[...document.querySelectorAll(".town-message-list button")].find(b=>b.textContent==="配達：依頼前").click();true');
  await check('document.querySelector(".town-message-layout section:not([hidden]) h3").textContent==="配達：依頼前"','conversation list switches editor');
  await delay(200);const conversationShot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(new URL('../review-assets/town-admin-conversations.png',import.meta.url),Buffer.from(conversationShot.data,'base64'));
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await delay(200);
  await check('document.documentElement.scrollWidth<=390','admin fits mobile viewport');
  const mobileShot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(new URL('../review-assets/town-admin-mobile.png',import.meta.url),Buffer.from(mobileShot.data,'base64'));
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:`http://127.0.0.1:${port}/?tutorial-preview=1`});
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','game');
  await evaluate('window.game=window.__battlePreviewGame;game.scene.stop("StageScene");game.registry.set("home-town-area","plaza");game.scene.start("HomeScene");window.s=game.scene.getScene("HomeScene");true');
  await until('game.scene.isActive("HomeScene") && !!s.children.getByName("town-npc-priest")','town');
  await check(`Math.abs(s.children.getByName("town-npc-priest").scaleY*s.children.getByName("town-npc-priest").texture.get("standing").height-${testHeight})<.01`,'saved size appears in game after reload');
  await evaluate('(async()=>{localStorage.removeItem("hanahakuCurrentUser");localStorage.setItem("hanahakuMetPeople:guest",JSON.stringify(["priest"]));const people=await import("/src/display/PeopleJournal.ts");people.openPeopleJournal(document.body);return true})()');
  await delay(500);
  await evaluate('document.querySelectorAll(".people-journal nav button")[2].click();true');
  await check(`document.querySelector('.people-journal article strong').textContent==='図鑑連携テスト' && document.querySelector('.people-journal article p').textContent===${JSON.stringify(profileText)}`,'saved profile appears in character journal');
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('PASS admin configuration end-to-end');
} catch (error) {
  console.error(error); process.exitCode = 1;
} finally {
  if(saved && original) { const current=await request({action:'townContent'});await request({action:'setTownContent',content:original.content,revision:current.revision}); }
  socket?.close(); chrome?.kill();
  await server.close();
  await delay(500);
  // 自分で作成した一時プロファイルだけを削除する。
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('hanahaku-ui-check-')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ブラウザ終了待ちでロック中ならOSの一時領域に残す。 */ }
  }
}
