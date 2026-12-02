import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import ts from 'typescript'
const exports = {}, saved = new Map()
const localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) }
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/Scene/HomeScene/townQuests.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, localStorage })
const { readTownQuests, advanceTownQuest: step, townQuestKey } = exports
let state = readTownQuests()
assert.equal(step(state, 'find:plaza').found.length, 0)
assert.equal(step(state, 'restore').keepsakes.length, 0)
assert.equal(step(state, 'deliver').keepsakes.length, 0)
state = step(state, 'accept-petals')
state = step(state, 'find:plaza')
state = step(state, 'find:plaza')
assert.equal(state.found.length, 1)
assert.equal(step(state, 'restore').restored, false)
state = step(step(state, 'find:market'), 'find:avenue')
state = step(step(state, 'restore'), 'restore')
assert.equal(state.keepsakes.length, 1)
state = step(step(step(state, 'accept-delivery'), 'deliver'), 'deliver')
assert.equal(state.keepsakes.length, 2)
localStorage.setItem(townQuestKey(), JSON.stringify(state))
assert.equal(readTownQuests().delivered, true)
localStorage.setItem('hanahakuCurrentUser', '{"id":42}')
assert.equal(readTownQuests().keepsakes.length, 0)
localStorage.setItem(townQuestKey(), '{invalid')
assert.equal(readTownQuests().found.length, 0)
console.log('PASS: acceptance gates, collection, both completions, duplicate rewards, reload, user isolation, corrupt save')
