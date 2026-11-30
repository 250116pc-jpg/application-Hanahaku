import fs from 'node:fs';
import assert from 'node:assert/strict';
const profiles = new Set();
for (let n = 1; n <= 5; n++) {
  const map = JSON.parse(fs.readFileSync(`src/assets/stage/area1/stage-1-${n}.tmj`, 'utf8'));
  const tiles = map.layers.find(layer => layer.name === '地形').data;
  assert.equal(tiles.length, map.width * map.height);
  const floor = Array.from({ length: map.width }, (_, x) => {
    const y = Array.from({ length: map.height }, (_, y) => y).find(y => tiles[y * map.width + x] > 0);
    assert.notEqual(y, undefined, 'Every column has a safe lower path');
    return y;
  });
  profiles.add(JSON.stringify(floor));
  assert.ok(new Set(floor).size >= 4, 'Terrain must vary, not only floating platforms');
  for (let x = 1; x < floor.length; x++) {
    assert.ok(floor[x - 1] - floor[x] <= 2, 'Forward ascent must fit the player jump height');
    assert.ok(floor[x] - floor[x - 1] <= 3, 'Drops remain shallow enough for the return route/lift');
  }
  const stage = JSON.parse(fs.readFileSync(`php/stage/stage${n * 2}.json`, 'utf8'));
  stage.enemies.forEach(enemy => assert.equal(enemy.y, floor[Math.floor(enemy.x / 32)] * 32, 'Enemy starts on a solid surface'));
  for (const o of map.layers.find(layer => layer.name === 'Gimmicks').objects) {
    assert.ok(o.x - o.width / 2 >= 0 && o.x + o.width / 2 <= map.width * 32);
    if (o.type === 'gate') {
      const plate = o.properties.find(p => p.name === 'switchX').value;
      assert.ok(plate < o.x, 'Switch accessible before the gate');
      assert.equal(floor[Math.floor(plate / 32)] * 32, o.y, 'Switch rests on the floor');
    }
  }
}
assert.equal(profiles.size, 5);
console.log('PASS: five distinct ground profiles, jumpable rises, safe lower routes, enemy spawns and gate switch placement');
