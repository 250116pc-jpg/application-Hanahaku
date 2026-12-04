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
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await call('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:4});
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('hanahakuCurrentUser', JSON.stringify({id:987654321}));localStorage.setItem('hanahaku.formation.v3:987654321', '[1,null,null,null]');` });
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/?tutorial-preview=1` });
  await until('Boolean(window.__battlePreviewGame?.scene.getScene("StageScene")?.tutorial)', 'tutorial ready');
  await evaluate('window.s = window.__battlePreviewGame.scene.getScene("StageScene");true');
  // The preview itself never saves completion; exercise the production controller with test-only data.
  await check('s.tutorial.accountId===null', 'preview does not save completion');
  await evaluate('(async()=>{const {BattleTutorial}=await import("/src/Scene/stage/BattleTutorial.ts");s.tutorial.destroy();s.tutorial.panel.destroy(true);s.tutorial.replay.destroy();s.tutorial.ring.destroy();s.tutorial.targetLabel.destroy();s.tutorial=new BattleTutorial(s,s.player,s.enemies,s.hud);return true;})()');
  const key = async (code, type) => call('Input.dispatchKeyEvent', { type, key: code, code, windowsVirtualKeyCode: {ArrowRight:39,ArrowLeft:37,ArrowUp:38,ArrowDown:40,KeyZ:90,Digit1:49}[code] });
  const press = async (code, ms = 100) => { await key(code, 'keyDown'); await delay(ms); await key(code, 'keyUp'); };
  const clickObject = async (expression, hold = 50) => {
    const point = await evaluate(`(()=>{const r=(${expression}).getBounds();const c=s.game.canvas.getBoundingClientRect();return {x:c.x+(r.x+r.width/2)*c.width/s.scale.width,y:c.y+(r.y+r.height/2)*c.height/s.scale.height};})()`);
    await call('Input.dispatchMouseEvent', { type:'mouseMoved', ...point, button:'none' });
    await call('Input.dispatchMouseEvent', { type:'mousePressed', ...point, button:'left', clickCount:1 });
    await delay(hold);
    await call('Input.dispatchMouseEvent', { type:'mouseReleased', ...point, button:'left', clickCount:1 });
    await delay(150);
  };
  await check('s.tutorial.step===0 && s.player.tutorialProtected && s.enemies.length===3 && s.enemies.every(e=>e.tutorialWaiting)', 'start and safe enemies');
  await check('(()=>{const hp=s.player.health;s.player.receiveDamage(9999);return hp===s.player.health})()', 'no damage while learning');
  await delay(800);
  // Walk against a waiting enemy long enough that a pushable body would visibly slide.
  await evaluate('s.tutorial.skip.emit("pointerup");s.tutorial.start();s.tutorial.step=3;s.tutorial.showLesson();s.player.setPosition(s.enemies[0].x-90,s.enemies[0].y);s.player.setVelocity(0,0);true');
  await delay(700);
  const enemyX = await evaluate('s.enemies[0].x');
  await press('ArrowRight', 1800);
  await check(`Math.abs(s.enemies[0].x-${enemyX})<1 && s.player.body.right<=s.enemies[0].body.left+2`, 'walking into enemy stops player without pushing enemy');
  await press('ArrowLeft', 800);
  await check(`s.player.body.right<s.enemies[0].body.left-30 && Math.abs(s.enemies[0].x-${enemyX})<1`, 'player can back away from enemy barrier');
  await evaluate('s.player.setPosition(170,400);s.player.setVelocity(0,0);true');
  await delay(700);
  await evaluate('s.tutorial.start();true');
  mkdirSync(new URL('../review-assets/', import.meta.url), { recursive: true });
  const initial = await call('Page.captureScreenshot', { format:'png' });
  writeFileSync(new URL('../review-assets/battle-tutorial-start.png', import.meta.url), Buffer.from(initial.data,'base64'));
  await press('ArrowRight', 450);
  await until('s.tutorial.step===1', 'walk');
  await press('ArrowUp');
  await until('s.tutorial.step===2', 'jump');
  await press('ArrowDown', 1600);
  await until('s.tutorial.step===3', 'guard');
  await delay(400);
  // Approach the actual first enemy; the sword must hit, not merely be clicked.
  await evaluate('s.player.setPosition(s.enemies[0].x-68,s.enemies[0].y);s.player.setVelocity(0,0);s.player.setFlipX(false);true');
  await delay(700);
  await press('KeyZ');
  await until('s.tutorial.step===4', 'sword hit');
  await check('s.enemies.every(e=>!e.isDefeated)', 'practice does not kill enemies');
  await delay(600);
  await press('Digit1');
  await until('!s.tutorial.isLearning', 'skill and finish');
  await check('!s.player.tutorialProtected && s.enemies.every(e=>!e.tutorialWaiting)', 'safety released after finish');
  await check('JSON.parse(localStorage.getItem("hanahakuStageProgress:987654321")).pending.some(p=>p.id==="battle-tutorial")', 'per account completion saved');
  await delay(3700);
  await clickObject('s.tutorial.replay');
  await check('s.tutorial.step===0 && s.player.tutorialProtected', 'replay starts');
  await clickObject('s.tutorial.skip');
  await check('!s.tutorial.isLearning && !s.player.tutorialProtected', 'skip releases safety');
  // Empty formation must never trap the player at the skill lesson.
  await evaluate('s.hud.formation=[null,null,null,null];s.tutorial.start();s.tutorial.step=4;s.tutorial.showLesson();window.savedPending=localStorage.getItem("hanahakuStageProgress:987654321")');
  await check('s.tutorial.continueButton.visible && !s.hud.getTutorialSkill().available', 'empty formation has an exit');
  await clickObject('s.tutorial.continueButton');
  await check('!s.tutorial.isLearning && !s.player.tutorialProtected && localStorage.getItem("hanahakuStageProgress:987654321")===savedPending', 'skipped skill stays replayable');
  // Scene restarts remove listeners; a later stage must not get a tutorial.
  await evaluate('s.scene.restart({stageId:4,stageNumber:"1-2"});true');
  await until('s.hud?.isReady && s.stageId===4 && !s.tutorial', 'other stage');
  await check('!s.tutorial && !s.player.tutorialProtected && s.events.listenerCount("battle-skill-used")===0', 'other stages and shutdown cleanup');
  await evaluate('localStorage.setItem("hanahaku.formation.v3:987654321","[1,null,null,null]");s.scene.restart({stageId:2,stageNumber:"1-1"});true');
  await until('s.hud?.isReady && s.tutorial?.step===0', 'touch restart');
  await delay(700);
  const pad = await evaluate('(()=>{const r=s.hud.movementPad.getBounds();const c=s.game.canvas.getBoundingClientRect();return {x:c.x+r.centerX*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height,r:r.width/2*c.width/s.scale.width}})()');
  const touch = async (type, points) => { await call('Input.dispatchTouchEvent', {type, touchPoints:points.map(p=>({...p,radiusX:10,radiusY:10,force:1}))});await delay(100); };
  await touch('touchStart',[{id:1,x:pad.x,y:pad.y}]);
  await check('s.player.touchDirection===0', 'joystick center dead zone');
  await touch('touchMove',[{id:1,x:pad.x+pad.r*.3,y:pad.y}]);
  await check('s.player.touchDirection>0 && s.player.touchDirection<1', 'joystick proportional speed');
  await touch('touchMove',[{id:1,x:pad.x-pad.r*.5,y:pad.y}]);
  await check('s.player.touchDirection<0', 'joystick switches direction while dragging');
  const finger = {id:1,x:pad.x+pad.r*.8,y:pad.y};
  await touch('touchMove',[finger]);
  await until('s.tutorial.step===1', 'touch movement');
  const jump = await evaluate('(()=>{const r=s.hud.controlButtons.get("stage-jump").container.getBounds();const c=s.game.canvas.getBoundingClientRect();return {x:c.x+r.centerX*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height}})()');
  await touch('touchStart',[finger,{id:2,...jump}]);
  await touch('touchEnd',[{id:2,...jump}]);
  await check('s.player.touchDirection>0', 'second finger release keeps joystick held');
  await touch('touchEnd',[finger]);
  await check('s.player.touchDirection===0 && s.hud.movementPad.knob.x===0', 'touch release centers joystick');
  await until('s.tutorial.step===2', 'touch jump');
  await delay(500);
  await clickObject('s.hud.controlButtons.get("stage-guard").container', 1600);
  await until('s.tutorial.step===3', 'touch guard');
  await check('!s.player.isGuarding()', 'touch guard released');
  await press('Escape');
  await check('!s.tutorial.isLearning && !s.player.tutorialProtected', 'keyboard skip');
  await press('KeyH');
  await check('s.tutorial.step===0 && s.player.tutorialProtected', 'keyboard replay');
  await evaluate('(async()=>{const ui=await import("/src/display/UiLayoutSettings.ts");ui.updateUiLayoutSettings({gui:{scale:.85,offsetX:12,offsetY:8}});return true})()');
  await delay(200);
  const scaled = await evaluate('(()=>{const r=s.hud.movementPad.getBounds();const c=s.game.canvas.getBoundingClientRect();return {x:c.x+r.centerX*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height,r:r.width/2*c.width/s.scale.width}})()');
  await touch('touchStart',[{id:3,x:scaled.x,y:scaled.y}]);
  const scaledFinger={id:3,x:scaled.x+scaled.r*.8,y:scaled.y};
  await touch('touchMove',[scaledFinger]);
  await check('s.player.touchDirection>0', 'joystick after GUI scale and offset');
  await evaluate('s.scene.pause();true');
  await until('s.scene.isPaused() && s.player.touchDirection===0 && s.hud.movementPad.knob.x===0', 'pause releases joystick');
  console.log('PASS pause releases joystick');
  await touch('touchEnd',[scaledFinger]);
  await evaluate('s.scene.resume();true');
  await until('s.scene.isActive()', 'resume before mobile viewport');
  // Actual SettingsScene buttons persist pad size and update the paused battle immediately.
  await evaluate('s.hud.openSettings();true');
  await until('s.scene.isPaused() && s.game.scene.isActive("SettingsScene")', 'battle settings');
  await delay(400);
  await evaluate('window.settings=s.game.scene.getScene("SettingsScene");settings.renderTab("display");true');
  const sizeButton = label => `(()=>{const walk=o=>o.getData?.("label")?.text===${JSON.stringify(label)}&&o.y===523?o:o.list?.map(walk).find(Boolean);return walk(settings.body)})()`;
  await clickObject(sizeButton('大きめ'));
  const settingsShot=await call('Page.captureScreenshot',{format:'png'});
  writeFileSync(new URL('../review-assets/battle-pad-size-settings.png',import.meta.url),Buffer.from(settingsShot.data,'base64'));
  await check('s.hud.movementPad.container.scaleX===1.25 && JSON.parse(localStorage.getItem("flowerLinkDisplaySettings")).virtualPadSize==="large"', 'large pad setting saved and applied');
  await clickObject(sizeButton('小さめ'));
  await check('s.hud.movementPad.container.scaleX===.8', 'small pad updates visual and hit area');
  await clickObject(sizeButton('標準'));
  await check('s.hud.movementPad.container.scaleX===1', 'standard pad restored');
  await evaluate('settings.closeSettings();true');
  await until('s.scene.isActive() && !s.game.scene.isActive("SettingsScene")', 'return from settings');
  await check('(async()=>{const d=await import("/src/display/DisplaySettings.ts");return d.loadDisplaySettings().virtualPadSize==="standard"})()', 'pad size reloads from storage');
  await call('Emulation.setDeviceMetricsOverride', {width:844,height:390,deviceScaleFactor:1,mobile:true});
  await delay(400);
  await check('(()=>{const r=s.game.canvas.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=-1&&r.right<=845&&r.top>=-1&&r.bottom<=391})()', 'mobile landscape canvas fits viewport');
  const mobile = await evaluate('(()=>{const r=s.hud.movementPad.getBounds();const c=s.game.canvas.getBoundingClientRect();return {x:c.x+r.centerX*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height,r:r.width/2*c.width/s.scale.width}})()');
  await touch('touchStart',[{id:4,x:mobile.x,y:mobile.y}]);
  const mobileFinger={id:4,x:mobile.x+mobile.r*.8,y:mobile.y};
  await touch('touchMove',[mobileFinger]);
  await check('s.player.touchDirection>0', 'mobile viewport joystick input');
  await touch('touchEnd',[mobileFinger]);
  const mobileShot=await call('Page.captureScreenshot',{format:'png'});
  writeFileSync(new URL('../review-assets/battle-tutorial-mobile.png',import.meta.url),Buffer.from(mobileShot.data,'base64'));
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('PASS battle tutorial browser checks');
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
