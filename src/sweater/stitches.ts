import type { Entry, Move, Yarn } from '../types.js'
import { glyph } from './glyphs.js'

export const WIDTH = 96

const ROUND: Record<Yarn, Yarn> = { holly: 'cream', pine: 'cream', cream: 'holly', pink: 'lime', lime: 'pink', tinsel: 'pine' }
const TREE = ['.....#.....', '....###....', '...#####...', '....###....', '...#####...', '..#######..', '.....#.....']
const HEART = ['..##...##..', '.####.####.', '.#########.', '..#######..', '...#####...', '....###....', '.....#.....']

const row = (pick: (x: number) => Yarn): Yarn[] => Array.from({ length: WIDTH }, (_, x) => pick(x))
const solid = (yarn: Yarn) => row(() => yarn)
const checks = (a: Yarn, b: Yarn, size = 2) => row(x => (Math.floor(x / size) % 2 ? a : b))
const repeat = (motif: string[], yarn: Yarn, on: Yarn) => motif.map(line => row(x => (line[x % 12] === '#' ? yarn : on)))

function letters(lines: string[], yarn: Yarn, on: Yarn): Yarn[][] {
  const knitted = lines.flatMap(line => {
    const start = Math.floor((WIDTH - (line.length * 6 - 1)) / 2)
    const glyphs = [...line].map(glyph)
    const rows = Array.from({ length: 7 }, (_, y) =>
      row(x => (glyphs[Math.floor((x - start) / 6)]?.[y]?.[(x - start) % 6] === '#' ? yarn : on)))
    return [solid(on), ...rows]
  })
  return [checks(yarn, on), ...knitted, solid(on), checks(yarn, on)]
}

function rowsFor(move: Move): Yarn[][] {
  switch (move.kind) {
    case 'slogan':
    case 'guilt':
      return letters(move.lines, move.yarn, move.on)
    case 'tinsel':
      return [checks('tinsel', 'pink', 1), checks('lime', 'tinsel', 3), checks('pink', 'tinsel', 1)]
    case 'thanks':
      return [solid('cream'), ...repeat(HEART, 'holly', 'cream'), solid('cream')]
    case 'row': {
      const { yarn, pattern } = move
      const on = ROUND[yarn]
      if (pattern === 'trees') return [checks(yarn, on), solid(on), ...repeat(TREE, yarn, on), solid(on), checks(yarn, on)]
      if (pattern === 'zigzag') {
        const height = (x: number) => Math.abs((x % 12) - 6)
        return Array.from({ length: 9 }, (_, y) => row(x => (y - height(x) >= 0 && y - height(x) <= 2 ? yarn : on)))
      }
      return [solid(yarn), solid(yarn), checks(yarn, on, 1), solid(yarn), solid(yarn)]
    }
  }
}

/** Newest entry first, because she keeps adding to the top. */
export const knit = (entries: Entry[]): Yarn[][] => entries.toReversed().flatMap(entry => rowsFor(entry.move))

/** The newest rows that fit, in whole entries, so no line of words is cut through the middle. */
export function newest(entries: Entry[], most: number): Yarn[][] {
  const rows: Yarn[][] = []
  for (const entry of entries.toReversed()) {
    const next = rowsFor(entry.move)
    if (rows.length + next.length > most) break
    rows.push(...next)
  }
  return rows
}
