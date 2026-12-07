import { spawn, execFileSync } from 'node:child_process';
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
process.env.VITE_PHP_BASE_URL = 'http://localhost/php/%E3%82%A2%E3%83%97%E3%83%AA%E3%82%B1%E3%83%BC%E3%82%B7%E3%83%A7%E3%83%B3%E9%96%8B%E7%99%BA/application-Hanahaku/php';
const profile = mkdtempSync(path.join(os.tmpdir(), 'hanahaku-ui-check-'));
const server = await createServer({ server: { host: '127.0.0.1', port: 5187, open: false }, logLevel: 'error' });
let chrome, socket, fixture;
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
  const create=`$_SERVER['REQUEST_METHOD']='GET';require 'php/db.php';$password=bin2hex(random_bytes(16));$email='browser-save-'.bin2hex(random_bytes(8)).'@example.invalid';$q=$pdo->prepare('INSERT INTO users(name,email,password_hash,coin,items,stage_data) VALUES(?,?,?,10000,?,?)');$q->execute(['Browser save test',$email,password_hash($password,PASSWORD_DEFAULT),'{}','{}']);echo json_encode(['id'=>(int)$pdo->lastInsertId(),'email'=>$email,'password'=>$password]);`;
  fixture=JSON.parse(execFileSync('C:/xampp/php/php.exe',['-r',create],{windowsHide:true}).toString());
  await call('Page.navigate',{url:`http://localhost:${port}/?tutorial-preview=1`});
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','game');
  const login=await evaluate(`(async()=>{const base=${JSON.stringify(process.env.VITE_PHP_BASE_URL)};const response=await fetch(base+'/login.php',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify({email:fixture.email,password:fixture.password})})});const result=await response.json();if(!result.ok)return false;const {saveCurrentUser}=await import('/src/auth/GoogleSignIn.ts');saveCurrentUser(result.user);return true})()`);
  if(!login)throw Error('Temporary browser login failed');
  await evaluate(`(async()=>{window.api=await import('/src/auth/PhpApi.ts');const state=await api.requestPhpJson('shop/state.php');return state})()`);
  await check(`JSON.parse(localStorage.getItem('hanahakuCurrentUser')).id===${fixture.id}`,'real login cookie and local account agree');
  await evaluate(`api.requestPhpJson('shop/state.php',{body:{action:'buy',itemId:3,quantity:5}})`);
  await check(`(async()=>{const s=await api.requestPhpJson('shop/state.php');return s.coin===8000 && s.items['3']===5})()`,'real browser sees five provisional nutrients');
  await evaluate('window.__battlePreviewGame=undefined;true');await call('Page.reload');
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','real reload');
  await evaluate(`(async()=>{window.api=await import('/src/auth/PhpApi.ts');return await api.requestPhpJson('shop/state.php')})()`);
  await check(`(async()=>{const s=await api.requestPhpJson('shop/state.php');return s.coin===10000 && !s.items['3']})()`,'real reload restores DB inventory and coins');
  await evaluate(`(async()=>{await api.requestPhpJson('shop/state.php',{body:{action:'buy',itemId:3,quantity:5}});await api.requestPhpJson('stage/savepoint.php');return true})()`);
  await evaluate('window.__battlePreviewGame=undefined;true');await call('Page.reload');
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','saved reload');
  await evaluate(`(async()=>{window.api=await import('/src/auth/PhpApi.ts');return await api.requestPhpJson('shop/state.php')})()`);
  await check(`(async()=>{const s=await api.requestPhpJson('shop/state.php');return s.coin===8000 && s.items['3']===5})()`,'real bed save survives browser reload');

  await evaluate(`(async()=>{await api.requestPhpJson('stage/save-slots.php',{body:{action:'save',slot:1,revision:null}});await api.requestPhpJson('shop/state.php',{body:{action:'buy',itemId:3,quantity:2}});await api.requestPhpJson('stage/save-slots.php',{body:{action:'save',slot:2,revision:null}});window.game=window.__battlePreviewGame;game.scene.stop('StageScene');game.registry.set('home-town-area','atelier');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');return true})()`);
  await until('game.scene.isActive("HomeScene") && !!s.townPad','home for slots');await delay(200);
  await evaluate('s.children.getByName("town-scenery").getByName("town-facility-save").emit("pointerup",{getDistance:()=>0});true');
  await until('document.querySelectorAll(".save-slot").length===3','real slot list');
  await evaluate('document.querySelector("[data-mode=load]").click();Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="1").click();document.querySelectorAll(".slots-confirm button")[1].click();true');
  await until('!document.querySelector(".save-slots") && game.scene.isActive("HomeScene")','real loaded home');
  await check(`(async()=>{const s=await api.requestPhpJson('shop/state.php');return s.coin===8000 && s.items['3']===5})()`,'real UI slot load restores matching DB inventory and coins');
  await evaluate('window.__battlePreviewGame=undefined;true');await call('Page.reload');
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.hud?.isReady)','loaded reload');
  await check(`(async()=>{const {requestPhpJson}=await import('/src/auth/PhpApi.ts');const s=await requestPhpJson('shop/state.php');return s.coin===8000 && s.items['3']===5})()`,'loaded slot remains confirmed after actual browser reload');
  if(errors.length)throw Error(errors.join('\n'));
} catch (error) {
  console.error(error); process.exitCode = 1;
} finally {
  if(fixture) {
    const cleanup=`$_SERVER['REQUEST_METHOD']='GET';require 'php/db.php';$id=(int)$argv[1];$q=$pdo->prepare('SELECT email FROM users WHERE id=?');$q->execute([$id]);if($q->fetchColumn()!==$argv[2])throw new RuntimeException('Fixture mismatch');foreach(['player_skill_states','player_flowers','auth_sessions','users'] as $table){$column=$table==='users'?'id':'user_id';$q=$pdo->prepare('DELETE FROM '.$table.' WHERE '.$column.'=?');$q->execute([$id]);}`;
    execFileSync('C:/xampp/php/php.exe',['-r',cleanup,String(fixture.id),fixture.email],{windowsHide:true});
    console.log('PASS temporary browser-test account removed');
  }
  socket?.close(); chrome?.kill();
  await server.close();
  await delay(500);
  // 自分で作成した一時プロファイルだけを削除する。
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('hanahaku-ui-check-')) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ブラウザ終了待ちでロック中ならOSの一時領域に残す。 */ }
  }
}
