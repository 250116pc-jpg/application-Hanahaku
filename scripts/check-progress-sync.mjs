import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import assert from 'node:assert/strict';
const source = ts.transpileModule(fs.readFileSync('src/Scene/stage/StageProgress.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const config=JSON.parse(fs.readFileSync('php/stage/progression.json','utf8'));
let previousReward=0, previousEnemyHealth=0;
const growth=JSON.parse(fs.readFileSync('php/ally/upgrades.json','utf8')).upgrades;
for (const rule of config.stages) {
 const stage=JSON.parse(fs.readFileSync('php/stage/stage'+rule.id+'.json','utf8'));
 const health=stage.enemies.reduce((total,enemy)=>{const base=JSON.parse(fs.readFileSync('php/enemy/enemy'+enemy.id+'.json','utf8'));return total+base.hp+growth.find(p=>p.upgrade_id===enemy.enhancementId).growth.hp*(enemy.level-1);},0);
 assert.ok(rule.reward>previousReward && health>previousEnemyHealth,'reward and total enemy health increase with depth');previousReward=rule.reward;previousEnemyHealth=health;
}
const store=new Map([['hanahakuCurrentUser',JSON.stringify({id:1})]]);
let offline=true,failStorage=false,loseResponse=false;
let cookieAccount, respondLater;
const server=new Map();
const receipts=new Map();
const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>{if(failStorage)throw Error('quota');store.set(k,v);}};
const fetch=async(url,options)=>{
 if(offline)throw Error('offline');
 const id=cookieAccount ?? JSON.parse(store.get('hanahakuCurrentUser')).id;
 const body=JSON.parse(options.body);
 if (body.expectedAccountId !== id) throw Error('アカウントが切り替わりました。');
 const progress=server.get(id)??{completedStageIds:[],completedStorySceneIds:[],coins:0,heroExperience:0};server.set(id,progress);
 let reward=0, experienceAward=0;
 if(url.endsWith('/progress.php') && body.battleTutorialCompleted === true) progress.battleTutorialCompleted=true;
 if(url.endsWith('/complete.php')){
  const runKey=id+':'+body.runId;
  if(body.runId && receipts.has(runKey)) ({reward,experienceAward}=receipts.get(runKey));
  else {
   const first=!progress.completedStageIds.includes(body.stageId);
   if(first)progress.completedStageIds.push(body.stageId);
   reward=first?config.stages.find(s=>s.id===body.stageId).reward:body.runId?config.stages.find(s=>s.id===body.stageId).repeatReward:0;
   progress.coins+=reward;
   experienceAward=first?100:body.runId?50:0;
   progress.heroExperience+=experienceAward;
   if(body.runId)receipts.set(runKey,{reward,experienceAward});
  }
 }
 if(url.endsWith('/story-complete.php')){const key=body.chapter+':'+body.stage;if(!progress.completedStorySceneIds.includes(key))progress.completedStorySceneIds.push(key);}
 if(loseResponse){loseResponse=false;throw Error('response lost after commit');}
 const result={ok:true,accountId:id,progress:structuredClone(progress),reward,experienceAward};
 if(respondLater) await respondLater;
 return {ok:true,json:async()=>result};
};
const load=()=>{const out={};vm.runInNewContext(source,{exports:out,require:name=>name.includes('PhpApi')?{requestPhpJson:async(endpoint,{body})=>(await fetch(endpoint,{body:JSON.stringify(body)})).json()}:{__esModule:true,default:config},localStorage:storage,fetch,crypto,AbortController,window:{setTimeout,clearTimeout,dispatchEvent(){}},Event:class{}});return out;};
let api=load();
await api.completeStoryScene(1,1);let result=await api.completeStage(2);assert.equal(result.persisted,'device');assert.equal(result.coins,0);assert.equal(api.getProgressSyncStatus().pending,2);
assert.equal(api.getProgressSyncStatus().pending,2,'story and clear are queued');
api=load();assert.equal(api.getProgressSyncStatus().pending,2,'reload retains pending records');offline=false;
await api.syncStageProgress();assert.equal(api.getProgressSyncStatus().pending,0);assert.equal(api.getCachedStageProgress().coins,300);
assert.equal(api.heroLevel(api.getCachedStageProgress().heroExperience),2);
result=await api.completeStage(2);assert.equal(result.experienceAward,50);assert.equal(result.heroExperience,150);assert.equal(api.getCachedStageProgress().coins,400,'new replay grants repeat coins');
loseResponse=true;await api.completeStage(4);assert.equal(api.getProgressSyncStatus().pending,1);await api.syncStageProgress();assert.equal(api.getCachedStageProgress().coins,800,'response loss is safely replayed');assert.equal(api.getCachedStageProgress().heroExperience,250,'retry must not grant EXP twice');
offline=true;await api.completeStage(6);await api.loadStageProgress();assert.ok(api.getCachedStageProgress().completedStageIds.includes(6),'failed refresh preserves pending progress');
store.set('hanahakuCurrentUser',JSON.stringify({id:2}));assert.equal(api.getProgressSyncStatus().pending,0,'accounts do not share queue');offline=false;await api.loadStageProgress();assert.equal(api.getCachedStageProgress().coins,0);
offline=true;failStorage=true;result=await api.completeStage(2);assert.equal(result.persisted,'memory');assert.match(result.saveError,/端末にも保存できません/);
failStorage=false;offline=false;await api.syncStageProgress();assert.equal(api.getProgressSyncStatus().pending,0);assert.equal(api.getCachedStageProgress().coins,300);
store.set('hanahakuCurrentUser',JSON.stringify({id:4}));
const stableRun='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
await api.completeStage(2,stableRun);await api.completeStage(2,stableRun);
assert.equal(api.getCachedStageProgress().coins,300,'same run cannot double coins');assert.equal(api.getCachedStageProgress().heroExperience,100,'same run cannot double EXP');
loseResponse=true;await api.completeStage(2,'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
api=load();await api.syncStageProgress();assert.equal(api.getCachedStageProgress().coins,400);assert.equal(api.getCachedStageProgress().heroExperience,150,'reload does not double replay EXP');
store.set('hanahakuCurrentUser',JSON.stringify({id:3}));store.set('hanahakuStageProgress:3','{broken');assert.equal(load().getCachedStageProgress().coins,0);
const formationSource=ts.transpileModule(fs.readFileSync('src/form/formationStorage.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const formation={};vm.runInNewContext(formationSource,{exports:formation,require:()=>({__esModule:true,default:fs.readFileSync('php/flower/formation.json','utf8')}),localStorage:storage});
store.set('hanahaku.formation.v3:3',JSON.stringify([999,999,null,null]));assert.equal(formation.loadFormation(new Set([1]))[0],1,'unowned and duplicate formation recovers');
assert.equal(formation.loadFormation(new Set())[0],null,'no fake ownership');
console.log('PASS: offline, reload, duplicate, response loss, refresh, account isolation, storage denial, recovery, malformed data, formation ownership');


// A prior installation only has the legacy browser marker. Migrate it to the
// cookie account, including a lost reply, while leaving its other progress intact.
store.set('hanahakuCurrentUser', JSON.stringify({id:4}));
store.set('hanahaku.battle-tutorial.v1:4', 'done');
offline=true;
api=load();
assert.equal((await api.loadStageProgress()).battleTutorialCompleted, true);
assert.equal(api.getProgressSyncStatus().pending, 1);
offline=false; loseResponse=true;
await api.syncStageProgress();
assert.equal(server.get(4).battleTutorialCompleted, true);
assert.equal(api.getProgressSyncStatus().pending, 1);
await api.syncStageProgress();
assert.equal(api.getProgressSyncStatus().pending, 0);
assert.equal(api.getCachedStageProgress().coins, 400);
assert.equal(api.getCachedStageProgress().heroExperience, 150);
assert.deepEqual([...api.getCachedStageProgress().completedStageIds], [2]);

// Delete all site data, open a fresh page and log in as the same account.
store.clear();
api=load();
store.set('hanahakuCurrentUser', JSON.stringify({id:4}));
assert.equal((await api.loadStageProgress()).battleTutorialCompleted, true);

store.set('hanahakuCurrentUser', JSON.stringify({id:5}));
assert.equal((await api.loadStageProgress()).battleTutorialCompleted, false);
api.completeBattleTutorial(4);
assert.equal(api.getProgressSyncStatus().pending, 0, 'old scene cannot save for the new account');
cookieAccount=6;
api.completeBattleTutorial(5);
await api.syncStageProgress();
assert.equal(server.has(6), false, 'stale browser identity cannot update another cookie account');
assert.equal(api.getProgressSyncStatus().pending, 1);
cookieAccount=5;
await api.syncStageProgress();
assert.equal(server.get(5).battleTutorialCompleted, true);
assert.equal(api.getProgressSyncStatus().pending, 0);
cookieAccount=undefined;

store.set('hanahakuCurrentUser', JSON.stringify({id:4}));
let release;
respondLater=new Promise(resolve=>{ release=resolve; });
const olderRequest=api.loadStageProgress();
await new Promise(resolve=>setImmediate(resolve));
store.set('hanahakuCurrentUser', JSON.stringify({id:6}));
respondLater=undefined;
release();
assert.equal((await olderRequest).battleTutorialCompleted, false, 'late response cannot populate the new session');
assert.equal((await api.loadStageProgress()).battleTutorialCompleted, false);
console.log('PASS: tutorial migration, offline and lost reply retry, site data deletion, stale cookie and account switch');
