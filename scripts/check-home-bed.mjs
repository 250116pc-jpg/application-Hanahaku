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
  await evaluate(`window.game=window.__battlePreviewGame;game.scene.stop('StageScene');localStorage.setItem('hanahakuCurrentUser',JSON.stringify({id:987654321,name:'ベッド確認'}));window.saves=[];window.offlineSave=false;window.realFetch=fetch;window.fetch=async(url,options)=>{if(String(url).endsWith('/login.php')||String(url).endsWith('/google-login.php'))return new Response(JSON.stringify({ok:true,user:{id:987654321,name:'ベッド確認'}}));if(String(url).endsWith('/session.php'))return new Response(JSON.stringify({ok:true,user:{id:987654321,name:'ベッド確認'}}));if(String(url).includes('/stage/save-slots.php')){const body=JSON.parse(options.body);window.slotRequests??=[];slotRequests.push(body);window.slots??=[{id:0,savedAt:'2026-12-07T03:00:00Z',coin:123,userName:'ベッド確認',revision:'auto'},...[1,2,3].map(id=>({id,savedAt:null,coin:null,revision:null}))];if(offlineSave)throw new TypeError('Failed to fetch');if(body.action==='save'){slots[body.slot]={id:body.slot,savedAt:'2026-12-07T04:00:00Z',coin:123,userName:'ベッド確認',revision:'r'+body.slot};await new Promise(r=>setTimeout(r,100));}if(body.action==='load')window.loadedSlot=body.slot;if(body.action==='start')window.firstAdventure=false;return new Response(JSON.stringify({ok:true,slots,firstAdventure:window.firstAdventure===true}));}if(String(url).includes('/town/progress.php'))return new Response(JSON.stringify({ok:true,revision:0,progress:{petals:false,found:[],restored:false,delivery:false,delivered:false,keepsakes:[]}}));if(String(url).includes('/stage/play-session.php')){const body=JSON.parse(options.body);return new Response(JSON.stringify({ok:true,accountId:987654321,playSessionId:body.playSessionId,formation:[1,null,null,null]}));}if(String(url).includes('/stage/progress.php'))return new Response(JSON.stringify({ok:true,accountId:987654321,progress:{completedStageIds:[2],completedStorySceneIds:[],coins:123,heroExperience:100,battleTutorialCompleted:true}}));if(String(url).includes('/stage/savepoint.php')){saves.push(JSON.parse(options.body));if(offlineSave)throw new TypeError('Failed to fetch');return new Response(JSON.stringify({ok:true,savedAt:'2026-12-07T03:00:00Z'}));}return realFetch(url,options)};game.registry.set('home-town-area','atelier');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');true`);
  await until('game.scene.isActive("HomeScene") && !!s.townPad','home');await delay(500);
  await evaluate(`(async()=>{window.audio=await import('/src/audio/BgmManager.ts');await new Promise(resolve=>{s.load.once('complete',resolve);audio.preloadAudio(s);s.load.start()});audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),seVolume:.5,isMuted:false});window.successSounds=[];window.realSoundPlay=game.sound.play;game.sound.play=function(key,config){if(['ui-save-success','ui-load-complete'].includes(key))successSounds.push({key,volume:config.volume});return realSoundPlay.call(this,key,config)};return true})()`);
  await check('game.cache.audio.exists("ui-save-success") && game.cache.audio.exists("ui-load-complete")','both official sound assets decode and preload');

  await check('!!s.children.getByName("town-scenery").getByName("town-bed") && !!s.children.getByName("town-scenery").getByName("town-facility-save")','bed and save hit area placed in house');
  const screenshot=async name=>{const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(path.join(os.tmpdir(),name+'.png'),Buffer.from(shot.data,'base64'));};
  await check('s.children.getByName("town-scenery").getByName("town-facility-save-caption").type==="Container"','save sign uses icon plate instead of text rectangle');
  await check('!s.children.getByName("town-scenery").getByName("town-facility-FormScene-caption").visible && !s.children.getByName("town-scenery").getByName("town-landmark-hit-plaza-caption").visible','distant furniture and exit labels hidden');
  await evaluate('window.player=s.children.getByName("town-player");player.x=269*s.scale.width/1280*1.15;true');await delay(400);
  await check('s.children.getByName("town-scenery").getByName("town-facility-FormScene-caption").visible && !s.children.getByName("town-scenery").getByName("town-facility-save-caption").visible','approaching workbench shows its label and hides bed label');
  await evaluate('player.x=560*s.scale.width/1280*1.15;true');await delay(350);
  await check('s.children.getByName("town-scenery").getByName("town-facility-save-caption").alpha>.95','near bed label fades in');
  await evaluate('player.x=(560+185)*s.scale.width/1280*1.15;true');await delay(100);
  await check('s.children.getByName("town-scenery").getByName("town-facility-save-caption").visible','label remains at proximity boundary');
  await evaluate('player.x=(560+250)*s.scale.width/1280*1.15;true');await delay(450);
  await check('!s.children.getByName("town-scenery").getByName("town-facility-save-caption").visible','bed label fades out when leaving');
  await evaluate('player.x=(560+185)*s.scale.width/1280*1.15;true');await delay(100);
  await check('!s.children.getByName("town-scenery").getByName("town-facility-save-caption").visible','boundary does not flicker on');
  await evaluate('player.x=640*s.scale.width/1280*1.15;true');await delay(350);
  await screenshot('hanahaku-bed-house');
  const tap=async(x,y)=>{await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});await delay(150);};
  const point=async(expression,scene='s')=>evaluate(`(()=>{const r=(${expression}).getBounds(),c=game.canvas.getBoundingClientRect();return {x:c.x+(r.centerX-${scene}.cameras.main.scrollX)*c.width/${scene}.scale.width,y:c.y+(r.centerY-${scene}.cameras.main.scrollY)*c.height/${scene}.scale.height}})()`);
  const openBed=async()=>{const p=await point('s.children.getByName("town-scenery").getByName("town-facility-save")');await tap(p.x,p.y);await until('document.querySelectorAll(".save-slot").length===3','save slots');await delay(150)};
  await openBed();
  await check('s.scene.isPaused() && !game.scene.isActive("StoryScene")','bed opens save slots without conversation overlay');
  await check('document.querySelectorAll(".save-slot").length===3 && Array.from(document.querySelectorAll(".save-slot")).every(b=>b.textContent.includes("空き枠"))','three empty manual save slots');
  await evaluate('Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="1").click();true');
  await check('(()=>{const b=document.querySelector(".slots-confirm button"),s=getComputedStyle(b);return ["rgb(255, 243, 213)","rgb(255, 251, 234)"].includes(s.color) && ["rgb(38, 62, 48)","rgb(64, 92, 67)"].includes(s.backgroundColor)})()','confirmation uses explicit light text on dark buttons');
  await screenshot('hanahaku-save-confirm-readable');
  await check('!document.querySelector(".slots-confirm").hidden && document.querySelector(".slots-confirm").textContent.includes("セーブしますか")','save asks for confirmation');
  await evaluate('document.querySelector(".slots-confirm button").click();true');
  await check('!slotRequests.some(r=>r.action==="save")','No does not write a slot');
  await check('successSounds.length===0','cancel and confirmation do not play success sounds');
  await evaluate('Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="1").click();document.querySelectorAll(".slots-confirm button")[1].click();document.querySelectorAll(".slots-confirm button")[1].click();true');
  await until('document.querySelector(".slots-message").textContent.includes("セーブしました")','saved');
  await check('document.querySelector(".slot-owner").textContent==="ベッド確認"','saved slot displays the returned user name');
  await check('successSounds.filter(x=>x.key==="ui-save-success").length===1 && Math.abs(successSounds[0].volume-.325)<.0001','save success plays once at configured SE volume');
  await check('slotRequests.filter(r=>r.action==="save").length===1 && slotRequests.find(r=>r.action==="save").expectedAccountId===987654321','double click saves just once for current account');
  await evaluate('Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="1").click();true');
  await check('document.querySelector(".slots-confirm").textContent.includes("上書き")','occupied slot asks before overwrite');
  await evaluate('document.querySelector(".slots-confirm button").click();document.querySelector("[data-mode=load]").click();true');
  await check('document.querySelectorAll(".save-slot").length===4 && Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="3").disabled','load includes auto save and disables empty slots');
  await screenshot('hanahaku-save-slots');
  await evaluate('Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="1").click();true');
  await check('document.querySelector(".slots-confirm").textContent.includes("置き換わります")','load explains replacement');
  await evaluate('document.querySelectorAll(".slots-confirm button")[1].click();true');
  await until('loadedSlot===1 && !document.querySelector(".save-slots") && game.scene.isActive("HomeScene")','loaded home');await delay(300);
  await check('!!s.children.getByName("town-scenery").getByName("town-bed")','load returns to the home room');
  await check('successSounds.filter(x=>x.key==="ui-load-complete").length===1','load completion plays after restoring the home');
  await openBed();await evaluate('offlineSave=true;Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="2").click();document.querySelectorAll(".slots-confirm button")[1].click();true');
  await until('document.querySelector(".slots-message").textContent.includes("通信結果")','offline error');
  await check('successSounds.length===2','failed save does not play the success sound');
  await check('!Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="2").textContent.includes("2026") && !document.querySelector(".slots-close").disabled','failed save leaves slot empty and allows return');
  await evaluate('document.querySelector(".slots-close").click();offlineSave=false;true');await delay(100);
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(300);await openBed();
  await check('(()=>{const d=document.querySelector(".save-slots"),r=d.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && d.scrollWidth<=d.clientWidth+1})()','save slots fit mobile landscape');
  await screenshot('hanahaku-save-slots-mobile');
  await evaluate('audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),isMuted:true});window.soundCount=successSounds.length;Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="2").click();document.querySelectorAll(".slots-confirm button")[1].click();true');
  await until('document.querySelector(".slots-message").textContent.includes("セーブしました")','muted save');
  await check('successSounds.length===soundCount','mute suppresses save success sound');
  await evaluate('audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),isMuted:false});true');

  const back=await evaluate('(()=>{const r=document.querySelector(".slots-close").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:back.x,y:back.y,radiusX:10,radiusY:10,force:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await until('!document.querySelector(".save-slots") && game.scene.isActive("HomeScene")','mobile return');

  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await evaluate('game.scene.stop("HomeScene");game.scene.start("TitleScene");true');
  await until('game.scene.isActive("TitleScene") && game.scene.getScene("TitleScene").children.list.some(o=>o.name==="ui-layout:TitleScene.start")','title ready');
  await check('!game.scene.getScene("TitleScene").children.list.some(o=>o.name==="ui-layout:TitleScene.load")','redundant title load button removed');
  const enter=async()=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});};
  await enter();await until('document.querySelectorAll(".save-slot").length===4','startup records');
  await check('game.scene.isActive("TitleScene") && !game.scene.isActive("HomeScene")','record selection opens before home starts');
  await evaluate('Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="1").click();true');
  await check('document.querySelector(".slots-confirm").textContent.includes("「記録 1」をロード") && document.querySelector(".save-slot.is-selected").dataset.slot==="1"','load confirmation identifies and highlights the selected record');
  await screenshot('hanahaku-start-records');
  await evaluate('document.querySelectorAll(".slots-confirm button")[1].click();true');
  await until('!document.querySelector(".save-slots") && game.scene.isActive("HomeScene")','chosen record starts home');
  await evaluate('game.scene.stop("HomeScene");window.google={accounts:{id:{initialize:o=>window.googleCallback=o.callback,renderButton:()=>{}}}};localStorage.removeItem("hanahakuCurrentUser");game.scene.start("LoginScene");true');
  await until('!!document.querySelector(".flower-auth-form") && typeof window.googleCallback==="function"','logged out login form');
  await evaluate('(()=>{const f=document.querySelector(".flower-auth-form");f.querySelector("[name=email]").value="trial@example.invalid";f.querySelector("[name=password]").value="test-password";f.requestSubmit()})()');
  await until('document.querySelectorAll(".save-slot").length===4','email records');
  await check('game.scene.isActive("LoginScene") && !game.scene.isActive("HomeScene")','email login waits for record choice before home');
  await evaluate('document.querySelector(".slots-close").click();true');
  await check('game.scene.isActive("LoginScene") && !document.querySelector(".save-slots")','cancelling record choice stays on login');
  await evaluate('googleCallback({credential:"test-credential"});true');
  await until('document.querySelectorAll(".save-slot").length===4','Google records');
  await check('game.scene.isActive("LoginScene") && !game.scene.isActive("HomeScene")','Google login waits for record choice before home');
  await evaluate('Array.from(document.querySelectorAll(".save-slot")).find(b=>b.dataset.slot==="0").click();true');
  await check('document.querySelector(".slots-confirm").textContent.includes("「自動保存」をロード")','auto save confirmation names its record');
  await evaluate('document.querySelector(".slots-confirm button").click();document.querySelector(".slots-continue").click();true');
  await until('game.scene.isActive("HomeScene") && !document.querySelector(".save-slots")','latest save starts home');


  await evaluate('window.firstAdventure=true;window.openedDialogs=0;window.originalShowModal=HTMLDialogElement.prototype.showModal;HTMLDialogElement.prototype.showModal=function(){openedDialogs++;return originalShowModal.call(this)};game.scene.stop("HomeScene");game.scene.start("LoginScene");true');
  await until('!!document.querySelector(".flower-auth-form")','new email account login');
  await evaluate('(()=>{const f=document.querySelector(".flower-auth-form");f.querySelector("[name=email]").value="first@example.invalid";f.querySelector("[name=password]").value="test-password";f.requestSubmit()})()');
  await until('game.scene.isActive("HomeScene") && firstAdventure===false','first email enters home');
  await check('openedDialogs===0 && !document.querySelector(".save-slots")','first email login enters game without any record prompt');
  await evaluate('game.scene.stop("HomeScene");game.scene.start("TitleScene");true');
  await until('game.scene.isActive("TitleScene") && game.scene.getScene("TitleScene").children.list.some(o=>o.name==="ui-layout:TitleScene.start")','returning title');
  await enter();await until('document.querySelector(".save-slots")?.open','returning record selector');
  await check('openedDialogs===1 && !game.scene.isActive("HomeScene")','second login requires record selection');
  await evaluate('document.querySelector(".slots-close").click();game.scene.stop("TitleScene");firstAdventure=true;openedDialogs=0;game.scene.start("LoginScene");true');
  await until('!!document.querySelector(".flower-auth-form")','first Google login');
  await evaluate('googleCallback({credential:"new-account-credential"});true');
  await until('game.scene.isActive("HomeScene") && firstAdventure===false','first Google enters home');
  await check('openedDialogs===0 && !document.querySelector(".save-slots")','first Google login enters without an adventure or load prompt');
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
