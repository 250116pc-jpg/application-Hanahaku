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
  await evaluate(`window.game=window.__battlePreviewGame;game.scene.stop('StageScene');localStorage.removeItem('hanahakuCurrentUser');localStorage.setItem('hanahakuTownQuests:guest',JSON.stringify({petals:true,found:['plaza'],restored:false,delivery:true,delivered:false,keepsakes:[]}));game.registry.set('home-town-area','plaza');game.scene.start('HomeScene');window.s=game.scene.getScene('HomeScene');true`);
  await until('game.scene.isActive("HomeScene") && !!s.townPad','plaza');await delay(250);
  const tap=async(x,y)=>{await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});await delay(100);};
  const open=async()=>{const p=await evaluate('(()=>{const r=s.children.getByName("town-scenery").getByName("town-landmark-hit-requests").getBounds(),c=game.canvas.getBoundingClientRect();return{x:c.x+(r.centerX-s.cameras.main.scrollX)*c.width/s.scale.width,y:c.y+r.centerY*c.height/s.scale.height}})()');await tap(p.x,p.y);await until('!!document.querySelector(".town-quest-board")?.open','board');await delay(150);};
  const shot=async name=>{const image=await call('Page.captureScreenshot',{format:'png'});writeFileSync(path.join(os.tmpdir(),name+'.png'),Buffer.from(image.data,'base64'));};
  await open();
  await check('s.scene.isPaused() && !game.scene.isActive("StoryScene")','board opens without dialogue scene');
  await check('document.querySelectorAll(".quest-board-note").length===3 && document.querySelector(".quest-board-detail").hidden','two requests and one development preview paper visible');
  await check('Array.from(document.querySelectorAll(".quest-board-note")).every(n=>n.querySelector(".quest-paper strong") && n.querySelector(".quest-paper .quest-note-giver"))','title and giver sit inside each paper');
  await evaluate('document.querySelector("[data-quest=preview-town-flowers]").click();true');
  await check('document.querySelector(".quest-detail-giver").textContent.includes("花壇係") && document.querySelector(".quest-detail-progress").textContent.includes("受注・達成はできません") && document.querySelector(".quest-detail-reward").textContent.includes("なし")','third paper opens isolated preview details');
  await evaluate('document.querySelector(".quest-detail-back").click();true');
  await check('!document.querySelector(".town-quest-board").textContent.includes("タップ")','no tap instructions added');await shot('hanahaku-quest-board');
  await evaluate('document.querySelector("[data-quest=petals]").click();true');
  await check('!document.querySelector(".quest-board-detail").hidden && document.querySelector(".quest-detail-progress").textContent.includes("1/3") && document.querySelector(".quest-detail-reward").textContent.includes("記念品")','paper opens quest progress and reward');await shot('hanahaku-quest-board-detail');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await delay(100);
  await check('document.querySelector(".town-quest-board").open && document.querySelector(".quest-board-detail").hidden','Escape from detail returns to board');
  await evaluate('document.querySelector("[data-quest=delivery]").click();true');
  await check('document.querySelector(".quest-detail-progress").textContent.includes("城門")','delivery paper shows current destination');
  await evaluate('document.querySelector(".quest-board-close").click();true');
  await until('!document.querySelector(".town-quest-board") && s.scene.isActive()','town resumed');
  await check('s.input.enabled && !!s.townPad','return closes board and restores town');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(250);await open();
  await evaluate('document.querySelector("[data-quest=petals]").click();true');
  await check('(()=>{const p=document.querySelector(".quest-board-detail"),c=document.querySelector(".quest-detail-content"),r=p.getBoundingClientRect(),i=c.getBoundingClientRect();return getComputedStyle(p).backgroundImage.includes("quest-paper") && i.left>r.left+35 && i.right<r.right-35 && c.scrollHeight>c.clientHeight && r.height>innerHeight*.9 && r.width/r.height>.7 && r.width/r.height<.85 && getComputedStyle(c).scrollbarWidth==="none"})()','mobile detail uses worn paper with inset scrolling text');
  await evaluate('document.querySelector(".quest-detail-content").scrollTop=10000;true');
  await check('document.querySelector(".quest-detail-content").scrollTop>0 && document.querySelector(".quest-detail-reward").getBoundingClientRect().bottom<=document.querySelector(".quest-detail-content").getBoundingClientRect().bottom+1','hidden scrollbar still permits reading through the reward');
  await evaluate('document.querySelector(".quest-detail-content").scrollTop=0;true');
  await check('(()=>{const b=document.querySelector(".quest-detail-back"),r=b.getBoundingClientRect(),p=document.querySelector(".quest-board-detail").getBoundingClientRect(),d=document.querySelector(".town-quest-board").getBoundingClientRect();return !b.closest(".quest-detail-content") && r.width>=110 && r.height>=44 && r.left>=d.left && r.right<p.left && r.top>=d.top && document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===b})()','return button remains visible outside the paper after scrolling');
  await evaluate('document.querySelector(".quest-detail-back").click();true');
  await check('document.querySelector(".quest-board-detail").hidden && !document.querySelector(".quest-detail-back") && document.activeElement.dataset.quest==="petals"','return button restores the board and selected paper focus');
  await evaluate('document.querySelector("[data-quest=petals]").click();true');

  await check('(()=>{const d=document.querySelector(".town-quest-board"),r=d.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1 && d.scrollWidth<=d.clientWidth+2})()','mobile board stays within game viewport');await shot('hanahaku-quest-board-mobile');
  await evaluate('document.querySelector(".quest-board-close").click();true');
  await check('JSON.parse(localStorage.getItem("hanahakuTownQuests:guest")).found.length===1','reading board does not change quest progress');
  await evaluate(`localStorage.setItem('hanahakuTownQuests:guest',JSON.stringify({petals:true,found:['plaza','market','avenue'],restored:true,delivery:true,delivered:true,keepsakes:['花時計のしおり','旅人のお守り']}));s.scene.restart();true`);await delay(350);await open();
  await check('document.querySelectorAll(".quest-board-note.is-done").length===2','completed requests display achievement stamps');
  await check('document.querySelectorAll(".quest-board-note img.quest-completed-stamp[alt=達成]").length===2','completed papers use the red image stamp');
  await evaluate('document.querySelector("[data-quest=petals]").click();true');
  await check('!!document.querySelector(".quest-detail-stamp") && !document.querySelector(".quest-detail-status")','completed detail replaces the old status badge with the stamp');
  await evaluate('Promise.all(Array.from(document.querySelectorAll(".quest-completed-stamp")).map(i=>i.decode()))');
  await shot('hanahaku-quest-board-completed-mobile');
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});await delay(250);
  await shot('hanahaku-quest-board-completed');
  await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await delay(250);

  await evaluate('document.querySelector(".quest-board-close").click();true');await delay(120);
  await evaluate(`localStorage.removeItem('hanahakuTownQuests:guest');s.scene.restart();true`);await delay(350);await open();
  await check('Array.from(document.querySelectorAll(".quest-board-note:not([data-quest=preview-town-flowers]) .quest-note-status")).every(node=>node.textContent==="未受注")','new player sees unaccepted requests');
  await evaluate('document.querySelector("[data-quest=petals]").click();true');
  await check('document.querySelector(".quest-detail-progress").textContent.includes("広場")','unaccepted request points to its giver');
  await evaluate('document.querySelector(".quest-board-close").click();true');await delay(120);
  await open();await evaluate('s.scene.stop();true');await delay(100);
  await check('!document.querySelector(".town-quest-board")','scene shutdown cleans board');
  await evaluate(`(async()=>{window.extraEntries=Array.from({length:14},(_,i)=>({id:'extra-'+i,title:'街からのお願い '+(i+1),giver:i===13?'名前が少し長い依頼主':'村人 '+(i+1),description:'掲示板の表示確認用です。',objective:'依頼主に会う',reward:'記念品',done:false,status:'未受注'}));window.extraBoard=(await import('/src/Scene/HomeScene/QuestBoard.ts')).openQuestBoard(s,()=>extraEntries,()=>{});return true})()`);
  await check('document.querySelectorAll(".quest-board-note").length===14 && (()=>{const w=document.querySelector(".quest-board-wood");return w.scrollHeight>w.clientHeight})()','additional requests wrap and scroll');
  await shot('hanahaku-quest-board-many');
  await evaluate('extraEntries.push({id:"new-request",title:"新しく届いた依頼",giver:"新しい依頼主",description:"追加された依頼の本文です。",objective:"広場へ向かう",reward:"花のしおり",done:false,status:"未受注"});extraBoard.refresh();true');
  await check('document.querySelectorAll(".quest-board-note").length===15 && !!document.querySelector("[data-quest=new-request]")','new request adds another paper on refresh');
  await evaluate('document.querySelector("[data-quest=new-request]").click();true');
  await check('document.querySelector(".quest-detail-description").textContent==="追加された依頼の本文です。" && document.querySelector(".quest-detail-giver").textContent.includes("新しい依頼主")','new paper opens its own request details');
  await evaluate('extraEntries.pop();extraBoard.refresh();true');

  await evaluate('document.querySelector("[data-quest=extra-13]").click();true');
  await check('document.querySelector(".quest-detail-giver").textContent.includes("名前が少し長い依頼主")','each paper retains the matching giver');
  await evaluate('extraEntries.pop();extraBoard.refresh();true');
  await check('document.querySelector(".quest-board-detail").hidden && document.querySelectorAll(".quest-board-note").length===13','removing an open request safely returns to list');
  await evaluate('extraEntries.length=0;extraBoard.refresh();true');
  await check('document.querySelector(".quest-board-empty").textContent.includes("ありません")','empty board displays safely');
  await evaluate('extraBoard.close();true');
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
