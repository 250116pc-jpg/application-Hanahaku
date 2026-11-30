import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';
const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/Scene/HomeScene/townAreas.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports });
const { townAreas, townArrivalX, townShortcuts } = exports;
for (const area of Object.values(townAreas)) {
  assert.ok(area.spawn > 110 && area.spawn < area.width - 110);
  for (const [side, exit] of Object.entries(area.exits)) {
    if (!exit.area) continue;
    const next = townAreas[exit.area], reverse = side === 'branch' ? 'branch' : side === 'left' ? 'right' : 'left';
    assert.equal(next.exits[reverse]?.area, area.id, 'Every town edge must have an opposite return edge');
    if (side !== 'branch') assert.ok(side === 'left' ? next.mapX < area.mapX : next.mapX > area.mapX, 'Map direction matches walking direction');
    const arrival = townArrivalX(next.id, area.id);
    assert.equal(arrival, side === 'branch' ? next.width / 2 + 180 : side === 'left' ? next.width - 180 : 180);
    assert.ok(arrival > 110 && arrival < next.width - 110, 'Arrival must not immediately show the return prompt');
  }
  for (const stop of area.stops) assert.ok(stop.x > 0 && stop.x < area.width && stop.door > 0 && stop.door < area.width);
  for (const destination of area.mapDestinations) if (destination.x !== undefined) assert.ok(destination.x >= 32 && destination.x <= area.width - 32);
}
assert.ok(townAreas.market.stops.some(stop => stop.scene === 'TrainingScene'));
assert.ok(townAreas.market.stops.some(stop => stop.scene === 'ShopScene'));
assert.equal(townShortcuts.length, 4);
assert.equal(Object.keys(townAreas.plaza.exits).length, 3);
assert.equal(Object.keys(townAreas.avenue.exits).length, 3);
assert.equal(townArrivalX('market'), townAreas.market.spawn);
console.log('PASS: reciprocal exits, map geography, safe arrivals, facility positions and quick destinations');
