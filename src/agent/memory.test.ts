import { describe, expect, test } from 'vitest'
import type { Source } from '../types.js'
import { fakeServer } from './fake-server.test-help.js'
import { CLOSE, memory } from './memory.js'

const source = (id: string, at: string, text = 'fix: silence'): Source => ({ repo: 'house-notes', id, text, url: '', at })
const now = source('now', '2026-12-20T00:00:00Z')
const match = (at: string, id: string, commit: string, score = CLOSE + 0.1) => ({ _id: `${at}|house-notes|${id}`, _score: score, commit })

describe('recall', () => {
  test('returns the closest older commit, never itself and never a later one', async () => {
    const fake = await fakeServer(() => ({
      body: { matches: [match(now.at, 'now', 'itself', 0.99), match('2026-12-22T00:00:00Z', 'later', 'later', 0.9), match('2026-12-15T00:00:00Z', 'old', 'an old one')] },
    }))
    expect(await memory(fake.url, 'test').recall(now)).toBe('an old one')
    expect(fake.requests[0]).toMatchObject({ method: 'POST', path: '/indexes/nana-memory/namespaces/test/documents/search' })
    expect(fake.requests[0]!.body.score_by).toEqual([{ type: 'embed', fields: ['commit'], query: 'fix: silence' }])
    expect(fake.requests[0]!.headers['x-pinecone-api-version']).toBe('2026-10')
  })
  test('ignores a weak match', async () => {
    const fake = await fakeServer(() => ({ body: { matches: [match('2026-12-15T00:00:00Z', 'old', 'x', CLOSE - 0.01)] } }))
    expect(await memory(fake.url, 'test').recall(now)).toBeUndefined()
  })
  test('asks once more, because the first call after a quiet spell fails', async () => {
    let calls = 0
    const fake = await fakeServer(() => ++calls === 1 ? { status: 502 } : { body: { matches: [match('2026-12-15T00:00:00Z', 'old', 'an old one')] } })
    expect(await memory(fake.url, 'test').recall(now)).toBe('an old one')
  })
  test('gives up quietly on an error, a strange answer or a slow one', async () => {
    const error = await fakeServer(() => ({ status: 500 }))
    expect(await memory(error.url, 'test').recall(now)).toBeUndefined()
    const strange = await fakeServer(() => ({ body: { nope: 1 } }))
    expect(await memory(strange.url, 'test').recall(now)).toBeUndefined()
    const slow = await fakeServer(() => ({ delay: 500, body: { matches: [] } }))
    expect(await memory(slow.url, 'test', 50).recall(now)).toBeUndefined()
  })
})

describe('remember', () => {
  test('stores each commit under its date, repo and id', async () => {
    const fake = await fakeServer(() => ({ status: 202 }))
    await memory(fake.url, 'test').remember([now])
    expect(fake.requests[0]).toMatchObject({
      path: '/indexes/nana-memory/namespaces/test/documents/upsert',
      body: { documents: [{ _id: '2026-12-20T00:00:00Z|house-notes|now', commit: 'fix: silence' }] },
    })
  })
  test('tries once more, then gives up', async () => {
    let calls = 0
    const waking = await fakeServer(() => ({ status: ++calls === 1 ? 502 : 202 }))
    await memory(waking.url, 'test').remember([now])
    expect(waking.requests).toHaveLength(2)
    const down = await fakeServer(() => ({ status: 502 }))
    await memory(down.url, 'test').remember([now])
    expect(down.requests).toHaveLength(2)
  })
  test('never throws, and asks nothing when there is nothing to store', async () => {
    const fake = await fakeServer(() => ({ status: 500 }))
    await memory(fake.url, 'test').remember([])
    expect(fake.requests).toHaveLength(0)
    await expect(memory(fake.url, 'test').remember([now])).resolves.toBeUndefined()
    await expect(memory('http://127.0.0.1:1', 'test').remember([now])).resolves.toBeUndefined()
  })
})
