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
  await until('game.scene.isActive("HomeScene") && s.townPad?.zone?.input?.enabled','town pad');
  await evaluate('window.player=s.children.getByName("town-player");true');
  await delay(300);
  const padPoint=()=>evaluate('(()=>{const r=s.townPad.getBounds();const c=game.canvas.getBoundingClientRect();return {x:c.x+r.centerX*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height,r:r.width/2*c.width/s.scale.width}})()');
  const touch=async(type,points)=>{await call('Input.dispatchTouchEvent',{type,touchPoints:points.map(p=>({...p,radiusX:10,radiusY:10,force:1}))});await delay(100)};
  const tap=async(x,y,id=1)=>{const p={id,x,y};await touch('touchStart',[p]);await touch('touchEnd',[p])};
  const key=async(code,vk)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:code,code,windowsVirtualKeyCode:vk});await call('Input.dispatchKeyEvent',{type:'keyUp',key:code,code,windowsVirtualKeyCode:vk});await delay(200)};
  const screenPoint=expression=>evaluate(`(()=>{const r=(${expression}).getBounds(),c=game.canvas.getBoundingClientRect();return {x:c.x+(r.centerX-s.cameras.main.scrollX)*c.width/s.scale.width,y:c.y+(r.centerY-s.cameras.main.scrollY)*c.height/s.scale.height}})()`);
  const capture = async name => { const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(new URL('../review-assets/'+name+'.png',import.meta.url),Buffer.from(shot.data,'base64')); };
  const storyPoint = expression => evaluate(`(()=>{const r=(${expression}).getBounds(),c=game.canvas.getBoundingClientRect();return {x:c.x+r.centerX*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height}})()`);
  const openNpc = async (id, useLabel = false) => { const point=await screenPoint('s.children.getByName("town-npc-'+(useLabel ? 'label-' : '')+id+'")');await tap(point.x,point.y);await until('game.scene.isActive("StoryScene") && game.scene.getScene("StoryScene").scenarioText?.text','story event');await evaluate('window.story=game.scene.getScene("StoryScene");true');await delay(200); };
  const accept = async () => { for(let i=0;i<10 && !await evaluate('!!story.townChoice?.visible');i++)await tap(650,580);await check('!!story.townChoice?.visible','choice appears after dialogue pages');const point=await storyPoint('story.townChoice');await tap(point.x,point.y); };
  const close = async () => { await key('Escape',27);await until('game.scene.isActive("HomeScene") && !game.scene.isActive("StoryScene")','return to town'); };
  const area = async id => { await evaluate('game.registry.set("home-town-area","'+id+'");s.scene.restart();true');await until('game.scene.isActive("HomeScene") && s.townPad?.zone?.input?.enabled','area loaded');await evaluate('window.player=s.children.getByName("town-player");true');await delay(250); };
  await check('s.children.getByName("town-npc-priest").type==="Sprite" && [4,7].includes(Number(s.children.getByName("town-npc-priest").frame.name))','town uses sprite-sheet frame instead of portrait');
  await evaluate('window.npc=s.children.getByName("town-npc-priest");window.npcStartX=npc.x;true');
  await until('Math.abs(npc.x-npcStartX)>5 && Number(npc.frame.name)>=3 && Number(npc.frame.name)<=8','NPC walks using side frames');
  await evaluate('player.x=npc.x-350*s.scale.width/1280;true');await delay(150);
  await check('!s.children.getByName("town-npc-label-priest").visible','NPC name is hidden at a distance');
  await evaluate('player.x=npc.x-100*s.scale.width/1280;true');await delay(150);
  await check('s.children.getByName("town-npc-label-priest").visible && s.children.getByName("town-npc-label-priest").list.filter(child=>child.type==="Text").length===1','approaching NPC shows name only');
  await evaluate('player.x=npc.x-185*s.scale.width/1280*1.15;true');await delay(100);
  await check('s.children.getByName("town-npc-label-priest").visible','name stays visible at boundary');
  await evaluate('player.x=npc.x-250*s.scale.width/1280*1.15;true');await delay(100);
  await check('!s.children.getByName("town-npc-label-priest").visible','moving away hides name');
  await evaluate('player.x=npc.x-185*s.scale.width/1280*1.15;true');await delay(100);
  await check('!s.children.getByName("town-npc-label-priest").visible','boundary does not flicker back on');
  await evaluate('player.x=npc.x-100*s.scale.width/1280;true');await delay(150);
  const preview=await call('Page.captureScreenshot',{format:'png'});writeFileSync('C:/Users/250056/Documents/New project/npc-proximity-preview.png',Buffer.from(preview.data,'base64'));
  await capture('town-npc-world');
  await openNpc('priest', true);
  await check('Number(npc.frame.name)===4','NPC faces the protagonist on its left');
  await check('!s.children.getByName("town-npc-label-priest").visible','name hint hides during conversation');
  const conversationX=await evaluate('npc.x');
  await delay(350);
  await check(`npc.x===${conversationX}`,'NPC stays still while talking');
  await check('game.scene.isPaused("HomeScene") && !s.townPad.container.visible','story pauses town movement');
  await check('story.nameText.text==="司祭少女" && story.scenarioText.y===story.scale.height-170','actual StoryScene window is used');
  await capture('town-npc-dialog');
  await tap(880,48);
  await check('story.popupOpen && story.currentIndex===0','LOG opens without advancing dialogue');
  await evaluate('document.querySelector(".story-popup-close").click();true');
  await check('!story.popupOpen','LOG closes');
  await tap(728,48);await evaluate('document.querySelector(".story-popup-primary").click();true');
  await check('!!story.townChoice?.visible && !localStorage.getItem("hanahakuTownQuests:guest")','SKIP reaches choice without accepting quest');
  await accept();
  await check('JSON.parse(localStorage.getItem("hanahakuTownQuests:guest")).petals','accept quest via story choice');
  await close();
  for(const id of ['plaza','market','avenue']) {
    if(id!=='plaza')await area(id);
    if(id==='market') { await openNpc('marietta');await accept();await close(); }
    await evaluate('s.cameras.main.scrollX=Math.min(s.cameras.main.getBounds().width-s.scale.width,Math.max(0,s.children.getByName("town-petal-'+id+'").x-s.scale.width/2));true');
    let point=await screenPoint('s.children.getByName("town-petal-'+id+'")');await tap(point.x,point.y);
    await until('game.scene.isActive("StoryScene")','item dialogue');
    await check('game.scene.getScene("StoryScene").nameText.text==="街の記録"','item notice also uses StoryScene');
    await close();
    await check('!s.children.getByName("town-petal-'+id+'").visible','collected petal disappears');
  }
  await area('plaza');await openNpc('priest');await accept();await close();
  await area('gate');await openNpc('mio');await accept();await close();
  await check('JSON.parse(localStorage.getItem("hanahakuTownQuests:guest")).keepsakes.length===2','both quests complete through story choices');
  await tap(790,65);await until('document.querySelector(".town-journal")?.open','journal');
  await check('document.querySelector(".journal-pagination").textContent==="1–2 / 6 ページ" && document.querySelectorAll(".journal-keepsake").length===2','journal uses the six-page book and completed keepsakes');
  await evaluate('document.querySelector(".journal-close").click();true');await until('game.scene.isActive("HomeScene")','return from journal');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(300);
  await evaluate('window.mio=s.children.getByName("town-npc-mio");player.x=mio.x-100*s.scale.width/1280;true');await delay(250);
  await check('s.children.getByName("town-npc-label-mio").visible','mobile approach shows NPC name');
  const mobilePreview=await call('Page.captureScreenshot',{format:'png'});writeFileSync('C:/Users/250056/Documents/New project/npc-proximity-mobile-preview.png',Buffer.from(mobilePreview.data,'base64'));
  await openNpc('mio',true);await capture('town-npc-dialog-mobile');await close();
  await evaluate('s.scene.stop();game.scene.start("StoryScene",{chapter:1,stage:1});true');
  await until('game.scene.isActive("StoryScene") && game.scene.getScene("StoryScene").scenarioText?.text','original story');
  await check('!game.scene.getScene("StoryScene").townEvent','normal story remains separate from town progress');
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('PASS town StoryScene integration checks');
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
