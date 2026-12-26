import { describe, expect, test } from 'vitest'
import type { Entry, Move, Source } from '../types.js'
import { ALPHABET, glyph } from './glyphs.js'
import { knit, newest, WIDTH } from './stitches.js'
import { toSvg } from './svg.js'

let n = 0
const entry = (move: Move): Entry => ({ id: `e${n++}`, at: '2026-12-26T00:00:00Z', move, remark: 'Eat.', catchUp: false })
const slogan = (lines: string[], yarn = 'cream', on = 'holly') => entry({ kind: 'slogan', lines, yarn, on } as Move)
const tag: Source = { repo: 'house-notes', id: 'abc', text: 'fix: <b>"a" & b</b>', url: 'https://github.com/x', at: '2026-12-26T00:00:00Z' }
const many = Array.from({ length: 200 }, (_, i) =>
  i % 3 ? slogan(['THE SILENCE WAS', 'ME WAITING FOR', 'AN APOLOGY'], 'lime', 'pink') : entry({ kind: 'row', yarn: 'pine', pattern: 'trees' }))

describe('glyphs', () => {
  test('every character that may be knitted has its own 5 by 7 pattern', () => {
    const allowed = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,!?'-"
    expect([...ALPHABET].sort()).toEqual([...allowed].sort())
    const seen = new Set<string>()
    for (const char of allowed) {
      const rows = glyph(char)
      expect(rows, char).toHaveLength(7)
      for (const row of rows) expect(row, char).toMatch(/^[.#]{5}$/)
      seen.add(rows.join())
    }
    expect(seen.size).toBe(allowed.length)
  })
})

describe('knit', () => {
  test('every row is as wide as the sweater', () => {
    const moves: Move[] = [
      { kind: 'row', yarn: 'holly', pattern: 'plain' }, { kind: 'row', yarn: 'cream', pattern: 'zigzag' },
      { kind: 'row', yarn: 'pine', pattern: 'trees' }, { kind: 'tinsel' }, { kind: 'thanks' },
      { kind: 'guilt', lines: ['NOTHING?'], yarn: 'cream', on: 'pine' },
    ]
    const rows = knit(moves.map(entry))
    expect(rows.length).toBeGreaterThan(20)
    for (const row of rows) expect(row).toHaveLength(WIDTH)
    expect(WIDTH).toBe(96)
  })
  test('a slogan is 8 rows a line, a plain row and a border above and below', () => {
    expect(knit([slogan(['EAT'])])).toHaveLength(11)
    expect(knit([slogan(['EAT', 'MORE', 'SOUP'])])).toHaveLength(27)
  })
  test('letters are centered and use the two yarns asked for', () => {
    const rows = knit([slogan(['I'])]).slice(1, -1)
    const columns = rows.flatMap(row => row.flatMap((yarn, x) => (yarn === 'cream' ? [x] : [])))
    expect(new Set(rows.flat())).toEqual(new Set(['cream', 'holly']))
    expect(Math.abs((Math.min(...columns) + Math.max(...columns)) / 2 - (WIDTH - 1) / 2)).toBeLessThanOrEqual(1)
  })
  test('the newest entry is on top', () => {
    const old = entry({ kind: 'row', yarn: 'holly', pattern: 'plain' })
    const recent = entry({ kind: 'row', yarn: 'pink', pattern: 'plain' })
    const rows = knit([old, recent])
    expect(rows[0]).toContain('pink')
    expect(rows.at(-1)).toContain('holly')
  })
  test('the same entries always give the same rows', () => {
    expect(knit(many)).toEqual(knit(structuredClone(many)))
  })
})

describe('toSvg', () => {
  test('shows the tag as text and never as markup', () => {
    const svg = toSvg(knit([slogan(['EAT'])]), { tag })
    expect(svg).toContain('&lt;b&gt;&quot;a&quot; &amp; b')
    expect(svg).not.toContain('<b>')
    expect(svg).not.toMatch(/<script|<foreignObject|\son\w+=|href="(?!#)/i)
  })
  test('cuts a very long commit message short', () => {
    const svg = toSvg(knit([slogan(['EAT'])]), { tag: { ...tag, text: 'word '.repeat(80) } })
    expect(svg).toContain('…')
    expect(svg.match(/word/g)!.length).toBeLessThan(40)
  })
  test('the README image stays small and keeps the newest rows', () => {
    const svg = toSvg(newest(many, 160), { tag })
    expect(svg.length).toBeLessThan(300_000)
    const rows = Number(/data-rows="(\d+)"/.exec(svg)![1])
    expect(rows).toBeGreaterThan(130)
    expect(rows).toBeLessThanOrEqual(160)
  })
  test('the oldest line in the README image is never cut in half', () => {
    const rows = newest(many, 160)
    expect(knit(many).slice(0, rows.length)).toEqual(rows)
    const ends = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(count => knit(many.slice(-count)).length)
    expect(ends).toContain(rows.length)
    expect(newest(many.slice(0, 2), 160)).toEqual(knit(many.slice(0, 2)))
  })
  test.each([0, 1, 200])('has a collar, two sleeves and a hem with %i entries', count => {
    const svg = toSvg(knit(many.slice(0, count)), {})
    for (const part of ['collar', 'sleeve-left', 'sleeve-right', 'hem']) expect(svg).toContain(`id="${part}"`)
  })
  test('lights blink slower than 3 times a second and stop on request', () => {
    const svg = toSvg([], {})
    const seconds = Number(/animation:\s*blink ([\d.]+)s/.exec(svg)?.[1])
    expect(seconds).toBeGreaterThan(1 / 3)
    expect(svg).toMatch(/prefers-reduced-motion:\s*reduce\)\s*\{[^}]*animation:\s*none/)
  })
})
