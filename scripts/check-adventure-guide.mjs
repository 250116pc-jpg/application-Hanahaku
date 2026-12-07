import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' });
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
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await call('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:4});
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('hanahakuCurrentUser', JSON.stringify({id:987654321}));localStorage.setItem('hanahaku.formation.v3:987654321', '[1,null,null,null]');` });
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/?tutorial-preview=1` });
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.tutorial)', 'tutorial ready');
  await evaluate('window.s = window.__battlePreviewGame.scene.getScene("StageScene");true');

  if (process.argv.includes('--tutorial-progress')) {
    await evaluate(`(() => {
      const originalFetch = window.fetch;
      window.fetch = async (url, options) => {
        if (String(url).endsWith('/stage/play-session.php')) { const body = JSON.parse(options.body); return new Response(JSON.stringify({ ok: true, accountId: body.expectedAccountId, playSessionId: body.playSessionId, formation: [1,null,null,null] })); }
        if (!String(url).endsWith('/stage/progress.php')) return originalFetch(url, options);
        const { expectedAccountId } = JSON.parse(options.body);
        const completed = expectedAccountId === 987654321;
        return new Response(JSON.stringify({ ok: true, accountId: expectedAccountId, progress: {
          battleTutorialCompleted: completed, completedStageIds: completed ? [2] : [],
          completedStorySceneIds: completed ? ['1:1'] : [], coins: 0
        } }));
      };
      localStorage.clear();
      localStorage.setItem('hanahakuCurrentUser', JSON.stringify({ id: 987654321 }));
      window.goalVisible = text => {
        const home = s.game.scene.getScene('HomeScene');
        const search = child => child.text?.includes(text) || child.list?.some(search);
        return home.sys.isActive() && home.children.list.some(search);
      };
      s.scene.start('HomeScene');
      return true;
    })()`);
    await until('goalVisible("物語 2")', 'home objective restored after clearing site data');
    await evaluate(`(() => {
      localStorage.setItem('hanahakuCurrentUser', JSON.stringify({ id: 987654322 }));
      s.game.scene.getScene('HomeScene').scene.restart();
      return true;
    })()`);
    await until('goalVisible("城門") && !goalVisible("物語 2")', 'other account shows the first objective');
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('PASS tutorial progress and account-specific objectives in browser');
  } else {
    const press=async(code,key,virtual)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',code,key,windowsVirtualKeyCode:virtual});await call('Input.dispatchKeyEvent',{type:'keyUp',code,key,windowsVirtualKeyCode:virtual});await delay(120);};
    await press('F1','F1',112);
    await check('document.querySelector(".adventure-dialog").open && s.sys.isPaused()', 'guide opens by keyboard and pauses battle');
    await check('document.querySelector(".adventure-dialog").textContent.includes("花の編成効果") && document.querySelector(".adventure-dialog").textContent.includes("回復薬")','growth and item instructions');
    await check('document.activeElement.textContent.includes("閉じる")','dialog gets focus');
    await press('Escape','Escape',27);
    await check('!document.querySelector(".adventure-dialog").open && s.sys.isActive() && s.input.keyboard.enabled','Escape resumes battle and restores keyboard');
    await evaluate('window.fetchOriginal=window.fetch;window.fetch=async(url,options)=>String(url).includes("/stage/")?new Response(JSON.stringify({ok:true,progress:{completedStageIds:[],completedStorySceneIds:[],coins:0}}),{status:200}):window.fetchOriginal(url,options);s.scene.start("HomeScene");true');
    await until('window.__battlePreviewGame.scene.isActive("HomeScene") && !document.querySelector(".adventure-objective").hidden','home ready');
    await check('document.querySelector(".adventure-objective").textContent.includes("物語 1")','home next objective');
    await evaluate('document.querySelector(".adventure-objective").click();true');
    await check('document.querySelector(".adventure-dialog").open','objective opens details');
    await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(250);
    await check('(()=>{const d=document.querySelector(".adventure-dialog"),r=d.getBoundingClientRect();return r.width<=innerWidth && r.height<=innerHeight && d.scrollWidth<=d.clientWidth+2})()','mobile guide stays inside viewport');
    await press('Escape','Escape',27);
    await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});await delay(200);
    await check('[...document.querySelectorAll(".keyboard-game-button")].some(b=>!b.hidden && b.textContent==="街マップ")','town map has keyboard action');
    await evaluate('document.querySelector(".adventure-objective").focus();true');await press('Enter','Enter',13);
    await check('document.querySelector(".adventure-dialog").open','Enter activates objective button');
    await press('Escape','Escape',27);
    await evaluate('(async()=>{const {nextAdventureObjective}=await import("/src/utils/ui/adventure-guide.ts");window.objectiveAfter=nextAdventureObjective({completedStageIds:[],completedStorySceneIds:["1:1"],coins:0});})()');
    await check('window.objectiveAfter.includes("1-1")','next objective advances after story');
    await evaluate('window.__battlePreviewGame.scene.getScene("HomeScene").scene.start("SelectStageScene",{areaId:1});true');
    await until('window.__battlePreviewGame.scene.isActive("SelectStageScene")','stage selection ready');
    await delay(350);
    await evaluate('window.select=window.__battlePreviewGame.scene.getScene("SelectStageScene");select.stageProgress={completedStageIds:[2,4,6,8,10],completedStorySceneIds:["1:1","1:3","1:5","1:7","1:9","1:11"],coins:1170};select.openStageInfo(select,select.stages.find(s=>s.id===10));true');
    await delay(250);
    await check('[...document.querySelectorAll(".keyboard-game-button")].some(b=>!b.hidden && b.textContent==="ステージ詳細を閉じる")','stage detail can close by keyboard');
    if(errors.length)throw new Error(errors.join('\n'));
    console.log('PASS adventure guide browser checks');
  }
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
