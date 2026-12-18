import assert from 'node:assert/strict'
import test from 'node:test'
import { apiBase, apiUrl, postJson } from '../src/config/api.js'

test('local and campus requests use the proxy and explicit overrides take priority', t => {
  for (const host of ['localhost', '127.0.0.1', 'digital.eee.upd.edu.ph']) {
    assert.equal(apiBase(host), '/kmapgameee/api')
  }
  assert.equal(apiBase('kmap-gameee.vercel.app'), 'https://kmap-gameee-backend.vercel.app')
  assert.equal(apiBase('kmap-gameee.vercel.app', ' http://localhost:8000/ '), 'http://localhost:8000')
  globalThis.window = { location: { hostname: 'localhost' } }
  t.after(() => { delete globalThis.window })
  assert.equal(apiUrl('game'), '/kmapgameee/api/game')
  assert.equal(apiUrl('/user'), '/kmapgameee/api/user')
})

test('API failures never look like an incorrect answer', async t => {
  globalThis.window = { location: { hostname: 'localhost' } }
  t.after(() => { delete globalThis.window })
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Try again' }, { status: 409 }))
  await assert.rejects(postJson('/game', {}), { message: 'Try again', status: 409 })
  fetch.mock.mockImplementation(async () => new Response('<html>proxy error</html>', { status: 502 }))
  await assert.rejects(postJson('/game', {}), { status: 502 })
  fetch.mock.mockImplementation(async () => { throw new TypeError('offline') })
  await assert.rejects(postJson('/game', {}), /reach the game server/)
  fetch.mock.mockImplementation(async () => Response.json({ result: 0 }))
  assert.deepEqual(await postJson('/game', {}), { result: 0 })
})
