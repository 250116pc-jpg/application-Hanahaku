import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';
let now = 0;
function load(file, mocks = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, require: name => name === 'phaser' ? { __esModule: true, default: { Physics: { Arcade: { Sprite: class {} } } } } : name.includes('BattleClock') ? { battleNow: () => now } : mocks[name] ?? {}, Math,
  });
  return exports;
}
const { Enemy } = load('src/Scene/stage/Enemy.ts');
const enemy = Object.create(Enemy.prototype);
Object.assign(enemy, { dead: false, statusIcons: new Map(), poisonUntil: 0, poisonNextTick: 0, poisonDamage: 0, witherUntil: 0, witherStacks: 0, scene: {}, body: { enable: true }, locked: true, syncVisualAndHealthBar() {}, applyStatusIcon() {} });
const ticks = [];
enemy.receiveDamage = damage => ticks.push(damage);
enemy.applyPoison(20, 10000);
now = 999; enemy.update(now); assert.equal(ticks.length, 0);
now = 1000; enemy.update(now); assert.equal(ticks.length, 1);
enemy.update(now); assert.equal(ticks.length, 1, 'paused clock produces no damage');
now = 5000; enemy.applyPoison(10, 10000); enemy.update(now);
assert.equal(enemy.poisonDamage, 20); assert.equal(enemy.poisonUntil, 15000);
now = 16000; enemy.update(now); assert.equal(ticks.length, 15);
now = 20000; enemy.update(now); assert.equal(ticks.length, 15);
for (let i=0;i<8;i++) enemy.applyWither(10000);
assert.equal(enemy.witherStacks, 5);
now = 30001; enemy.applyWither(10000); assert.equal(enemy.witherStacks, 1);
enemy.dead = true; enemy.applyPoison(99, 10000); enemy.update(40000); assert.equal(ticks.length, 15);
const { Player } = load('src/Scene/stage/Player.ts');
const player = Object.create(Player.prototype);
Object.assign(player, { scene: {}, evasionUntil: 40000, poisonChance: 100, poisonDamage: 20, poisonDuration: 10000 });
let procs=0;const target={applyPoison:()=>procs++};player.tryBasicPoison(target);assert.equal(procs,1);
player.tryBasicPoison({...target,isDefeated:true});assert.equal(procs,1);
now=40000;player.tryBasicPoison(target);assert.equal(procs,1);
const definitions=JSON.parse(fs.readFileSync('php/skill/skills.json','utf8'));
const source=fs.readFileSync('src/Scene/stage/Player.ts','utf8');
assert.equal(definitions.skills.length,10);
for(const skill of definitions.skills) assert.ok(source.includes(`case '${skill.type}':`));
const statuses=JSON.parse(fs.readFileSync('php/skill/statuses.json','utf8')).statuses;
for(const status of statuses) for(let i=1;i<=(status.maxStacks??1);i++) assert.ok(fs.existsSync(`src/assets/images/status/${status.icon.replace('{stack}',i)}.png`));
console.log('PASS: poison ticks, refresh, expiry, pause, death, basic hit proc, wither cap/reset, 10 skill handlers and all status assets');
