import { mkdtempSync, readFileSync, utimesSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import type { Move, Seen, Source, State } from '../types.js'
import { BadAnswer, type Choice } from './nana.js'
import { catchUp, wakeUp, type Deps } from './run.js'
import { emptyState, load, save, toPublic } from './store.js'

const NOW = new Date('2026-12-26T12:00:00Z')
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'nana-')) })

const commit = (id: string, at = '2026-12-26T10:00:00Z', text = `fix: ${id}`): Source => ({ repo: 'house-notes', id, text, url: `https://github.com/${id}`, at })
const slogan = (sourceId: string, over: object = {}): Choice => ({ move: { kind: 'slogan', lines: ['EAT'], yarn: 'cream', on: 'holly', ...over } as Move, remark: 'Eat.', sourceId, usedMemory: true })
const row: Choice = { move: { kind: 'row', yarn: 'pink', pattern: 'plain' }, remark: 'Hm.', usedMemory: false }

type Asked = { candidates: Source[]; memories: Record<string, string>; kinds: Move['kind'][]; complaint?: string }
/** Fakes for the three connectors; everything else is real. */
function deps(seen: Partial<Seen>, choose: (asked: Asked) => Choice, over: Partial<Deps> = {}) {
  const asked: Asked[] = []
  const published: State[] = []
  const remembered: Source[] = []
  const deps: Deps = {
    dir,
    now: () => NOW,
    readSeen: async state => ({ pr: 'none', failed: [], ...seen, commits: (seen.commits ?? []).filter(c => !state.seenIds.includes(c.id)) }),
    recall: async source => `older than ${source.id}`,
    remember: async sources => { remembered.push(...sources) },
    chooseMove: async (_state, candidates, memories, kinds, complaint) => {
      const question = { candidates, memories, kinds, ...(complaint && { complaint }) }
      asked.push(question)
      return choose(question)
    },
    publish: async state => { published.push(state); return { number: 7, openedAt: NOW.toISOString(), reacted: false } },
    ...over,
  }
  return { deps, asked, published, remembered }
}

describe('store', () => {
  test('starts empty and gives back what was saved', () => {
    expect(load(dir)).toBeUndefined()
    const state = emptyState(NOW)
    save(dir, state)
    expect(load(dir)).toEqual(state)
  })
  test('a write that stopped halfway leaves the old sweater readable', () => {
    save(dir, emptyState(NOW))
    writeFileSync(join(dir, 'state.json.new'), '{"version":1,"bas')
    expect(load(dir)).toEqual(emptyState(NOW))
  })
  test('the public copy holds the basket, the entries and the pull request, and nothing else', () => {
    const state: State = { ...emptyState(NOW), pending: [commit('a')], seenIds: ['a'], pr: { number: 7, openedAt: '', reacted: false } }
    expect(toPublic(state)).toEqual({ basket: state.basket, entries: [], prUrl: 'https://github.com/n1ftyn1k/n1ftyn1k/pull/7' })
    expect(Object.keys(toPublic(emptyState(NOW))).sort()).toEqual(['basket', 'entries'])
  })
})

