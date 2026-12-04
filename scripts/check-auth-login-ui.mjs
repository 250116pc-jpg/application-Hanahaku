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
  await evaluate('window.game=window.__battlePreviewGame;game.scene.stop("StageScene");game.scene.start("LoginScene");true');
  await until('!!document.querySelector(".auth-remember-option input")','login form');
  await check('!document.querySelector(".auth-remember-option input").checked','remember defaults OFF');
  await evaluate(`window.requests=[];window.realFetch=window.fetch;window.fetch=async(url,options)=>{if(String(url).includes('login.php')){requests.push(JSON.parse(options.body));return new Response(JSON.stringify({ok:false,error:'テスト用エラー'}),{status:401,headers:{'Content-Type':'application/json'}})}return realFetch(url,options)};true`);
  await evaluate(`(()=>{const form=document.querySelector('.flower-auth-form');form.querySelector('[name="email"]').value='trial@example.invalid';form.querySelector('[name="password"]').value='test-password';form.requestSubmit();return true})()`);
  await until('requests.length===1','email request');
  await check('requests[0].remember===false','email sends OFF');
  await evaluate(`document.querySelector('.auth-remember-option input').checked=true;document.querySelector('.flower-auth-form').requestSubmit();true`);
  await until('requests.length===2','remember request');
  await check('requests[1].remember===true','email sends ON');
  await evaluate(`window.googleCallback=undefined;window.google={accounts:{id:{initialize:options=>{window.googleCallback=options.callback},renderButton:()=>{}}}};game.scene.getScene('LoginScene').scene.restart();true`);
  await until('typeof googleCallback==="function"','Google stub');
  await check('!document.querySelector(".auth-remember-option input").checked','remember is not stored after leaving login');
  await evaluate(`googleCallback({credential:'test-token'});true`);
  await until('requests.length===3','Google request');
  await check('requests[2].remember===false && requests[2].credential==="test-token"','Google sends OFF');
  await evaluate(`document.querySelector('.auth-remember-option input').checked=true;googleCallback({credential:'test-token'});true`);
  await until('requests.length===4','Google remember request');
  await check('requests[3].remember===true','Google sends ON');
  for (const size of [{width:1280,height:720,mobile:false},{width:844,height:390,mobile:true}]) {
    await call('Emulation.setDeviceMetricsOverride',{...size,deviceScaleFactor:1});await delay(350);
    await evaluate('document.querySelector(".auth-remember-option").scrollIntoView({block:"center"});true');
    await check(`(()=>{const box=document.querySelector('.auth-remember-option').getBoundingClientRect();return box.width>0 && box.left>=0 && box.right<=innerWidth+1})()`,'remember option fits '+(size.mobile?'mobile':'PC'));
    const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(path.join(os.tmpdir(),'hanahaku-auth-remember-'+(size.mobile?'mobile':'pc')+'.png'),Buffer.from(shot.data,'base64'));
  }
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
