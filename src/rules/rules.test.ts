import { describe, expect, test } from 'vitest'
import type { Entry, Move, Source, State } from '../types.js'
import { apply, check, legalKinds, newBasket } from './rules.js'

const commit: Source = { repo: 'house-notes', id: 'abc', text: 'fix: a thing', url: 'https://github.com/x', at: '2026-12-26T00:00:00Z' }
const state = (over: Partial<State> = {}): State => ({
  version: 1, basket: newBasket(), entries: [], seenIds: [], pending: [], since: '2026-12-12T00:00:00Z', ...over,
})
const entry = (move: Move): Entry => ({ id: 'e1', at: '2026-12-26T00:00:00Z', move, remark: 'Eat.', catchUp: false })
const slogan = (over: object = {}): Move => ({ kind: 'slogan', lines: ['EAT'], yarn: 'cream', on: 'holly', ...over }) as Move
const pr = { number: 1, openedAt: '2026-12-26T00:00:00Z', reacted: false }

describe('legalKinds', () => {
  test('a waiting commit allows a slogan and rules out guilt', () => {
    const kinds = legalKinds(state({ pending: [commit] }), 'open')
    expect(kinds).toContain('slogan')
    expect(kinds).not.toContain('guilt')
  })
  test('nothing waiting allows guilt and rules out a slogan', () => {
    const kinds = legalKinds(state(), 'open')
    expect(kinds).toContain('guilt')
    expect(kinds).not.toContain('slogan')
  })
  test('a row is always legal, and tinsel only while some is left', () => {
    expect(legalKinds(state(), 'none')).toEqual(expect.arrayContaining(['row', 'tinsel']))
    const none = legalKinds(state({ basket: { holly: 0, pine: 0, cream: 0, tinsel: 0 } }), 'none')
    expect(none).toContain('row')
    expect(none).not.toContain('tinsel')
  })
  test('thanks is legal once after a merge', () => {
    expect(legalKinds(state({ pr }), 'merged')).toContain('thanks')
    expect(legalKinds(state({ pr }), 'open')).not.toContain('thanks')
    expect(legalKinds(state({ pr: { ...pr, reacted: true } }), 'merged')).not.toContain('thanks')
    expect(legalKinds(state(), 'merged')).not.toContain('thanks')
  })
})

describe('check', () => {
  const waiting = state({ pending: [commit] })
  test('accepts a readable slogan', () => {
    expect(check(slogan(), waiting, 'none')).toEqual({ ok: true })
  })
  test('refuses a kind that is not legal now', () => {
    expect(check(slogan(), state(), 'none')).toMatchObject({ ok: false })
  })
  test('refuses yarn that has run out, but never pink or lime', () => {
    const bare = state({ pending: [commit], basket: { holly: 0, pine: 0, cream: 0, tinsel: 0 } })
    expect(check({ kind: 'row', yarn: 'holly', pattern: 'plain' }, bare, 'none')).toEqual({ ok: false, why: expect.stringContaining('holly') })
    expect(check(slogan({ yarn: 'lime', on: 'pine' }), bare, 'none')).toMatchObject({ ok: false })
    expect(check(slogan({ yarn: 'lime', on: 'pink' }), bare, 'none')).toEqual({ ok: true })
  })
  test.each([['holly', 'holly'], ['holly', 'pine'], ['pink', 'holly'], ['cream', 'lime'], ['tinsel', 'pink']])(
    'refuses %s letters on %s because nobody could read them', (yarn, on) => {
      expect(check(slogan({ yarn, on }), waiting, 'none')).toEqual({ ok: false, why: expect.stringContaining('read') })
    })
  test('refuses lines that cannot be knitted', () => {
    expect(check(slogan({ lines: ['THIS LINE IS FAR TOO LONG'] }), waiting, 'none')).toMatchObject({ ok: false })
  })
})

describe('apply', () => {
  test('uses one ball of each tasteful yarn and leaves the old state alone', () => {
    const before = state()
    const after = apply(before, entry(slogan()))
    expect(after.basket).toEqual({ holly: 4, pine: 5, cream: 5, tinsel: 8 })
    expect(after.entries).toHaveLength(1)
    expect(before.basket).toEqual(newBasket())
    expect(before.entries).toHaveLength(0)
  })
  test('neon is free and tinsel is not', () => {
    expect(apply(state(), entry({ kind: 'row', yarn: 'pink', pattern: 'plain' })).basket).toEqual(newBasket())
    expect(apply(state(), entry({ kind: 'tinsel' })).basket.tinsel).toBe(7)
  })
  test('never goes below zero', () => {
    const bare = state({ basket: { holly: 0, pine: 0, cream: 0, tinsel: 0 } })
    expect(apply(bare, entry(slogan())).basket).toEqual(bare.basket)
  })
  test('thanks gives back one cream and is remembered', () => {
    const after = apply(state({ pr }), entry({ kind: 'thanks' }))
    expect(after.basket.cream).toBe(7)
    expect(after.pr?.reacted).toBe(true)
  })
})
