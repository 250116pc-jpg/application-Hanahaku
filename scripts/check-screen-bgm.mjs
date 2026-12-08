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
  await until('Object.values(audio.BGM_KEYS).every(key=>s.cache.audio.exists(key))','all BGM decoded');
  await evaluate(`audio.initializeAudio(s);audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),bgmVolume:.45,isMuted:false});audio.resumeAudioFromGesture(s);true`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:700,y:400,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:700,y:400,button:'left',clickCount:1});
  await until('!s.sound.locked','sound unlocked');
  const playing=()=>evaluate("s.sound.getAllPlaying().filter(sound=>sound.key.startsWith('bgm')).map(sound=>sound.key)");
  const expectBgm=async(key,label)=>{await until(`s.sound.getAllPlaying().some(sound=>sound.key==='${key}')`,label);const all=await playing();if(all.length!==1||all[0]!==key)throw Error(label+JSON.stringify(all));console.log('PASS '+label)};
  // Exercise the installed lifecycle listeners with the real registered scene objects.
  for(const [scene,key] of [['FormScene','bgmFormation'],['TrainingScene','bgmTraining'],['AreaSelectScene','bgmAreaSelect'],['SelectStageScene','bgmStageSelect'],['EncyclopediaScene','bgmEncyclopedia'],['ShopScene','bgmShop'],['TitleScene','bgmTitle'],['LoginScene','bgmTitle']]){
    await evaluate(`game.scene.getScene('${scene}').events.emit('create');true`);
    await expectBgm(key,scene+' selects its own music without overlap');
  }
  await evaluate("game.scene.getScene('FormScene').events.emit('create');game.scene.getScene('CharacterDetailScene').events.emit('create');game.scene.getScene('SettingsScene').events.emit('create');game.scene.getScene('InventoryScene').events.emit('create');true");
  await expectBgm('bgmFormation','details and overlays preserve preparation music');
  for(const key of ['bgmHouse','bgmStreets','bgmStageSelect']){
    await evaluate(`audio.playBgm(s,'${key}');window.conversationMusic=s.sound.getAllPlaying().find(x=>x.key==='${key}');for(const event of ['create','resume','wake'])game.scene.getScene('StoryScene').events.emit(event);true`);
    await check(`conversationMusic.isPlaying && s.sound.getAllPlaying().find(x=>x.key==='${key}')===conversationMusic && s.sound.getAllPlaying().filter(x=>x.key.startsWith('bgm')).length===1`,key+' continues through dialogue lifecycle without restarting');
  }
  await evaluate("game.scene.getScene('FormScene').events.emit('create');true");
  const before=await evaluate("s.sound.getAllPlaying().find(sound=>sound.key==='bgmFormation')?.totalPlayed??0");
  await evaluate("game.scene.getScene('FormScene').events.emit('resume');true");await expectBgm('bgmFormation','resume preserves the same track');
  await evaluate("game.scene.getScene('SelectStageScene').events.emit('wake');true");await expectBgm('bgmStageSelect','waking stage selection restores departure music');
  await evaluate("game.registry.set('home-town-area','atelier');s.events.emit('resume');true");await expectBgm('bgmHouse','returning home restores house music');
  await evaluate("game.registry.set('home-town-area','plaza');s.events.emit('resume');true");await expectBgm('bgmStreets','flower-clock plaza uses the shared street music');
  await evaluate("game.scene.getScene('SettingsScene').events.emit('create');s.events.emit('resume');true");await expectBgm('bgmStreets','settings return preserves plaza music');
  for(const area of ['market','avenue','gate']){await evaluate(`game.registry.set('home-town-area','${area}');s.events.emit('resume');true`);await expectBgm('bgmStreets',area+' uses its assigned town music');}
  await evaluate("game.registry.set('home-town-area','market');s.events.emit('resume');window.marketMusic=s.sound.getAllPlaying().find(x=>x.key==='bgmStreets');game.registry.set('home-town-area','avenue');s.events.emit('resume');true");
  for(const area of ['plaza','market','avenue','gate','plaza']){
    await evaluate(`game.registry.set('home-town-area','${area}');s.events.emit('resume');true`);
    await check("s.sound.getAllPlaying().find(x=>x.key==='bgmStreets')===marketMusic && s.sound.getAllPlaying().filter(x=>x.key.startsWith('bgm')).length===1",area+' continues the same shared track without restarting or overlapping');
  }
  await check("Object.values(audio.BGM_KEYS).every(key=>s.cache.audio.get(key).duration>30)",'all music files decode as full tracks');
  await evaluate("game.scene.getScene('TrainingScene').events.emit('create');audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),bgmVolume:.2,isMuted:true});true");
  await delay(150);
  await check("s.sound.mute && s.sound.getAllPlaying().filter(x=>x.key.startsWith('bgm')).length===1",'mute applies to dedicated tracks');
  await evaluate("audio.applyAudioSettings(s,{...audio.loadAudioSettings(s),bgmVolume:.2,isMuted:false});true");
  await delay(150);
  await check("(()=>{const song=s.sound.getAllPlaying().find(x=>x.key==='bgmTraining');return !s.sound.mute&&song.loop&&song.volume>0&&song.volume<=.2})()",'unmute and BGM level apply to looping track');
  // Actual screen creation must use the same registration, not just manual music calls.
  await evaluate("game.scene.stop('HomeScene');game.scene.start('FormScene');true");
  await until("game.scene.isActive('FormScene')",'formation open');
  await expectBgm('bgmFormation','actual formation screen plays preparation music');
  await evaluate("game.scene.stop('FormScene');game.registry.set('home-town-area','plaza');game.scene.start('HomeScene');true");
  await until("game.scene.isActive('HomeScene') && !!game.scene.getScene('HomeScene').townPad",'plaza open');
  await expectBgm('bgmStreets','actual plaza entry starts the shared street music');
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
