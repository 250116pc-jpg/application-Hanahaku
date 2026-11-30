import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';

const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/Scene/stage/Enemy.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  exports,
  require: name => name === 'phaser'
    ? { __esModule: true, default: { Physics: { Arcade: { Sprite: class {} } } } }
    : {},
});
function makeEnemy() {
  const jumps = [];
  const enemy = Object.create(exports.Enemy.prototype);
  Object.assign(enemy, {
    body: { blocked: { left: false, right: true, down: true, up: false }, touching: { down: false }, left: 100, right: 148 },
    scene: { physics: { world: { bounds: { left: 0, right: 2000 } } } },
    obstacleJumpSpeed: 210, obstacleJumpCooldownMs: 1200, nextObstacleJumpAt: 0,
    setVelocityY: speed => jumps.push(speed),
  });
  return { enemy, jumps };
}
let { enemy, jumps } = makeEnemy();
enemy.jumpOverObstacle(1, 0);
assert.deepEqual(jumps, [-210], 'grounded wall contact jumps');
enemy.jumpOverObstacle(1, 1199);
assert.equal(jumps.length, 1, 'cooldown prevents repeated jumps');
enemy.jumpOverObstacle(1, 1200);
assert.equal(jumps.length, 2, 'cooldown expires');
for (const [name, change, direction] of [
  ['airborne', e => { e.body.blocked.down = false; }, 1],
  ['ceiling', e => { e.body.blocked.up = true; }, 1],
  ['clear path', e => { e.body.blocked.right = false; }, 1],
  ['world edge', e => { e.body.right = 2000; }, 1],
  ['stationary', () => {}, 0],
]) {
  const sample = makeEnemy(); change(sample.enemy);
  sample.enemy.jumpOverObstacle(direction, 0);
  assert.equal(sample.jumps.length, 0, name);
}
const left = makeEnemy();
left.enemy.body.blocked.left = true;
left.enemy.jumpOverObstacle(-1, 0);
assert.equal(left.jumps.length, 1, 'left obstacle jumps too');
console.log('PASS: obstacle jumps left/right, cooldown, airborne, ceiling, clear path, world edge and stationary guards');

// 巡回範囲外で壁に当たっても、次フレームに壁へ向き直さない。
for (const direction of [-1, 1]) {
  const sample = makeEnemy().enemy;
  const moves = [];
  Object.assign(sample, {
    x: 500, patrolCenterX: direction < 0 ? 0 : 1000,
    patrolDistance: 90, patrolSpeed: 35, patrolDirection: direction,
    move: next => moves.push(next), setVelocityX() {}, playVisual() {},
  });
  sample.body.blocked.left = direction < 0;
  sample.body.blocked.right = direction > 0;
  sample.patrol();
  assert.equal(moves.at(-1), -direction, 'turn away from the wall');
  sample.body.blocked.left = false;
  sample.body.blocked.right = false;
  for (let frame = 0; frame < 60; frame++) {
    sample.x += -direction * 35 / 60;
    sample.patrol();
    assert.equal(moves.at(-1), -direction, 'keep moving away instead of shaking');
  }
}
console.log('PASS: patrol stays away from left/right walls for 60 consecutive frames');
