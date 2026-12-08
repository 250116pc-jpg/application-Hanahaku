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
  await evaluate(`window.game=window.__battlePreviewGame;game.scene.stop('StageScene');localStorage.removeItem('hanahakuCurrentUser');localStorage.removeItem('hanahakuTownQuests:guest');game.registry.set('home-town-area','atelier');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');true`);
  await until('game.scene.isActive("HomeScene") && !!s.townPad','home');await delay(250);
  await evaluate(`(async()=>{window.audio=await import('/src/audio/BgmManager.ts');audio.preloadAudio(s);s.load.start();return true})()`);
  await until("s.cache.audio.exists('ui-page-turn')",'page audio decoded');
  await evaluate(`audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),isMuted:false,seVolume:.4});window.pageSounds=[];const originalPlay=s.sound.play.bind(s.sound);s.sound.play=(key,config)=>{if(key==='ui-page-turn')pageSounds.push(config.volume);return originalPlay(key,config)};true`);
  const shot=async name=>{const r=await call('Page.captureScreenshot',{format:'png'});writeFileSync(path.join(os.tmpdir(),name+'.png'),Buffer.from(r.data,'base64'))};
  const tap=async(x,y)=>{await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})};
  await tap(790,65);await until('document.querySelector(".town-journal")?.open','journal');await delay(150);
  await check('s.scene.isPaused() && !game.scene.isActive("StoryScene")','journal opens a book, not dialogue');
  await check('document.querySelectorAll(".journal-book > .journal-page").length===2 && document.querySelector(".journal-pagination").textContent==="1–2 / 6 ページ"','overview has two pages and six total pages');
  await check('document.querySelector(".journal-prev").disabled && document.querySelector(".journal-book").textContent.includes("集めた記念品")','overview and boundary navigation match reference');
  await evaluate('document.querySelector(".journal-prev").click();true');
  await check('pageSounds.length===0','opening and boundary clicks do not play paper SE');
  await shot('hanahaku-town-journal-overview');
  await check('(()=>{const d=document.querySelector(".town-journal"),r=d.getBoundingClientRect(),b=d.querySelector(".town-journal-cover").getBoundingClientRect(),a=Number(getComputedStyle(d).backgroundColor.match(/[0-9.]+/g).at(-1));return b.width<=901 && b.width<r.width*.85 && b.height<r.height*.85 && Math.abs(b.x+b.width/2-r.x-r.width/2)<2 && a<.4})()','book is smaller, centered, and leaves a lightly shaded background');
  await evaluate('document.querySelector(".journal-next").click();for(let i=0;i<12;i++){document.querySelector(".journal-next").click();document.querySelector(".journal-prev").click()}true');
  await check('document.querySelectorAll(".journal-turn").length===1 && document.querySelector(".journal-prev").disabled && document.querySelector(".journal-next").disabled','rapid navigation never stacks sheets');
  await check('pageSounds.length===1 && Math.abs(pageSounds[0]-.22)<.001','one page SE per accepted turn, with SE volume');
  await until('!document.querySelector(".journal-turn")','rapid turn done');
  await check('document.querySelector(".journal-pagination").textContent.startsWith("3–4")','rapid navigation advances only one spread');
  await evaluate('document.querySelector(".journal-next").click();document.querySelector(".journal-close").click();true');await delay(600);
  await check('!document.querySelector(".town-journal") && s.scene.isActive()','close during turn cleans sheet and resumes home');
  await evaluate('audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),isMuted:true});window.beforeMuted=pageSounds.length;true');
  await tap(790,65);await until('document.querySelector(".town-journal")?.open','reopen after interrupt');
  await evaluate('document.querySelector(".journal-next").click();true');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await delay(600);
  await check('!document.querySelector(".town-journal") && s.scene.isActive()','Escape during turn also cleans up without a late callback');
  await check('pageSounds.length===beforeMuted','muted page turn is silent');
  await evaluate('audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),isMuted:false});true');
  await tap(790,65);await until('document.querySelector(".town-journal")?.open','reopen for visual tests');
  await evaluate('document.querySelector(".journal-next").click();true');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await until('!document.querySelector(".journal-turn")','live motion reduction');
  await check('document.querySelector(".journal-pagination").textContent.startsWith("3–4")','enabling reduced motion during a turn settles it safely');
  await evaluate('document.querySelector(".journal-prev").click();true');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});


  await call('Emulation.setDeviceMetricsOverride',{width:928,height:672,deviceScaleFactor:1,mobile:false});await evaluate('s.scale.setGameSize(928,672);true');await delay(200);await shot('hanahaku-town-journal-reference-size');
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});await evaluate('s.scale.setGameSize(1280,720);true');await delay(150);

  const inspectTurn=async(direction)=>{
    await evaluate('window.sheet=document.querySelector(".journal-turn");window.a=sheet.getAnimations()[0];a.pause();a.currentTime=0;true');await delay(40);
    await check('document.querySelectorAll(".journal-turn").length===1 && sheet.children.length===2 && a.effect.getTiming().duration===500','one double-sided sheet turns in 500ms '+direction);
    await check('a.effect.getKeyframes().some(k=>k.transform.includes("skewY(0.8deg)") || k.transform.includes("skewY(-0.8deg)"))','paper edge has a slight flex '+direction);
    await check('Array.from(sheet.children).every(p=>getComputedStyle(p).backfaceVisibility==="hidden") && Math.abs(Number(getComputedStyle(sheet).getPropertyValue("--turn-shade")))<.001','sheet faces switch with zero starting shadow '+direction);
    await evaluate('a.currentTime=200;true');await delay(40);await shot('hanahaku-town-journal-turn-'+direction);
    await evaluate('a.currentTime=499;true');await delay(40);
    await check('Number(getComputedStyle(sheet).getPropertyValue("--turn-shade"))<.001','shadow converges to zero before landing '+direction);
    const landing=await evaluate('(()=>{const b=sheet.querySelector(".turn-reverse");return {color:getComputedStyle(b).backgroundColor,image:getComputedStyle(b).backgroundImage}})()');
    await evaluate('a.finish();true');await until('!document.querySelector(".journal-turn")','finished turn');
    await check(`(()=>{const p=document.querySelector('.journal-book > .journal-page.is-${direction==='next'?'left':'right'}'),c=getComputedStyle(p);return c.backgroundColor===${JSON.stringify(landing.color)} && c.backgroundImage===${JSON.stringify(landing.image)}})()`,'landed sheet and static page share identical paper colors '+direction);
  };
  await evaluate('document.querySelector(".journal-next").click();true');await inspectTurn('next');
  await check('document.querySelector(".journal-pagination").textContent==="3–4 / 6 ページ" && document.querySelector(".journal-book").textContent.includes("広場の司祭少女に話しかける")','first quest spread uses current account progress');
  await shot('hanahaku-town-journal-petals');
  await evaluate('document.querySelector(".journal-next").click();true');await until('!document.querySelector(".journal-turn")','delivery');
  await check('document.querySelector(".journal-pagination").textContent==="5–6 / 6 ページ" && document.querySelector(".journal-next").disabled && document.querySelector(".journal-book").textContent.includes("旅人のお守り")','second quest spread and final boundary match reference');await shot('hanahaku-town-journal-delivery');
  await evaluate('document.querySelector(".journal-prev").click();true');await inspectTurn('previous');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate('document.querySelector(".journal-prev").click();true');
  await check('!document.querySelector(".journal-turn") && document.querySelector(".journal-pagination").textContent.startsWith("1–2")','reduced motion turns pages immediately');
  await evaluate('document.querySelector("[data-request=delivery]").click();true');
  await check('document.querySelector(".journal-pagination").textContent.startsWith("5–6")','overview request link opens matching spread');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(200);
  await check('(()=>{const d=document.querySelector(".town-journal"),r=d.getBoundingClientRect(),p=d.querySelector(".town-journal-cover").getBoundingClientRect();return p.left>=r.left && p.right<=r.right+1 && p.top>=r.top && p.bottom<=r.bottom+1})()','mobile book stays within game canvas');await shot('hanahaku-town-journal-mobile');
  const mobilePrev=await evaluate('(()=>{const r=document.querySelector(".journal-prev").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...mobilePrev,radiusX:8,radiusY:8,force:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(100);
  await check('document.querySelector(".journal-pagination").textContent.startsWith("3–4")','mobile touch previous turns the book');
  const swipe=await evaluate('(()=>{const r=document.querySelector(".journal-book").getBoundingClientRect();return{x:r.x+r.width*.7,y:r.y+r.height*.65}})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:2,...swipe,radiusX:8,radiusY:8,force:1}]});await delay(80);await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:2,x:swipe.x-100,y:swipe.y,radiusX:8,radiusY:8,force:1}]});await delay(80);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(100);
  await check('document.querySelector(".journal-pagination").textContent.startsWith("5–6")','mobile swipe turns forward');


  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await delay(250);
  await check('(()=>{const d=document.querySelector(".town-journal").getBoundingClientRect(),b=document.querySelector(".town-journal-cover").getBoundingClientRect();return b.left>=d.left && b.right<=d.right+1 && b.top>=d.top && b.bottom<=d.bottom && b.width<d.width*.95})()','portrait book remains contained with background visible');await shot('hanahaku-town-journal-portrait');
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});await evaluate('s.scale.setGameSize(1280,720);true');await delay(250);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await until('!document.querySelector(".town-journal") && game.scene.isActive("HomeScene")','return');
  await check('!localStorage.getItem("hanahakuTownQuests:guest")','reading journal never accepts or rewards a quest');
  await evaluate('localStorage.setItem("hanahakuTownQuests:guest",JSON.stringify({petals:true,found:["plaza","market","avenue"],restored:true,delivery:true,delivered:true,keepsakes:["花時計のしおり","旅人のお守り"]}));s.scene.restart();true');await delay(350);
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});await evaluate('s.scale.setGameSize(1280,720);true');await delay(250);await tap(790,65);await until('document.querySelector(".town-journal")?.open','completed journal');
  await check('document.querySelectorAll(".journal-keepsake").length===2 && document.querySelectorAll(".journal-request-status")[0].textContent==="達成"','completed quests populate keepsakes and status');
  await evaluate('document.querySelector(".journal-next").click();s.scene.stop();true');await delay(100);
  await check('!document.querySelector(".town-journal")','scene shutdown removes journal');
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
