import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPhpResponse } from '../src/auth/PhpResponse.ts';

const challenge = () => new Response(' <html><body><script type="text/javascript" src="/aes.js" ></script></body></html>');

test('valid JSON and PHP error details are preserved', async () => {
  for (const data of [{ ok: true, user: null }, { ok: false, error: '入力を確認してください。' }]) {
    assert.deepEqual(await readPhpResponse(Response.json(data, { status: data.ok ? 200 : 403 })), data);
  }
});

test('malformed responses do not expose HTML or parser messages', async () => {
  for (const body of ['', '<html>error</html>', 'null', '[]', '{']) {
    await assert.rejects(readPhpResponse(new Response(body), 'startup'), /^Error: サーバーから正しい応答/);
  }
});

test('only startup may refresh, once, even with concurrent checks', async t => {
  let reloads = 0;
  const storage = new Map();
  globalThis.window = {
    location: { hostname: 'flowerlink.42web.io', reload: () => reloads++ },
    sessionStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
  };
  t.after(() => { delete globalThis.window; });
  await assert.rejects(readPhpResponse(challenge()), /ブラウザ確認/);
  assert.equal(reloads, 0);
  await Promise.all([1, 2].map(() => assert.rejects(readPhpResponse(challenge(), 'startup'), /ブラウザ確認/)));
  assert.equal(reloads, 1);
  window.sessionStorage.getItem = () => { throw Error('denied'); };
  await assert.rejects(readPhpResponse(challenge(), 'startup'), /ブラウザ確認/);
  assert.equal(reloads, 1);
});