describe('wakeUp', () => {
  test('knits a slogan about a commit, saves it and publishes it', async () => {
    const { deps: d, published, remembered } = deps({ commits: [commit('a')] }, () => slogan('a'))
    const entry = await wakeUp(d)
    expect(entry).toMatchObject({ move: { kind: 'slogan' }, remark: 'Eat.', source: { id: 'a' }, remembered: 'older than a', catchUp: false, at: NOW.toISOString() })
    expect(load(dir)).toMatchObject({ entries: [{ source: { id: 'a' } }], pending: [], seenIds: ['a'], pr: { number: 7 } })
    expect(published).toHaveLength(1)
    expect(remembered.map(s => s.id)).toEqual(['a'])
  })
  test('a memory is kept only when it shaped the joke', async () => {
    const entry = await wakeUp(deps({ commits: [commit('a')] }, () => ({ ...slogan('a'), usedMemory: false })).deps)
    expect(entry).toMatchObject({ source: { id: 'a' } })
    expect(entry!.remembered).toBeUndefined()
  })
  test('commits she did not use wait for the next time', async () => {
    const commits = [commit('a'), commit('b'), commit('c')]
    await wakeUp(deps({ commits }, () => slogan('b')).deps)
    expect(load(dir)!.pending.map(c => c.id)).toEqual(['a', 'c'])
    const again = deps({ commits }, ({ candidates }) => slogan(candidates[0]!.id))
    await wakeUp(again.deps)
    expect(again.asked[0]!.candidates.map(c => c.id)).toEqual(['a', 'c'])
    expect(load(dir)!.entries.map(e => e.source!.id)).toEqual(['b', 'a'])
  })
  test('shows her the 5 newest, each with its own memory, and drops what is older than 48 hours', async () => {
    const commits = [commit('stale', '2026-12-24T11:00:00Z'), ...['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => commit(id, `2026-12-26T0${i}:00:00Z`))]
    const { deps: d, asked } = deps({ commits }, () => slogan('f'))
    await wakeUp(d)
    expect(asked[0]!.candidates.map(c => c.id)).toEqual(['b', 'c', 'd', 'e', 'f'])
    expect(asked[0]!.memories).toMatchObject({ b: 'older than b', f: 'older than f' })
    expect(load(dir)!.pending.map(c => c.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
  test('with nothing new she may knit guilt but not a slogan', async () => {
    const { deps: d, asked } = deps({}, () => ({ move: { kind: 'guilt', lines: ['NOTHING?'], yarn: 'cream', on: 'pine' }, remark: 'Fine.', usedMemory: false }))
    expect(await wakeUp(d)).toMatchObject({ move: { kind: 'guilt' } })
    expect(asked[0]!.kinds).toContain('guilt')
    expect(asked[0]!.kinds).not.toContain('slogan')
  })
  test.each([
    ['a line too long', slogan('a', { lines: ['THIS LINE IS FAR TOO LONG'] }), /most is 16/],
    ['a remark not fit to publish', { ...slogan('a'), remark: 'See https://example.com' }, /remark/],
  ])('%s gets one more try, with the reason', async (_name, bad, reason) => {
    let first = true
    const { deps: d, asked } = deps({ commits: [commit('a')] }, () => (first ? ((first = false), bad) : slogan('a')))
    expect(await wakeUp(d)).toMatchObject({ source: { id: 'a' } })
    expect(asked[1]!.complaint).toMatch(reason)
  })
  test.each([
    ['keeps breaking the rules', () => slogan('a', { yarn: 'holly' })],
    ['refuses to answer', () => { throw new BadAnswer('refusal') }],
  ])('when she %s she knits a plain pink row and keeps the commit', async (_name, choose) => {
    const { deps: d, asked } = deps({ commits: [commit('a')] }, choose)
    const entry = await wakeUp(d)
    expect(entry).toMatchObject({ move: { kind: 'row', yarn: 'pink', pattern: 'plain' }, remark: 'I dropped my glasses.' })
    expect(entry!.source).toBeUndefined()
    expect(asked).toHaveLength(2)
    expect(load(dir)!.pending.map(c => c.id)).toEqual(['a'])
  })
  test('when Claude cannot be reached she knits nothing and tries the same commit next time', async () => {
    save(dir, emptyState(NOW))
    const down = deps({ commits: [commit('a')] }, () => { throw new Error('503') })
    await expect(wakeUp(down.deps)).rejects.toThrow('503')
    expect(load(dir)).toEqual(emptyState(NOW))
    expect(down.published).toHaveLength(0)
    expect(existsSync(join(dir, 'lock'))).toBe(false)
    expect(await wakeUp(deps({ commits: [commit('a')] }, () => slogan('a')).deps)).toMatchObject({ source: { id: 'a' } })
  })
  test('a failed pull request keeps the row, knits nothing twice, and is repaired next time', async () => {
    const broken = deps({ commits: [commit('a')] }, () => slogan('a'), { publish: async () => { throw new Error('GitHub is down') } })
    await expect(wakeUp(broken.deps)).rejects.toThrow('GitHub is down')
    expect(load(dir)!.entries).toHaveLength(1)
    const next = deps({ commits: [commit('a')] }, () => row)
    await wakeUp(next.deps)
    expect(next.asked[0]!.candidates).toEqual([])
    expect(next.published[0]!.entries.map(e => e.source?.id)).toEqual(['a', undefined])
  })
  test('a merged pull request is always thanked for', async () => {
    save(dir, { ...emptyState(NOW), pr: { number: 3, openedAt: '', reacted: false } })
    const { deps: d, asked } = deps({ pr: 'merged', commits: [commit('a')] }, () => ({ move: { kind: 'thanks' }, remark: 'It suits you.', usedMemory: false }))
    expect(await wakeUp(d)).toMatchObject({ move: { kind: 'thanks' } })
    expect(asked[0]!.kinds).toEqual(['thanks'])
    expect(load(dir)!.pending).toHaveLength(1)
  })
  test('a second run while one is active changes nothing', async () => {
    save(dir, emptyState(NOW))
    const before = readFileSync(join(dir, 'state.json'), 'utf8')
    writeFileSync(join(dir, 'lock'), '')
    const { deps: d, asked } = deps({ commits: [commit('a')] }, () => slogan('a'), { now: () => new Date() })
    expect(await wakeUp(d)).toBeUndefined()
    expect(asked).toHaveLength(0)
    expect(readFileSync(join(dir, 'state.json'), 'utf8')).toBe(before)
    expect(existsSync(join(dir, 'lock'))).toBe(true)
  })
  test('a lock left by a crash is ignored after 15 minutes, and a finished run leaves none', async () => {
    writeFileSync(join(dir, 'lock'), '')
    const old = new Date(Date.now() - 16 * 60_000)
    utimesSync(join(dir, 'lock'), old, old)
    const { deps: d } = deps({ commits: [commit('a')] }, () => slogan('a'), { now: () => new Date('2026-12-26T12:00:00Z') })
    expect(await wakeUp(d)).toBeDefined()
    expect(existsSync(join(dir, 'lock'))).toBe(false)
  })
})

describe('catchUp', () => {
  test('will not start with a repo missing, because it runs only once', async () => {
    const { deps: d, asked } = deps({ commits: [commit('a')], failed: ['dhan-gateway'] }, () => slogan('a'))
    await expect(catchUp(d, '2026-12-12T00:00:00Z', 1)).rejects.toThrow(/dhan-gateway/)
    expect(asked).toHaveLength(0)
    expect(load(dir)).toBeUndefined()
  })
  const commits = Array.from({ length: 30 }, (_, i) => commit(`c${i}`, new Date(Date.UTC(2026, 11, 12 + (i % 14), i)).toISOString())).sort((a, b) => a.at.localeCompare(b.at))
  const choose = ({ candidates, kinds }: Asked): Choice => (kinds.includes('slogan') ? slogan(candidates.at(-1)!.id, { yarn: 'lime', on: 'pink' }) : row)

  test('goes through every commit oldest first and lets her pick from each group', async () => {
    const { deps: d, asked, published } = deps({ commits }, choose)
    const entries = await catchUp(d, '2026-12-12T00:00:00Z', 18)
    expect(entries).toHaveLength(18)
    expect(entries.every(e => e.catchUp)).toBe(true)
    expect(asked.flatMap(a => a.candidates.map(c => c.id))).toEqual(commits.map(c => c.id))
    expect(entries.map(e => (e.source ? 'S' : 'r')).join('')).toBe('SSrSSrSSrSSrSSrSSr')
    expect(published).toHaveLength(0)
  })
  test('old commits never come back as new', async () => {
    await catchUp(deps({ commits }, choose).deps, '2026-12-12T00:00:00Z', 18)
    const state = load(dir)!
    expect(state.since).toBe(commits.at(-1)!.at)
    expect(state.pending).toEqual([])
    const next = deps({ commits }, () => row)
    await wakeUp(next.deps)
    expect(next.asked[0]!.candidates).toEqual([])
  })
  test('refuses to replace a sweater that already has rows', async () => {
    await catchUp(deps({ commits }, choose).deps, '2026-12-12T00:00:00Z', 18)
    await expect(catchUp(deps({ commits }, choose).deps, '2026-12-12T00:00:00Z', 18)).rejects.toThrow(/already/)
  })
})
