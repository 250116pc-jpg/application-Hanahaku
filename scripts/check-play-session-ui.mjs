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
  await call('Page.addScriptToEvaluateOnNewDocument',{source:"(()=>{localStorage.setItem('hanahakuCurrentUser',JSON.stringify({id:321}));window.mockServer=JSON.parse(localStorage.getItem('save-test-server')??'null')??{active:'',begins:0,confirmed:{coin:10000,count:0,formation:[1,null,null,null]},working:{coin:10000,count:0,formation:[1,null,null,null]}};const persist=()=>localStorage.setItem('save-test-server',JSON.stringify(mockServer));const real=fetch;const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});window.fetch=async(url,options)=>{const endpoint=String(url);if(!/stage\\/play-session.php|shop\\/state.php|stage\\/savepoint.php|stage\\/progress.php/.test(endpoint))return real(url,options);const body=JSON.parse(options.body);if(endpoint.endsWith('play-session.php')){mockServer.begins++;if(mockServer.active!==body.playSessionId)mockServer.working=structuredClone(mockServer.confirmed);mockServer.active=body.playSessionId;persist();if(window.delayBegin)await new Promise(resolve=>window.resumeBegin=resolve);if(window.loseBegin){window.loseBegin=false;throw new TypeError('lost response')}return reply({ok:true,accountId:body.expectedAccountId,playSessionId:body.playSessionId,formation:mockServer.confirmed.formation});}if(body.playSessionId!==mockServer.active)return reply({ok:false,error:'stale'},409);if(endpoint.endsWith('state.php')){if(body.action==='buy'){mockServer.working.coin-=400*body.quantity;mockServer.working.count+=body.quantity;}persist();return reply({ok:true,coin:mockServer.working.coin,items:{3:mockServer.working.count}});}if(endpoint.endsWith('savepoint.php')){mockServer.confirmed=structuredClone(mockServer.working);mockServer.confirmed.formation=body.formation;persist();return reply({ok:true,savedAt:'2026-12-07T00:00:00Z'});}return reply({ok:true,accountId:body.expectedAccountId,progress:{completedStageIds:[],completedStorySceneIds:[],coins:mockServer.working.coin,heroExperience:0}});};})();"});
  await call('Page.navigate',{url:`http://127.0.0.1:${port}/?tutorial-preview=1`});
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','game');
  await evaluate(`(async()=>{window.api=await import('/src/auth/PhpApi.ts');window.play=await import('/src/auth/PlaySession.ts');await Promise.all([api.requestPhpJson('shop/state.php'),api.requestPhpJson('shop/state.php')]);return true})()`);
  await check('mockServer.begins===1','concurrent first API calls share one restore');
  await evaluate(`api.requestPhpJson('shop/state.php',{body:{action:'buy',itemId:3,quantity:5}})`);
  await check('mockServer.working.coin===8000 && mockServer.working.count===5','client sees provisional purchase');
  await evaluate('window.__battlePreviewGame=undefined;true');await call('Page.reload');
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','reload');
  await evaluate(`(async()=>{window.api=await import('/src/auth/PhpApi.ts');window.play=await import('/src/auth/PlaySession.ts');await api.requestPhpJson('shop/state.php');return true})()`);
  await check('mockServer.begins===2 && mockServer.working.coin===10000 && mockServer.working.count===0','actual page reload restores last confirmed state');
  await evaluate(`(async()=>{await api.requestPhpJson('shop/state.php',{body:{action:'buy',itemId:3,quantity:5}});localStorage.setItem('hanahaku.formation.v3:321',JSON.stringify([null,1,null,null]));await api.requestPhpJson('stage/savepoint.php');return true})()`);
  await check('mockServer.confirmed.count===5 && mockServer.confirmed.formation[1]===1','bed request includes current formation');
  await evaluate(`(async()=>{await api.requestPhpJson('shop/state.php',{body:{action:'buy',itemId:3,quantity:1}});play.resetPlaySession();await api.requestPhpJson('shop/state.php');return true})()`);
  await check('mockServer.working.count===5 && JSON.parse(localStorage.getItem("hanahaku.formation.v3:321"))[1]===1','confirmed inventory and formation restore together');
  await evaluate(`(async()=>{play.resetPlaySession();window.loseBegin=true;try{await api.requestPhpJson('shop/state.php')}catch{}window.failedToken=mockServer.active;await api.requestPhpJson('shop/state.php');return true})()`);
  await check('mockServer.active===failedToken','lost start response retries same play token');
  await evaluate(`play.resetPlaySession();window.delayBegin=true;window.lateResult='pending';api.requestPhpJson('shop/state.php').then(()=>lateResult='accepted',()=>lateResult='rejected');true`);
  await until('typeof resumeBegin==="function"','delayed begin');
  await evaluate(`localStorage.setItem('hanahakuCurrentUser',JSON.stringify({id:654}));localStorage.setItem('hanahaku.formation.v3:654',JSON.stringify([2,null,null,null]));resumeBegin();true`);
  await until('lateResult!=="pending"','late result');
  await check('lateResult==="rejected" && JSON.parse(localStorage.getItem("hanahaku.formation.v3:654"))[0]===2','late previous-account restore cannot overwrite current account');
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
